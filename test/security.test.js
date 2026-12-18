'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { start, validBooking, PASSWORD } = require('./helpers');

let t; let student; let student2; let admin;
test.before(async () => {
  t = await start();
  student = (await t.login('student1')).cookie; student2 = (await t.login('student2')).cookie; admin = (await t.login('admin')).cookie;
});
test.after(() => t.close());

test('SEC authentication: protected routes return 401 without a session', async () => {
  for (const [m, u] of [['GET', '/api/bookings'], ['POST', '/api/bookings'], ['PATCH', '/api/bookings/1'], ['DELETE', '/api/bookings/1']])
    assert.equal((await t.call(m, u, { body: m === 'GET' || m === 'DELETE' ? undefined : {} })).status, 401, `${m} ${u}`);
});
test('SEC login: wrong password and unknown user get the same 401 message', async () => {
  const a = await t.call('POST', '/api/auth/login', { body: { username: 'student1', password: 'nope' } });
  const b = await t.call('POST', '/api/auth/login', { body: { username: 'ghost', password: 'nope' } });
  assert.equal(a.status, 401); assert.equal(b.status, 401); assert.equal(a.json.error, b.json.error);
  assert.equal((await t.call('POST', '/api/auth/login', { body: { username: { $ne: 1 }, password: 'x' } })).status, 400);
});
test('SEC login rate limit: 5 failures lock the account for a while (429), even with the right password', async () => {
  for (let i = 0; i < 5; i++) await t.call('POST', '/api/auth/login', { body: { username: 'student2', password: 'wrong' } });
  const r = await t.call('POST', '/api/auth/login', { body: { username: 'student2', password: PASSWORD } });
  assert.equal(r.status, 429);
});
test('SEC session cookie is HttpOnly and SameSite=Strict; logout invalidates it', async () => {
  const { r } = await t.login('student1');
  const sc = r.headers.get('set-cookie');
  assert.match(sc, /HttpOnly/i); assert.match(sc, /SameSite=Strict/i);
  const { cookie } = await t.login('student1');
  assert.equal((await t.call('GET', '/api/bookings', { cookie })).status, 200);
  await t.call('POST', '/api/auth/logout', { cookie, body: {} });
  assert.equal((await t.call('GET', '/api/bookings', { cookie })).status, 401);
});
test('SEC passwords are stored as salted hashes, never plain text', () => {
  const rows = t.app.locals.db.prepare('SELECT password_hash h FROM users').all();
  for (const { h } of rows) { assert.match(h, /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/); assert.equal(h.includes(PASSWORD), false); }
  assert.notEqual(rows[0].h, rows[1].h); // same password, different salt
});
test('SEC authorization: a student cannot read, change or delete another student\'s booking', async () => {
  const mk = await t.call('POST', '/api/bookings', { cookie: student, body: validBooking({ roomId: 4 }) });
  const id = mk.json.booking.id;
  assert.equal((await t.call('GET', '/api/bookings', { cookie: student2 })).json.bookings.some((b) => b.id === id), false);
  assert.equal((await t.call('PATCH', `/api/bookings/${id}`, { cookie: student2, body: { status: 'cancelled' } })).status, 404);
  assert.equal((await t.call('DELETE', `/api/bookings/${id}`, { cookie: student2 })).status, 404);
  assert.equal(t.app.locals.db.prepare('SELECT status s FROM bookings WHERE id = ?').get(id).s, 'pending'); // unchanged
  assert.equal((await t.call('GET', '/api/bookings', { cookie: admin })).json.bookings.some((b) => b.id === id), true);
});
test('SEC SQL injection strings are treated as data', async () => {
  const evil = "x'; DROP TABLE bookings; --";
  assert.equal((await t.call('GET', `/api/rooms?q=${encodeURIComponent(evil)}`)).status, 200);
  assert.equal((await t.call('GET', `/api/bookings?status=${encodeURIComponent(evil)}`, { cookie: admin })).status, 400);
  const r = await t.call('POST', '/api/bookings', { cookie: student, body: validBooking({ roomId: 5, purpose: evil }) });
  assert.equal(r.status, 201); assert.equal(r.json.booking.purpose, evil); // stored literally
  assert.ok(t.app.locals.db.prepare("SELECT name FROM sqlite_master WHERE name = 'bookings'").get());
});
test('SEC stored XSS: markup is stored as text and the page never uses innerHTML', async () => {
  const fs = require('node:fs'); const path = require('node:path');
  const js = ['ui.js', 'main.js', 'api.js', 'state.js'].map((f) => fs.readFileSync(path.join(__dirname, '..', 'public', 'js', f), 'utf8')).join('\n').replace(/\/\/.*$/gm, '');
  assert.equal(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(/.test(js), false);
  const r = await t.call('GET', '/');
  assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal(/<script(?![^>]*src=)/i.test(r.text), false); // no inline scripts
});
test('SEC headers: no x-powered-by, nosniff, API responses not cached', async () => {
  const r = await t.call('GET', '/api/rooms');
  assert.equal(r.headers.get('x-powered-by'), null);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('cache-control'), 'no-store');
});
test('SEC users cannot be listed and the password hash never leaves the server', async () => {
  const me = await t.call('GET', '/api/me', { cookie: student });
  assert.equal(JSON.stringify(me.json).includes('scrypt'), false);
  assert.equal((await t.call('GET', '/api/users', { cookie: admin })).status, 404);
});
