'use strict';
/* Pens To Planes — enquiry endpoint.
   POST /api/contact  { name, phone, email?, klass?, board?, topic?, message?, website (honeypot), elapsed, source }
   Sends the enquiry to the team through Resend, then a short confirmation to the sender if they gave an email.

   Environment (Vercel → Project → Settings → Environment Variables):
     RESEND_API_KEY   required
     CONTACT_TO       optional, default team@penstoplanes.com (several inboxes: separate with commas)
     CONTACT_FROM     optional, default "Pens To Planes <team@penstoplanes.com>"  (must be on a domain verified in Resend)
     CONTACT_REPLY_TO optional, default team@penstoplanes.com  (where replies to the confirmation email go) */

const crypto = require('node:crypto');

const TO = (process.env.CONTACT_TO || 'team@penstoplanes.com').split(',').map((s) => s.trim()).filter(Boolean);
const FROM = process.env.CONTACT_FROM || 'Pens To Planes <team@penstoplanes.com>';
const REPLY_TO = process.env.CONTACT_REPLY_TO || 'team@penstoplanes.com';
const SITE_HOSTS = /^(?:(?:www\.)?penstoplanes\.com|[a-z0-9-]+\.vercel\.app|localhost|127\.0\.0\.1)$/i;

const KLASS = { 5: 'Class 5', 6: 'Class 6', 7: 'Class 7', 8: 'Class 8', 9: 'Class 9', 10: 'Class 10', several: 'More than one class' };
const BOARD = { CBSE: 'CBSE', ICSE: 'ICSE', Other: 'Other' };
const TOPIC = { demo: 'A founder demo', sessions: 'Joining sessions', school: 'Sessions for a school', other: 'Something else' };
const SOURCE = { button: 'the Talk to us button', plane: 'the paper plane', header: 'the header link', footer: 'the footer link', link: 'a direct link' };

/* best-effort throttle: per warm instance, per address */
const WINDOW_MS = 10 * 60 * 1000, MAX_PER_WINDOW = 5;
const seen = new Map();
function throttled(ip) {
  const now = Date.now(), list = (seen.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  if (list.length >= MAX_PER_WINDOW) { seen.set(ip, list); return true; }
  list.push(now); seen.set(ip, list);
  if (seen.size > 5000) for (const [k, v] of seen) if (!v.some((t) => now - t < WINDOW_MS)) seen.delete(k);
  return false;
}

const str = (v, max) => (typeof v === 'string' ? v : '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);
const line = (v, max) => str(v, max).replace(/\s+/g, ' ');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function hostOf(value) { try { return new URL(value).hostname; } catch (e) { return ''; } }

function validate(body) {
  const d = {
    name: line(body.name, 200), email: line(body.email, 400), phone: line(body.phone, 60),
    klass: line(body.klass, 20), board: line(body.board, 20), topic: line(body.topic, 20),
    message: str(body.message, 5000), source: line(body.source, 20),
  };
  const errors = {};
  if (d.name.length < 2) errors.name = 'Enter your name.';
  else if (d.name.length > 80) errors.name = 'Keep the name under 80 characters.';
  else if (/[<>]|https?:|www\./i.test(d.name) || !/\p{L}/u.test(d.name)) errors.name = 'Enter your name without links or symbols.';
  if (!d.phone) errors.phone = 'Enter your phone number.';
  else if (!/^\+?\d{7,15}$/.test(d.phone.replace(/[\s().-]/g, ''))) errors.phone = 'Enter a phone number with 7 to 15 digits.';
  if (d.email && (d.email.length > 254 || !/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']{2,}$/.test(d.email))) errors.email = 'Enter an email address like name@example.com, or leave this blank.';
  if (d.message.length > 2000) errors.message = 'Keep the message under 2,000 characters.';
  if (d.klass && !KLASS[d.klass]) d.klass = '';
  if (d.board && !BOARD[d.board]) d.board = '';
  if (d.topic && !TOPIC[d.topic]) d.topic = '';
  if (!SOURCE[d.source]) d.source = 'link';
  return { d, errors };
}

async function resend(payload, key) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 9000);
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json', 'Idempotency-Key': key },
      body: JSON.stringify(payload),
      signal: ctl.signal,
    });
    const text = await res.text();
    if (!res.ok) throw new Error('Resend ' + res.status + ': ' + text.slice(0, 300));
    return text;
  } finally { clearTimeout(timer); }
}

