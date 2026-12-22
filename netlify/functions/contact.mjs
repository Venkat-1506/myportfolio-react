import { createHash } from 'node:crypto';

export const config = {
  path: '/api/contact',
  rateLimit: { windowLimit: 5, windowSize: 60, aggregateBy: ['ip', 'domain'] }
};

const reply = (status, error) => Response.json(error ? { error } : { accepted: true }, {
  status, headers: { 'Cache-Control': 'no-store' }
});
const invalidHeader = /[\p{Cc}\p{Zl}\p{Zp}]/u;
const emailPattern = /^[a-z0-9_+%'-]+(?:[.][a-z0-9_+%'-]+)*@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.[a-z]{2,63}$/i;
function validEmail(value) {
  return typeof value === 'string' && value.length <= 254 && value.indexOf('@') <= 64 &&
    !invalidHeader.test(value) && emailPattern.test(value);
}

export default async function contact(request) {
  if (request.method !== 'POST') return reply(405, 'Use POST.');
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return reply(403, 'Invalid origin.');
  if (!/^application\/json(?:;|$)/i.test(request.headers.get('content-type') || ''))
    return reply(415, 'Expected JSON.');
  const tooLarge = () => reply(413, 'Please shorten your message.');
  if (Number(request.headers.get('content-length')) > 32768) return tooLarge();
  let data;
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw) > 32768) return tooLarge();
    data = JSON.parse(raw);
  } catch { return reply(400, 'Invalid request.'); }
  const invalid = () => reply(422, 'Check your name, email, subject and message.');
  if (!data || data.website || !['name','email','subject','message'].every(k => typeof data[k] === 'string'))
    return invalid();
  if ([data.name, data.email, data.subject].some(v => invalidHeader.test(v))) return invalid();
  const name = data.name.trim(), email = data.email.trim(), subject = data.subject.trim();
  const message = data.message.trim().replace(/\r\n?/g, '\n');
  if (!name || name.length > 80 || !validEmail(email) || !subject || subject.length > 120 ||
      !message || message.length > 4000 || /\p{Cc}/u.test(message.replace(/[\t\n]/g, ''))) return invalid();

  const { RESEND_API_KEY: key, CONTACT_TO: to, CONTACT_FROM: from } = process.env;
  if (!key || !validEmail(to) || !validEmail(from))
    return reply(503, 'Contact is temporarily unavailable. Please use the email listed here.');
  // Reuse the same payload and key for rapid resubmissions in the same minute.
  const minute = Math.floor(Date.now() / 60000);
  const time = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short'
  }).format(minute * 60000);
  const payload = JSON.stringify({
    from, to: [to], reply_to: email,
    subject: 'New Portfolio Message — ' + name + ' — ' + subject,
    text: [
      'New message received from your portfolio.', '',
      'Name: ' + name, 'Email: ' + email, 'Subject: ' + subject,
      'Date and Time: ' + time + ' IST', '', 'Message:', message
    ].join('\n')
  });
  try {
    const result = await fetch('https://api.resend.com/emails', {
      method: 'POST', signal: AbortSignal.timeout(10000),
      headers: {
        'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json',
        'Idempotency-Key': createHash('sha256').update(payload).digest('hex')
      },
      body: payload
    });
    if (result.ok) {
      const body = await result.json();
      if (typeof body.id === 'string' && body.id.trim()) return reply(202);
    }
    if (result.status === 429) return reply(429, 'Please try again later.');
  } catch { /* Never return provider details or log personal messages. */ }
  return reply(502, 'We could not confirm your submission. Your message is still here.');
}
