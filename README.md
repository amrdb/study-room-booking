# Study Room Booking

CSE362c / CSE5531 Web Design Concepts, Fall 2026 (ServiceHub project, domain: **study room booking**).

Students browse study rooms, request a booking, and an admin approves or rejects it. Built with Node.js, Express, SQLite and plain HTML/CSS/JavaScript (ES modules).

**Team**

| Name | ID |
|---|---|
| Amr Osama | 249049 |
| Abdelhamed Mohamed | 248233 |

## The three user journeys

| Journey | Who | What happens |
|---|---|---|
| **J1 Browse** | anyone | Search rooms by name, building or feature, filter by minimum capacity, and see which hours are free on a date. |
| **J2 Create** | logged-in student | Fill in the booking form. The browser sends `POST /api/bookings`; the server validates and applies the room rules, stores a *pending* booking, and the page shows it and the updated availability. |
| **J3 Review** | admin (and the owner for cancelling) | Admin approves, or rejects with a required reason. Students can cancel their own bookings. Finished records can be deleted. |

Full trace of J2: form submit event → state → `fetch` → Express route → parse → validate → overlap check inside a transaction → `INSERT` into SQLite → `201` JSON → state update → re-render.

## Prerequisites

- Node.js 22 or newer (tested with Node 22) and npm
- Nothing else: SQLite is embedded (`better-sqlite3`)

## Setup and run

```bash
npm install
npm test                       # 29 automated tests, should all pass
# choose the demo password (first start only, when the database is created)
SEED_PASSWORD='pick-a-password' npm start        # macOS / Linux / Git Bash
#   Windows PowerShell:  $env:SEED_PASSWORD='pick-a-password'; npm start
#   Windows cmd:         set SEED_PASSWORD=pick-a-password && npm start
```

Open <http://localhost:3000>. If you do not set `SEED_PASSWORD`, a random password is printed once in the terminal on first start.

Demo accounts (all use that one password): `admin` (admin), `student1`, `student2`.
The database file is `data/studyroom.db` (git-ignored). `npm run reset-db` deletes it; it is recreated and seeded on the next start. Set `PORT` to use another port.

## Business rules (enforced on the server)

- Open 08:00 to 20:00, whole hours, a booking is 1 to 3 hours, not in the past.
- Attendees cannot exceed the room capacity.
- No overlapping bookings in the same room (pending and approved both hold the slot; back-to-back is fine).
- A student can have at most 3 active (pending/approved, not past) bookings.
- Only an admin can approve or reject; rejecting needs a reason; only pending bookings can be approved or rejected; cancelled/rejected bookings cannot be revived.

## API summary

See [docs/api.md](docs/api.md) for every route, status code and example.

## Project layout

```
server/   app.js (routes) · rules.js (pure business rules) · db.js (schema, seed) · auth.js (hashing, sessions)
public/   index.html · css/styles.css · js/{api,state,ui,main}.js
test/     rules, API, security and persistence tests (node:test)
docs/     scope, API contract, security, diagnosis cases
evidence/ UI, HTTP, validation, quality and security evidence, defect before/after
```

## Tests and evidence

```bash
npm test                                           # unit + API + security + restart persistence
# browser journeys, accessibility and responsive checks (needs: npm install --no-save playwright, and Chrome or Chromium)
SEED_PASSWORD=<password> npm start   # on a fresh database, in another terminal
node evidence/ui_check.js http://localhost:3000 <password>
```

Evidence is stored in `evidence/` in folders `ui/`, `http/`, `validation/`, `quality/`, `security/` and `defects/` (index: `evidence/README.md`). Screenshots alone are not the evidence: each claim is backed by a test that checks the stored data.

## Known limitations

- Local use only (no HTTPS or production hosting); the session cookie is not marked `Secure` for that reason.
- No registration page: users are seeded. No email notifications. Times are whole hours.
- Login rate limiting is in memory, so it resets on restart.
