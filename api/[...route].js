// Single Vercel serverless entry point for the Ashton API.
// Consolidating the routes keeps deployments within the Hobby function limit.
import accounts from '../api-handlers/accounts.js';
import audit from '../api-handlers/audit.js';
import cms from '../api-handlers/cms.js';
import employment from '../api-handlers/employment.js';
import health from '../api-handlers/health.js';
import mail from '../api-handlers/mail.js';
import me from '../api-handlers/me.js';
import publicConfig from '../api-handlers/public-config.js';
import robloxCommands from '../api-handlers/roblox-commands.js';
import robloxCommandPoll from '../api-handlers/roblox-command-poll.js';
import robloxCommandResult from '../api-handlers/roblox-command-result.js';
import robloxSync from '../api-handlers/roblox-sync.js';
import sis from '../api-handlers/sis.js';

const routes = {
  '/api/accounts': accounts,
  '/api/audit': audit,
  '/api/cms': cms,
  '/api/employment': employment,
  '/api/health': health,
  '/api/mail': mail,
  '/api/me': me,
  '/api/public-config': publicConfig,
  '/api/roblox-commands': robloxCommands,
  '/api/roblox-command-poll': robloxCommandPoll,
  '/api/roblox-command-result': robloxCommandResult,
  '/api/roblox-sync': robloxSync,
  '/api/sis': sis,
};

export default async function handler(req, res) {
  const pathname = new URL(req.url || '/', 'https://ashtonhigh.com').pathname.replace(/\/$/, '') || '/';
  const target = routes[pathname];
  if (!target) return res.status(404).json({ error: 'API route not found.' });
  return target(req, res);
}
