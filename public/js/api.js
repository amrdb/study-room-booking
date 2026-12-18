// API module: the only place that talks to the server.
async function request(method, url, body) {
  const options = { method, headers: {}, credentials: 'same-origin' };
  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  const res = await fetch(url, options);
  const data = res.status === 204 ? null : await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error((data && data.error) || `Request failed (${res.status})`);
    err.status = res.status;
    err.details = (data && data.details) || {};
    throw err;
  }
  return data;
}

const qs = (params) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== '' && v != null) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : '';
};

export const api = {
  me: () => request('GET', '/api/me'),
  login: (username, password) => request('POST', '/api/auth/login', { username, password }),
  logout: () => request('POST', '/api/auth/logout', {}),
  rooms: (filter) => request('GET', `/api/rooms${qs(filter)}`),
  availability: (roomId, date) => request('GET', `/api/rooms/${roomId}/availability${qs({ date })}`),
  bookings: (status) => request('GET', `/api/bookings${qs({ status })}`),
  createBooking: (input) => request('POST', '/api/bookings', input),
  setStatus: (id, status, adminNote) => request('PATCH', `/api/bookings/${id}`, { status, adminNote }),
  deleteBooking: (id) => request('DELETE', `/api/bookings/${id}`),
};
