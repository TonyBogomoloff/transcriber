import { db } from 'sdk';

function time(seconds) {
  return Math.floor(seconds / 60) + ' мин ' + seconds % 60 + ' с';
}

export async function report(day) {
  const people = await db.get(`SELECT count(*) AS total,
    count(CASE WHEN launched=1 THEN 1 END) AS starts,
    count(CASE WHEN last_day=:day THEN 1 END) AS active,
    count(CASE WHEN first_day=:day THEN 1 END) AS fresh
    FROM (SELECT min(day) AS first_day, max(day) AS last_day, max(started) AS launched
          FROM daily WHERE day<=:day GROUP BY user_id)`, { ':day': day });
  const usage = await db.get(`SELECT count(CASE WHEN requests>0 THEN 1 END) AS senders,
    coalesce(sum(requests),0) AS attempts, coalesce(sum(completed),0) AS files,
    coalesce(sum(seconds),0) AS duration FROM daily WHERE day=:day`, { ':day': day });
  const month = await db.get(`SELECT coalesce(sum(completed),0) AS files,
    coalesce(sum(seconds),0) AS duration FROM daily WHERE day BETWEEN :first AND :day`,
    { ':first': day.slice(0,7) + '-01', ':day': day });
  return {
    subject: 'Whisper · Статистика за ' + day,
    body: [
      'Whisper · ' + day + ' (UTC)', '',
      'Пользователи на конец дня',
      'Всего — ' + people.total,
      'Запускали /start — ' + people.starts, '',
      'За день',
      'Активных — ' + people.active,
      'Новых — ' + people.fresh,
      'Вернувшихся — ' + (people.active - people.fresh),
      'Отправили записи — ' + usage.senders + ' чел.',
      'Запросов — ' + usage.attempts,
      'Успешных расшифровок — ' + usage.files + ' · ' + time(usage.duration), '',
      'С начала месяца по ' + day,
      'Успешных расшифровок — ' + month.files + ' · ' + time(month.duration), '',
      'Активность — /start или отправка записи. Вернувшиеся уже пользовались ботом до этого дня.',
      'Учёт с 24.12.2026.',
    ].join('\n'),
  };
}
