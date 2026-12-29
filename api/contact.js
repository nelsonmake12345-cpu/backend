import { createHash } from 'node:crypto';
import { db } from './_lib.js';

const LIMITS = { name: 100, email: 254, company: 120, phone: 30, service: 80, budget: 80, country: 60, message: 4000 };
const clean = v => String(v ?? '').replace(/[\u0000-\u0008\u000B-\u001F\u007F<>]/g, '').trim();
const esc = v => v.replace(/[&"']/g, c => ({ '&': '&amp;', '"': '&quot;', "'": '&#39;' }[c]));

export default async function handler(req, res) {
  const send = (code, body) => res.status(code).json(body);
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return send(405, { ok: false }); }
  if (!String(req.headers['content-type']).startsWith('application/json')) return send(415, { ok: false });
  let input;
  try { input = req.body; if (typeof input === 'string') input = JSON.parse(input); } catch { return send(400, { ok: false }); }
  if (!input || typeof input !== 'object') return send(400, { ok: false });
  if (input.website) return send(400, { ok: false }); // honeypot

  const d = {};
  for (const [k, max] of Object.entries(LIMITS)) {
    d[k] = clean(input[k]);
    if (d[k].length > max) return send(422, { ok: false, field: k });
    if (k !== 'message') d[k] = d[k].replace(/\s+/g, ' ');
  }
  if (!d.name || !d.service || d.message.length < 10) return send(422, { ok: false });
  if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]{2,}$/.test(d.email)) return send(422, { ok: false, field: 'email' });

  let row;
  try {
    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    const ip_hash = createHash('sha256').update(ip + process.env.SUPABASE_SECRET_KEY).digest('hex');
    const since = new Date(Date.now() - 600000).toISOString();
    const recent = await db(`inquiries?select=id&ip_hash=eq.${ip_hash}&created_at=gte.${since}&limit=5`);
    if (recent.length >= 5) return send(429, { ok: false });
    [row] = await db('inquiries', { method: 'POST', body: { ...d, ip_hash } });
  } catch (e) { console.error('save failed', e.message); return send(500, { ok: false }); }

  const fields = [['Name', d.name], ['Email', d.email], ['Company', d.company], ['Phone', d.phone], ['Service', d.service], ['Budget', d.budget], ['Country', d.country], ['Message', d.message], ['Submitted', new Date(row.created_at).toLocaleString('en-GB', { timeZone: 'Asia/Kathmandu' }) + ' (Nepal time)']];
  let status = 'failed';
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST', signal: AbortSignal.timeout(8000),
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: process.env.FROM_EMAIL || 'Website <onboarding@resend.dev>',
        to: [process.env.CONTACT_EMAIL], reply_to: d.email,
        subject: `NEW WEBSITE INQUIRY — ${d.name}`,
        text: fields.map(([k, v]) => `${k}: ${v || '-'}`).join('\n'),
        html: `<h2>New website inquiry</h2><table cellpadding="8" border="1" style="border-collapse:collapse;font-family:sans-serif">${fields.map(([k, v]) => `<tr><th align="left">${k}</th><td style="white-space:pre-wrap">${esc(v || '-')}</td></tr>`).join('')}</table>`
      })
    });
    if (r.ok) status = 'sent'; else console.error('email failed', r.status);
  } catch (e) { console.error('email failed', e.name); }
  try { await db(`inquiries?id=eq.${row.id}`, { method: 'PATCH', body: { email_status: status } }); }
  catch (e) { console.error('status update failed', e.message); }
  return status === 'sent' ? send(200, { ok: true }) : send(502, { ok: false });
}
