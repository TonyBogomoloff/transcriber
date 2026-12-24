import { admin, record } from '../lib/stats.js';
import { api, kv, tasks } from 'sdk';
import { MAX_BYTES, TOO_LARGE, FAILED } from '../lib/audio.js';

export default async function (message, ctx) {
  if (/^\/admin(?:@voice_transcript_bot)?(?:\s|$)/i.test(message.text ?? '')) return admin(message);
  const start = /^\/start(?:@voice_transcript_bot)?(?:\s|$)/i.test(message.text ?? '');
  const media = message.voice ?? message.audio ?? message.video_note;
  if (!start && !media) return;

  // A retried webhook must not trigger a second paid transcription.
  const key = 'update:' + ctx.update.update_id;
  if (!await kv.add(key, 1, { ttl: 48 * 3600 })) return;

  const chat_id = message.chat.id;
  const user = message.sender_chat || message.from?.is_bot ? undefined : message.from?.id;
  const day = new Date(message.date * 1000 || Date.now()).toISOString().slice(0, 10);
  const visit = { at: message.date, update: ctx.update.update_id };
  await record(user, day, start ? 'start' : 'request', 0, visit);
  if (start) {
    await api.sendMessage({ chat_id, text: 'Привет, я — Whisper. Пришли голосовуху, аудиофайл или кружок — я верну расшифровку!' });
  } else if (media.file_size > MAX_BYTES) {
    await api.sendMessage({ chat_id, text: TOO_LARGE });
  } else {
    try {
      await tasks.enqueue('transcribe', {
        chat_id, user, day, visit, duration: media.duration,
        message_id: message.message_id,
        file_id: media.file_id,
        circle: !!message.video_note,
      });
    } catch {
      await api.sendMessage({ chat_id, text: FAILED });
    }
  }
}
