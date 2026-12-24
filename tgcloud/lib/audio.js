import { fetch, FormData, InputFile, kv } from 'sdk';
import { audioTrack } from './mp4.js';

export const MAX_BYTES = 20 * 1024 * 1024;
export const TOO_LARGE = 'Telegram позволяет скачать файл до 20 МБ. Пришли запись покороче.';
export const FAILED = 'Не удалось расшифровать запись. Попробуй позже.';
const UNSUPPORTED = 'Не удалось прочитать запись. Пришли голосовое или аудио в формате MP3, M4A, OGG, WAV, FLAC или WebM.';

function audioFile(bytes, circle) {
  // Use container signatures, never forward a user's filename or video frames.
  const head = String.fromCharCode(...bytes.subarray(0, 12));
  if (circle || head.slice(4, 8) === 'ftyp') {
    return new InputFile(audioTrack(bytes), 'audio.m4a', { type: 'audio/mp4' });
  }
  if (head.startsWith('OggS')) return new InputFile(bytes, 'audio.ogg', { type: 'audio/ogg' });
  if (head.startsWith('ID3') || (bytes[0] === 255 && (bytes[1] & 224) === 224)) {
    return new InputFile(bytes, 'audio.mp3', { type: 'audio/mpeg' });
  }
  if (head.startsWith('RIFF') && head.endsWith('WAVE')) return new InputFile(bytes, 'audio.wav', { type: 'audio/wav' });
  if (head.startsWith('fLaC')) return new InputFile(bytes, 'audio.flac', { type: 'audio/flac' });
  if (head.startsWith('\x1a\x45\xdf\xa3')) return new InputFile(bytes, 'audio.webm', { type: 'audio/webm' });
  throw new Error('Unsupported audio');
}

export async function transcribe(bytes, circle) {
  const key = await kv.get('openai_voice_bonus_key');
  if (!key) throw new Error('Missing configuration');
  if (bytes.length > MAX_BYTES) return TOO_LARGE;
  const body = new FormData();
  let file;
  try {
    file = audioFile(bytes, circle);
  } catch {
    return UNSUPPORTED;
  }
  body.append('file', file);
  body.append('model', 'gpt-transcribe');
  body.append('response_format', 'json');
  const response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST', headers: { Authorization: 'Bearer ' + key }, body,
  });
  if (response.status === 429) return 'Лимит расшифровки временно исчерпан. Попробуй позже.';
  if (response.status === 400) return UNSUPPORTED;
  if (!response.ok) return FAILED;
  const result = await response.json();
  const text = result.text?.trim();
  return text ? { text } : 'Не удалось разобрать речь в записи.';
}
