# HTTP contract

All bodies are JSON. Mutating requests must send `Content-Type: application/json` (else `415`). Errors look like `{ "error": "message", "details": { "field": "message" } }` (`details` only for field problems). Session cookie: `sid` (HttpOnly, SameSite=Strict, 2 hours).

| Method and path | Auth | Success | Errors |
|---|---|---|---|
| `POST /api/auth/login` `{username,password}` | none | `200` `{user}` + cookie | `400` missing/not text, `401` wrong credentials, `429` after 5 failures in 15 min |
| `POST /api/auth/logout` | any | `200` | |
| `GET /api/me` | none | `200` `{user}` (`null` if logged out) | |
| `GET /api/rooms?q=&minCapacity=` | none | `200` `{rooms}` | `400` bad capacity |
| `GET /api/rooms/:id/availability?date=YYYY-MM-DD` | none | `200` `{openHour,closeHour,slots}` (no personal data) | `400` bad id/date, `404` no room |
| `GET /api/bookings?status=` | login | `200` `{bookings}` (students: own only; admin: all) | `400` bad status, `401` |
| `POST /api/bookings` `{roomId,date,startHour,endHour,attendees,purpose}` | login | `201` + `Location`, `{booking}` (status `pending`) | `400` malformed fields, `401`, `404` room, `409` overlap, `413` too large, `415`, `422` room rule or booking limit |
| `PATCH /api/bookings/:id` `{status, adminNote?}` | login | `200` `{booking}` | `400`, `401`, `403` not allowed for role, `404` (also for other people's bookings), `409` invalid transition, `422` reject without reason |
| `DELETE /api/bookings/:id` | owner or admin | `204` | `401`, `404`, `409` still active |

Status codes follow one pattern: **400** the request is malformed, **422** it is well formed but breaks a business rule, **409** it conflicts with the current stored state.

Allowed status changes: `pending → approved | rejected` (admin only), `pending | approved → cancelled` (owner or admin). Nothing returns to `pending`.
