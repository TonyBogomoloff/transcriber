import { table, integer, text, uniqueIndex } from 'sdk/db';

export const daily = table('daily', {
  userId: integer('user_id').notNull(),
  day: text('day').notNull(),
  started: integer('started').notNull(),
  requests: integer('requests').notNull(),
  completed: integer('completed').notNull(),
  seconds: integer('seconds').notNull(),
}, t => ({ byDay: uniqueIndex('daily_user').on(t.day, t.userId) }));

export const activity = table('activity', {
  userId: integer('user_id').notNull(),
  sentAt: integer('sent_at').notNull(),
  updateId: integer('update_id').notNull(),
  kind: text('kind').notNull(),
  completed: integer('completed').notNull(),
  seconds: integer('seconds').notNull(),
}, t => ({ history: uniqueIndex('activity_history').on(t.userId, t.sentAt, t.updateId) }));
