import { sql, init } from './_db.js';

// Pakistan number -> 92XXXXXXXXXX
const norm = p => { let d = String(p).replace(/\D/g, ''); if (d.startsWith('0')) d = '92' + d.slice(1); return d; };

// WhatsApp Cloud API (sirf tab chalta hai jab Vercel mein WHATSAPP_TOKEN aur WHATSAPP_PHONE_ID set hon)
async function sendWhatsApp(phone, order, table, total) {
  const { WHATSAPP_TOKEN, WHATSAPP_PHONE_ID } = process.env;
  if (!WHATSAPP_TOKEN || !WHATSAPP_PHONE_ID) return 'skipped';
  try {
    const r = await fetch(`https://graph.facebook.com/v20.0/${WHATSAPP_PHONE_ID}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp', to: norm(phone), type: 'template',
        template: {
          name: process.env.WHATSAPP_TEMPLATE || 'booking_confirmation',
          language: { code: process.env.WHATSAPP_LANG || 'en' },
          components: [{ type: 'body', parameters: [order, String(table), String(total)].map(text => ({ type: 'text', text })) }]
        }
      })
    });
    if (!r.ok) { console.error('WhatsApp error:', await r.text()); return 'failed'; }
    return 'sent';
  } catch (e) { console.error('WhatsApp error:', e.message); return 'failed'; }
}
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  try {
    await init();
    const { table, name, phone, items } = req.body || {};
    const t = Number(table);
    if (!(t >= 1 && t <= 18)) return res.status(400).json({ error: 'Table number ghalat hai' });
    if (!name?.trim() || !/^[0-9+\-\s]{7,15}$/.test(phone || ''))
      return res.status(400).json({ error: 'Naam aur sahi phone number likhein' });

    // Qeemat server par nikalte hain, browser par bharosa nahi
    const menu = await sql`SELECT id, name, price FROM menu WHERE active`;
    const chosen = [];
    let total = 0;
    for (const it of items || []) {
      const m = menu.find(x => x.id === Number(it.id));
      const qty = Math.min(Math.max(parseInt(it.qty) || 0, 0), 20);
      if (m && qty > 0) { chosen.push({ name: m.name, price: m.price, qty }); total += m.price * qty; }
    }
    let id;
    try {
      const rows = await sql`INSERT INTO bookings (table_no, name, phone, items, total)
                VALUES (${t}, ${name.trim()}, ${phone.trim()}, ${JSON.stringify(chosen)}, ${total}) RETURNING id`;
      id = rows[0].id;
    } catch (e) {
      if (String(e.message).includes('one_active_per_table'))
        return res.status(409).json({ error: 'Ye table abhi kisi ne book kar li hai' });
      throw e;
    }
    const order = 'ORD-' + (1000 + id);
    const whatsapp = await sendWhatsApp(phone, order, t, total);
    res.status(200).json({ ok: true, total, order, whatsapp });
  } catch (e) { res.status(500).json({ error: e.message }); }
}
