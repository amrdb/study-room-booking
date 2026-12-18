# Security: threats, controls and the test that proves each

| Threat | Control in the code | Verified by |
|---|---|---|
| Passwords stolen from the database | scrypt with a random salt per user (`auth.js`) | `SEC passwords are stored as salted hashes` |
| Guessing passwords | 5 failed logins per username per 15 min give `429` | `SEC login rate limit` |
| Learning which usernames exist | same `401` message for unknown user and wrong password | `SEC login: wrong password and unknown user` |
| Session theft by script | cookie `HttpOnly`, `SameSite=Strict`, 2 h expiry, token stored only as SHA-256 hash | `SEC session cookie…` |
| Using the API without logging in | `requireLogin` on every booking route | `SEC authentication: … 401` |
| Reading or changing someone else's booking | ownership filter in SQL and `404` for foreign ids; admin-only approve/reject | `SEC authorization…`, `J3 … student cannot approve` |
| SQL injection | every query uses `?` parameters; status/ids validated first | `SEC SQL injection strings are treated as data` |
| Stored XSS | UI built with `createElement`/`textContent`, never `innerHTML`; CSP `script-src 'self'` | `SEC stored XSS…` and `ui_check.py` (payload shown as text, not run) |
| Cross-site request forgery | `SameSite=Strict` cookie plus JSON-only mutating routes (`415` otherwise) | `J2 malformed JSON, wrong content type…` |
| Oversized or malformed bodies | 10 kb limit, JSON parse errors become `400`/`413`, no stack traces | same test |
| Information leaks | no `X-Powered-By`, `nosniff`, `Cache-Control: no-store` on the API, hashes never returned | `SEC headers…`, `SEC users cannot be listed…` |

Not covered (out of scope for local use): HTTPS and `Secure` cookies, a CSRF token, account lockout that survives restarts, password reset.
