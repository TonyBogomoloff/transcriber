import { kv } from 'sdk';
import { report } from '../lib/report.js';
import { sendReport } from '../lib/mail.js';

export default async function (input, ctx) {
  const at = ctx?.task?.schedule?.time ?? Math.floor(Date.now() / 1000);
  const day = new Date((at - 86400) * 1000).toISOString().slice(0, 10);
  if (day < '2026-12-24') return 'before tracking';
  const email = await report(day);
  if (input?.preview) return email;
  const config = await kv.get('mail_config');
  if (!config?.token || !config.from || !config.to) throw Error('Missing mail configuration');
  const key = 'report:' + day;
  const ttl = 30 * 86400;
  if (!await kv.add(key, 'sending', { ttl })) return 'duplicate';
  const receipt = await sendReport(config, email, day);
  await kv.set(key, { accepted: true, receipt }, { ttl });
  return 'accepted';
}
