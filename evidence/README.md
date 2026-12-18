# Evidence index

Each folder answers one question. Nothing here replaces the stored-data checks inside the tests; screenshots are only a view of what the tests and scripts already verified.

| Folder | What it proves | How it was produced (repeat it yourself) |
|---|---|---|
| `ui/` | J1 to J3 work in a real browser; keyboard use, labels, focus outline, no horizontal scroll at 360/768/1200 px, XSS payload shown as text. 24 checks in `ui_results.json` + screenshots. | `python3 evidence/ui_check.py http://localhost:3000 <password>` (fresh database) |
| `http/` | The real HTTP conversation of one complete journey: methods, URLs, status codes, bodies. | `node evidence/collect_http.js` |
| `validation/` | Every bad input is refused by the server with the right status (400, 404, 409, 413, 415, 422). | `node evidence/collect_http.js` |
| `quality/` | All 29 automated tests (rules, API incl. business rules, security, restart persistence). Regression evidence: re-run before every tag. | `npm test`, saved with the spec reporter |
| `security/` | The 10 security tests, one per control in `docs/security.md`. | `node --test --test-reporter=spec test/security.test.js` |
| `defects/` | D1 before/after screenshots of the fixed `null` text defect. | `python3 evidence/defect_null_text.py` |
