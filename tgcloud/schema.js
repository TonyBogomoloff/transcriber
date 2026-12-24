import { table, integer, text, uniqueIndex } from 'sdk/db';

export const daily = table('daily', {
  userId: integer('user_id').notNull(),
  day: text('day').notNull(),
  started: integer('started').notNull(),
  requests: integer('requests').notNull(),
  completed: integer('completed').notNull(),
  seconds: integer('seconds').notNull(),
}, t => ({ byDay: uniqueIndex('daily_user').on(t.day, t.userId) }));
