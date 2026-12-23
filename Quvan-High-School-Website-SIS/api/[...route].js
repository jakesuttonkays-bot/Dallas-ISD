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
import registrationStatus from '../api-handlers/registration-status.js';
import sis from '../api-handlers/sis.js';
import schoolLogin from '../api-handlers/school-login.js';
import robloxAuth from '../api-handlers/roblox-auth.js';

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
  '/api/registration-status': registrationStatus,
  '/api/school-login': schoolLogin,
  '/api/roblox-auth/start': robloxAuth,
  '/api/roblox-auth/callback': robloxAuth,
  '/api/sis': sis,
};

export default async function handler(req, res) {
  const pathname = new URL(req.url || '/', 'https://ashtonhigh.com').pathname.replace(/\/$/, '') || '/';
  const target = routes[pathname];
  if (!target) return res.status(404).json({ error: 'API route not found.' });
  return target(req, res);
}
