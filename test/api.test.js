'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { start, validBooking } = require('./helpers');

let t; let student; let student2; let admin;
test.before(async () => {
  t = await start();
  student = (await t.login('student1')).cookie;
  student2 = (await t.login('student2')).cookie;
  admin = (await t.login('admin')).cookie;
});
test.after(() => t.close());

const count = (sql, ...a) => t.app.locals.db.prepare(sql).get(...a).c;

// ---------- J1: browse ----------
test('J1 rooms list, search and capacity filter', async () => {
  let r = await t.call('GET', '/api/rooms');
  assert.equal(r.status, 200); assert.equal(r.json.rooms.length, 6);
  r = await t.call('GET', '/api/rooms?q=projector');
  assert.deepEqual(r.json.rooms.map((x) => x.name).sort(), ['Project Lab', 'Seminar Room']);
  r = await t.call('GET', '/api/rooms?minCapacity=10');
  assert.ok(r.json.rooms.every((x) => x.capacity >= 10)); assert.equal(r.json.rooms.length, 2);
});
test('J1 negative: bad capacity and bad availability parameters give 400/404', async () => {
  assert.equal((await t.call('GET', '/api/rooms?minCapacity=abc')).status, 400);
  assert.equal((await t.call('GET', '/api/rooms/3/availability')).status, 400);
  assert.equal((await t.call('GET', '/api/rooms/abc/availability?date=2026-12-22')).status, 400);
  assert.equal((await t.call('GET', '/api/rooms/999/availability?date=2026-12-22')).status, 404);
});

// ---------- J2: create ----------
test('J2 create booking: 201, Location header, and the row really is stored', async () => {
  const r = await t.call('POST', '/api/bookings', { cookie: student, body: validBooking() });
  assert.equal(r.status, 201);
  assert.match(r.headers.get('location'), /^\/api\/bookings\/\d+$/);
  assert.equal(r.json.booking.status, 'pending');
  // A 201 alone is not proof: check the stored data.
  const row = t.app.locals.db.prepare('SELECT * FROM bookings WHERE id = ?').get(r.json.booking.id);
  assert.equal(row.room_id, 3); assert.equal(row.start_hour, 10); assert.equal(row.end_hour, 12);
  assert.equal(row.status, 'pending'); assert.equal(row.purpose, 'Study group');
});
test('J2 availability shows the taken hours but no personal data', async () => {
  const r = await t.call('GET', '/api/rooms/3/availability?date=2026-12-22');
  assert.deepEqual(r.json.slots.map((s) => [s.startHour, s.endHour]), [[10, 12]]);
  assert.equal(JSON.stringify(r.json).includes('student1'), false);
});
test('J2 validation (server side): each bad input is rejected with 400 and nothing is stored', async () => {
  const before = count('SELECT COUNT(*) c FROM bookings');
  const bad = [
    [{ date: '2026-13-40' }, 'date'], [{ date: 'tomorrow' }, 'date'], [{ startHour: 'ten' }, 'startHour'],
    [{ endHour: 10.5 }, 'endHour'], [{ attendees: 0 }, 'attendees'], [{ attendees: 'many' }, 'attendees'],
    [{ purpose: '' }, 'purpose'], [{ purpose: 'x'.repeat(201) }, 'purpose'], [{ roomId: 'abc' }, 'roomId'],
  ];
  for (const [over, field] of bad) {
    const r = await t.call('POST', '/api/bookings', { cookie: student, body: validBooking(over) });
    assert.equal(r.status, 400, JSON.stringify(over));
    assert.ok(r.json.details[field], `expected error on ${field}`);
  }
  assert.equal(count('SELECT COUNT(*) c FROM bookings'), before);
});
test('J2 malformed JSON, wrong content type and oversized body are controlled errors', async () => {
  assert.equal((await t.call('POST', '/api/bookings', { cookie: student, raw: '{bad', headers: { 'Content-Type': 'application/json' } })).status, 400);
  assert.equal((await t.call('POST', '/api/bookings', { cookie: student, raw: 'roomId=3', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } })).status, 415);
  const r = await t.call('POST', '/api/bookings', { cookie: student, body: validBooking({ purpose: 'x'.repeat(20000) }) });
  assert.equal(r.status, 413);
  assert.equal(r.text.includes('node_modules'), false); // no stack trace leaked
});

