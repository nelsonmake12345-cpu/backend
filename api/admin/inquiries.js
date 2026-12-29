import { createHash, timingSafeEqual } from 'node:crypto';
import { db } from '../_lib.js';
const hash = v => createHash('sha256').update(v).digest();

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const pass = process.env.ADMIN_PASSWORD || '';
  if (pass.length < 16 || !timingSafeEqual(hash(req.headers.authorization || ''), hash(`Bearer ${pass}`))) {
    await new Promise(r => setTimeout(r, 1000));
    return res.status(401).json({ ok: false });
  }
  const { id, page = '0' } = req.query;
  if (req.method !== 'GET' && !/^[0-9a-f-]{36}$/.test(id || '')) return res.status(400).json({ ok: false });
  try {
    if (req.method === 'GET') {
      const offset = Math.max(0, parseInt(page, 10) || 0) * 50;
      return res.json(await db(`inquiries?select=id,name,email,company,phone,service,budget,country,message,created_at,email_status,status&order=created_at.desc&limit=50&offset=${offset}`));
    }
    if (req.method === 'PATCH') {
      const status = req.body?.status;
      if (!['pending', 'contacted', 'completed'].includes(status)) return res.status(422).json({ ok: false });
      return res.json(await db(`inquiries?id=eq.${id}`, { method: 'PATCH', body: { status } }));
    }
    if (req.method === 'DELETE') return res.json(await db(`inquiries?id=eq.${id}`, { method: 'DELETE' }));
    return res.status(405).json({ ok: false });
  } catch (e) { console.error('admin', e.message); return res.status(500).json({ ok: false }); }
}
