import { neon } from '@neondatabase/serverless';
export const sql = neon(process.env.DATABASE_URL);

let ready = false;
export async function init() {
  if (ready) return;
  await sql`CREATE TABLE IF NOT EXISTS menu (
    id SERIAL PRIMARY KEY, name TEXT NOT NULL, price INT NOT NULL, active BOOLEAN DEFAULT TRUE)`;
  await sql`CREATE TABLE IF NOT EXISTS bookings (
    id SERIAL PRIMARY KEY, table_no INT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL,
    items JSONB DEFAULT '[]', total INT DEFAULT 0, status TEXT DEFAULT 'booked',
    created_at TIMESTAMPTZ DEFAULT NOW())`;
  // Ek table par ek waqt mein sirf ek active booking
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS one_active_per_table
    ON bookings (table_no) WHERE status = 'booked'`;

  // ---- ERP: ledger ----
  await sql`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ`;
  await sql`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS pay_method TEXT`;
  // type: income | expense | capital | drawing   account: cash | bank | payable (sirf expense)
  await sql`CREATE TABLE IF NOT EXISTS ledger (
    id SERIAL PRIMARY KEY, entry_date DATE NOT NULL DEFAULT CURRENT_DATE,
    type TEXT NOT NULL, category TEXT DEFAULT '', account TEXT NOT NULL,
    description TEXT DEFAULT '', amount INT NOT NULL, booking_id INT,
    created_at TIMESTAMPTZ DEFAULT NOW())`;
  // Purani paid bookings ko ledger mein sales ke taur par daal do (sirf ek baar asar karta hai)
  await sql`INSERT INTO ledger (entry_date, type, category, account, description, amount, booking_id)
    SELECT (b.created_at AT TIME ZONE 'Asia/Karachi')::date, 'income', 'Sales', 'cash',
           'ORD-' || (1000 + b.id) || ' · Table ' || b.table_no || ' · ' || b.name, b.total, b.id
    FROM bookings b WHERE b.status = 'paid' AND b.total > 0
      AND NOT EXISTS (SELECT 1 FROM ledger l WHERE l.booking_id = b.id)`;
  ready = true;
}
