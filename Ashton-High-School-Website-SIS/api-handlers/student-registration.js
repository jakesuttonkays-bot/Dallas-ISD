import { json, method, db, serviceHeaders, clean } from '../lib/server.js';

export default async function handler(req, res) {
  if (!method(req, res, ['POST'])) return;
  try {
    const body = req.body || {};
    const userId = clean(body.userId, 64);
    const email = clean(body.email, 180).toLowerCase();
    const displayName = clean(body.displayName, 80);
    if (!/^[0-9a-f-]{36}$/i.test(userId) || !email.endsWith('@stu.ashtonhigh.com') || !displayName) {
      return json(res, 400, { error: 'Enter a valid Ashton High School student email and display name.' });
    }
    const base = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
    if (!base || !process.env.SUPABASE_SECRET_KEY) return json(res, 503, { error: 'Student registration is not configured.' });
    const authResponse = await fetch(`${base}/auth/v1/admin/users/${encodeURIComponent(userId)}`, { headers: serviceHeaders() });
    const authUser = await authResponse.json();
    if (!authResponse.ok || authUser.id !== userId || String(authUser.email || '').toLowerCase() !== email) {
      return json(res, 400, { error: 'The student account could not be verified. Please try registering again.' });
    }
    if (String(authUser.user_metadata?.display_name || '') !== displayName) {
      return json(res, 400, { error: 'The registration details did not match the account. Please try again.' });
    }
    const existing = await db('profiles', { query: `select=id&id=eq.${encodeURIComponent(userId)}&limit=1` });
    if (existing?.length) return json(res, 200, { ok: true, status: 'pending', message: 'Your registration is already awaiting verification.' });
    await db('profiles', { method: 'POST', body: { id: userId, school_email: email, account_type: 'student', role: 'student', account_status: 'pending', display_name: displayName } });
    return json(res, 201, { ok: true, status: 'pending', message: 'Your student account was created and is awaiting school approval. SIS records remain locked until school approval is completed.' });
  } catch (error) {
    console.error('[Ashton High School API] student registration failed', { status: error?.status || null, code: error?.code || null });
    return json(res, 500, { error: 'Student registration could not be completed.' });
  }
}
