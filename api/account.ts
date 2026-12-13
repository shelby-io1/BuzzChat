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

interface AccountBody {
  action?: 'delete_account';
  password?: string;
}

function getEnv(): Record<string, string | undefined> {
  return (
    (globalThis as { process?: { env?: Record<string, string | undefined> } })
      .process?.env ?? {}
  );
}

function parseBody(raw: unknown): AccountBody {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as AccountBody;
    } catch {
      return {};
    }
  }
  if (typeof raw === 'object') return raw as AccountBody;
  return {};
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const env = getEnv();
  const supabaseUrl = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const supabaseAnonKey = (env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '').trim();
  const serviceRoleKey = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return res.status(503).json({
      error: 'Account deletion requires SUPABASE_SERVICE_ROLE_KEY configured on the server.',
    });
  }

  const authHeader = req.headers?.authorization || req.headers?.Authorization;
  const bearer = Array.isArray(authHeader) ? authHeader[0] : authHeader;
  const accessToken = bearer?.startsWith('Bearer ') ? bearer.slice(7).trim() : '';

  if (!accessToken) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  const body = parseBody(req.body);
  if (body.action !== 'delete_account') {
    return res.status(400).json({ error: 'Unsupported account action.' });
  }

  const password = typeof body.password === 'string' ? body.password : '';
  if (!password) {
    return res.status(400).json({ error: 'Current password is required to delete your account.' });
  }

  // 1. Validate caller JWT with Supabase Auth
  const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
    method: 'GET',
    headers: {
      apikey: supabaseAnonKey,
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!userRes.ok) {
    return res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
  }

  const userPayload = (await userRes.json()) as { id?: string; email?: string };
  if (!userPayload.id || !userPayload.email) {
    return res.status(401).json({ error: 'Unable to verify account identity.' });
  }

  // 2. Re-authenticate with current password before destructive account deletion
  const reauthRes = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: {
      apikey: supabaseAnonKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email: userPayload.email,
      password,
    }),
  });

  if (!reauthRes.ok) {
    return res.status(403).json({ error: 'Incorrect password. Account deletion cancelled.' });
  }

  // 3. Delete auth user via service_role admin API.
  // Because conversations.created_by and communities.created_by use ON DELETE SET NULL,
  // and moderation_actions/reports use ON DELETE SET NULL for moderator/target references,
  // shared groups, communities, and moderation audit records are preserved safely.
  const deleteRes = await fetch(`${supabaseUrl}/auth/v1/admin/users/${userPayload.id}`, {
    method: 'DELETE',
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
    },
  });

  if (!deleteRes.ok) {
    const errPayload = (await deleteRes.json().catch(() => ({}))) as { message?: string; msg?: string };
    return res.status(500).json({
      error: errPayload.message || errPayload.msg || 'Unable to delete account right now.',
    });
  }

  return res.status(200).json({ ok: true });
}
