import { createHash, timingSafeEqual } from 'node:crypto';
import { db, json, method, clean } from '../lib/server.js';
function authorized(req) {
  const expected = process.env.ASHTON_ROBLOX_BRIDGE_TOKEN || '';
  const supplied = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!expected || !supplied) return false;
  return timingSafeEqual(createHash('sha256').update(expected).digest(), createHash('sha256').update(supplied).digest());
}
export default async function handler(req, res) {
  if (!method(req, res, ['GET'])) return;
  if (!authorized(req)) return json(res, 401, { error: 'Unauthorized Roblox bridge request.' });
  try {
    const stale = new Date(Date.now() - 600000).toISOString();
    await db('roblox_sis_commands', { method: 'PATCH', query: `status=eq.processing&started_at=lt.${encodeURIComponent(stale)}`, body: { status: 'failed', error: 'The Roblox server did not acknowledge this command in time. Verify the game before submitting it again.', completed_at: new Date().toISOString() }, prefer: 'return=minimal' });
    const rows = await db('roblox_sis_commands', { query: 'select=id,roblox_user_id,action,payload,requested_by&status=eq.pending&order=created_at.asc&limit=1' });
    const claimed = [];
    for (const row of rows || []) {
      const updated = await db('roblox_sis_commands', { method: 'PATCH', query: `id=eq.${encodeURIComponent(row.id)}&status=eq.pending`, body: { status: 'processing', started_at: new Date().toISOString() }, prefer: 'return=representation' });
      if (updated?.length) claimed.push(row);
    }
    return json(res, 200, { commands: claimed });
  } catch (e) { return json(res, 500, { error: e.message || 'Command polling failed.' }); }
}
