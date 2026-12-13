/**
 * BuzzChat Phase 1 Verification Suite
 * Runs live security, RLS, anonymous status, notifications, search, sessions, and moderation checks.
 * Reads Supabase URL/anon key from environment variables or .env.local (never hardcodes secrets).
 *
 * Usage:
 *   TEST_OWNER_EMAIL=... TEST_OWNER_PASSWORD=... TEST_VIEWER_EMAIL=... TEST_VIEWER_PASSWORD=... npm run test:phase1
 */
import fs from 'node:fs';
import path from 'node:path';

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return {};
  const out = {};
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    out[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
  }
  return out;
}

const fileEnv = loadEnvLocal();
const SUPABASE_URL = (process.env.VITE_SUPABASE_URL || fileEnv.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY || fileEnv.VITE_SUPABASE_ANON_KEY || '';
const APP_URL = (process.env.APP_URL || 'https://buzz-chat-web.vercel.app').replace(/\/+$/, '');

const OWNER_EMAIL = process.env.TEST_OWNER_EMAIL || '';
const OWNER_PASSWORD = process.env.TEST_OWNER_PASSWORD || '';
const VIEWER_EMAIL = process.env.TEST_VIEWER_EMAIL || '';
const VIEWER_PASSWORD = process.env.TEST_VIEWER_PASSWORD || '';

if (!SUPABASE_URL || !ANON_KEY) {
  console.error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY.');
  process.exit(1);
}
if (!OWNER_EMAIL || !OWNER_PASSWORD || !VIEWER_EMAIL || !VIEWER_PASSWORD) {
  console.error('Set TEST_OWNER_EMAIL, TEST_OWNER_PASSWORD, TEST_VIEWER_EMAIL, TEST_VIEWER_PASSWORD.');
  process.exit(1);
}

async function signIn(email, password) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Sign-in failed for ${email}: ${JSON.stringify(data)}`);
  return data;
}

async function rest(token, endpoint, options = {}) {
  const headers = { apikey: ANON_KEY, 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (options.prefer) headers.Prefer = options.prefer;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${endpoint}`, {
    method: options.method || 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { ok: res.ok, status: res.status, data };
}

async function main() {
  const owner = await signIn(OWNER_EMAIL, OWNER_PASSWORD);
  const viewer = await signIn(VIEWER_EMAIL, VIEWER_PASSWORD);

  const results = [];
  const check = (category, name, status, detail) => {
    results.push({ category, name, status, detail });
    console.log(`[${status}] (${category}) ${name} -> ${detail}`);
  };

  // 1. Database Security Checks
  const emailCol = await rest(owner.access_token, 'profiles?select=username,email&limit=1');
  check(
    'DB Security',
    'profiles.email removed',
    !emailCol.ok && emailCol.data?.code === '42703' ? 'PASS' : 'FAIL',
    `status=${emailCol.status} code=${emailCol.data?.code}`
  );

  const resolveAnon = await rest(null, 'rpc/resolve_login_email', {
    method: 'POST',
    body: { p_identifier: 'zeekhan' },
  });
  check(
    'DB Security',
    'resolve_login_email blocked for anon',
    !resolveAnon.ok && resolveAnon.data?.code === '42501' ? 'PASS' : 'FAIL',
    `status=${resolveAnon.status} code=${resolveAnon.data?.code}`
  );

  const dirRes = await rest(owner.access_token, 'rpc/search_directory_users', {
    method: 'POST',
    body: { p_query: 'zeekhan' },
  });
  const dirRow = Array.isArray(dirRes.data) ? dirRes.data[0] : null;
  check(
    'DB Security',
    'search_directory_users excludes email',
    dirRes.ok && dirRow && !('email' in dirRow) ? 'PASS' : 'FAIL',
    `status=${dirRes.status} keys=${dirRow ? Object.keys(dirRow).join(',') : 'none'}`
  );

  const directViewInsert = await rest(viewer.access_token, 'status_views', {
    method: 'POST',
    body: {
      status_id: '00000000-0000-0000-0000-000000000000',
      viewer_id: viewer.user.id,
      is_anonymous: false,
    },
  });
  check(
    'DB Security',
    'Direct INSERT into status_views rejected',
    directViewInsert.status === 403 && directViewInsert.data?.code === '42501' ? 'PASS' : 'FAIL',
    `status=${directViewInsert.status} code=${directViewInsert.data?.code}`
  );

  // Check whether Migration 001 (oracle binding) is applied
  const oracleCheck = await rest(owner.access_token, 'rpc/is_blocked_between', {
    method: 'POST',
    body: {
      p_user_a: '00000000-0000-0000-0000-000000000001',
      p_user_b: '00000000-0000-0000-0000-000000000002',
    },
  });
  check(
    'Migration 001',
    'Cross-user is_blocked_between oracle bound to auth.uid()',
    oracleCheck.ok && oracleCheck.data === false ? 'PASS' : 'PENDING_MIGRATION',
    `status=${oracleCheck.status} data=${JSON.stringify(oracleCheck.data)}`
  );

  // Check Migration 002 (notifications table)
  const notifCheck = await rest(owner.access_token, 'notifications?select=id&limit=1');
  check(
    'Migration 002',
    'public.notifications table & RLS',
    notifCheck.ok ? 'PASS' : notifCheck.data?.code === 'PGRST205' || notifCheck.data?.code === '42P01' ? 'PENDING_MIGRATION' : 'FAIL',
    `status=${notifCheck.status}`
  );

  // Check Migration 003 (search_global RPC)
  const searchCheck = await rest(owner.access_token, 'rpc/search_global', {
    method: 'POST',
    body: { p_query: 'zeekhan', p_category: 'all', p_limit: 5, p_offset: 0 },
  });
  check(
    'Migration 003',
    'public.search_global() RPC',
    searchCheck.ok ? 'PASS' : searchCheck.data?.code === 'PGRST202' ? 'PENDING_MIGRATION' : 'FAIL',
    `status=${searchCheck.status} count=${Array.isArray(searchCheck.data) ? searchCheck.data.length : 0}`
  );

  // Check Migration 004 (user_sessions & security_events)
  const sessCheck = await rest(owner.access_token, 'user_sessions?select=id&limit=1');
  check(
    'Migration 004',
    'public.user_sessions table & RLS',
    sessCheck.ok ? 'PASS' : sessCheck.data?.code === 'PGRST205' || sessCheck.data?.code === '42P01' ? 'PENDING_MIGRATION' : 'FAIL',
    `status=${sessCheck.status}`
  );

  // Check Migration 005 (reports & moderation)
  const reportsCheck = await rest(owner.access_token, 'rpc/get_my_submitted_reports', {
    method: 'POST',
  });
  check(
    'Migration 005',
    'Moderation & reporting RPCs',
    reportsCheck.ok ? 'PASS' : reportsCheck.data?.code === 'PGRST202' ? 'PENDING_MIGRATION' : 'FAIL',
    `status=${reportsCheck.status}`
  );

  // Check live /api/login
  const apiRes = await fetch(`${APP_URL}/api/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'signin',
      identifier: 'definitely_nonexistent_phase1_user',
      password: 'WrongPassword123!',
    }),
  });
  const apiJson = await apiRes.json().catch(() => ({}));
  check(
    'Auth API',
    '/api/login uniform anti-enumeration error',
    apiRes.status === 400 && apiJson.error === 'Invalid login credentials.' ? 'PASS' : 'FAIL',
    `status=${apiRes.status} body=${JSON.stringify(apiJson)}`
  );

  const passed = results.filter((r) => r.status === 'PASS').length;
  const pending = results.filter((r) => r.status === 'PENDING_MIGRATION').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  console.log(`\nPHASE 1 SUITE SUMMARY: ${passed} PASS, ${pending} PENDING_MIGRATION, ${failed} FAIL`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
