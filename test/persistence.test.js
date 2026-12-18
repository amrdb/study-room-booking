'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os'); const fs = require('node:fs'); const path = require('node:path');
const { start, validBooking } = require('./helpers');

test('PERSISTENCE: a booking and its approval survive a full server restart', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rooms-')), 'restart.db');

  let t = await start({ dbFile: file });
  const student = (await t.login('student1')).cookie; const admin = (await t.login('admin')).cookie;
  const id = (await t.call('POST', '/api/bookings', { cookie: student, body: validBooking() })).json.booking.id;
  await t.call('PATCH', `/api/bookings/${id}`, { cookie: admin, body: { status: 'approved' } });
  t.app.locals.db.close(); await t.close();            // stop the server completely

  t = await start({ dbFile: file });                   // brand new process state, same file
  const admin2 = (await t.login('admin')).cookie;      // sessions are in the DB, but log in fresh anyway
  const list = (await t.call('GET', '/api/bookings', { cookie: admin2 })).json.bookings;
  assert.equal(list.length, 1); assert.equal(list[0].id, id); assert.equal(list[0].status, 'approved');
  // and seeding did not duplicate rooms or users
  assert.equal((await t.call('GET', '/api/rooms')).json.rooms.length, 6);
  t.app.locals.db.close(); await t.close();
});
