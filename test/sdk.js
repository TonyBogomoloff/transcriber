export const FormData = globalThis.FormData;
export class InputFile extends File {
  constructor(bytes, name, options) { super([bytes], name, options); }
}
export const requests = [];
export const calls = [];
const updates = new Set();
let response;
export const kv = {
  async add(key) {
    if (updates.has(key)) return false;
    updates.add(key);
    return true;
  },
  async get() { return 'stub'; },
};
export const tasks = {
  queue: [],
  async enqueue(name, input) { this.queue.push(input); },
};
export const api = {
  async sendMessage(options) {
    const message = { ...options, message_id: calls.length + 100 };
    calls.push(message);
    return message;
  },
  async editMessageText(options) { calls.push(options); },
};
export async function fetch(url, { body }) {
  requests.push(body);
  return Response.json({ text: response.text }, { status: response.status ?? 200 });
}
export function reset(result) {
  updates.clear();
  tasks.queue.length = calls.length = requests.length = 0;
  api.getFileContent = async () => new TextEncoder().encode('OggS');
  response = result;
}

import { DatabaseSync } from 'node:sqlite';
const sql = new DatabaseSync(':memory:');
sql.exec('CREATE TABLE daily(user_id INTEGER, day TEXT, started INTEGER, requests INTEGER, completed INTEGER, seconds INTEGER, UNIQUE(day,user_id))');
export const db = {
  run: (query, args) => sql.prepare(query).run(args),
  get: (query, args = {}) => sql.prepare(query).get(args),
  all: query => sql.prepare(query).all(),
};
sql.exec('CREATE TABLE activity(user_id INTEGER, sent_at INTEGER, update_id INTEGER, kind TEXT, completed INTEGER, seconds INTEGER, UNIQUE(user_id,sent_at,update_id))');
