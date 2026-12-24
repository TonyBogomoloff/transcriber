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
