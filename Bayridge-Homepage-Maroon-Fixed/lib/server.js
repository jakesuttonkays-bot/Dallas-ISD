const base = () => (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const service = () => process.env.SUPABASE_SECRET_KEY || '';
const anon = () => process.env.SUPABASE_ANON_KEY || '';

// Supabase's newer sb_secret_* API keys are not JWTs. Send them only as
// `apikey`; using one as a Bearer token causes Supabase to reject requests
// with Invalid JWT. Legacy service_role keys are JWTs and still need Bearer.
export function serviceHeaders(extra = {}) {
  const key = service();
  const headers = { apikey: key, ...extra };
  if (key && !key.startsWith('sb_secret_')) headers.Authorization = `Bearer ${key}`;
  return headers;
}
export function json(res, status, body) { res.setHeader('Content-Type','application/json'); res.setHeader('Cache-Control','no-store'); return res.status(status).json(body); }
export function method(req, res, allowed) { if (!allowed.includes(req.method)) { res.setHeader('Allow', allowed.join(', ')); json(res,405,{error:'Method not allowed'}); return false; } return true; }
export async function db(table, {method='GET', query='', body, prefer='return=representation'}={}) {
  const headers = serviceHeaders({ 'Content-Type':'application/json' });
  if (method !== 'GET') headers.Prefer = prefer;
  const r = await fetch(`${base()}/rest/v1/${table}${query ? `?${query}` : ''}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text(); let data = null; try { data = t ? JSON.parse(t) : null; } catch { data = t; }
  if (!r.ok) {
    const error = new Error(data?.message || data?.hint || `Database request failed (${r.status})`);
    error.status = r.status;
    error.code = data?.code || null;
    throw error;
  }
  return data;
}
export async function currentUser(req) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i,'');
  if (!token || !base() || !anon() || !service()) return null;
  const r = await fetch(`${base()}/auth/v1/user`, { headers:{ apikey:anon(), Authorization:`Bearer ${token}` } });
  if (!r.ok) return null;
  const user = await r.json();
  const rows = await db('profiles',{query:`select=id,school_email,account_type,role,account_status,display_name&id=eq.${encodeURIComponent(user.id)}&limit=1`});
  if (!rows?.length) return null;
  let profile = rows[0];
  if (profile.account_status === 'pending' && user.email_confirmed_at && profile.account_type === 'staff') {
    await db('profiles', { method: 'PATCH', query: `id=eq.${encodeURIComponent(user.id)}`, body: { account_status: 'active' }, prefer: 'return=minimal' });
    profile = { ...profile, account_status: 'active' };
  }
  if (profile.account_status !== 'active') return null;
  // The permanent Owner is authorized by the protected profile role and
  // does not need a separate account_permissions lookup to sign in.
  const permissions = profile.role === 'owner'
    ? []
    : await db('account_permissions',{query:`select=permission&profile_id=eq.${encodeURIComponent(user.id)}`});
  return { user, profile, permissions:(permissions||[]).map(x=>x.permission) };
}
export async function requireUser(req,res,permission) {
  try {
    const ctx = await currentUser(req);
    if (!ctx) { json(res,401,{error:'Sign in with an active Bayridge account.'}); return null; }
    if (ctx.profile.role !== 'owner' && permission && !ctx.permissions.includes(permission)) { json(res,403,{error:'You do not have permission to perform this action.'}); return null; }
    return ctx;
  } catch(e) { json(res,500,{error:'Could not verify account permissions.'}); return null; }
}
export function isOwner(ctx) { return ctx?.profile?.role === 'owner' && ctx.profile.school_email?.toLowerCase() === 'jake.monroe@bayridgehigh.com'; }
export function clean(v,max=5000) { return String(v ?? '').trim().slice(0,max); }
