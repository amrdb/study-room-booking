"""Before/after evidence for defect D1 (see docs/diagnosis.md).
Replays the OLD ui.js (without the null guard) through a Playwright route, then the current one.
Needs a running server that has at least one booking without an admin note. Usage: python3 evidence/defect_null_text.py [base_url] [password]"""
import sys, os, re
from playwright.sync_api import sync_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3000"
PW = sys.argv[2] if len(sys.argv) > 2 else "CHANGE-ME"
OUT = os.path.join(os.path.dirname(__file__), "defects"); os.makedirs(OUT, exist_ok=True)
fixed = open(os.path.join(os.path.dirname(__file__), "..", "public", "js", "ui.js")).read()
old = fixed.replace("for (const c of children) if (c != null) node.append(c);", "for (const c of children) node.append(c);")
assert old != fixed, "guard line not found"

def run(label, body):
    with sync_playwright() as p:
        exe = next((x for x in ["/usr/bin/google-chrome", "/usr/bin/chromium"] if os.path.exists(x)), None)
        b = p.chromium.launch(executable_path=exe, args=["--no-sandbox"]) if exe else p.chromium.launch()
        pg = b.new_page(viewport={"width": 700, "height": 700})
        if body: pg.route("**/js/ui.js", lambda r: r.fulfill(body=body, content_type="text/javascript"))
        pg.goto(BASE); pg.click("button[data-action=show-login]")
        pg.fill("#login-username", "student1"); pg.fill("#login-password", PW); pg.click("#login-form button[type=submit]")
        pg.wait_for_selector(".booking")
        text = pg.inner_text(".booking")
        pg.locator("#bookings-section").screenshot(path=f"{OUT}/D1_{label}.png")
        b.close(); return text
before = run("before", old); after = run("after", None)
print("BEFORE contains literal 'null':", bool(re.search(r"\bnull\b", before))); print(before.replace("\n", " | "))
print("AFTER  contains literal 'null':", bool(re.search(r"\bnull\b", after))); print(after.replace("\n", " | "))
sys.exit(0 if (re.search(r"\bnull\b", before) and not re.search(r"\bnull\b", after)) else 1)
