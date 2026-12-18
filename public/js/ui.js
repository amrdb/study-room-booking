// UI module: turns state into DOM. Uses createElement/textContent only, never innerHTML,
// so user-supplied text (purpose, notes) can never be interpreted as HTML.
import { state, hourSlots, summarize, hourLabel } from './state.js';

const $ = (id) => document.getElementById(id);

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === 'class') node.className = v;
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children) if (c != null) node.append(c);
  return node;
}

export function renderMessage() {
  const box = $('message');
  if (!state.message) { box.hidden = true; box.textContent = ''; return; }
  box.hidden = false;
  box.className = `message ${state.message.kind}`;
  box.textContent = state.message.text;
}

export function renderAccount() {
  const box = $('account');
  box.replaceChildren();
  if (state.user) {
    box.append(
      el('span', {}, `${state.user.fullName} (${state.user.role})`),
      el('button', { type: 'button', class: 'secondary', dataset: { action: 'logout' } }, 'Log out'),
    );
  } else {
    box.append(el('button', { type: 'button', class: 'secondary', dataset: { action: 'show-login' } }, 'Log in'));
  }
}

export function renderRooms() {
  const list = $('room-list');
  list.replaceChildren(...state.rooms.map((r) => el('li', { class: 'room' },
    el('h3', {}, r.name),
    el('span', { class: 'muted' }, `${r.building} · up to ${r.capacity} people`),
    el('span', {}, r.features || 'No special features'),
    el('button', { type: 'button', class: 'secondary', dataset: { action: 'pick-room', id: r.id } }, `Book ${r.name}`),
  )));
  $('room-count').textContent = state.rooms.length === 1 ? '1 room found.' : `${state.rooms.length} rooms found.`;

  const select = $('book-room');
  select.replaceChildren(
    el('option', { value: '' }, 'Choose a room'),
    ...state.rooms.map((r) => el('option', { value: r.id }, `${r.name} (max ${r.capacity})`)),
  );
  select.value = state.rooms.some((r) => String(r.id) === String(state.selectedRoomId)) ? String(state.selectedRoomId) : '';
}

export function renderHourSelects() {
  const start = $('book-start'); const end = $('book-end');
  const keepS = start.value; const keepE = end.value;
  start.replaceChildren(); end.replaceChildren();
  for (let h = 8; h < 20; h++) start.append(el('option', { value: h }, hourLabel(h)));
  for (let h = 9; h <= 20; h++) end.append(el('option', { value: h }, hourLabel(h)));
  start.value = keepS || '9'; end.value = keepE || '10';
}

export function renderAvailability() {
  const box = $('availability');
  if (!state.selectedRoomId || !state.date) {
    box.replaceChildren(el('p', { class: 'muted' }, 'Choose a room and a date to see free hours.'));
    return;
  }
  const slots = hourSlots(state.availability);
  if (!slots.length) { box.replaceChildren(el('p', { class: 'muted' }, 'Loading availability…')); return; }
  box.replaceChildren(...slots.map((s) => el('div', { class: `slot ${s.taken ? 'taken' : 'free'}` },
    `${hourLabel(s.hour)} ${s.taken ? 'taken' : 'free'}`)));
}

export function renderFieldErrors() {
  for (const f of ['roomId', 'date', 'startHour', 'endHour', 'attendees', 'purpose']) {
    const p = $(`err-${f}`);
    const msg = state.fieldErrors[f];
    p.hidden = !msg; p.textContent = msg || '';
    const input = document.querySelector(`#book-form [name="${f}"]`);
    if (msg) { input.setAttribute('aria-invalid', 'true'); input.setAttribute('aria-describedby', p.id); }
    else { input.removeAttribute('aria-invalid'); input.removeAttribute('aria-describedby'); }
  }
}

function bookingCard(b) {
  const isAdmin = state.user && state.user.role === 'admin';
  const actions = el('div', { class: 'booking-actions' });
  if (isAdmin && b.status === 'pending') {
    actions.append(
      el('div', { class: 'field' },
        el('label', { for: `note-${b.id}` }, 'Reason (required to reject)'),
        el('input', { id: `note-${b.id}`, maxlength: 200 })),
      el('button', { type: 'button', dataset: { action: 'approve', id: b.id } }, 'Approve'),
      el('button', { type: 'button', class: 'danger', dataset: { action: 'reject', id: b.id } }, 'Reject'),
    );
  }
  if (b.status === 'pending' || b.status === 'approved')
    actions.append(el('button', { type: 'button', class: 'secondary', dataset: { action: 'cancel', id: b.id } }, 'Cancel booking'));
  else
    actions.append(el('button', { type: 'button', class: 'danger', dataset: { action: 'delete', id: b.id } }, 'Delete record'));

  return el('li', { class: 'booking' },
    el('div', { class: 'booking-head' },
      el('h3', {}, `${b.roomName}: ${b.date}, ${hourLabel(b.startHour)} to ${hourLabel(b.endHour)}`),
      el('span', { class: `badge ${b.status}` }, b.status)),
    el('span', { class: 'muted' }, `${isAdmin ? `Booked by ${b.username} · ` : ''}${b.attendees} people`),
    el('span', {}, b.purpose),
    b.adminNote ? el('span', { class: 'muted' }, `Admin note: ${b.adminNote}`) : null,
    actions,
  );
}

export function renderBookings() {
  const section = $('bookings-section');
  section.hidden = !state.user;
  if (!state.user) return;
  $('bookings-title').textContent = state.user.role === 'admin' ? '3. All bookings' : '3. My bookings';
  const list = $('booking-list');
  list.replaceChildren(...state.bookings.map(bookingCard).filter(Boolean));
  const c = summarize(state.bookings);
  $('booking-summary').textContent = state.bookings.length
    ? `${state.bookings.length} shown: ${c.pending} pending, ${c.approved} approved, ${c.rejected} rejected, ${c.cancelled} cancelled.`
    : 'No bookings to show.';
}

export function renderAuthVisibility({ showLogin }) {
  $('login-section').hidden = !showLogin || !!state.user;
  const loggedIn = !!state.user;
  $('book-form').hidden = !loggedIn;
  $('book-login-hint').hidden = loggedIn;
}

export function renderAll(opts = { showLogin: false }) {
  renderAccount(); renderRooms(); renderAvailability(); renderFieldErrors();
  renderBookings(); renderAuthVisibility(opts); renderMessage();
}
