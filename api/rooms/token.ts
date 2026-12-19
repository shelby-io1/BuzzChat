import { createHmac } from 'node:crypto';

interface ApiRequest {
  method?: string;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  setHeader: (name: string, value: string) => void;
  json: (payload: unknown) => void;
}

function getEnv(): Record<string, string | undefined> {
  return (
    (globalThis as { process?: { env?: Record<string, string | undefined> } })
      .process?.env ?? {}
  );
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function signLiveKitJwt(
  apiKey: string,
  apiSecret: string,
  payload: Record<string, unknown>
): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64UrlEncode(
    JSON.stringify({
      iss: apiKey,
      ...payload,
    })
  );
  const sig = createHmac('sha256', apiSecret)
    .update(`${header}.${body}`)
    .digest();
  return `${header}.${body}.${base64UrlEncode(sig)}`;
}

function parseBody(raw: unknown): { roomId?: string } {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as { roomId?: string };
    } catch {
      return {};
    }
  }
  if (typeof raw === 'object') return raw as { roomId?: string };
  return {};
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }

  const env = getEnv();
  const livekitApiKey = env.LIVEKIT_API_KEY?.trim();
  const livekitApiSecret = env.LIVEKIT_API_SECRET?.trim();
  const livekitUrl = (env.LIVEKIT_URL || env.VITE_LIVEKIT_URL)?.trim();
  const supabaseUrl = (env.SUPABASE_URL || env.VITE_SUPABASE_URL)?.trim();
  const supabaseAnonKey = (env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY)?.trim();

  if (!livekitApiKey || !livekitApiSecret || !livekitUrl) {
    res.status(503).json({
      error:
        'LiveKit is not configured yet. Add LIVEKIT_API_KEY, LIVEKIT_API_SECRET, and VITE_LIVEKIT_URL in your Vercel environment variables.',
      code: 'LIVEKIT_NOT_CONFIGURED',
    });
    return;
  }

  if (!supabaseUrl || !supabaseAnonKey) {
    res.status(500).json({ error: 'Supabase environment variables are missing.' });
    return;
  }

  const authHeaderRaw = req.headers?.authorization || req.headers?.Authorization;
  const authHeader = Array.isArray(authHeaderRaw) ? authHeaderRaw[0] : authHeaderRaw;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing authorization token.' });
    return;
  }
  const accessToken = authHeader.slice(7).trim();

  const { roomId } = parseBody(req.body);
  if (!roomId || !/^[0-9a-f-]{36}$/i.test(roomId)) {
    res.status(400).json({ error: 'Valid roomId is required.' });
    return;
  }

  try {
    // 1. Verify caller identity via Supabase Auth
    const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${accessToken}`,
      },
    });
    if (!userRes.ok) {
      res.status(401).json({ error: 'Invalid or expired session.' });
      return;
    }
    const user = (await userRes.json()) as {
      id: string;
      user_metadata?: { full_name?: string; username?: string };
    };

    // 2. Verify room access & fetch participant role via caller's own RLS-enforced JWT
    const roomRes = await fetch(
      `${supabaseUrl}/rest/v1/rooms?id=eq.${encodeURIComponent(
        roomId
      )}&select=id,title,status,livekit_room_name,host_id`,
      {
        headers: {
          apikey: supabaseAnonKey,
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );
    const rooms = (await roomRes.json()) as Array<{
      id: string;
      title: string;
      status: string;
      livekit_room_name: string;
      host_id: string;
    }>;
    const room = rooms?.[0];
    if (!room) {
      res.status(403).json({ error: 'Room not found or access denied.' });
      return;
    }
    if (room.status === 'ended') {
      res.status(410).json({ error: 'This room has already ended.' });
      return;
    }

    const partRes = await fetch(
      `${supabaseUrl}/rest/v1/room_participants?room_id=eq.${encodeURIComponent(
        roomId
      )}&user_id=eq.${encodeURIComponent(user.id)}&select=role,is_kicked`,
      {
        headers: {
          apikey: supabaseAnonKey,
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );
    const parts = (await partRes.json()) as Array<{
      role: 'host' | 'moderator' | 'speaker' | 'listener';
      is_kicked: boolean;
    }>;
    const participant = parts?.[0];
    if (participant?.is_kicked) {
      res.status(403).json({ error: 'You were removed from this room.' });
      return;
    }

    const role =
      participant?.role || (room.host_id === user.id ? 'host' : 'listener');
    const canPublish = role === 'host' || role === 'moderator' || role === 'speaker';
    const isAdmin = role === 'host' || role === 'moderator';

    const displayName =
      user.user_metadata?.full_name ||
      user.user_metadata?.username ||
      'BuzzChat Member';

    const nowSec = Math.floor(Date.now() / 1000);
    const token = signLiveKitJwt(livekitApiKey, livekitApiSecret, {
      sub: user.id,
      name: displayName,
      nbf: nowSec - 5,
      exp: nowSec + 3600,
      metadata: JSON.stringify({ role, userId: user.id }),
      video: {
        room: room.livekit_room_name,
        roomJoin: true,
        canSubscribe: true,
        canPublish,
        canPublishData: true,
        roomAdmin: isAdmin,
      },
    });

    res.status(200).json({
      token,
      url: livekitUrl,
      roomName: room.livekit_room_name,
      role,
    });
  } catch (err) {
    console.error('Failed to mint LiveKit token:', err);
    res.status(500).json({ error: 'Unable to mint LiveKit room token.' });
  }
}
