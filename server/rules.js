'use strict';
// Pure business rules for room booking. No HTTP, no database: easy to unit test.

const OPEN_HOUR = 8;
const CLOSE_HOUR = 20;
const MAX_HOURS = 3;
const MAX_ACTIVE_BOOKINGS = 3;

const STATUSES = ['pending', 'approved', 'rejected', 'cancelled'];
const ACTIVE = ['pending', 'approved'];

function isDateString(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function todayString(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

// Half-open intervals [start, end): 9-10 and 10-11 do NOT overlap.
function overlaps(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && aEnd > bStart;
}

// Shape and type checks. Returns { value, errors }. errors is {field: message}.
function parseBookingInput(body) {
  const errors = {};
  const b = body && typeof body === 'object' ? body : {};
  const roomId = Number(b.roomId);
  const startHour = Number(b.startHour);
  const endHour = Number(b.endHour);
  const attendees = Number(b.attendees);
  const purpose = typeof b.purpose === 'string' ? b.purpose.trim() : '';

  if (!Number.isInteger(roomId) || roomId < 1) errors.roomId = 'Choose a room.';
  if (!isDateString(b.date)) errors.date = 'Date must be a valid YYYY-MM-DD value.';
  if (!Number.isInteger(startHour)) errors.startHour = 'Start time must be a whole hour.';
  if (!Number.isInteger(endHour)) errors.endHour = 'End time must be a whole hour.';
  if (!Number.isInteger(attendees) || attendees < 1) errors.attendees = 'Attendees must be a whole number of at least 1.';
  if (purpose.length < 3 || purpose.length > 200) errors.purpose = 'Purpose must be 3 to 200 characters.';

  return { value: { roomId, date: b.date, startHour, endHour, attendees, purpose }, errors };
}

// Business rules that depend on context. Returns {field: message}.
function checkBookingRules(v, room, today) {
  const errors = {};
  if (v.date < today) errors.date = 'Bookings cannot be made in the past.';
  if (v.startHour < OPEN_HOUR || v.endHour > CLOSE_HOUR)
    errors.startHour = `Rooms are open ${OPEN_HOUR}:00 to ${CLOSE_HOUR}:00.`;
  if (v.endHour <= v.startHour) errors.endHour = 'End time must be after start time.';
  else if (v.endHour - v.startHour > MAX_HOURS)
    errors.endHour = `A booking can last at most ${MAX_HOURS} hours.`;
  if (v.attendees > room.capacity) errors.attendees = `This room holds at most ${room.capacity} people.`;
  return errors;
}

// Allowed status changes. Returns null if allowed, otherwise a reason string.
function checkTransition({ from, to, actorRole, isOwner, adminNote }) {
  if (!STATUSES.includes(to)) return { code: 400, message: 'Unknown status.' };
  if (to === 'pending') return { code: 409, message: 'A booking cannot go back to pending.' };

  if (to === 'cancelled') {
    if (!(isOwner || actorRole === 'admin')) return { code: 403, message: 'Only the owner or an admin can cancel.' };
    if (!ACTIVE.includes(from)) return { code: 409, message: `A ${from} booking cannot be cancelled.` };
    return null;
  }
  // approve / reject: admin only, from pending only
  if (actorRole !== 'admin') return { code: 403, message: 'Only an admin can approve or reject.' };
  if (from !== 'pending') return { code: 409, message: `Only pending bookings can be ${to}. This one is ${from}.` };
  if (to === 'rejected' && !(typeof adminNote === 'string' && adminNote.trim().length >= 3))
    return { code: 422, message: 'A reason (at least 3 characters) is required to reject a booking.' };
  return null;
}

module.exports = {
  OPEN_HOUR, CLOSE_HOUR, MAX_HOURS, MAX_ACTIVE_BOOKINGS, STATUSES, ACTIVE,
  isDateString, todayString, overlaps, parseBookingInput, checkBookingRules, checkTransition,
};