function teamEmail(d) {
  const rows = [
    ['Name', d.name], ['Phone / WhatsApp', d.phone], ['Email', d.email || '—'],
    ['Class', KLASS[d.klass] || '—'], ['Board', BOARD[d.board] || '—'], ['Wants to talk about', TOPIC[d.topic] || '—'],
  ];
  const how = d.email ? 'Reply to this email to answer ' + d.name + ' directly, or call ' + d.phone + '.' : 'No email was given: call or message ' + d.name + ' on ' + d.phone + '.';
  const text = rows.map(([k, v]) => k + ': ' + v).join('\n') + '\n\nMessage:\n' + (d.message || '—') + '\n\nOpened from ' + SOURCE[d.source] + ' on penstoplanes.com. ' + how;
  const cell = 'padding:9px 0;border-bottom:1px solid #E3E0D8;vertical-align:top;font:16px/1.45 Georgia,"Times New Roman",serif;color:#2A2D34';
  const html = '<div style="background:#F7F5F0;padding:28px 20px"><div style="max-width:560px;margin:0 auto;background:#FBFAF6;border-left:2px solid #D95D39;padding:26px 28px">'
    + '<p style="margin:0 0 4px;font:12px/1.4 Menlo,Consolas,monospace;letter-spacing:.08em;text-transform:uppercase;color:#6b6e75">New enquiry · penstoplanes.com</p>'
    + '<h1 style="margin:0 0 18px;font:300 28px/1.1 Georgia,\'Times New Roman\',serif;color:#1B3B6F">' + esc(d.name) + '</h1>'
    + '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse">'
    + rows.slice(1).map(([k, v], i) => '<tr><td style="' + cell + ';width:38%;font:12px/1.9 Menlo,Consolas,monospace;letter-spacing:.06em;text-transform:uppercase;color:#6b6e75">' + esc(k) + '</td><td style="' + cell + '">' + (i === 0 ? '<a href="tel:' + esc(d.phone.replace(/[^\d+]/g, '')) + '" style="color:#1B3B6F">' + esc(v) + '</a>' : esc(v)) + '</td></tr>').join('')
    + '</table>'
    + '<p style="margin:20px 0 6px;font:12px/1.4 Menlo,Consolas,monospace;letter-spacing:.06em;text-transform:uppercase;color:#6b6e75">Message</p>'
    + '<p style="margin:0;font:17px/1.5 Georgia,\'Times New Roman\',serif;color:#2A2D34;white-space:pre-wrap">' + (d.message ? esc(d.message) : '—') + '</p>'
    + '<p style="margin:24px 0 0;padding-top:14px;border-top:1px solid #E3E0D8;font:13px/1.5 Georgia,\'Times New Roman\',serif;color:#6b6e75">Opened from ' + esc(SOURCE[d.source]) + '. ' + esc(how) + '</p>'
    + '</div></div>';
  const tag = KLASS[d.klass] ? ' (' + KLASS[d.klass] + ')' : '';
  const mail = { from: FROM, to: TO, subject: 'New enquiry: ' + d.name + tag, text, html };
  if (d.email) mail.reply_to = d.email;
  return mail;
}

