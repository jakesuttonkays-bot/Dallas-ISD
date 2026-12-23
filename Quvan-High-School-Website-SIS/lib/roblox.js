import { createHmac, randomBytes, createHash, timingSafeEqual } from 'node:crypto';

const secret = () => process.env.ROBLOX_OAUTH_STATE_SECRET || '';
const groupId = () => process.env.ROBLOX_GROUP_ID || '815217788';
const cookieOptions = 'Path=/; HttpOnly; Secure; SameSite=Lax';

function signature(value) {
  const key = secret();
  if (!key) throw new Error('Roblox OAuth state secret is not configured.');
  return createHmac('sha256', key).update(value).digest('base64url');
}
export function signedValue(payload) {
  const value = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return value + '.' + signature(value);
}
export function readSignedValue(req, name) {
  const raw = String(req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith(name + '='));
  if (!raw) return null;
  const [value, sig] = raw.slice(name.length + 1).split('.');
  if (!value || !sig || !secret()) return null;
  const expected = signature(value);
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    return payload.exp > Date.now() ? payload : null;
  } catch { return null; }
}
export function setSignedCookie(res, name, payload, maxAge) {
  res.setHeader('Set-Cookie', name + '=' + signedValue(payload) + '; ' + cookieOptions + '; Max-Age=' + maxAge);
}
export function clearSignedCookie(res, name) {
  res.setHeader('Set-Cookie', name + '=; ' + cookieOptions + '; Max-Age=0');
}
export function newVerifier() {
  return randomBytes(48).toString('base64url');
}
export function challengeFor(verifier) {
  return createHash('sha256').update(verifier).digest('base64url');
}
export function getRobloxIdentity(req) {
  const value = readSignedValue(req, 'quvan_roblox_identity');
  return value?.robloxUserId ? String(value.robloxUserId) : null;
}
async function robloxRequest(path, options = {}) {
  const key = process.env.ROBLOX_OPEN_CLOUD_API_KEY;
  if (!key) throw new Error('Roblox group integration is not configured.');
  const response = await fetch('https://apis.roblox.com' + path, {
    ...options,
    headers: { 'x-api-key': key, ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.message || 'Roblox group verification failed.');
    error.status = response.status;
    throw error;
  }
  return data;
}
export async function getGroupMembership(robloxUserId) {
  const filter = "user == 'users/" + String(robloxUserId).replace(/[^0-9]/g, '') + "'";
  const query = new URLSearchParams({ filter, maxPageSize: '1' });
  const data = await robloxRequest('/cloud/v2/groups/' + encodeURIComponent(groupId()) + '/memberships?' + query);
  return (data.groupMemberships || []).find(x => x.user === 'users/' + robloxUserId) || null;
}
export async function assignGradeRole(membership, gradeLevel) {
  const names = { 9: 'Freshmen', 10: 'Sophomore', 11: 'Junior', 12: 'Senior' };
  const expected = names[Number(gradeLevel)];
  if (!expected || !membership?.path) throw new Error('A valid grade and group membership are required.');
  const data = await robloxRequest('/cloud/v2/groups/' + encodeURIComponent(groupId()) + '/roles?maxPageSize=20');
  const roles = data.groupRoles || data.roles || [];
  const role = roles.find(x => String(x.displayName || x.name || '').trim().toLowerCase() === expected.toLowerCase());
  if (!role?.id) throw new Error('The Roblox group role "' + expected + '" was not found.');
  const membershipId = membership.path.split('/').pop();
  return robloxRequest('/cloud/v2/groups/' + encodeURIComponent(groupId()) + '/memberships/' + encodeURIComponent(membershipId) + ':assignRole', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role: 'groups/' + groupId() + '/roles/' + role.id })
  });
}
