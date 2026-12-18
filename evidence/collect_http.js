'use strict';
// Produces evidence/http/http-transcript.txt and evidence/validation/validation-matrix.txt
// by calling the real application (temporary in-memory database, fixed date 2026-12-20).
// Usage: node evidence/collect_http.js
const fs = require('node:fs'); const path = require('node:path');
process.env.SEED_PASSWORD = 'Evidence-Run-1';
const { createApp } = require('../server/app');

const NOW = new Date(2026, 11, 20, 10, 0, 0);
const app = createApp({ dbFile: ':memory:', now: () => NOW });
const server = app.listen(0, async () => {
  const base = `http://127.0.0.1:${server.address().port}`;
  const log = [];
  async function call(label, method, url, { body, cookie, raw, ct } = {}) {
    const res = await fetch(base + url, {
      method,
      headers: { ...(body !== undefined || raw !== undefined ? { 'Content-Type': ct || 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
      body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    const entry = { label, method, url, status: res.status, location: res.headers.get('location'), body: text.slice(0, 400) };
    log.push(entry); return { res, entry, json: (() => { try { return JSON.parse(text); } catch { return null; } })() };
  }
  const login = async (u) => {
    const r = await call(`login as ${u}`, 'POST', '/api/auth/login', { body: { username: u, password: 'Evidence-Run-1' } });
    return r.res.headers.get('set-cookie').split(';')[0];
  };
  const good = { roomId: 3, date: '2026-12-22', startHour: 10, endHour: 12, attendees: 4, purpose: 'Study group' };

  // ---------- HTTP transcript: one complete journey ----------
  await call('J1 list rooms', 'GET', '/api/rooms');
  await call('J1 search "projector"', 'GET', '/api/rooms?q=projector');
  const student = await login('student1'); const admin = await login('admin');
  await call('J1 availability before booking', 'GET', '/api/rooms/3/availability?date=2026-12-22');
  const c = await call('J2 create booking', 'POST', '/api/bookings', { body: good, cookie: student });
  await call('J1 availability after booking', 'GET', '/api/rooms/3/availability?date=2026-12-22');
  await call('J2 overlapping booking is refused', 'POST', '/api/bookings', { body: { ...good, startHour: 11, endHour: 13 }, cookie: student });
  const id = c.json.booking.id;
  await call('J3 student tries to approve own booking', 'PATCH', `/api/bookings/${id}`, { body: { status: 'approved' }, cookie: student });
  await call('J3 admin approves', 'PATCH', `/api/bookings/${id}`, { body: { status: 'approved' }, cookie: admin });
  await call('J3 admin approves again (invalid transition)', 'PATCH', `/api/bookings/${id}`, { body: { status: 'approved' }, cookie: admin });
  await call('J3 student cancels', 'PATCH', `/api/bookings/${id}`, { body: { status: 'cancelled' }, cookie: student });
  await call('J3 delete finished record', 'DELETE', `/api/bookings/${id}`, { cookie: student });
  await call('no session', 'GET', '/api/bookings');
  const t1 = log.map((e) => `### ${e.label}\n${e.method} ${e.url}\n=> ${e.status}${e.location ? '  Location: ' + e.location : ''}\n${e.body}\n`).join('\n');
  fs.writeFileSync(path.join(__dirname, 'http', 'http-transcript.txt'),
    `HTTP transcript of one full journey (J1, J2, J3), produced by evidence/collect_http.js on ${NOW.toISOString().slice(0, 10)} (fixed test date)\n\n` + t1);

  // ---------- Validation matrix ----------
  log.length = 0;
  const cases = [
    ['valid input (control)', {}, 201], ['date not a real date', { date: '2026-02-30' }, 400], ['date wrong format', { date: '22/12/2026' }, 400],
    ['start hour not a number', { startHour: 'ten' }, 400], ['end hour not whole', { endHour: 10.5 }, 400], ['attendees zero', { attendees: 0 }, 400],
    ['attendees text', { attendees: 'many' }, 400], ['purpose empty', { purpose: '' }, 400], ['purpose too long (201)', { purpose: 'x'.repeat(201) }, 400],
    ['room id not a number', { roomId: 'abc' }, 400], ['room does not exist', { roomId: 999 }, 404],
    ['more people than capacity (room 1 holds 2)', { roomId: 1, attendees: 3, date: '2026-12-23' }, 422], ['4 hours long', { date: '2026-12-24', startHour: 9, endHour: 13 }, 422],
    ['before opening (07:00)', { date: '2026-12-24', startHour: 7, endHour: 9 }, 422], ['after closing (21:00)', { date: '2026-12-24', startHour: 19, endHour: 21 }, 422],
    ['end before start', { date: '2026-12-24', startHour: 12, endHour: 11 }, 422], ['date in the past', { date: '2026-12-19' }, 422],
    ['overlaps the control booking', { startHour: 11, endHour: 13 }, 409], ['back-to-back is allowed', { startHour: 12, endHour: 14 }, 201],
  ];
  const rows = [];
  const s2 = await login('student2');
  for (const [name, over, expected] of cases) {
    const r = await call(name, 'POST', '/api/bookings', { body: { ...good, ...over }, cookie: name.includes('control') || name.includes('back-to-back') || name.includes('overlaps') ? student : s2 });
    const msg = (() => { const j = JSON.parse(r.entry.body.length < 400 ? r.entry.body : '{}' ); return j.error ? j.error + (j.details ? ' ' + JSON.stringify(j.details) : '') : '(created)'; })();
    rows.push(`${r.entry.status === expected ? 'PASS' : 'FAIL'}  expected ${expected}  got ${r.entry.status}  ${name}  ->  ${msg}`);
  }
  const raw = [
    ['malformed JSON', await call('x', 'POST', '/api/bookings', { raw: '{bad', cookie: s2 }), 400],
    ['form-encoded body (CSRF defence)', await call('x', 'POST', '/api/bookings', { raw: 'roomId=3', ct: 'application/x-www-form-urlencoded', cookie: s2 }), 415],
    ['body larger than 10 kb', await call('x', 'POST', '/api/bookings', { body: { ...good, purpose: 'x'.repeat(20000) }, cookie: s2 }), 413],
    ['reject without a reason', null, 422],
  ];
  for (const [name, r, expected] of raw) {
    if (!r) continue;
    rows.push(`${r.entry.status === expected ? 'PASS' : 'FAIL'}  expected ${expected}  got ${r.entry.status}  ${name}`);
  }
  const pend = await call('p', 'POST', '/api/bookings', { body: { ...good, date: '2026-12-28' }, cookie: s2 });
  const rej = await call('reject without reason', 'PATCH', `/api/bookings/${pend.json.booking.id}`, { body: { status: 'rejected' }, cookie: admin });
  rows.push(`${rej.entry.status === 422 ? 'PASS' : 'FAIL'}  expected 422  got ${rej.entry.status}  reject without a reason`);
  const out = `Validation matrix: every bad input is refused by the SERVER with a controlled status (400 malformed, 422 rule broken, 409 conflict).\nProduced by evidence/collect_http.js. Stored data is checked separately in test/api.test.js.\n\n` + rows.join('\n') + '\n';
  fs.writeFileSync(path.join(__dirname, 'validation', 'validation-matrix.txt'), out);
  console.log(out);
  const fails = rows.filter((r) => r.startsWith('FAIL')).length;
  server.close(); process.exit(fails ? 1 : 0);
});
