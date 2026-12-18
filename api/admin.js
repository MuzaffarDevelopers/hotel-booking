import { sql, init } from './_db.js';
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  if (!process.env.ADMIN_PASSWORD || req.headers['x-admin-password'] !== process.env.ADMIN_PASSWORD)
    return res.status(401).json({ error: 'Password ghalat hai' });
  try {
    await init();
    const { action, id, name, price } = req.body || {};
    if (action === 'paid')   await sql`UPDATE bookings SET status='paid' WHERE id=${id}`;       // table green
    if (action === 'cancel') await sql`UPDATE bookings SET status='cancelled' WHERE id=${id}`;  // table green
    if (action === 'addMenu' && name && price > 0)
      await sql`INSERT INTO menu (name, price) VALUES (${name}, ${Number(price)})`;
    if (action === 'delMenu') await sql`UPDATE menu SET active=FALSE WHERE id=${id}`;
    if (action === 'clearMenu') await sql`UPDATE menu SET active=FALSE`;
    const bookings = await sql`SELECT * FROM bookings WHERE status='booked' ORDER BY created_at DESC`;
    const history = await sql`SELECT * FROM bookings WHERE status<>'booked' ORDER BY created_at DESC LIMIT 30`;
    const menu = await sql`SELECT id, name, price FROM menu WHERE active ORDER BY id`;
    res.status(200).json({ bookings, history, menu });
  } catch (e) { res.status(500).json({ error: e.message }); }
}
