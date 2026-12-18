'use strict';
// Before/after evidence for defect D1 (see docs/diagnosis.md).
// Replays the OLD ui.js (without the null guard) through a Playwright route, then the current one.
// Needs Playwright (npm install --no-save playwright) and a running server that has at least one booking
// without an admin note. Usage: node evidence/defect_null_text.js [base_url] [password]
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = process.argv[2] || 'http://localhost:3000';
const PW = process.argv[3] || 'CHANGE-ME';
const OUT = path.join(__dirname, 'defects');
fs.mkdirSync(OUT, { recursive: true });
const fixed = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'ui.js'), 'utf8');
const old = fixed.replace(
  'for (const c of children) if (c != null) node.append(c);',
  'for (const c of children) node.append(c);');
if (old === fixed) throw new Error('guard line not found');
const hasNull = (t) => /\bnull\b/.test(t);

async function run(label, body) {
  const exe = ['/usr/bin/google-chrome', '/usr/bin/chromium'].find((x) => fs.existsSync(x));
  const b = await chromium.launch(exe ? { executablePath: exe, args: ['--no-sandbox'] } : {});
  const pg = await b.newPage({ viewport: { width: 700, height: 700 } });
  if (body) await pg.route('**/js/ui.js', (r) => r.fulfill({ body, contentType: 'text/javascript' }));
  await pg.goto(BASE);
  await pg.click('button[data-action=show-login]');
  await pg.fill('#login-username', 'student1');
  await pg.fill('#login-password', PW);
  await pg.click('#login-form button[type=submit]');
  await pg.waitForSelector('.booking');
  const text = await pg.innerText('.booking');
  await pg.locator('#bookings-section').screenshot({ path: `${OUT}/D1_${label}.png` });
  await b.close();
  return text;
}

(async () => {
  const before = await run('before', old);
  const after = await run('after', null);
  console.log("BEFORE contains literal 'null':", hasNull(before));
  console.log(before.replace(/\n/g, ' | '));
  console.log("AFTER  contains literal 'null':", hasNull(after));
  console.log(after.replace(/\n/g, ' | '));
  process.exit(hasNull(before) && !hasNull(after) ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
