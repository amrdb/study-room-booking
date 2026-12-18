'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const rules = require('../server/rules');

test('overlaps: touching intervals do not overlap, crossing ones do', () => {
  assert.equal(rules.overlaps(9, 10, 10, 11), false);
  assert.equal(rules.overlaps(9, 11, 10, 12), true);
  assert.equal(rules.overlaps(10, 12, 9, 13), true);
  assert.equal(rules.overlaps(8, 9, 12, 13), false);
});

test('isDateString rejects impossible dates', () => {
  assert.equal(rules.isDateString('2026-12-22'), true);
  assert.equal(rules.isDateString('2026-02-30'), false);
  assert.equal(rules.isDateString('22/12/2026'), false);
  assert.equal(rules.isDateString(20261222), false);
});

test('checkBookingRules: duration, opening hours, capacity, past date', () => {
  const room = { capacity: 4 };
  const ok = { date: '2026-12-22', startHour: 9, endHour: 11, attendees: 4 };
  assert.deepEqual(rules.checkBookingRules(ok, room, '2026-12-20'), {});
  assert.ok(rules.checkBookingRules({ ...ok, endHour: 13 }, room, '2026-12-20').endHour);      // 4 hours
  assert.ok(rules.checkBookingRules({ ...ok, startHour: 7 }, room, '2026-12-20').startHour);   // before opening
  assert.ok(rules.checkBookingRules({ ...ok, endHour: 21 }, room, '2026-12-20').startHour);    // after closing
  assert.ok(rules.checkBookingRules({ ...ok, attendees: 5 }, room, '2026-12-20').attendees);
  assert.ok(rules.checkBookingRules({ ...ok, date: '2026-12-19' }, room, '2026-12-20').date);
  assert.ok(rules.checkBookingRules({ ...ok, endHour: 9 }, room, '2026-12-20').endHour);
});

test('checkTransition: who may move a booking where', () => {
  const t = (o) => rules.checkTransition({ actorRole: 'student', isOwner: true, adminNote: '', ...o });
  assert.equal(t({ from: 'pending', to: 'cancelled' }), null);
  assert.equal(t({ from: 'approved', to: 'cancelled' }), null);
  assert.equal(t({ from: 'pending', to: 'approved' }).code, 403);
  assert.equal(t({ from: 'rejected', to: 'cancelled' }).code, 409);
  assert.equal(t({ from: 'approved', to: 'pending' }).code, 409);
  assert.equal(t({ from: 'pending', to: 'bogus' }).code, 400);
  assert.equal(t({ actorRole: 'admin', from: 'pending', to: 'approved' }), null);
  assert.equal(t({ actorRole: 'admin', from: 'pending', to: 'rejected' }).code, 422);          // reason required
  assert.equal(t({ actorRole: 'admin', from: 'pending', to: 'rejected', adminNote: 'Closed for cleaning' }), null);
  assert.equal(t({ actorRole: 'admin', from: 'approved', to: 'approved' }).code, 409);
});
