import { registerHooks } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Only the Telegram boundary is mocked. Run the actual handler and queued task.
registerHooks({
  resolve(name, context, next) {
    if (name === 'sdk') return { url: new URL('./sdk.js', import.meta.url).href, shortCircuit: true };
    return next(name, context);
  },
});
const { default: message } = await import('../tgcloud/handlers/message.js');
const { default: transcribe } = await import('../tgcloud/tasks/transcribe.js');
const { api, tasks, calls, requests, reset } = await import('./sdk.js');
const chat = { id: 8 };
const ctx = { update: { update_id: 7 } };
const voice = { chat, message_id: 3, voice: { file_id: 'sample' } };

test('a repeated voice update costs one request and returns all text intact', async () => {
  const text = 'я'.repeat(4095) + '🎤' + ' абзац'.repeat(800);
  reset({ text });
  await Promise.all([message(voice, ctx), message(voice, ctx)]);
  assert.equal(tasks.queue.length, 1);
  await transcribe(tasks.queue[0]);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].get('model'), 'gpt-transcribe');
  assert.equal(requests[0].get('file').name, 'audio.ogg');
  assert.equal(calls[1].message_id, calls[0].message_id);
  const parts = calls.slice(1).map(call => call.text);
  assert.ok(parts.every(s => s.length <= 4096 && s.isWellFormed()));
  assert.equal(parts.join(''), text);
});

test('unsupported video and oversized files do not leave Telegram', async () => {
  reset({});
  await message({ chat, audio: { file_size: 21 * 1024 ** 2 } }, ctx);
  assert.match(calls[0].text, /20 МБ/);
  assert.equal(tasks.queue.length, 0);
  await message({ chat, message_id: 4, video_note: { file_id: 'bad' } }, { update: { update_id: 8 } });
  await transcribe(tasks.queue[0]);
  assert.match(calls.at(-1).text, /Не удалось прочитать/);
  assert.equal(requests.length, 0);
});

test('rate limit and failed download replace the progress text without leaking errors', async () => {
  reset({ status: 429 });
  await message(voice, ctx);
  const job = tasks.queue[0];
  await transcribe(job);
  assert.match(calls.at(-1).text, /Лимит/);
  api.getFileContent = async () => { throw Error('private data'); };
  await transcribe(job);
  assert.match(calls.at(-1).text, /^Не удалось расшифровать запись\. Попробуй позже\.$/);
});

test('only private owner sees unique people and successful duration', async () => {
  const { kv } = await import('./sdk.js');
  const get = kv.get;
  kv.get = async key => key === 'admin_id' ? 8 : 'stub';
  const ask = (id, type) => message({ text: '/admin', from: { id }, chat: { id, type } }, ctx);
  reset({ text: 'Привет' });
  await ask(9, 'private');
  await ask(8, 'group');
  assert.equal(calls.length, 0);
  const from = { id: 9 };
  await message({ chat, from, text: '/start' }, ctx);
  const send = async () => {
    await message({ ...voice, from, voice: { ...voice.voice, duration: 65 } }, { update: { update_id: 12 } });
    await transcribe(tasks.queue[0]);
  };
  await send();
  reset({ status: 429 });
  await send();
  await ask(8, 'private');
  kv.get = get;
  assert.match(calls.at(-1).text, /Всего пользователей — 1.*start — 1.*Сегодня — 1.*1 мин 5 с · 1 шт/s);
});

test('repeat visits keep original timestamps and only successful speech gets seconds', async () => {
  const { db } = await import('./sdk.js');
  const from = { id: 1001 };
  reset({ text: 'Привет' });
  await message({ chat, from, date: 1700000000, text: '/start' }, ctx);
  for (const id of [21, 21, 22]) {
    await message({ ...voice, from, date: 1700086400, voice: { ...voice.voice, duration: 45 } },
      { update: { update_id: id } });
  }
  const [first, second] = tasks.queue;
  await transcribe(second);
  reset({ status: 429 });
  await transcribe(first);
  assert.deepEqual(db.all('SELECT * FROM activity WHERE user_id=1001 ORDER BY sent_at,update_id')
    .map(row => [row.sent_at, row.kind, row.completed, row.seconds]), [
    [1700000000, 'start', 0, 0],
    [1700086400, 'request', 0, 0],
    [1700086400, 'request', 1, 45],
  ]);
});

test('daily report separates returning users and excludes later and previous month usage', async () => {
  const { report } = await import('../tgcloud/lib/report.js');
  const { db } = await import('./sdk.js');
  db.run(`INSERT INTO daily VALUES
    (201,'2026-12-31',1,1,1,99),(201,'2027-01-01',0,2,1,70),
    (202,'2027-01-01',1,0,0,0),(203,'2027-01-02',1,1,1,50)`, {});
  const { body } = await report('2027-01-01');
  assert.match(body, /Активных — 2\nНовых — 1\nВернувшихся — 1/);
  assert.match(body, /С начала месяца по 2027-01-01\nУспешных расшифровок — 1 · 1 мин 10 с/);
});

test('scheduled preview uses the previous UTC date across the year boundary', async () => {
  const { default: dailyReport } = await import('../tgcloud/tasks/dailyReport.js');
  const preview = await dailyReport({ preview: true }, {
    task: { schedule: { time: Date.parse('2027-01-01T09:00:00Z') / 1000 } },
  });
  assert.match(preview.subject, /2026-12-31/);
});

test('a repeated schedule cannot send twice after ambiguous delivery', async () => {
  const { default: dailyReport } = await import('../tgcloud/tasks/dailyReport.js');
  const { kv } = await import('./sdk.js');
  const original = kv.get;
  kv.get = async () => ({ from: 'bot@example.org', to: 'owner@example.org', token: 'test' });
  reset({ status: 503 });
  const ctx = { task: { schedule: { time: Date.parse('2027-01-02T09:00:00Z') / 1000 } } };
  try {
    await assert.rejects(dailyReport({}, ctx));
    assert.equal(await dailyReport({}, ctx), 'duplicate');
    assert.equal(requests.length, 1);
  } finally {
    kv.get = original;
  }
});
