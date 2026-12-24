import { record } from '../lib/stats.js';
import { api } from 'sdk';
import { transcribe, FAILED } from '../lib/audio.js';

export default async function ({ chat_id, message_id, file_id, circle, user, day, duration, visit }) {
  const reply_parameters = { message_id, allow_sending_without_reply: true };
  const status = await api.sendMessage({ chat_id, reply_parameters, text: 'Конвертирую аудио в текст...' });
  let text;
  try {
    const result = await transcribe(await api.getFileContent(file_id), circle);
    text = result.text ?? result;
    if (result.text) await record(user, day, 'done', duration, visit);
  } catch {
    // No provider body, file identifiers, or user content in logs or replies.
    text = FAILED;
  }

  // Edit in place so even a short recording needs just one visible message.
  for (let offset = 0; offset < text.length;) {
    let end = Math.min(offset + 4096, text.length);
    if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end--;
    const part = text.slice(offset, end);
    const options = { chat_id, text: part, link_preview_options: { is_disabled: true } };
    if (!offset) {
      await api.editMessageText({ ...options, message_id: status.message_id });
    } else {
      await api.sendMessage({ ...options, reply_parameters });
    }
    offset = end;
  }
}
