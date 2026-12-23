import { randomBytes } from 'node:crypto';
import { json } from '../lib/server.js';
import { signedValue, readSignedValue, setSignedCookie, challengeFor, newVerifier } from '../lib/roblox.js';

const cookieBase = 'Path=/; HttpOnly; Secure; SameSite=Lax';
function redirect(res, url, cookies = []) {
  if (cookies.length) res.setHeader('Set-Cookie', cookies);
  res.statusCode = 302;
  res.setHeader('Location', url);
  return res.end();
}
export default async function handler(req, res) {
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed.' });
  const url = new URL(req.url || '/', 'https://quvan-high-school-sis.vercel.app');
  const clientId = process.env.ROBLOX_OAUTH_CLIENT_ID;
  const clientSecret = process.env.ROBLOX_OAUTH_CLIENT_SECRET;
  const redirectUri = process.env.ROBLOX_OAUTH_REDIRECT_URI || 'https://quvan-high-school-sis.vercel.app/api/roblox-link';
  if (!clientId || !clientSecret || !process.env.ROBLOX_OAUTH_STATE_SECRET) {
    return json(res, 503, { error: 'Roblox account linking is not configured yet.' });
  }
  if (url.searchParams.get('mode') === 'start') {
    try {
      const verifier = newVerifier();
      const state = randomBytes(32).toString('base64url');
      const payload = { state, verifier, exp: Date.now() + 10 * 60 * 1000 };
      const auth = new URL('https://apis.roblox.com/oauth/v1/authorize');
      auth.search = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        scope: 'openid profile',
        response_type: 'code',
        state,
        code_challenge: challengeFor(verifier),
        code_challenge_method: 'S256'
      }).toString();
      setSignedCookie(res, 'quvan_roblox_oauth', payload, 600);
      res.statusCode = 302;
      res.setHeader('Location', auth.toString());
      return res.end();
    } catch (error) {
      return json(res, 503, { error: error.message || 'Could not start Roblox linking.' });
    }
  }
  const saved = readSignedValue(req, 'quvan_roblox_oauth');
  const state = url.searchParams.get('state');
  const code = url.searchParams.get('code');
  if (!saved || !state || state !== saved.state || !code) {
    return redirect(res, '/sis.html?roblox=error&register=1', ['quvan_roblox_oauth=; ' + cookieBase + '; Max-Age=0']);
  }
  try {
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      code_verifier: saved.verifier
    });
    const tokenResponse = await fetch('https://apis.roblox.com/oauth/v1/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body
    });
    const token = await tokenResponse.json().catch(() => ({}));
    if (!tokenResponse.ok || !token.access_token) throw new Error('Roblox authorization could not be completed.');
    const userResponse = await fetch('https://apis.roblox.com/oauth/v1/userinfo', {
      headers: { Authorization: 'Bearer ' + token.access_token }
    });
    const user = await userResponse.json().catch(() => ({}));
    if (!userResponse.ok || !/^\\d+$/.test(String(user.sub || ''))) throw new Error('Roblox did not return a verified account ID.');
    const identityCookie = 'quvan_roblox_identity=' + signedValue({ robloxUserId: String(user.sub), exp: Date.now() + 10 * 60 * 1000 }) + '; ' + cookieBase + '; Max-Age=600';
    return redirect(res, '/sis.html?roblox=linked&register=1', [
      'quvan_roblox_oauth=; ' + cookieBase + '; Max-Age=0',
      identityCookie
    ]);
  } catch (error) {
    console.error('[Quvan Roblox OAuth]', error.message || 'OAuth callback failed');
    return redirect(res, '/sis.html?roblox=error&register=1', [
      'quvan_roblox_oauth=; ' + cookieBase + '; Max-Age=0'
    ]);
  }
}
