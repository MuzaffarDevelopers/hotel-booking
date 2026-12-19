import { sql, init } from './_db.js';

const pkt = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Karachi' }); // YYYY-MM-DD
const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '');

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  if (!process.env.ADMIN_PASSWORD || req.headers['x-admin-password'] !== process.env.ADMIN_PASSWORD)
    return res.status(401).json({ error: 'Password ghalat hai' });
  try {
    await init();
    const b = req.body || {};
    const { action, id } = b;

    // ---- Bookings ----
    if (action === 'paid') {
      const method = b.method === 'bank' ? 'bank' : 'cash';
      const rows = await sql`UPDATE bookings SET status='paid', paid_at=NOW(), pay_method=${method}
        WHERE id=${id} AND status='booked' RETURNING id, table_no, name, total`;   // table wapas green
      const r = rows[0];
      if (r && r.total > 0) {
        const desc = `ORD-${1000 + r.id} · Table ${r.table_no} · ${r.name}`;
        await sql`INSERT INTO ledger (entry_date, type, category, account, description, amount, booking_id)
          VALUES (${pkt()}::date, 'income', 'Sales', ${method}, ${desc}, ${r.total}, ${r.id})`;
      }
    }
    if (action === 'cancel') await sql`UPDATE bookings SET status='cancelled' WHERE id=${id} AND status='booked'`;

    // ---- Menu ----
    if (action === 'addMenu' && b.name && b.price > 0)
      await sql`INSERT INTO menu (name, price) VALUES (${b.name}, ${Number(b.price)})`;
    if (action === 'delMenu') await sql`UPDATE menu SET active=FALSE WHERE id=${id}`;
    if (action === 'clearMenu') await sql`UPDATE menu SET active=FALSE`;

    // ---- Ledger entries (expense / income / capital / drawing) ----
    if (action === 'addEntry') {
      const type = ['expense', 'income', 'capital', 'drawing'].includes(b.type) ? b.type : null;
      const account = ['cash', 'bank', 'payable'].includes(b.account) ? b.account : null;
      const amount = Math.round(Number(b.amount));
      if (!type || !account || !(amount > 0) || (account === 'payable' && type !== 'expense'))
        return res.status(400).json({ error: 'Entry ki tafseel ghalat hai' });
      const date = isDate(b.date) ? b.date : pkt();
      await sql`INSERT INTO ledger (entry_date, type, category, account, description, amount)
        VALUES (${date}::date, ${type}, ${String(b.category || '').slice(0, 60)}, ${account},
                ${String(b.description || '').slice(0, 200)}, ${amount})`;
    }
    if (action === 'delEntry') await sql`DELETE FROM ledger WHERE id=${id} AND booking_id IS NULL`;
    if (action === 'settle' && ['cash', 'bank'].includes(b.account))
      await sql`UPDATE ledger SET account=${b.account} WHERE id=${id} AND account='payable' AND type='expense'`;

    // ---- Lists ----
    const bookings = await sql`SELECT * FROM bookings WHERE status='booked' ORDER BY created_at DESC`;
    const history = await sql`SELECT * FROM bookings WHERE status<>'booked' ORDER BY created_at DESC LIMIT 30`;
    const menu = await sql`SELECT id, name, price FROM menu WHERE active ORDER BY id`;
    const out = { bookings, history, menu };

    // ---- Report (Ledger, P&L, Balance Sheet) ----
    if (isDate(b.from) && isDate(b.to)) {
      const open = await sql`SELECT COALESCE(SUM(CASE WHEN type IN ('income','capital') THEN amount ELSE -amount END),0)::int AS v
        FROM ledger WHERE account IN ('cash','bank') AND entry_date < ${b.from}::date`;
      const entries = await sql`SELECT id, entry_date::text AS entry_date, type, category, account, description, amount, booking_id
        FROM ledger WHERE entry_date BETWEEN ${b.from}::date AND ${b.to}::date ORDER BY entry_date, id`;
      const cum = await sql`SELECT type, account, SUM(amount)::int AS amt FROM ledger
        WHERE entry_date <= ${b.to}::date GROUP BY type, account`;
      const pl = await sql`SELECT type, category, SUM(amount)::int AS amt FROM ledger
        WHERE entry_date BETWEEN ${b.from}::date AND ${b.to}::date AND type IN ('income','expense')
        GROUP BY type, category ORDER BY amt DESC`;
      out.report = { opening: open[0].v, entries, cum, pl };
    }
    res.status(200).json(out);
  } catch (e) { res.status(500).json({ error: e.message }); }
}
