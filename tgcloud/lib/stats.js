import { api, db, kv } from 'sdk';

export async function record(user, day, event, duration = 0, visit) {
  if (!Number.isSafeInteger(user) || !day) return;
  const seconds = Number.isSafeInteger(duration) && duration > 0 ? duration : 0;
  if (Number.isSafeInteger(visit?.at) && Number.isSafeInteger(visit.update)) {
    try {
      // A completion belongs to the original message even across UTC midnight.
      await db.run(`INSERT INTO activity(user_id, sent_at, update_id, kind, completed, seconds)
        VALUES (:user, :at, :update, :kind, :done, :seconds)
        ON CONFLICT(user_id, sent_at, update_id) DO UPDATE SET
          completed = excluded.completed, seconds = excluded.seconds
        WHERE excluded.completed = 1 AND activity.completed = 0`, {
        ':user': user, ':at': visit.at, ':update': visit.update,
        ':kind': event === 'start' ? 'start' : 'request',
        ':done': Number(event === 'done'), ':seconds': seconds,
      });
    } catch {
      console.warn('Activity write failed');
    }
  }
  try {
    await db.run(`INSERT INTO daily(user_id, day, started, requests, completed, seconds)
      VALUES (:user, :day, :started, :requests, :completed, :seconds)
      ON CONFLICT(day, user_id) DO UPDATE SET
        started = max(started, excluded.started), requests = requests + excluded.requests,
        completed = completed + excluded.completed, seconds = seconds + excluded.seconds`, {
      ':user': user, ':day': day, ':started': Number(event === 'start'),
      ':requests': Number(event === 'request'), ':completed': Number(event === 'done'),
      ':seconds': seconds,
    });
  } catch {
    // Statistics failures must never interrupt a transcription.
    console.warn('Statistics write failed');
  }
}

function minutes(seconds) {
  return Math.floor(seconds / 60) + ' мин ' + (seconds % 60) + ' с';
}

export async function admin(message) {
  const id = message.from?.id;
  if (!Number.isSafeInteger(id) || message.chat.type !== 'private' ||
      message.chat.id !== id || id !== await kv.get('admin_id', { consistent: true })) return;

  const today = new Date().toISOString().slice(0, 10);
  const total = await db.get(`SELECT count(DISTINCT user_id) AS users,
    count(DISTINCT CASE WHEN started=1 THEN user_id END) AS starts FROM daily`);
  const active = await db.get(`SELECT count(*) AS users,
    count(CASE WHEN requests>0 THEN 1 END) AS sent FROM daily WHERE day=:day`, { ':day': today });
  const months = await db.all(`SELECT substr(day,1,7) AS month, sum(seconds) AS duration,
    sum(completed) AS files FROM daily GROUP BY substr(day,1,7) ORDER BY month DESC LIMIT 12`);
  const current = today.slice(0, 7);
  if (months[0]?.month !== current) months.unshift({ month: current, duration: 0, files: 0 });
  const lines = [
    '📊 Whisper · с 24.12.2026 · UTC', '',
    'Всего пользователей — ' + total.users,
    'Запускали /start — ' + total.starts, '',
    'Сегодня — ' + active.users + ' чел.',
    'Отправили записи — ' + active.sent + ' чел.', '',
    '🎙 Успешные расшифровки',
    ...months.slice(0, 12).map(m => m.month + ' · ' + minutes(m.duration) + ' · ' + m.files + ' шт.'),
  ];
  await api.sendMessage({ chat_id: id, text: lines.join('\n'), protect_content: true });
}
