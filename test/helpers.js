'use strict';
const { createApp } = require('../server/app');

const PASSWORD = 'Test-Pass-123';
const FIXED_NOW = new Date(2026, 11, 20, 10, 0, 0); // 2026-12-20 local, so dates are deterministic

// Starts the real app on a random port with its own database file (or in-memory).
async function start({ dbFile = ':memory:', db } = {}) {
  process.env.SEED_PASSWORD = PASSWORD;
  const app = createApp({ dbFile, db, now: () => FIXED_NOW });
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;

  async function call(method, url, { body, cookie, raw, headers } = {}) {
    const res = await fetch(base + url, {
      method,
      headers: { ...(body !== undefined && !raw ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers },
      body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null; try { json = JSON.parse(text); } catch { /* not json */ }
    return { status: res.status, json, text, headers: res.headers };
  }
  async function login(username) {
    const r = await call('POST', '/api/auth/login', { body: { username, password: PASSWORD } });
    const cookie = (r.headers.get('set-cookie') || '').split(';')[0];
    return { cookie, r };
  }
  const close = () => new Promise((r) => server.close(r));
  return { app, base, call, login, close };
}

const validBooking = (over = {}) => ({ roomId: 3, date: '2026-12-22', startHour: 10, endHour: 12, attendees: 4, purpose: 'Study group', ...over });

module.exports = { start, validBooking, PASSWORD, FIXED_NOW };
