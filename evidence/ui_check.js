'use strict';
// Browser check of journeys J1-J3 with screenshots.
// Needs Playwright and a browser: npm install --no-save playwright && npx playwright install chromium
// Usage: start the server (npm start) on a fresh database, then:
//   node evidence/ui_check.js [base_url] [password]
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = process.argv[2] || 'http://localhost:3000';
const PW = process.argv[3] || 'CHANGE-ME';
const OUT = path.join(__dirname, 'ui');
fs.mkdirSync(OUT, { recursive: true });
const results = [];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitUntil(fn, timeout = 6000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await fn()) return true;
    await sleep(100);
  }
  throw new Error('condition not met');
}
function check(name, ok, info = '') {
  results.push({ check: name, pass: Boolean(ok), info });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (info ? `  [${info}]` : ''));
}
async function login(page, user) {
  await page.goto(BASE);
  await page.click('button[data-action=show-login]');
  await page.fill('#login-username', user);
  await page.fill('#login-password', PW);
  await page.click('#login-form button[type=submit]');
  await page.waitForSelector("#account:has-text('(')");
}
const count = (page, sel) => page.locator(sel).count();

(async () => {
  const exe = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((x) => fs.existsSync(x));
  const browser = await chromium.launch(exe ? { executablePath: exe, args: ['--no-sandbox'] } : {});

  // ---- J1 browse (no login needed) ----
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(BASE);
  await page.waitForSelector('#room-list li');
  check('J1 six rooms listed', (await count(page, '#room-list li')) === 6);
  await page.fill('#room-q', 'whiteboard');
  await page.click('#room-filter button');
  await waitUntil(async () => (await count(page, '#room-list li')) === 3);
  check("J1 search 'whiteboard' filters rooms", (await count(page, '#room-list li')) === 3, await page.innerText('#room-count'));
  await page.fill('#room-capacity', '8');
  await page.click('#room-filter button');
  await waitUntil(async () => (await count(page, '#room-list li')) === 2);
  check('J1 capacity filter narrows further', (await count(page, '#room-list li')) === 2);
  check('J1 booking form hidden when logged out', !(await page.locator('#book-form').isVisible()));
  await page.screenshot({ path: `${OUT}/01_browse_wide.png`, fullPage: true });

  // ---- J2 create ----
  await login(page, 'student1');
  await page.fill('#room-q', '');
  await page.fill('#room-capacity', '');
  await page.click('#room-filter button');
  await waitUntil(async () => (await count(page, '#room-list li')) === 6);
  await page.click("button[data-action=pick-room][data-id='3']");
  await waitUntil(async () => (await page.inputValue('#book-room')) === '3');
  await page.fill('#book-date', '2027-03-10');
  await page.dispatchEvent('#book-date', 'change');
  await page.waitForSelector('.slot.free');
  check('J2 availability grid shows 12 open hours', (await count(page, '.slot')) === 12);
  // server-side validation error shown next to the field (empty purpose)
  await page.click('#book-form button[type=submit]');
  await page.waitForSelector('#err-purpose:not([hidden])');
  check('J2 invalid form shows field error + aria-invalid', (await page.getAttribute('#book-purpose', 'aria-invalid')) === 'true', await page.innerText('#err-purpose'));
  await page.screenshot({ path: `${OUT}/02_validation_error.png`, fullPage: true });
  const xss = '<img src=x onerror=window.__pwned=1>Study';
  await page.selectOption('#book-start', '10');
  await page.selectOption('#book-end', '12');
  await page.fill('#book-attendees', '4');
  await page.fill('#book-purpose', xss);
  await page.click('#book-form button[type=submit]');
  await page.waitForSelector('.booking');
  check('J2 booking appears in list as pending', (await page.innerText('.booking .badge')).includes('pending'));
  const pwned = await page.evaluate(() => window.__pwned);
  check('J2 XSS payload shown as text, not executed', (pwned === undefined || pwned === null) && (await page.innerText('.booking')).includes(xss));
  await page.waitForSelector('.slot.taken');
  check('J2 availability now shows 10:00 and 11:00 taken', (await count(page, '.slot.taken')) === 2);
  // double booking -> 409 message
  await page.selectOption('#book-start', '11');
  await page.selectOption('#book-end', '13');
  await page.fill('#book-purpose', 'Clash');
  await page.click('#book-form button[type=submit]');
  await page.waitForSelector('#message.error');
  check('J2 overlapping booking refused with message', (await page.innerText('#message')).includes('already booked'), await page.innerText('#message'));
  await page.screenshot({ path: `${OUT}/03_conflict_message.png`, fullPage: true });

  // ---- J3 admin review ----
  const page2 = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  await login(page2, 'admin');
  await page2.waitForSelector('.booking');
  check("J3 admin sees student's booking with username", (await page2.innerText('.booking')).includes('student1'));
  await page2.click('button[data-action=reject]');
  await page2.waitForSelector('#message.error');
  check('J3 reject without reason is refused', (await page2.innerText('#message')).toLowerCase().includes('reason'), await page2.innerText('#message'));
  await page2.click('button[data-action=approve]');
  await page2.waitForSelector('.badge.approved');
  check('J3 approve updates badge', true);
  await page2.screenshot({ path: `${OUT}/04_admin_approved.png`, fullPage: true });

  // student refreshes and sees approval (persisted, not just client state)
  await page.reload();
  await page.waitForSelector('.badge.approved');
  check('J3 student sees approved status after reload (server state)', true);

  // ---- Keyboard / accessibility ----
  const page3 = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  await page3.goto(BASE);
  await page3.keyboard.press('Tab');
  check('A11y first Tab lands on skip link', (await page3.evaluate(() => document.activeElement.className)) === 'skip-link');
  await page3.keyboard.press('Enter');
  check('A11y skip link moves to main', (await page3.evaluate(() => location.hash)) === '#main');
  const unlabeled = await page3.evaluate(() =>
    [...document.querySelectorAll('input,select')].filter((e) => !e.labels || e.labels.length === 0).map((e) => e.id));
  check('A11y every input/select has a label', unlabeled.length === 0, JSON.stringify(unlabeled));
  check('A11y page has lang, one h1, landmarks',
    (await page3.evaluate(() => document.documentElement.lang)) === 'en' && (await count(page3, 'h1')) === 1 &&
    (await count(page3, 'main')) === 1 && (await count(page3, 'header')) === 1);
  const outline = await page3.evaluate(() => {
    const b = document.querySelector('#room-filter button');
    b.focus();
    const s = getComputedStyle(b);
    return `${s.outlineStyle} ${s.outlineWidth}`;
  });
  check('A11y visible focus outline on buttons', outline.includes('solid'), outline);

  // ---- Responsive ----
  const overflowOf = (pg) => pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  for (const w of [360, 768, 1200]) {
    const pg = await browser.newPage({ viewport: { width: w, height: 800 } });
    await pg.goto(BASE);
    await pg.waitForSelector('#room-list li');
    const overflow = await overflowOf(pg);
    check(`Responsive no horizontal scroll at ${w}px`, overflow <= 0, `overflow=${overflow}`);
    if (w === 360) await pg.screenshot({ path: `${OUT}/05_narrow_360.png`, fullPage: true });
  }
  const pn = await browser.newPage({ viewport: { width: 360, height: 800 } });
  await login(pn, 'student1');
  await pn.waitForSelector('.booking');
  check('Responsive logged-in view has no overflow at 360px', (await overflowOf(pn)) <= 0);
  await pn.screenshot({ path: `${OUT}/06_narrow_loggedin.png`, fullPage: true });

  // 400/409 responses are produced on purpose by the negative checks above; anything else is a real problem.
  const real = errors.filter((e) => !(e.includes('status of 400') || e.includes('status of 409')));
  check('No unexpected console errors (404/500/JS exceptions)', real.length === 0, real.join('; '));
  await browser.close();

  fs.writeFileSync(path.join(OUT, 'ui_results.json'), JSON.stringify(results, null, 2));
  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} UI checks passed`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
