// Initial setup only. Read mail credentials from a private pipe, never CLI arguments.
import { text } from 'node:stream/consumers';
import { resolveToken } from '../node_modules/@tgcloud/cli/src/core/credentials.js';
import { runFunction } from '../node_modules/@tgcloud/cli/src/api/endpoints.js';

if (process.stdin.isTTY || process.env.TGCLOUD_DEBUG || process.env.TG_CLOUD_API_URL || process.env.TGCLOUD_BETA)
  throw Error('Use a private pipe and production Telegram without debug logging');
const token = await resolveToken();
if (!token.startsWith('app6091705729:')) throw Error('Wrong project');
try {
  const config = JSON.parse(await text(process.stdin));
  if (![config.from, config.to].every(s => /^[^\s@]+@[^\s@]+$/.test(s)) || !config.token) throw Error();
  const name = 'tasks/setupMail';
  const src = `import {api,kv} from 'sdk';
    export default async function(config) {
      if ((await api.getMe()).id !== 6091705729) return false;
      await kv.add('mail_config',config);
      const saved = await kv.get('mail_config',{consistent:true});
      return Object.keys(config).every(k=>saved[k]===config[k]);
    }`;
  if ((await runFunction(token,name,{[name]:src},config)).result !== true) throw Error();
  console.log('Mail configuration verified');
} catch {
  console.error('Mail configuration not confirmed');
  process.exitCode = 1;
}
