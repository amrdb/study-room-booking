// State module: one explicit state object plus pure functions that derive data from it.
export const state = {
  user: null,
  rooms: [],
  roomFilter: { q: '', minCapacity: '' },
  selectedRoomId: '',
  date: '',
  availability: null,   // { openHour, closeHour, slots: [...] } for selected room + date
  bookings: [],
  bookingFilter: '',
  fieldErrors: {},
  message: null,        // { kind: 'ok' | 'error', text }
};

export function setMessage(kind, text) { state.message = text ? { kind, text } : null; }

// Derived data: one entry per open hour, flagged free or taken.
export function hourSlots(availability) {
  if (!availability) return [];
  const taken = new Set();
  for (const s of availability.slots) for (let h = s.startHour; h < s.endHour; h++) taken.add(h);
  const out = [];
  for (let h = availability.openHour; h < availability.closeHour; h++) out.push({ hour: h, taken: taken.has(h) });
  return out;
}

export function summarize(bookings) {
  const counts = { pending: 0, approved: 0, rejected: 0, cancelled: 0 };
  for (const b of bookings) counts[b.status] += 1;
  return counts;
}

export const hourLabel = (h) => `${String(h).padStart(2, '0')}:00`;
export function todayString(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
