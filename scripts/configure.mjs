// Initial provisioning only. Use the same /run method as tgcloud run, but
// never pass a secret on the command line (the CLI echoes its arguments).
import { text } from 'node:stream/consumers';
import { resolveToken } from '../node_modules/@tgcloud/cli/src/core/credentials.js';
import { runFunction } from '../node_modules/@tgcloud/cli/src/api/endpoints.js';

if (process.env.TGCLOUD_DEBUG || process.env.TG_CLOUD_API_URL || process.env.TGCLOUD_BETA) {
  throw new Error('Use production tgcloud without debug logging or URL overrides.');
}
const token = await resolveToken();
if (!token.startsWith('app6091705729:')) throw new Error('Wrong Telegram project.');
const name = 'tasks/configure';
const source = `
import { api, kv } from 'sdk';
export default async function ({ key }) {
  const me = await api.getMe();
  if (me.id !== 6091705729 || me.username.toLowerCase() !== 'voice_transcript_bot') return false;
  await kv.add('openai_voice_bonus_key', key);
  return await kv.get('openai_voice_bonus_key', { consistent: true }) === key;
}`;
if (process.stdin.isTTY) throw new Error('Pipe the existing key from its private configuration.');
const key = (await text(process.stdin)).trim();
if (!/^sk-[\w-]{20,}$/.test(key)) throw new Error('Missing or malformed key.');
try {
  const { result } = await runFunction(token, name, { [name]: source }, { key });
  if (result !== true) throw new Error();
  console.log('Whisper KV verified.');
} catch {
  console.error('Configuration not confirmed. Check bot identity, existing key and connectivity.');
  process.exitCode = 1;
}
