# Diagnosis cases

## D1: fixed defect, with before/after evidence (M2)

**Symptom.** In "My bookings", every booking without an admin note showed the word `null` between the purpose and the buttons.
**Initial evidence.** `evidence/defects/D1_before.png` and the card text `… Study | null | Cancel booking`.
**Hypotheses.** (a) the server sends the text "null", (b) the render code prints a missing value.
**Investigation.** `GET /api/bookings` returns `"adminNote": ""` and the card builder passes `null` as a child when there is no note. The helper `el()` calls `node.append(child)`, and `append(null)` inserts the text "null". So hypothesis (b).
**Root cause.** `public/js/ui.js`, function `el`: children that are `null` were not skipped.
**Fix.** `for (const c of children) if (c != null) node.append(c);`
**After evidence.** `evidence/defects/D1_after.png`; `python3 evidence/defect_null_text.py` replays the old and new `ui.js` and checks the word is gone.

## D2: insufficient-evidence case (M4)

**Report.** A student says: "I booked Group Room 1 for Tuesday 10:00 to 12:00, but when I arrived someone else was in the room."
**Initial evidence.** One screenshot of the availability grid for that room on Tuesday showing 10:00 and 11:00 as *free*.

**Why this is not enough to find the cause.** The grid only lists *pending and approved* bookings, so "free" is consistent with several different stories:

1. the booking was **rejected** or **cancelled** (by an admin or by the student), so the slot was correctly released;
2. the booking was made for a **different date** or **different room** than the student remembers;
3. the booking was **never saved** (the POST returned `400/409/422` and the student missed the message);
4. a **real defect**: an approved booking was lost or changed incorrectly.

Only story 4 is a software bug, and the screenshot cannot separate it from 1 to 3.

**Further evidence needed (and how to get it).**

| Evidence | Why | How |
|---|---|---|
| The booking row(s) for that student | status, date, room, `admin_note` tell stories 1 and 2 apart | admin view, or `GET /api/bookings` as admin; or `SELECT id,room_id,date,start_hour,end_hour,status,admin_note,created_at FROM bookings WHERE user_id = ? ORDER BY id DESC` |
| The response to the original `POST /api/bookings` | `201` vs `409`/`422` decides story 3 | browser DevTools Network tab (HAR export) or server request log |
| When the status last changed and who changed it | separates admin action from a bug | add a status-history table or log line (listed in next actions) |
| Whether the database file was reset or restored | a reset would lose rows | file timestamp, restart log |

**Decision rule.** If a row with `status='approved'` for that room/date exists and the grid still shows it free, that is a defect in the availability query; if the row is `rejected`/`cancelled`/missing, the system behaved correctly and the cause is process or communication. Current limitation: the app does not record *who* changed a status or *when*, so story 1 cannot be fully proven. This is recorded as an open item.

## Open defects and next actions
- No status history (who/when) for bookings.
- Login rate limit is in memory only.
- Times are whole hours only.
