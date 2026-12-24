import { fetch } from 'sdk';

export async function sendReport({ token, from, to }, { subject, body }, day) {
  const result = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
      'Idempotency-Key': 'whisper-daily-' + day,
    },
    body: JSON.stringify({ from, to: [to], subject, text: body }),
  });
  if (!result.ok) throw Error('Email API error ' + result.status);
  const { id } = await result.json();
  if (!id) throw Error('No email receipt');
  return id;
}
