import { json, method, db } from '../lib/server.js';
export default async function handler(req, res) {
  if (!method(req, res, ['GET'])) return;
  try {
    const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const base = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
    const anon = process.env.SUPABASE_ANON_KEY || '';
    if (!token || !base || !anon) return json(res, 401, { error: 'Sign in required.' });
    const auth = await fetch(`${base}/auth/v1/user`, { headers: { apikey: anon, Authorization: `Bearer ${token}` } });
    if (!auth.ok) return json(res, 401, { error: 'Sign in required.' });
    const user = await auth.json();
    const rows = await db('profiles', { query: `select=account_type,account_status&id=eq.${encodeURIComponent(user.id)}&limit=1` });
    if (!rows?.length) return json(res, 200, { status: 'profile_missing' });
    return json(res, 200, { status: rows[0].account_status, accountType: rows[0].account_type });
  } catch { return json(res, 500, { error: 'Could not check registration status.' }); }
}
