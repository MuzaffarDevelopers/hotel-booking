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
  ready = true;
}
