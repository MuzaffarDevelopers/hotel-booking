import { sql, init } from './_db.js';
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
    res.status(200).json({ ok: true, total, order: 'ORD-' + (1000 + id) });
  } catch (e) { res.status(500).json({ error: e.message }); }
}
