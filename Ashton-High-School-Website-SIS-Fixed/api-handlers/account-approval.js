import { json, method, requireUser, isOwner, clean, db } from '../lib/server.js';

export default async function handler(req, res) {
  if (!method(req, res, ['POST'])) return;
  try {
    const ctx = await requireUser(req, res);
    if (!ctx) return;
    if (!isOwner(ctx)) return json(res, 403, { error: 'Only the permanent Owner can approve or suspend accounts.' });
    const id = clean(req.body?.userId, 64);
    const status = req.body?.status;
    if (!/^[0-9a-f-]{36}$/i.test(id) || !['active', 'suspended'].includes(status)) {
      return json(res, 400, { error: 'Choose a valid account and status.' });
    }
    const target = await db('profiles', { query: `select=id,school_email,role,account_status&id=eq.${encodeURIComponent(id)}&limit=1` });
    if (!target?.length) return json(res, 404, { error: 'Account not found.' });
    if (target[0].role === 'owner' || target[0].school_email?.toLowerCase() === (process.env.ASHTON_OWNER_EMAIL || 'jake.monroe@ashtonhigh.com')) {
      return json(res, 403, { error: 'The permanent Owner account cannot be changed here.' });
    }
    await db('profiles', { method: 'PATCH', query: `id=eq.${encodeURIComponent(id)}`, body: { account_status: status } });
    await db('audit_logs', { method: 'POST', body: { actor_id: ctx.user.id, target_profile_id: id, action: status === 'active' ? 'account_approved' : 'account_suspended', details: { school_email: target[0].school_email } } });
    return json(res, 200, { ok: true, message: status === 'active' ? 'Account approved and activated.' : 'Account suspended.' });
  } catch (error) {
    console.error('[Ashton High School API] account approval failed', { status: error?.status || null, code: error?.code || null });
    return json(res, 500, { error: 'Could not update the account status.' });
  }
}
