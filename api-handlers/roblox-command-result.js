import { createHash, timingSafeEqual } from 'node:crypto';
import { db, json, method, clean } from '../lib/server.js';
function authorized(req) {
  const expected = process.env.ASHTON_ROBLOX_BRIDGE_TOKEN || '';
  const supplied = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!expected || !supplied) return false;
  return timingSafeEqual(createHash('sha256').update(expected).digest(), createHash('sha256').update(supplied).digest());
}
export default async function handler(req, res) {
  if (!method(req, res, ['POST'])) return;
  if (!authorized(req)) return json(res, 401, { error: 'Unauthorized Roblox bridge request.' });
  try {
    const id = clean(req.body?.id, 80), ok = req.body?.ok === true;
    if (!id) return json(res, 400, { error: 'Command ID is required.' });
    const rows = await db('roblox_sis_commands', { method: 'PATCH', query: `id=eq.${encodeURIComponent(id)}&status=eq.processing`, body: { status: ok ? 'completed' : 'failed', result: req.body?.result ?? null, error: clean(req.body?.error, 500), completed_at: new Date().toISOString() }, prefer: 'return=representation' });
    if (!rows?.length) return json(res, 409, { error: 'Command was not found or is no longer processing.' });
    return json(res, 200, { ok: true });
  } catch (e) { return json(res, 500, { error: e.message || 'Could not record command result.' }); }
}
