# One-page scope (M0)

**Domain:** study room booking for a university library and engineering building.
**Users:** students (request and cancel their own bookings), admin (reviews every booking).
**In scope:** J1 browse/search/availability, J2 create booking, J3 approve/reject/cancel/delete, login with roles, persistent SQLite storage, server-side validation, tests.
**Out of scope:** self-registration, email, recurring bookings, payments, production hosting.
**Data:** `users`, `rooms`, `bookings`, `sessions` (see `server/db.js`). Bookings reference one room and one user.
**Definition of done:** the three journeys run from a fresh clone using the README, and each rule in the README has a test that checks stored data.
