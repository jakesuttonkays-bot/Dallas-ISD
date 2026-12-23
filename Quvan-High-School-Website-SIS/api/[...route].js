// Single Vercel serverless entry point for the Quvan High School API.
// Consolidating the routes keeps deployments within the Hobby function limit.
import accounts from '../api-handlers/accounts.js';
import accountApproval from '../api-handlers/account-approval.js';
import audit from '../api-handlers/audit.js';
import cms from '../api-handlers/cms.js';
import employment from '../api-handlers/employment.js';
import health from '../api-handlers/health.js';
import mail from '../api-handlers/mail.js';
import me from '../api-handlers/me.js';
import publicConfig from '../api-handlers/public-config.js';
import studentRegistration from '../api-handlers/student-registration.js';
import robloxLink from '../api-handlers/roblox-link.js';
import registrationStatus from '../api-handlers/registration-status.js';
import sis from '../api-handlers/sis.js';
import schoolLogin from '../api-handlers/school-login.js';
import { db } from '../lib/server.js';
import siteControl from '../api-handlers/site-control.js';

const routes = {
  '/api/accounts': accounts,
  '/api/account-approval': accountApproval,
  '/api/audit': audit,
  '/api/cms': cms,
  '/api/employment': employment,
  '/api/health': health,
  '/api/mail': mail,
  '/api/me': me,
  '/api/public-config': publicConfig,
  '/api/student-registration': studentRegistration,
  '/api/roblox-link': robloxLink,
  '/api/registration-status': registrationStatus,
  '/api/school-login': schoolLogin,
  '/api/site-control': siteControl,
  '/api/sis': sis,
};

export default async function handler(req, res) {
  const pathname = new URL(req.url || '/', 'https://ashtonhigh.com').pathname.replace(/\/$/, '') || '/';
  const target = routes[pathname];
  if (!target) return res.status(404).json({ error: 'API route not found.' });
  if (['/api/sis','/api/mail','/api/student-registration'].includes(pathname) || (pathname === '/api/cms' && req.method === 'GET' && req.query?.type !== 'manage') || (pathname === '/api/employment' && req.method === 'POST')) {
    try {
      const rows = await db('site_control', { query: 'select=scope&id=eq.true&limit=1' });
      const scope = rows?.[0]?.scope || 'open';
      const sisClosed = scope === 'sis' || scope === 'both';
      const websiteClosed = scope === 'website' || scope === 'both';
      if ((sisClosed && ['/api/sis','/api/mail','/api/student-registration'].includes(pathname)) || (websiteClosed && ((pathname === '/api/cms' && req.query?.type !== 'manage') || pathname === '/api/employment'))) {
        return res.status(503).json({ error: 'This Quvan High School service is temporarily unavailable.' });
      }
    } catch (error) {
      console.error('[Quvan availability check]', error?.message || 'Unknown error');
    }
  }
  return target(req, res);
}
