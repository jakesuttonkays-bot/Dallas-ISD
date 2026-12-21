import { json, method, db } from '../lib/server.js';

// Resolve the private Supabase Auth email server-side so users can sign in
// with their Ashton school address without exposing personal email mappings.
export default async function handler(req, res) {
  if (!method(req, res, ['POST'])) return;
  const schoolEmail = String(req.body?.schoolEmail || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const type = req.body?.accountType;
  const validDomain = type === 'student'
    ? schoolEmail.endsWith('@stu.ashtonhigh.com')
    : type === 'staff' && schoolEmail.endsWith('@ashtonhigh.com') && !schoolEmail.endsWith('@stu.ashtonhigh.com');
  if (!validDomain || !password || password.length > 1024) {
    return json(res, 400, { error: 'Check your school email and password, then try again.' });
  }
  const base = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const anon = process.env.SUPABASE_ANON_KEY || '';
  if (!base || !anon) return json(res, 503, { error: 'Sign-in is temporarily unavailable.' });
  try {
    const rows = await db('profiles', {
      query: `select=auth_email,account_type,account_status&school_email=eq.${encodeURIComponent(schoolEmail)}&limit=1`
    });
    const profile = rows?.[0];
    if (!profile?.auth_email || profile.account_type !== type || profile.account_status !== 'active') {
      return json(res, 401, { error: 'School email or password is incorrect, or the account is not active.' });
    }
    const auth = await fetch(`${base}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: anon, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: profile.auth_email, password })
    });
    const result = await auth.json().catch(() => ({}));
    if (!auth.ok || !result.access_token || !result.refresh_token) {
      return json(res, 401, { error: 'School email or password is incorrect, or the account is not active.' });
    }
    return json(res, 200, {
      access_token: result.access_token,
      refresh_token: result.refresh_token,
      expires_in: result.expires_in,
      token_type: result.token_type
    });
  } catch (error) {
    console.error('[Ashton High School API] school sign-in failed', { status: error?.status || null, code: error?.code || null });
    return json(res, 503, { error: 'Sign-in is temporarily unavailable. Please try again.' });
  }
}
