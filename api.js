const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

let pool;
function db() {
  if (!pool) {
    pool = mysql.createPool({
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT || 3306),
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
      ssl: process.env.DB_SSL === 'false' ? undefined : {
        minVersion: 'TLSv1.2',
        ...(process.env.DB_CA && { ca: process.env.DB_CA.replace(/\\n/g, '\n') })
      },
      connectionLimit: 2,
      dateStrings: true
    });
  }
  return pool;
}

const reply = (status, body) => ({
  statusCode: status,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body)
});

const TYPES = ['Casual', 'Sick', 'Earned', 'On Duty'];
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  !isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s);
const text = v => (typeof v === 'string' ? v.trim() : '');

exports.handler = async (event) => {
  try {
    if (!process.env.JWT_SECRET) return reply(500, { error: 'JWT_SECRET is not set' });

    const action = (event.queryStringParameters || {}).action;
    const method = event.httpMethod;
    let data;
    try { data = JSON.parse(event.body || '{}') || {}; }
    catch { return reply(400, { error: 'Invalid request' }); }

    if (method === 'POST' && action === 'register') {
      const name = text(data.name);
      const email = text(data.email).toLowerCase();
      const password = typeof data.password === 'string' ? data.password : '';
      if (!name || name.length > 100 || !/^\S+@\S+\.\S+$/.test(email) ||
          email.length > 150 || password.length < 8)
        return reply(400, { error: 'Enter a name, a valid email and a password of 8+ characters' });
      try {
        await db().execute(
          'INSERT INTO users (name, email, password_hash) VALUES (?,?,?)',
          [name, email, await bcrypt.hash(password, 10)]);
      } catch (e) {
        if (e.code === 'ER_DUP_ENTRY') return reply(409, { error: 'Email already registered' });
        throw e;
      }
      return reply(201, { ok: true });
    }

    if (method === 'POST' && action === 'login') {
      const [rows] = await db().execute('SELECT * FROM users WHERE email = ?',
        [text(data.email).toLowerCase()]);
      const user = rows[0];
      if (!user || !(await bcrypt.compare(String(data.password || ''), user.password_hash)))
        return reply(401, { error: 'Wrong email or password' });
      const token = jwt.sign({ id: user.id }, process.env.JWT_SECRET, { expiresIn: '8h' });
      return reply(200, { token, name: user.name, role: user.role });
    }

    // Everything below needs a logged-in user
    let id;
    try {
      const token = (event.headers.authorization || '').replace('Bearer ', '');
      id = jwt.verify(token, process.env.JWT_SECRET).id;
    } catch { return reply(401, { error: 'Please log in again' }); }

    // Read the role from the database so role changes apply at once
    const [found] = await db().execute('SELECT id, role FROM users WHERE id = ?', [id]);
    const me = found[0];
    if (!me) return reply(401, { error: 'Please log in again' });

    if (method === 'GET' && action === 'leaves') {
      const admin = me.role === 'admin';
      const [rows] = await db().execute(
        `SELECT l.*, u.name FROM leave_requests l JOIN users u ON u.id = l.user_id
         ${admin ? '' : 'WHERE l.user_id = ?'} ORDER BY l.id DESC`,
        admin ? [] : [me.id]);
      return reply(200, rows);
    }

    if (method === 'POST' && action === 'apply') {
      const { leave_type, from_date, to_date } = data;
      const reason = text(data.reason);
      if (!TYPES.includes(leave_type) || !isDate(from_date) || !isDate(to_date) ||
          !reason || reason.length > 500)
        return reply(400, { error: 'Fill in all fields correctly' });
      if (to_date < from_date) return reply(400, { error: 'To date is before From date' });
      const [clash] = await db().execute(
        `SELECT id FROM leave_requests WHERE user_id = ? AND status <> 'Rejected'
         AND from_date <= ? AND to_date >= ?`, [me.id, to_date, from_date]);
      if (clash.length) return reply(409, { error: 'You already have leave on these dates' });
      await db().execute(
        'INSERT INTO leave_requests (user_id, leave_type, from_date, to_date, reason) VALUES (?,?,?,?,?)',
        [me.id, leave_type, from_date, to_date, reason]);
      return reply(201, { ok: true });
    }

    if (method === 'POST' && action === 'decide') {
      if (me.role !== 'admin') return reply(403, { error: 'Admins only' });
      if (!['Approved', 'Rejected'].includes(data.status) || !Number.isInteger(data.id))
        return reply(400, { error: 'Invalid request' });
      const [r] = await db().execute(
        "UPDATE leave_requests SET status = ? WHERE id = ? AND status = 'Pending' AND user_id <> ?",
        [data.status, data.id, me.id]);
      if (!r.affectedRows) return reply(409, { error: 'Already decided, or it is your own request' });
      return reply(200, { ok: true });
    }

    return reply(404, { error: 'Not found' });
  } catch (e) {
    console.error(e);
    return reply(500, { error: 'Server error. Check the function logs.' });
  }
};
