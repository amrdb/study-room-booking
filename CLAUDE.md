# Handoff notes for Claude Code

## Project
Study Room Booking web app for CSE362c / CSE5531 (Web Design Concepts, Dr. Ahmed Ayoub, MSA University, Fall 2026).
Team: Amr Osama (249049), Abdelhamed Mohamed (248233). Course rules: `docs/course/Project_Rules_and_Milestones.docx`; report template: `docs/course/Project_Report_Template_2026.docx` (its "Smart Farming Dashboard" text is only a sample).
Total grade 10 marks. Every student must be able to explain their own work and a full browser-to-database journey.

## Stack and commands
Node 22+, Express 5, better-sqlite3, plain HTML/CSS/JS ES modules (no front-end framework).
- `npm install` (a `.npmrc` skips native compile on purpose; do not remove it)
- `npm test` runs 29 tests (rules, API, security, restart persistence)
- `SEED_PASSWORD=... npm start`, then http://localhost:3000. Users: admin, student1, student2 (all share the seed password)
- Browser checks: `python3 evidence/ui_check.py <url> <password>` (needs Playwright + Chrome, fresh database)

## Layout
`server/` rules.js (pure business rules), app.js (routes), db.js, auth.js · `public/` index.html, css, js/{api,state,ui,main}.js · `test/` · `docs/` (scope, api, security, diagnosis) · `evidence/`.

## Done (tagged v0.1-m4)
J1 browse, J2 create, J3 review; server-side validation; SQLite persistence; auth and roles; security controls with tests; accessibility and responsive checks; defect D1 fixed with before/after evidence; written insufficient-evidence case D2.

## Still to do
1. Final report following the course template sections, with API/validation, data, quality and security tests, diagnosis, limitations and **individual contributions** (ask the team who did what; do not invent it). Cover page needs both students' names, IDs and emails (ask for the emails).
2. Presentation slides and a concise demo script walking J1, J2, J3 and one cross-layer trace.
3. Team's own contribution to the Git history (keep committing real changes; do not rewrite history). Set the real `git config user.email`, push to GitHub.
4. Re-run `npm test` and `evidence/ui_check.py` after any change, refresh `evidence/test-results.txt`, then tag the final version (e.g. `v1.0`) and record the tag/hash in the report.
5. Optional: status history table (who/when) for bookings, listed as an open defect in `docs/diagnosis.md`.

## Rules to keep
- Server-side validation is mandatory; never rely on browser checks alone. Data must stay in SQLite, not memory.
- No secrets or passwords in the repo. Never use `innerHTML`; build DOM with `createElement`/`textContent`.
- A passing HTTP status is not proof: tests must check stored data.
- Follow the course AI-use rules; each member must be able to explain the code.
