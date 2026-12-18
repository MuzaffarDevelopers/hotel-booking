import { sql, init } from './_db.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();

  try {
    await init();
    const { table, name, phone, items } = req.body || {};
    const t = Number(table);

    // 10 Tables ke mutabiq validation update ki gayi hai
    if (!(t >= 1 && t <= 10)) {
      return res.status(400).json({ error: 'Table number ghalat hai (1 se 10 ke darmiyan hona chahiye)' });
    }

    if (!name?.trim() || !/^[0-9+\-\s]{7,15}$/.test(phone || '')) {
      return res.status(400).json({ error: 'Naam aur sahi phone number likhein' });
    }

    // Qeemat server par nikalte hain, browser par bharosa nahi
    const menu = await sql`SELECT id, name, price FROM menu WHERE active`;
    const chosen = [];
    let total = 0;

    for (const it of items || []) {
      const m = menu.find(x => x.id === Number(it.id));
      // Agar qty na aaye (checkbox mode), to default 1 le lega
      const qty = Math.min(Math.max(parseInt(it.qty) || 1, 1), 20);
      if (m) {
        chosen.push({ name: m.name, price: m.price, qty });
        total += m.price * qty;
      }
    }

    try {
      // Status 'booked' set kiya hai taake Red Neon border trigger ho
      await sql`
        INSERT INTO bookings (table_no, name, phone, items, total, status)
        VALUES (${t}, ${name.trim()}, ${phone.trim()}, ${JSON.stringify(chosen)}, ${total}, 'booked')
      `;
    } catch (e) {
      if (String(e.message).includes('one_active_per_table')) {
        return res.status(409).json({ error: 'Ye table abhi kisi ne book kar li hai' });
      }
      throw e;
    }

    res.status(200).json({ ok: true, table: t, status: 'booked', total });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
}
