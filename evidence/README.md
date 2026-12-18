# Evidence index

Each folder answers one question. Nothing here replaces the stored-data checks inside the tests; screenshots are only a view of what the tests and scripts already verified.

| Folder | What it proves | How it was produced (repeat it yourself) |
|---|---|---|
| `ui/` | J1 to J3 work in a real browser; keyboard use, labels, focus outline, no horizontal scroll at 360/768/1200 px, XSS payload shown as text. 24 checks in `ui_results.json` + screenshots. | `node evidence/ui_check.js http://localhost:3000 <password>` (fresh database) |
| `http/` | The real HTTP conversation of one complete journey: methods, URLs, status codes, bodies. | `node evidence/collect_http.js` |
| `validation/` | Every bad input is refused by the server with the right status (400, 404, 409, 413, 415, 422). | `node evidence/collect_http.js` |
| `quality/` | All 29 automated tests (rules, API incl. business rules, security, restart persistence). Regression evidence: re-run before every tag. | `npm test`, saved with the spec reporter |
| `security/` | The 10 security tests, one per control in `docs/security.md`. | `node --test --test-reporter=spec test/security.test.js` |
| `defects/` | D1 before/after screenshots of the fixed `null` text defect. | `node evidence/defect_null_text.js` |

## What each file shows

| File | What it shows |
|---|---|
| `ui/01_browse_wide.png` | J1: rooms filtered by feature and capacity; the booking form is hidden until login. |
| `ui/02_validation_error.png` | J2: an empty purpose is refused and the error appears next to the field. |
| `ui/03_conflict_message.png` | J2: an overlapping booking is refused (409) and the grid shows 10:00 and 11:00 taken. |
| `ui/04_admin_approved.png` | J3: the admin approved the booking. |
| `ui/05_narrow_360.png`, `ui/06_narrow_loggedin.png` | Layout at 360 px width, no horizontal scrolling. |
| `ui/ui_results.json` | The 24 browser checks with PASS or FAIL. |
| `http/http-transcript.txt` | Requests and responses of one complete journey. |
| `validation/validation-matrix.txt` | Each bad input, the status code expected and the one received. |
| `quality/test-results.txt` | Output of all 29 tests. |
| `security/security-tests.txt` | Output of the 10 security tests. |
| `defects/D1_before.png`, `defects/D1_after.png` | Defect D1 (the word "null" under a booking): before and after the fix. |

**About the odd purpose text.** In the `ui/` screenshots the booking purpose reads `<img src=x onerror=window.__pwned=1>Study`. This is a deliberate security test (stored XSS): the browser check types an attack string into the form and checks that the page shows it as plain text and does not run it. It is not a bug and it is not related to defect D1. The D1 pictures use an ordinary booking ("Exam revision").
