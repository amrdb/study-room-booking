// Controller: events -> state -> (server) -> render. Event delegation for repeated buttons.
import { api } from './api.js';
import { state, setMessage, todayString } from './state.js';
import * as ui from './ui.js';

let showLogin = false;
const $ = (id) => document.getElementById(id);
const draw = () => ui.renderAll({ showLogin });

async function guard(fn) {
  try { await fn(); }
  catch (err) {
    if (err.status === 401) { state.user = null; state.bookings = []; showLogin = true; }
    setMessage('error', err.message);
  }
  draw();
}

async function loadRooms() { state.rooms = (await api.rooms(state.roomFilter)).rooms; }
async function loadBookings() { state.bookings = state.user ? (await api.bookings(state.bookingFilter)).bookings : []; }
async function loadAvailability() {
  if (!state.selectedRoomId || !state.date) { state.availability = null; return; }
  state.availability = await api.availability(state.selectedRoomId, state.date);
}

// ---- Events ----
$('login-form').addEventListener('submit', (e) => {
  e.preventDefault();
  guard(async () => {
    const { user } = await api.login($('login-username').value.trim(), $('login-password').value);
    state.user = user; showLogin = false; $('login-form').reset();
    setMessage('ok', `Welcome, ${user.fullName}.`);
    await loadBookings();
  });
});

$('room-filter').addEventListener('submit', (e) => {
  e.preventDefault();
  state.roomFilter = { q: $('room-q').value.trim(), minCapacity: $('room-capacity').value };
  setMessage(null);
  guard(loadRooms);
});

$('book-room').addEventListener('change', (e) => {
  state.selectedRoomId = e.target.value; state.fieldErrors = {};
  guard(loadAvailability);
});
$('book-date').addEventListener('change', (e) => {
  state.date = e.target.value; state.fieldErrors = {};
  guard(loadAvailability);
});

$('book-form').addEventListener('submit', (e) => {
  e.preventDefault();
  state.fieldErrors = {}; setMessage(null);
  const form = e.target;
  const input = {
    roomId: form.roomId.value, date: form.date.value, startHour: form.startHour.value,
    endHour: form.endHour.value, attendees: form.attendees.value, purpose: form.purpose.value,
  };
  guard(async () => {
    try {
      await api.createBooking(input);
    } catch (err) {
      state.fieldErrors = err.details || {};
      throw err;
    }
    setMessage('ok', 'Booking requested. An admin will review it.');
    form.purpose.value = '';
    await Promise.all([loadBookings(), loadAvailability()]);
  });
});

$('booking-status').addEventListener('change', (e) => {
  state.bookingFilter = e.target.value;
  guard(loadBookings);
});

// One listener handles every button (L04: bubbling and delegation).
document.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;
  const { action, id } = btn.dataset;
  setMessage(null);

  if (action === 'show-login') { showLogin = true; draw(); $('login-username').focus(); return; }
  if (action === 'logout') {
    guard(async () => { await api.logout(); state.user = null; state.bookings = []; setMessage('ok', 'Logged out.'); });
    return;
  }
  if (action === 'pick-room') {
    state.selectedRoomId = id; state.fieldErrors = {};
    guard(async () => { await loadAvailability(); });
    $('book-room').value = id;
    $('book-section').scrollIntoView({ behavior: 'smooth' });
    return;
  }
  const refresh = () => Promise.all([loadBookings(), loadAvailability()]);
  if (action === 'approve') guard(async () => { await api.setStatus(id, 'approved'); setMessage('ok', 'Booking approved.'); await refresh(); });
  if (action === 'reject') guard(async () => {
    await api.setStatus(id, 'rejected', document.getElementById(`note-${id}`).value);
    setMessage('ok', 'Booking rejected.'); await refresh();
  });
  if (action === 'cancel') guard(async () => { await api.setStatus(id, 'cancelled'); setMessage('ok', 'Booking cancelled.'); await refresh(); });
  if (action === 'delete') guard(async () => { await api.deleteBooking(id); setMessage('ok', 'Record deleted.'); await loadBookings(); });
});

// ---- Startup ----
(async function init() {
  const today = todayString();
  $('book-date').min = today; $('book-date').value = today; state.date = today;
  ui.renderHourSelects();
  await guard(async () => {
    state.user = (await api.me()).user;
    await Promise.all([loadRooms(), loadBookings()]);
  });
})();