// ---------- Business rules ----------
test('BUSINESS RULE: overlapping booking is refused with 409 and not stored; back-to-back is allowed', async () => {
  const before = count('SELECT COUNT(*) c FROM bookings WHERE room_id = 3 AND date = ?', '2026-12-22');
  let r = await t.call('POST', '/api/bookings', { cookie: student2, body: validBooking({ startHour: 11, endHour: 13 }) });
  assert.equal(r.status, 409); assert.match(r.json.error, /already booked/);
  r = await t.call('POST', '/api/bookings', { cookie: student2, body: validBooking({ startHour: 9, endHour: 11 }) });
  assert.equal(r.status, 409);
  assert.equal(count('SELECT COUNT(*) c FROM bookings WHERE room_id = 3 AND date = ?', '2026-12-22'), before);
  r = await t.call('POST', '/api/bookings', { cookie: student2, body: validBooking({ startHour: 12, endHour: 14 }) });
  assert.equal(r.status, 201);   // 12:00 touches the end of 10-12, which is allowed
});
test('BUSINESS RULE: capacity, duration, hours and past dates give 422', async () => {
  const cases = [
    [{ roomId: 1, attendees: 3 }, 'attendees'], [{ startHour: 9, endHour: 13, date: '2026-12-23' }, 'endHour'],
    [{ startHour: 6, endHour: 8, date: '2026-12-23' }, 'startHour'], [{ date: '2026-12-19' }, 'date'],
    [{ startHour: 12, endHour: 11, date: '2026-12-23' }, 'endHour'],
  ];
  for (const [over, field] of cases) {
    const r = await t.call('POST', '/api/bookings', { cookie: student2, body: validBooking(over) });
    assert.equal(r.status, 422, JSON.stringify(over)); assert.ok(r.json.details[field]);
  }
});
test('BUSINESS RULE: a student may hold at most 3 active bookings', async () => {
  // student2 already has 1 active booking (12-14). Add two more, the 4th must fail.
  for (const d of ['2026-12-24', '2026-12-25']) {
    assert.equal((await t.call('POST', '/api/bookings', { cookie: student2, body: validBooking({ date: d }) })).status, 201);
  }
  const r = await t.call('POST', '/api/bookings', { cookie: student2, body: validBooking({ date: '2026-12-26' }) });
  assert.equal(r.status, 422); assert.match(r.json.error, /at most 3/);
});

// ---------- J3: review ----------
test('J3 admin approves; stored status changes; student cannot approve their own booking', async () => {
  const id = (await t.call('GET', '/api/bookings', { cookie: student })).json.bookings[0].id;
  let r = await t.call('PATCH', `/api/bookings/${id}`, { cookie: student, body: { status: 'approved' } });
  assert.equal(r.status, 403);
  assert.equal(count("SELECT COUNT(*) c FROM bookings WHERE id = ? AND status = 'pending'", id), 1);
  r = await t.call('PATCH', `/api/bookings/${id}`, { cookie: admin, body: { status: 'approved' } });
  assert.equal(r.status, 200); assert.equal(r.json.booking.status, 'approved');
  assert.equal(count("SELECT COUNT(*) c FROM bookings WHERE id = ? AND status = 'approved'", id), 1);
});
test('J3 rejecting needs a reason; the reason is stored', async () => {
  const id = (await t.call('GET', '/api/bookings?status=pending', { cookie: admin })).json.bookings[0].id;
  let r = await t.call('PATCH', `/api/bookings/${id}`, { cookie: admin, body: { status: 'rejected' } });
  assert.equal(r.status, 422);
  r = await t.call('PATCH', `/api/bookings/${id}`, { cookie: admin, body: { status: 'rejected', adminNote: 'Room closed for cleaning' } });
  assert.equal(r.status, 200);
  assert.equal(t.app.locals.db.prepare('SELECT admin_note n FROM bookings WHERE id = ?').get(id).n, 'Room closed for cleaning');
});
test('J3 invalid transitions: re-approving, reviving a rejected booking, unknown status', async () => {
  const all = (await t.call('GET', '/api/bookings', { cookie: admin })).json.bookings;
  const approved = all.find((b) => b.status === 'approved'); const rejected = all.find((b) => b.status === 'rejected');
  assert.equal((await t.call('PATCH', `/api/bookings/${approved.id}`, { cookie: admin, body: { status: 'approved' } })).status, 409);
  assert.equal((await t.call('PATCH', `/api/bookings/${rejected.id}`, { cookie: admin, body: { status: 'approved' } })).status, 409);
  assert.equal((await t.call('PATCH', `/api/bookings/${approved.id}`, { cookie: admin, body: { status: 'done' } })).status, 400);
  assert.equal((await t.call('PATCH', `/api/bookings/abc`, { cookie: admin, body: { status: 'approved' } })).status, 400);
  assert.equal((await t.call('PATCH', `/api/bookings/99999`, { cookie: admin, body: { status: 'approved' } })).status, 404);
});
test('J3 owner cancels; a cancelled slot becomes free again; delete only after cancel', async () => {
  const mine = (await t.call('GET', '/api/bookings', { cookie: student })).json.bookings.find((b) => b.status === 'approved');
  assert.equal((await t.call('DELETE', `/api/bookings/${mine.id}`, { cookie: student })).status, 409); // still active
  assert.equal((await t.call('PATCH', `/api/bookings/${mine.id}`, { cookie: student, body: { status: 'cancelled' } })).status, 200);
  const av = await t.call('GET', `/api/rooms/${mine.roomId}/availability?date=${mine.date}`);
  assert.equal(av.json.slots.some((s) => s.startHour === mine.startHour), false);
  assert.equal((await t.call('DELETE', `/api/bookings/${mine.id}`, { cookie: student })).status, 204);
  assert.equal(count('SELECT COUNT(*) c FROM bookings WHERE id = ?', mine.id), 0);
});
test('J3 cancel then rebook the same slot succeeds (state really freed)', async () => {
  const r = await t.call('POST', '/api/bookings', { cookie: student, body: validBooking() });
  assert.equal(r.status, 201);
});
