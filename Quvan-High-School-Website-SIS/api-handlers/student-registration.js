import { json, method, db, serviceHeaders, clean } from '../lib/server.js';

export default async function handler(req, res) {
  if (!method(req, res, ['POST'])) return;
  try {
    const body = req.body || {};
    const userId = clean(body.userId, 64);
    const schoolEmail = clean(body.schoolEmail, 180).toLowerCase();
    const personalEmail = clean(body.personalEmail, 180).toLowerCase();
    const displayName = clean(body.displayName, 80);
    if (!/^[0-9a-f-]{36}$/i.test(userId) || !schoolEmail.endsWith('@stu.quvan.com') || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(personalEmail) || !displayName) {
      return json(res, 400, { error: 'Enter a valid Quvan student school email, personal email, and display name.' });
    }
    const base = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
    if (!base || !process.env.SUPABASE_SECRET_KEY) return json(res, 503, { error: 'Student registration is not configured.' });
    const authResponse = await fetch(`${base}/auth/v1/admin/users/${encodeURIComponent(userId)}`, { headers: serviceHeaders() });
    const authUser = await authResponse.json();
    if (!authResponse.ok || authUser.id !== userId || String(authUser.email || '').toLowerCase() !== personalEmail || String(authUser.user_metadata?.school_email || '').toLowerCase() !== schoolEmail) {
      return json(res, 400, { error: 'The registration could not be verified. Please check your details and try again.' });
    }
    if (String(authUser.user_metadata?.display_name || '') !== displayName) {
      return json(res, 400, { error: 'The registration details did not match the account. Please try again.' });
    }
    const existing = await db('profiles', { query: `select=id&or=(school_email.eq.${encodeURIComponent(schoolEmail)},auth_email.eq.${encodeURIComponent(personalEmail)})&limit=1` });
    if (existing?.length) return json(res, 409, { error: 'That school email or personal email is already registered. Contact school administration if you need help.' });
    await db('profiles', { method: 'POST', body: { id: userId, school_email: schoolEmail, auth_email: personalEmail, account_type: 'student', role: 'student', account_status: 'pending', display_name: displayName } });
    let assigned;
    try {
      assigned = await db('rpc/quvan_assign_student_grade', { method: 'POST', body: { student_id: userId } });
    } catch (error) {
      await db('profiles', { method: 'DELETE', query: `id=eq.${encodeURIComponent(userId)}`, prefer: 'return=minimal' }).catch(() => {});
      throw error;
    }
    const gradeLevel = Number(assigned);
    if (![9, 10, 11, 12].includes(gradeLevel)) throw new Error('Automatic grade assignment did not return a valid grade.');
    return json(res, 201, { ok: true, status: 'active', gradeLevel, message: `Registration complete. You have been enrolled in Grade ${gradeLevel}. Check your personal email to verify your address before signing in.` });
  } catch (error) {
    console.error('[Quvan High School API] student registration failed', { status: error?.status || null, code: error?.code || null });
    return json(res, 500, { error: 'Student registration could not be completed.' });
  }
}
