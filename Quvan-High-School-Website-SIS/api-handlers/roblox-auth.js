import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { db, json, currentUser, serviceHeaders } from '../lib/server.js';

const COOKIE = 'qv_roblox_oauth';
const base = () => (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const site = '/sis.html';

function redirect(res, destination) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.statusCode = 302;
  res.setHeader('Location', destination);
  return res.end();
}
function cookieValue(req) {
  const raw = String(req.headers.cookie || '');
  const item = raw.split(';').map(x => x.trim()).find(x => x.startsWith(COOKIE + '='));
  return item ? decodeURIComponent(item.slice(COOKIE.length + 1)) : '';
}
function sign(value) {
  return createHmac('sha256', process.env.ROBLOX_OAUTH_STATE_SECRET).update(value).digest('base64url');
}
function setCookie(res, value) {
  res.setHeader('Set-Cookie', `${COOKIE}=${encodeURIComponent(value)}; Path=/api/roblox-auth; HttpOnly; Secure; SameSite=Lax; Max-Age=600`);
}
function clearCookie(res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/api/roblox-auth; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
}
function readSession(req) {
  const raw = cookieValue(req);
  const split = raw.lastIndexOf('.');
  if (split < 1 || !process.env.ROBLOX_OAUTH_STATE_SECRET) return null;
  const payload = raw.slice(0, split);
  const signature = raw.slice(split + 1);
  const expected = sign(payload);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data.state || !data.verifier || data.expiresAt < Date.now()) return null;
    return data;
  } catch { return null; }
}
function configurationReady() {
  return !!(process.env.ROBLOX_CLIENT_ID && process.env.ROBLOX_CLIENT_SECRET &&
    process.env.ROBLOX_REDIRECT_URI && process.env.ROBLOX_OAUTH_STATE_SECRET &&
    base() && process.env.SUPABASE_SECRET_KEY);
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed.' });
  const url = new URL(req.url || '/', 'https://quvan-high-school-sis.vercel.app');
  if (!configurationReady()) return json(res, 503, { error: 'Roblox sign-in setup is not finished yet.' });

  if (url.pathname.endsWith('/start')) {
    const intent = url.searchParams.get('intent') === 'link' ? 'link' : 'login';
    let userId = null;
    if (intent === 'link') {
      const ctx = await currentUser(req);
      if (!ctx) return json(res, 401, { error: 'Sign in to your Quvan SIS account before linking Roblox.' });
      userId = ctx.user.id;
    }
    const verifier = randomBytes(32).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const state = randomBytes(32).toString('base64url');
    const payload = Buffer.from(JSON.stringify({
      state, verifier, intent, userId, expiresAt: Date.now() + 10 * 60 * 1000
    })).toString('base64url');
    setCookie(res, `${payload}.${sign(payload)}`);
    const auth = new URL('https://apis.roblox.com/oauth/v1/authorize');
    auth.searchParams.set('client_id', process.env.ROBLOX_CLIENT_ID);
    auth.searchParams.set('redirect_uri', process.env.ROBLOX_REDIRECT_URI);
    auth.searchParams.set('scope', 'openid profile');
    auth.searchParams.set('response_type', 'code');
    auth.searchParams.set('code_challenge', challenge);
    auth.searchParams.set('code_challenge_method', 'S256');
    auth.searchParams.set('state', state);
    return json(res, 200, { authorizationUrl: auth.toString() });
  }

  if (!url.pathname.endsWith('/callback')) return json(res, 404, { error: 'Route not found.' });
  const session = readSession(req);
  clearCookie(res);
  const returnedState = url.searchParams.get('state') || '';
  const code = url.searchParams.get('code') || '';
  if (!session || !returnedState || returnedState !== session.state || !code || code.length > 4096) {
    return redirect(res, `${site}?roblox_error=verification`);
  }
  if (url.searchParams.has('error')) return redirect(res, `${site}?roblox_error=cancelled`);

  try {
    const form = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      client_id: process.env.ROBLOX_CLIENT_ID,
      client_secret: process.env.ROBLOX_CLIENT_SECRET,
      redirect_uri: process.env.ROBLOX_REDIRECT_URI,
      code_verifier: session.verifier
    });
    const tokenResponse = await fetch('https://apis.roblox.com/oauth/v1/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form
    });
    const tokens = await tokenResponse.json().catch(() => ({}));
    if (!tokenResponse.ok || !tokens.access_token) {
      console.error('[Quvan Roblox auth] token exchange failed', { status: tokenResponse.status });
      return redirect(res, `${site}?roblox_error=verification`);
    }
    const identityResponse = await fetch('https://apis.roblox.com/oauth/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokens.access_token}` }
    });
    const identity = await identityResponse.json().catch(() => ({}));
    if (!identityResponse.ok || !identity.sub || !/^\d{1,30}$/.test(String(identity.sub))) {
      return redirect(res, `${site}?roblox_error=verification`);
    }
    const robloxId = String(identity.sub);

    if (session.intent === 'link') {
      const ownerRows = await db('profiles', {
        query: `select=id,account_status& id=eq.${encodeURIComponent(session.userId)}&limit=1`.replace('& ', '&')
      });
      if (!ownerRows?.[0] || ownerRows[0].account_status !== 'active') {
        return redirect(res, `${site}?roblox_error=verification`);
      }
      const existing = await db('profiles', {
        query: `select=id&roblox_user_id=eq.${encodeURIComponent(robloxId)}&limit=1`
      });
      if (existing?.[0] && existing[0].id !== session.userId) {
        return redirect(res, `${site}?roblox_error=already_linked`);
      }
      await db('profiles', {
        method: 'PATCH',
        query: `id=eq.${encodeURIComponent(session.userId)}`,
        body: {
          roblox_user_id: robloxId,
          roblox_username: String(identity.preferred_username || identity.nickname || identity.name || '').slice(0, 80),
          updated_at: new Date().toISOString()
        }
      });
      await db('audit_logs', {
        method: 'POST',
        body: { actor_id: session.userId, action: 'roblox_account_linked', details: { roblox_user_id: robloxId } }
      });
      return redirect(res, `${site}?roblox_linked=1`);
    }

    const matches = await db('profiles', {
      query: `select=id,auth_email,account_status&roblox_user_id=eq.${encodeURIComponent(robloxId)}&limit=2`
    });
    const profile = matches?.length === 1 ? matches[0] : null;
    if (!profile || profile.account_status !== 'active' || !profile.auth_email) {
      return redirect(res, `${site}?roblox_error=not_linked`);
    }
    const generatedResponse = await fetch(`${base()}/auth/v1/admin/generate_link`, {
      method: 'POST',
      headers: serviceHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ type: 'magiclink', email: profile.auth_email })
    });
    const generated = await generatedResponse.json().catch(() => ({}));
    const tokenHash = generated.properties?.hashed_token || generated.hashed_token;
    if (!generatedResponse.ok || !tokenHash) {
      console.error('[Quvan Roblox auth] SIS session creation failed', { status: generatedResponse.status });
      return redirect(res, `${site}?roblox_error=verification`);
    }
    return redirect(res, `${site}#token_hash=${encodeURIComponent(tokenHash)}&type=magiclink`);
  } catch (error) {
    console.error('[Quvan Roblox auth] callback failed', { status: error?.status || null, code: error?.code || null });
    return redirect(res, `${site}?roblox_error=verification`);
  }
}
