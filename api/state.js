import { sql, init } from './_db.js';
export default async function handler(req, res) {
  try {
    await init();
    const booked = await sql`SELECT table_no FROM bookings WHERE status='booked'`;
    const menu = await sql`SELECT id, name, price FROM menu WHERE active ORDER BY id`;
    res.status(200).json({ booked: booked.map(r => r.table_no), menu });
  } catch (e) { res.status(500).json({ error: e.message }); }
}
