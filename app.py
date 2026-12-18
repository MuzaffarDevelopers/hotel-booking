import os, sqlite3
from functools import wraps
from flask import Flask, request, jsonify, render_template, session, redirect, g

app = Flask(__name__)
app.secret_key = os.environ.get("SECRET_KEY", "change-this-secret")
DB = os.environ.get("DB_PATH", "hotel.db")
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "admin123")

SCHEMA = """
CREATE TABLE IF NOT EXISTS dining_tables(
  id INTEGER PRIMARY KEY, number INTEGER UNIQUE, seats INTEGER DEFAULT 4,
  status TEXT DEFAULT 'available');
CREATE TABLE IF NOT EXISTS menu(
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, price REAL NOT NULL,
  today INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS bookings(
  id INTEGER PRIMARY KEY AUTOINCREMENT, table_id INTEGER NOT NULL,
  name TEXT NOT NULL, phone TEXT NOT NULL, total REAL DEFAULT 0,
  status TEXT DEFAULT 'booked', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS booking_items(
  id INTEGER PRIMARY KEY AUTOINCREMENT, booking_id INTEGER NOT NULL,
  item_name TEXT NOT NULL, price REAL NOT NULL, qty INTEGER NOT NULL);
"""

def init_db():
    c = sqlite3.connect(DB)
    c.executescript(SCHEMA)
    if not c.execute("SELECT COUNT(*) FROM dining_tables").fetchone()[0]:
        c.executemany("INSERT INTO dining_tables(number) VALUES(?)", [(i,) for i in range(1, 11)])
    if not c.execute("SELECT COUNT(*) FROM menu").fetchone()[0]:
        c.executemany("INSERT INTO menu(name,price) VALUES(?,?)", [
            ("Chicken Biryani", 450), ("Mutton Karahi", 1400), ("Daal Mash", 300),
            ("Naan", 30), ("Kheer", 150), ("Cold Drink", 80)])
    c.commit(); c.close()

def db():
    if "db" not in g:
        g.db = sqlite3.connect(DB)
        g.db.row_factory = sqlite3.Row
    return g.db

@app.teardown_appcontext
def close_db(_):
    d = g.pop("db", None)
    if d: d.close()

def admin_only(f):
    @wraps(f)
    def w(*a, **k):
        if not session.get("admin"):
            return jsonify(error="login required"), 401
        return f(*a, **k)
    return w

@app.route("/")
def index(): return render_template("index.html")

@app.route("/api/state")
def state():
    t = [dict(r) for r in db().execute("SELECT id,number,seats,status FROM dining_tables ORDER BY number")]
    m = [dict(r) for r in db().execute("SELECT id,name,price FROM menu WHERE today=1 ORDER BY id")]
    return jsonify(tables=t, menu=m)

@app.route("/api/book", methods=["POST"])
def book():
    d = request.get_json(force=True)
    name, phone = (d.get("name") or "").strip(), (d.get("phone") or "").strip()
    items = d.get("items") or {}
    if not name or not phone: return jsonify(error="Naam aur phone number likhein."), 400
    con = db()
    rows, total = [], 0
    for mid, qty in items.items():
        try: qty = int(qty)
        except: continue
        if qty < 1: continue
        r = con.execute("SELECT name,price FROM menu WHERE id=? AND today=1", (mid,)).fetchone()
        if r: rows.append((r["name"], r["price"], qty)); total += r["price"] * qty
    if not rows: return jsonify(error="Menu se kam az kam ek item chunein."), 400
    cur = con.execute("UPDATE dining_tables SET status='booked' WHERE id=? AND status='available'", (d.get("table_id"),))
    if cur.rowcount != 1:
        con.rollback()
        return jsonify(error="Ye table pehle se book ho chuki hai."), 409
    bid = con.execute("INSERT INTO bookings(table_id,name,phone,total) VALUES(?,?,?,?)",
                      (d["table_id"], name, phone, total)).lastrowid
    con.executemany("INSERT INTO booking_items(booking_id,item_name,price,qty) VALUES(?,?,?,?)",
                    [(bid, *r) for r in rows])
    con.commit()
    return jsonify(ok=True, booking_id=bid, total=total)

# ---------- admin ----------
@app.route("/admin")
def admin_page(): return render_template("admin.html", logged_in=bool(session.get("admin")))

@app.route("/admin/login", methods=["POST"])
def login():
    if request.form.get("password") == ADMIN_PASSWORD: session["admin"] = True
    return redirect("/admin")

@app.route("/admin/logout")
def logout():
    session.clear(); return redirect("/admin")

@app.route("/api/admin/bookings")
@admin_only
def bookings():
    out = []
    for b in db().execute("""SELECT b.*, t.number FROM bookings b JOIN dining_tables t ON t.id=b.table_id
                             ORDER BY (b.status='booked') DESC, b.id DESC LIMIT 100"""):
        d = dict(b)
        d["items"] = [dict(i) for i in db().execute("SELECT item_name,price,qty FROM booking_items WHERE booking_id=?", (b["id"],))]
        out.append(d)
    menu = [dict(r) for r in db().execute("SELECT * FROM menu ORDER BY id")]
    return jsonify(bookings=out, menu=menu)

def release(bid, new_status):
    con = db()
    b = con.execute("SELECT table_id,status FROM bookings WHERE id=?", (bid,)).fetchone()
    if not b or b["status"] != "booked": return False
    con.execute("UPDATE bookings SET status=? WHERE id=?", (new_status, bid))
    con.execute("UPDATE dining_tables SET status='available' WHERE id=?", (b["table_id"],))
    con.commit(); return True

@app.route("/api/admin/paid/<int:bid>", methods=["POST"])
@admin_only
def paid(bid): return jsonify(ok=release(bid, "paid"))

@app.route("/api/admin/cancel/<int:bid>", methods=["POST"])
@admin_only
def cancel(bid): return jsonify(ok=release(bid, "cancelled"))

@app.route("/api/admin/menu", methods=["POST"])
@admin_only
def menu_add():
    d = request.get_json(force=True)
    db().execute("INSERT INTO menu(name,price) VALUES(?,?)", (d["name"].strip(), float(d["price"])))
    db().commit(); return jsonify(ok=True)

@app.route("/api/admin/menu/<int:mid>/toggle", methods=["POST"])
@admin_only
def menu_toggle(mid):
    db().execute("UPDATE menu SET today=1-today WHERE id=?", (mid,)); db().commit()
    return jsonify(ok=True)

@app.route("/api/admin/menu/<int:mid>", methods=["DELETE"])
@admin_only
def menu_del(mid):
    db().execute("DELETE FROM menu WHERE id=?", (mid,)); db().commit()
    return jsonify(ok=True)

init_db()
if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)), debug=True)
