import { createHash, timingSafeEqual } from 'node:crypto';
import { db, json, method, clean } from '../lib/server.js';

const tables = {
  enrollments: 'sis_enrollments',
  assignments: 'sis_assignments',
  grades: 'sis_grades',
  attendance: 'sis_attendance',
};
const maxRows = 500;
const MAX_BIGINT = 9223372036854775807n;
function authorized(req) {
  const expected = process.env.ASHTON_ROBLOX_BRIDGE_TOKEN || '';
  const supplied = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!expected || !supplied) return false;
  const a = createHash('sha256').update(expected).digest();
  const b = createHash('sha256').update(supplied).digest();
  return timingSafeEqual(a, b);
}
function validRow(row) {
  if (!row || typeof row !== 'object' || !/^\d+$/.test(String(row.roblox_user_id || '')) || !clean(row.source_record_id, 160)) return false;
  try { const id = BigInt(String(row.roblox_user_id)); return id > 0n && id <= MAX_BIGINT; } catch { return false; }
}
export default async function handler(req, res) {
  if (!method(req, res, ['POST'])) return;
  if (!authorized(req)) return json(res, 401, { error: 'Unauthorized Roblox bridge request.' });
  try {
    const payload = req.body || {};
    const counts = { enrollments: 0, assignments: 0, grades: 0, attendance: 0, skipped: 0 };
    const normalized = {};
    const userIds = new Set();
    for (const key of Object.keys(tables)) {
      const rows = payload[key] ?? [];
      if (!Array.isArray(rows) || rows.length > maxRows) return json(res, 400, { error: `${key} must be an array of no more than ${maxRows} records.` });
      normalized[key] = rows.filter(validRow);
      counts.skipped += rows.length - normalized[key].length;
      for (const row of normalized[key]) userIds.add(String(row.roblox_user_id));
    }
    if (userIds.size) {
      const idList = [...userIds].map(encodeURIComponent).join(',');
      const links = await db('roblox_links', { query: `select=profile_id,roblox_user_id&roblox_user_id=in.(${idList})` });
      const linkedProfileIds = [...new Set((links || []).map(link => link.profile_id).filter(Boolean))];
      const profileById = new Map();
      if (linkedProfileIds.length) {
        const profileList = linkedProfileIds.map(encodeURIComponent).join(',');
        const profiles = await db('profiles', { query: `select=id,account_type,account_status&id=in.(${profileList})` });
        for (const profile of profiles || []) {
          if (profile.account_type === 'student' && profile.account_status === 'active') profileById.set(profile.id, true);
        }
      }
      const profileByRobloxId = new Map((links || []).filter(link => profileById.has(link.profile_id)).map(link => [String(link.roblox_user_id), link.profile_id]));
      for (const [key, table] of Object.entries(tables)) {
        const upserts = [];
        for (const raw of normalized[key]) {
          const robloxId = String(raw.roblox_user_id);
          const profileId = profileByRobloxId.get(robloxId);
          if (!profileId) { counts.skipped++; continue; }
          const common = { student_profile_id: profileId, roblox_user_id: robloxId, source_record_id: `${robloxId}:${clean(raw.source_record_id, 140)}`, updated_at: new Date().toISOString() };
          let row;
          if (key === 'enrollments') row = { ...common, course_name: clean(raw.course_name, 100), teacher_name: clean(raw.teacher_name, 120), period: clean(raw.period, 30), room: clean(raw.room, 40), term: clean(raw.term, 80) };
          if (key === 'assignments') row = { ...common, course_name: clean(raw.course_name, 100), title: clean(raw.title, 180), description: clean(raw.description, 5000), due_at: raw.due_at || null, status: clean(raw.status || 'assigned', 40) };
          if (key === 'grades') row = { ...common, course_name: clean(raw.course_name, 100), assignment_title: clean(raw.assignment_title, 180), score: raw.score == null || raw.score === '' ? null : Number(raw.score), possible: raw.possible == null || raw.possible === '' ? null : Number(raw.possible), letter_grade: clean(raw.letter_grade, 12) };
          if (key === 'attendance') row = { ...common, school_date: clean(raw.school_date, 10), status: clean(raw.status, 40), course_name: clean(raw.course_name, 100), notes: clean(raw.notes, 1000) };
          if (!row.course_name || (key === 'assignments' && !row.title) || (key === 'attendance' && !/^\d{4}-\d{2}-\d{2}$/.test(row.school_date)) || (key === 'grades' && ((row.score !== null && !Number.isFinite(row.score)) || (row.possible !== null && !Number.isFinite(row.possible))))) { counts.skipped++; continue; }
          upserts.push(row);
        }
        if (upserts.length) {
          await db(table, { method: 'POST', query: 'on_conflict=source_record_id', body: upserts, prefer: 'resolution=merge-duplicates,return=minimal' });
          counts[key] = upserts.length;
        }
      }
    }
    await db('roblox_sync_runs', { method: 'POST', body: { counts, source: clean(payload.source || 'SouthwoodHillsSIS2', 80) }, prefer: 'return=minimal' });
    return json(res, 200, { ok: true, counts, received_at: new Date().toISOString(), note: 'One-way Roblox-to-website mirror only. Roblox DataStores remain authoritative.' });
  } catch (error) {
    return json(res, 500, { error: error.message || 'Roblox sync failed.' });
  }
}
