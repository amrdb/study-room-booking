'use strict';
const express = require('express');
const path = require('node:path');
const db_ = require('./db');
const auth = require('./auth');
const rules = require('./rules');

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILS = 5;

// createApp is a factory so tests can pass a temp database and a fixed clock.
function createApp({ dbFile = path.join(__dirname, '..', 'data', 'studyroom.db'), now = () => new Date(), db } = {}) {
  const conn = db || db_.open(dbFile);
  db_.seed(conn);
  const app = express();
  const fails = new Map(); // username -> [timestamps]

  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; style-src 'self'; script-src 'self'; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
      'Cache-Control': req.path.startsWith('/api') ? 'no-store' : 'no-cache',
    });
    next();
  });
  app.use(express.json({ limit: '10kb' }));

  // Mutating requests must be JSON. A cross-site HTML form cannot send application/json (CSRF defence in depth).
  app.use('/api', (req, res, next) => {
    if (['POST', 'PATCH', 'PUT'].includes(req.method) && !req.is('application/json'))
      return res.status(415).json({ error: 'Content-Type must be application/json.' });
    next();
  });

  // Load the current user (if any) from the session cookie.
  app.use((req, res, next) => {
    const token = auth.parseCookies(req.headers.cookie)[auth.COOKIE];
    req.token = token;
    req.user = auth.userFromToken(conn, token);
    next();
  });

  const requireLogin = (req, res, next) =>
    req.user ? next() : res.status(401).json({ error: 'Please log in.' });

  const sendError = (res, code, error, details) => res.status(code).json(details ? { error, details } : { error });
  const parseId = (v) => (/^\d+$/.test(String(v)) ? Number(v) : null);

  // ---------- Auth ----------
  app.post('/api/auth/login', (req, res) => {
    const { username, password } = req.body || {};
    if (typeof username !== 'string' || typeof password !== 'string' || !username || !password)
      return sendError(res, 400, 'Username and password are required.');

    const key = username.toLowerCase();
    const recent = (fails.get(key) || []).filter((t) => Date.now() - t < LOGIN_WINDOW_MS);
    if (recent.length >= LOGIN_MAX_FAILS) return sendError(res, 429, 'Too many failed attempts. Try again later.');

    const row = conn.prepare('SELECT * FROM users WHERE username = ?').get(username);
    if (!row || !auth.verifyPassword(password, row.password_hash)) {
      recent.push(Date.now());
      fails.set(key, recent);
      return sendError(res, 401, 'Wrong username or password.'); // same message for both cases
    }
    fails.delete(key);
    const token = auth.createSession(conn, row.id);
    res.cookie(auth.COOKIE, token, { httpOnly: true, sameSite: 'strict', maxAge: auth.SESSION_MS, path: '/' });
    res.json({ user: { id: row.id, username: row.username, fullName: row.full_name, role: row.role } });
  });

  app.post('/api/auth/logout', (req, res) => {
    auth.destroySession(conn, req.token);
    res.clearCookie(auth.COOKIE, { path: '/' });
    res.json({ ok: true });
  });

  app.get('/api/me', (req, res) => res.json({ user: req.user }));

  // ---------- J1: browse rooms and availability ----------
  app.get('/api/rooms', (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const minRaw = req.query.minCapacity;
    let min = 0;
    if (minRaw !== undefined && minRaw !== '') {
      min = parseId(minRaw);
      if (min === null) return sendError(res, 400, 'minCapacity must be a whole number.');
    }
    const rooms = conn.prepare(
      `SELECT id, name, building, capacity, features FROM rooms
        WHERE capacity >= ? AND (name LIKE ? OR building LIKE ? OR features LIKE ?) ORDER BY building, name`)
      .all(min, `%${q}%`, `%${q}%`, `%${q}%`);
    res.json({ rooms });
  });

  app.get('/api/rooms/:id/availability', (req, res) => {
    const id = parseId(req.params.id);
    if (id === null) return sendError(res, 400, 'Invalid room id.');
    if (!rules.isDateString(req.query.date)) return sendError(res, 400, 'date must be YYYY-MM-DD.');
    const room = conn.prepare('SELECT id FROM rooms WHERE id = ?').get(id);
    if (!room) return sendError(res, 404, 'Room not found.');
    // No personal data is exposed: only the taken hours.
    const slots = conn.prepare(
      `SELECT start_hour AS startHour, end_hour AS endHour, status FROM bookings
        WHERE room_id = ? AND date = ? AND status IN ('pending','approved') ORDER BY start_hour`).all(id, req.query.date);
    res.json({ roomId: id, date: req.query.date, openHour: rules.OPEN_HOUR, closeHour: rules.CLOSE_HOUR, slots });
  });

  // ---------- Bookings ----------
  const BOOKING_SELECT = `SELECT b.id, b.room_id AS roomId, r.name AS roomName, b.user_id AS userId, u.username AS username,
      b.date, b.start_hour AS startHour, b.end_hour AS endHour, b.attendees, b.purpose, b.status, b.admin_note AS adminNote,
      b.created_at AS createdAt
    FROM bookings b JOIN rooms r ON r.id = b.room_id JOIN users u ON u.id = b.user_id`;

  app.get('/api/bookings', requireLogin, (req, res) => {
    const { status } = req.query;
    if (status !== undefined && status !== '' && !rules.STATUSES.includes(status))
      return sendError(res, 400, 'Unknown status filter.');
    const where = []; const args = [];
    if (req.user.role !== 'admin') { where.push('b.user_id = ?'); args.push(req.user.id); } // ownership
    if (status) { where.push('b.status = ?'); args.push(status); }
    const sql = `${BOOKING_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY b.date DESC, b.start_hour DESC`;
    res.json({ bookings: conn.prepare(sql).all(...args) });
  });

  // J2: create a booking
  app.post('/api/bookings', requireLogin, (req, res) => {
    const { value, errors } = rules.parseBookingInput(req.body);
    if (Object.keys(errors).length) return sendError(res, 400, 'Please fix the highlighted fields.', errors);

    const room = conn.prepare('SELECT * FROM rooms WHERE id = ?').get(value.roomId);
    if (!room) return sendError(res, 404, 'Room not found.');

    const ruleErrors = rules.checkBookingRules(value, room, rules.todayString(now()));
    if (Object.keys(ruleErrors).length) return sendError(res, 422, 'This booking breaks a room rule.', ruleErrors);

    const create = conn.transaction(() => {
      const today = rules.todayString(now());
      const active = conn.prepare(
        `SELECT COUNT(*) c FROM bookings WHERE user_id = ? AND status IN ('pending','approved') AND date >= ?`)
        .get(req.user.id, today).c;
      if (active >= rules.MAX_ACTIVE_BOOKINGS)
        return { code: 422, error: `You can have at most ${rules.MAX_ACTIVE_BOOKINGS} active bookings. Cancel one first.` };

      const clash = conn.prepare(
        `SELECT start_hour s, end_hour e FROM bookings WHERE room_id = ? AND date = ? AND status IN ('pending','approved')`)
        .all(value.roomId, value.date).find((b) => rules.overlaps(value.startHour, value.endHour, b.s, b.e));
      if (clash) return { code: 409, error: `That room is already booked from ${clash.s}:00 to ${clash.e}:00.` };

      const info = conn.prepare(
        `INSERT INTO bookings (room_id, user_id, date, start_hour, end_hour, attendees, purpose) VALUES (?,?,?,?,?,?,?)`)
        .run(value.roomId, req.user.id, value.date, value.startHour, value.endHour, value.attendees, value.purpose);
      return { id: info.lastInsertRowid };
    });
    const out = create();
    if (out.error) return sendError(res, out.code, out.error);
    const booking = conn.prepare(`${BOOKING_SELECT} WHERE b.id = ?`).get(out.id);
    res.status(201).location(`/api/bookings/${out.id}`).json({ booking });
  });

  // J3: approve / reject / cancel
  app.patch('/api/bookings/:id', requireLogin, (req, res) => {
    const id = parseId(req.params.id);
    if (id === null) return sendError(res, 400, 'Invalid booking id.');
    const row = conn.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
    // Students get 404 (not 403) for other people's bookings so ids cannot be probed.
    if (!row || (req.user.role !== 'admin' && row.user_id !== req.user.id)) return sendError(res, 404, 'Booking not found.');

    const { status, adminNote } = req.body || {};
    if (typeof status !== 'string') return sendError(res, 400, 'status is required.');
    if (adminNote !== undefined && (typeof adminNote !== 'string' || adminNote.length > 200))
      return sendError(res, 400, 'adminNote must be text of at most 200 characters.');

    const problem = rules.checkTransition({
      from: row.status, to: status, actorRole: req.user.role, isOwner: row.user_id === req.user.id, adminNote,
    });
    if (problem) return sendError(res, problem.code, problem.message);

    conn.prepare('UPDATE bookings SET status = ?, admin_note = ? WHERE id = ?')
      .run(status, typeof adminNote === 'string' ? adminNote.trim() : row.admin_note, id);
    res.json({ booking: conn.prepare(`${BOOKING_SELECT} WHERE b.id = ?`).get(id) });
  });

  // Delete: only finished records (rejected / cancelled) can be removed.
  app.delete('/api/bookings/:id', requireLogin, (req, res) => {
    const id = parseId(req.params.id);
    if (id === null) return sendError(res, 400, 'Invalid booking id.');
    const row = conn.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
    if (!row || (req.user.role !== 'admin' && row.user_id !== req.user.id)) return sendError(res, 404, 'Booking not found.');
    if (rules.ACTIVE.includes(row.status)) return sendError(res, 409, 'Cancel the booking before deleting it.');
    conn.prepare('DELETE FROM bookings WHERE id = ?').run(id);
    res.status(204).end();
  });

  app.use('/api', (req, res) => sendError(res, 404, 'No such API route.'));
  app.use(express.static(path.join(__dirname, '..', 'public')));

  // Malformed JSON and other errors become controlled responses (no stack traces).
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') return sendError(res, 400, 'Request body is not valid JSON.');
    if (err.type === 'entity.too.large') return sendError(res, 413, 'Request body is too large.');
    console.error(err);
    sendError(res, 500, 'Something went wrong on the server.');
  });

  app.locals.db = conn;
  return app;
}

module.exports = { createApp };
