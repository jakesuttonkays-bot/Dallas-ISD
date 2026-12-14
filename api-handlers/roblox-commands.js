import { db, json, method, requireUser, clean } from '../lib/server.js';

const actions = {
  GradebookCreateAssignment: 'sis_gradebook_write', GradebookPostScores: 'sis_gradebook_write',
  GradebookAddCourse: 'sis_gradebook_write', GradebookAddAssignment: 'sis_gradebook_write',
  AttendanceSubmitSheet: 'sis_attendance_write',
  AccountingAssignCharge: 'sis_accounting_manage', AccountingRecordPayment: 'sis_accounting_manage',
  AccountingWaiveFee: 'sis_accounting_manage',
  UpdateSupportPlan: 'sis_support_manage', CounselorMeetingSubmit: 'sis_counselor_manage', CounselorMeetingUpdate: 'sis_counselor_manage',
  DecideGradeRequest: 'sis_grade_requests_manage', DeleteGradeRequest: 'sis_grade_requests_manage',
  SetGradeRequestsEnabled: 'sis_grade_requests_manage',
  SendMail: 'sis_mail_manage', MarkMailRead: 'sis_mail_manage', DeleteMail: 'sis_mail_manage',
  UpdateProfileSettings: 'sis_profile_update', UpdateSISSettings: 'sis_settings_manage',
  DisciplineAssignISS: 'sis_discipline_manage', DisciplineRemoveISS: 'sis_discipline_manage',
  DisciplineExtendISS: 'sis_discipline_manage', DisciplineDismissISSAlert: 'sis_discipline_manage',
  DisciplineAssignHallPass: 'sis_discipline_manage', DisciplineRevokeHallPass: 'sis_discipline_manage',
  DisciplineAssignDetention: 'sis_discipline_manage', DisciplineRevokeDetention: 'sis_discipline_manage',
  DisciplineAssignDressCode: 'sis_discipline_manage', DisciplineRemoveDressCode: 'sis_discipline_manage',
  DisciplineSubmitAttendance: 'sis_discipline_manage', DisciplineAssignReferral: 'sis_discipline_manage',
  DisciplineResolveReferral: 'sis_discipline_manage', DisciplineDeleteReferral: 'sis_discipline_manage',
  DisciplineAssignSuspension: 'sis_discipline_manage', DisciplineRemoveSuspension: 'sis_discipline_manage',
  DisciplineAssignExpulsion: 'sis_discipline_manage', DisciplineRemoveExpulsion: 'sis_discipline_manage',
};
function sanitize(value, depth = 0) {
  if (depth > 5) throw new Error('SIS action data is nested too deeply.');
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') { if (!Number.isFinite(value)) throw new Error('SIS action data contains an invalid number.'); return value; }
  if (typeof value === 'string') return clean(value, 2000);
  if (Array.isArray(value)) { if (value.length > 150) throw new Error('SIS action list is too large.'); return value.map(v => sanitize(v, depth + 1)); }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value); if (entries.length > 50) throw new Error('SIS action data has too many fields.');
    return Object.fromEntries(entries.map(([k, v]) => [clean(k, 80), sanitize(v, depth + 1)]));
  }
  throw new Error('SIS action data contains an unsupported value.');
}
const safePayload = (action, input) => {
  const p = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  if (action === 'GradebookPostScores') return {
    gradeLevel: Number(p.gradeLevel), assignmentId: clean(p.assignmentId, 100),
    scores: Array.isArray(p.scores) ? Object.fromEntries(p.scores.slice(0, 100).map(s => [String(s.userId || ''), Number(s.score)]).filter(([id, score]) => /^\d{1,19}$/.test(id) && Number.isFinite(score))) : {},
  };
  if (action === 'AttendanceSubmitSheet') return {
    confirmFullRoster: p.confirmFullRoster === true, gradeLevel: Number(p.gradeLevel),
    attendance: Array.isArray(p.attendance) ? Object.fromEntries(p.attendance.slice(0, 500).map(a => [String(a.userId || ''), clean(a.status, 30)]).filter(([id, status]) => /^\d{1,19}$/.test(id) && ['Present','Absent','Tardy','Excused','Early Dismissal'].includes(status))) : {},
  };
  return sanitize(p);
};
export default async function handler(req, res) {
  try {
    if (req.method === 'POST') {
      const ctx = await requireUser(req, res); if (!ctx) return;
      const action = clean(req.body?.action, 50);
      const permission = actions[action] || null;
      if (!permission) return json(res, 400, { error: 'This SIS action is not available through the website bridge.' });
      if (!['staff','school_admin','owner'].includes(ctx.profile.role)) return json(res, 403, { error: 'This action is limited to staff and school administrators.' });
      if (ctx.profile.role !== 'owner' && !ctx.permissions.includes(permission)) return json(res, 403, { error: 'Your account does not have permission for this SIS action.' });
      const links = await db('roblox_links', { query: `select=roblox_user_id&profile_id=eq.${encodeURIComponent(ctx.user.id)}&limit=1` });
      const robloxId = String(links?.[0]?.roblox_user_id || '');
      if (!/^\d{1,19}$/.test(robloxId) || BigInt(robloxId) <= 0n) return json(res, 409, { error: 'Link and verify your Roblox staff account before submitting SIS changes.' });
      const payload = safePayload(action, req.body?.payload);
      if (!Number.isInteger(payload.gradeLevel) || payload.gradeLevel < 1 || payload.gradeLevel > 12) return json(res, 400, { error: 'Choose a valid grade level.' });
      if (action === 'GradebookCreateAssignment' && (!payload.courseName || !payload.title || !Number.isFinite(payload.maxScore) || payload.maxScore < 1 || payload.maxScore > 10000)) return json(res, 400, { error: 'Complete the course, assignment title, and valid maximum score.' });
      if (action === 'GradebookPostScores' && (!payload.assignmentId || !Object.keys(payload.scores).length || Object.values(payload.scores).some(score => !Number.isFinite(score) || score < 0 || score > 10000))) return json(res, 400, { error: 'Provide a selected assignment and valid student scores.' });
      if (action === 'AttendanceSubmitSheet' && (!payload.confirmFullRoster || !Object.keys(payload.attendance).length || Object.values(payload.attendance).some(status => !['Present','Absent','Tardy','Excused','Early Dismissal'].includes(status)))) return json(res, 400, { error: 'Confirm a complete grade roster and provide valid attendance statuses.' });
      const rows = await db('roblox_sis_commands', { method: 'POST', body: { requested_by: ctx.user.id, roblox_user_id: robloxId, action, payload }, prefer: 'return=representation' });
      await db('audit_logs', { method: 'POST', body: { actor_id: ctx.user.id, action: 'roblox_sis_command_queued', details: { command_id: rows?.[0]?.id, action } }, prefer: 'return=minimal' });
      return json(res, 202, { ok: true, command: rows?.[0] || null, message: 'Submitted to the Roblox SIS server. The change is not complete until the game confirms it.' });
    }
    if (req.method === 'GET') {
      const ctx = await requireUser(req, res); if (!ctx) return;
      if (ctx.profile.account_type === 'student') return json(res, 403, { error: 'Students cannot view staff SIS command history.' });
      const rows = await db('roblox_sis_commands', { query: `select=id,action,status,result,error,created_at,completed_at&requested_by=eq.${encodeURIComponent(ctx.user.id)}&order=created_at.desc&limit=30` });
      return json(res, 200, { commands: rows || [] });
    }
    return method(req, res, ['GET', 'POST']);
  } catch (e) { return json(res, 500, { error: e.message || 'SIS command request failed.' }); }
}
