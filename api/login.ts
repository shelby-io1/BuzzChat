interface ApiRequest {
  method?: string;
  body?: unknown;
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  setHeader: (name: string, value: string) => void;
  json: (payload: unknown) => void;
}

interface LoginBody {
  action?: 'signin' | 'resend' | 'verify_otp';
  identifier?: string;
  password?: string;
  token?: string;
  emailRedirectTo?: string;
}

function getEnv(): Record<string, string | undefined> {
  return (
    (globalThis as { process?: { env?: Record<string, string | undefined> } })
      .process?.env ?? {}
  );
}

function parseBody(raw: unknown): LoginBody {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as LoginBody;
    } catch {
      return {};
    }
  }
  if (typeof raw === 'object') {
    return raw as LoginBody;
  }
  return {};
}

function normalizeEmailOrUsername(identifier: string): {
  isEmail: boolean;
  value: string;
} | null {
  const trimmed = identifier.trim();
  if (!trimmed) return null;
  if (trimmed.includes('@') && !trimmed.startsWith('@')) {
    return { isEmail: true, value: trimmed.toLowerCase() };
  }
  const cleanUsername = trimmed.replace(/^@+/, '').toLowerCase();
  if (cleanUsername.length < 2 || cleanUsername.length > 32) {
    return null;
  }
  if (!/^[a-z0-9_]+$/.test(cleanUsername)) {
    return null;
  }
  return { isEmail: false, value: cleanUsername };
}

async function resolveUsernameEmailServerSide(
  supabaseUrl: string,
  serviceRoleKey: string,
  username: string
): Promise<string | null> {
  const res = await fetch(`${supabaseUrl}/rest/v1/rpc/resolve_login_email`, {
    method: 'POST',
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ p_identifier: username }),
  });

  if (!res.ok) {
    return null;
  }

  const data = (await res.json()) as unknown;
  if (typeof data === 'string' && data.includes('@')) {
    return data.trim().toLowerCase();
  }
  return null;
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

  if (!supabaseUrl || !supabaseAnonKey) {
    return res.status(500).json({ error: 'Server authentication is not configured.' });
  }

  const body = parseBody(req.body);
  const action = body.action || 'signin';
  const parsedIdentifier = normalizeEmailOrUsername(body.identifier || '');

  if (!parsedIdentifier) {
    return res.status(400).json({ error: 'Invalid login credentials.' });
  }

  let resolvedEmail: string | null = null;
  if (parsedIdentifier.isEmail) {
    resolvedEmail = parsedIdentifier.value;
  } else {
    if (!serviceRoleKey) {
      return res.status(503).json({
        error:
          'Username sign-in is temporarily unavailable on the server. Please sign in with your email address.',
      });
    }
    resolvedEmail = await resolveUsernameEmailServerSide(
      supabaseUrl,
      serviceRoleKey,
      parsedIdentifier.value
    );
  }

  if (action === 'signin') {
    const password = typeof body.password === 'string' ? body.password : '';
    if (!password || !resolvedEmail) {
      return res.status(400).json({ error: 'Invalid login credentials.' });
    }

    const authRes = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: {
        apikey: supabaseAnonKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: resolvedEmail,
        password,
      }),
    });

    const payload = (await authRes.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      error_description?: string;
      msg?: string;
      error?: string;
    };

    if (!authRes.ok || !payload.access_token || !payload.refresh_token) {
      const rawMsg = (payload.error_description || payload.msg || payload.error || '').toLowerCase();
      if (rawMsg.includes('email not confirmed')) {
        return res.status(400).json({ error: 'Email not confirmed' });
      }
      return res.status(400).json({ error: 'Invalid login credentials.' });
    }

    return res.status(200).json({
      access_token: payload.access_token,
      refresh_token: payload.refresh_token,
    });
  }

  if (action === 'resend') {
    // Always return success even if username does not exist to prevent account enumeration
    if (!resolvedEmail) {
      return res.status(200).json({ ok: true });
    }

    const redirectUrl =
      typeof body.emailRedirectTo === 'string' &&
      /^https?:\/\/[^\s]+$/i.test(body.emailRedirectTo)
        ? body.emailRedirectTo
        : undefined;

    const resendRes = await fetch(`${supabaseUrl}/auth/v1/resend`, {
      method: 'POST',
      headers: {
        apikey: supabaseAnonKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        type: 'signup',
        email: resolvedEmail,
        ...(redirectUrl ? { options: { emailRedirectTo: redirectUrl } } : {}),
      }),
    });

    if (!resendRes.ok) {
      const payload = (await resendRes.json().catch(() => ({}))) as {
        msg?: string;
        error_description?: string;
      };
      const rawMsg = payload.error_description || payload.msg || '';
      if (rawMsg.toLowerCase().includes('rate') || resendRes.status === 429) {
        return res.status(429).json({
          error: 'Please wait a moment before requesting another verification code.',
        });
      }
    }

    return res.status(200).json({ ok: true });
  }

  if (action === 'verify_otp') {
    const cleanToken =
      typeof body.token === 'string' ? body.token.trim().replace(/\s+/g, '') : '';
    if (cleanToken.length < 6 || !resolvedEmail) {
      return res.status(400).json({ error: 'Invalid or expired verification code.' });
    }

    const verifyRes = await fetch(`${supabaseUrl}/auth/v1/verify`, {
      method: 'POST',
      headers: {
        apikey: supabaseAnonKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        type: 'signup',
        email: resolvedEmail,
        token: cleanToken,
      }),
    });

    const payload = (await verifyRes.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
    };

    if (!verifyRes.ok || !payload.access_token || !payload.refresh_token) {
      return res.status(400).json({ error: 'Invalid or expired verification code.' });
    }

    return res.status(200).json({
      access_token: payload.access_token,
      refresh_token: payload.refresh_token,
    });
  }

  return res.status(400).json({ error: 'Unsupported auth action.' });
}