function confirmationEmail(d) {
  const first = d.name.split(' ')[0];
  const text = 'Hi ' + first + ',\n\nThank you for writing to Pens To Planes. Your enquiry has reached us and we will be in touch on the phone number you gave.\n\nIf you would like to add anything, reply to this email.\n\nThe Pens To Planes team\nhttps://www.penstoplanes.com\n\nYou are receiving this because this address was entered in the enquiry form on penstoplanes.com. If that was not you, ignore this email.';
  const p = 'margin:0 0 14px;font:17px/1.55 Georgia,"Times New Roman",serif;color:#2A2D34';
  const html = '<div style="background:#F7F5F0;padding:28px 20px"><div style="max-width:520px;margin:0 auto;background:#FBFAF6;border-left:2px solid #D95D39;padding:28px 30px">'
    + '<h1 style="margin:0 0 18px;font:300 30px/1.1 Georgia,\'Times New Roman\',serif;color:#1B3B6F">Enquiry received.</h1>'
    + '<p style="' + p + '">Hi ' + esc(first) + ',</p>'
    + '<p style="' + p + '">Thank you for writing to Pens To Planes. Your enquiry has reached us and we will be in touch on the phone number you gave.</p>'
    + '<p style="' + p + '">If you would like to add anything, reply to this email.</p>'
    + '<p style="' + p + ';margin-bottom:0">The Pens To Planes team<br><a href="https://www.penstoplanes.com" style="color:#1B3B6F">penstoplanes.com</a></p>'
    + '<p style="margin:22px 0 0;padding-top:14px;border-top:1px solid #E3E0D8;font:13px/1.5 Georgia,\'Times New Roman\',serif;color:#6b6e75">You are receiving this because this address was entered in the enquiry form on penstoplanes.com. If that was not you, ignore this email.</p>'
    + '</div></div>';
  return { from: FROM, to: [d.email], reply_to: REPLY_TO, subject: 'We have received your enquiry — Pens To Planes', text, html };
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const reply = (code, body) => res.status(code).json(body);

  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return reply(405, { ok: false, error: 'method_not_allowed' }); }
  if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) return reply(415, { ok: false, error: 'unsupported_media_type' });
  // only the site's own pages may post here
  const from = hostOf(req.headers.origin || '') || hostOf(req.headers.referer || '');
  if (!SITE_HOSTS.test(from)) return reply(403, { ok: false, error: 'forbidden' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = null; } }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return reply(400, { ok: false, error: 'bad_request' });

  // bots: a filled hidden field, or a form "completed" faster than anyone can type. Answer as if it worked.
  const elapsed = Number(body.elapsed);
  if ((typeof body.website === 'string' && body.website.trim()) || !(elapsed >= 1500)) return reply(200, { ok: true, confirmation: false });

  const { d, errors } = validate(body);
  if (Object.keys(errors).length) return reply(400, { ok: false, error: 'invalid', errors });

  const ip = String(req.headers['x-forwarded-for'] || req.headers['x-real-ip'] || '').split(',')[0].trim() || 'unknown';
  if (throttled(ip)) { res.setHeader('Retry-After', '600'); return reply(429, { ok: false, error: 'rate_limited' }); }

  if (!process.env.RESEND_API_KEY) { console.error('contact: RESEND_API_KEY is not set'); return reply(500, { ok: false, error: 'not_configured' }); }

  // the same enquiry sent twice (double press, retry) is delivered once
  const id = crypto.createHash('sha256').update(JSON.stringify([d.name, d.email, d.phone, d.klass, d.board, d.topic, d.message, d.source, TO, FROM, REPLY_TO])).digest('hex').slice(0, 40);
  try {
    await resend(teamEmail(d), 'enquiry-team/' + id);
  } catch (err) {
    console.error('contact: enquiry not sent —', err && err.message);
    return reply(502, { ok: false, error: 'send_failed' });
  }
  let confirmation = false;
  if (d.email) {
    try { await resend(confirmationEmail(d), 'enquiry-confirm/' + id); confirmation = true; }
    catch (err) { console.error('contact: confirmation not sent —', err && err.message); }
  }
  return reply(200, { ok: true, confirmation });
};
