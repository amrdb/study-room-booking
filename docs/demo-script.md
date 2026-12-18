# Demo script (about 6 minutes)

**Before you start (2 minutes, do it before the session):**
1. `npm run reset-db` then `SEED_PASSWORD='<password>' npm start` (fresh data, port 3000).
2. Window A: normal browser window at <http://localhost:3000> (student). Window B: **private/incognito** window (admin). Both use the same address; separate windows keep separate sessions.
3. Open DevTools > Network in window A. Keep a terminal open next to the browser.

| Time | Say and do | What the audience should see |
|---|---|---|
| 0:00 | One sentence: "Study room booking: students request rooms, an admin approves. Node, Express, SQLite, plain JavaScript modules." | Home page |
| 0:30 | **J1 browse** (logged out). Search `whiteboard`, then minimum capacity `8`. | 6 rooms, then 3, then 2. The booking form is hidden until login. |
| 1:15 | **J2 create.** Log in as `student1`. Click "Book Group Room 1". Pick a date, 10:00 to 12:00, 4 people, purpose "Exam revision". Submit. | Pending booking appears; availability shows 10:00 and 11:00 taken. In Network: `POST /api/bookings` **201** with a `Location` header. |
| 2:30 | **Trace one request across all layers** (see the table below). | |
| 3:15 | **Business rules.** Try 11:00 to 13:00 in the same room and date. Then try 3 people in Quiet Pod A. | 409 "already booked from 10:00 to 12:00"; then 422 "holds at most 2 people". Nothing new is stored. |
| 4:00 | **J3 review.** Window B: log in as `admin`. Click Reject with an empty reason, then Approve. Back in window A: reload. | Reject refused (reason required); approved badge; student sees "approved" after reload. |
| 4:45 | **Persistence.** In the terminal press Ctrl+C, run `npm start` again, reload both windows. | Booking and status are still there. |
| 5:15 | **Evidence.** Run `npm test` (29 pass). Open the `evidence/` folder: `ui`, `http`, `validation`, `quality`, `security`, `defects`. | |
| 5:45 | **Diagnosis.** D1 (`null` text): API was correct, page was wrong, fixed with before/after images. D2: a screenshot of a free slot is not enough; we need the booking row, the original POST response and who changed the status. | |

## One request across the layers (everyone must be able to say this)

| Step | Where in the code | What happens |
|---|---|---|
| 1. Submit event | `public/js/main.js`, `#book-form` submit listener | `preventDefault`, read the form values |
| 2. Request | `public/js/api.js`, `createBooking` | `POST /api/bookings` JSON + session cookie |
| 3. Middleware | `server/app.js` | size limit, JSON content type, session lookup, `requireLogin` |
| 4. Validation | `server/rules.js`, `parseBookingInput` then `checkBookingRules` | 400 for malformed fields, 422 for rule violations |
| 5. Transaction | `server/app.js`, `conn.transaction` | booking limit, overlap check, `INSERT` (status pending) |
| 6. Response | `server/app.js` | read the row back, `201` + `Location` |
| 7. Render | `public/js/main.js` then `state.js` and `ui.js` | update state, reload list and availability, re-render |

## If something goes wrong
- **Port busy:** `PORT=3100 npm start` and use that address.
- **Forgot the password:** `npm run reset-db`, then start again with `SEED_PASSWORD` (all three users use it).
- **Browser shows the wrong user:** the two windows share cookies if both are normal windows; use a private window for the admin.
- **Offline fallback:** show `evidence/http/http-transcript.txt` and the screenshots in `evidence/ui/`.

## Individual defense: be ready for
- Draw the three layers and say which file does what (`docs`/report section 6).
- Explain why the overlap check and the insert are in one transaction.
- Explain 400 vs 422 vs 409.
- Show where a password is hashed and where a query uses `?`.
- Say which version you submit: the tag and commit hash from Appendix A of the report.
