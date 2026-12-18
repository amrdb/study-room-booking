"""Browser check of journeys J1-J3 with screenshots. Needs: pip install playwright, Chrome/Chromium.
Usage: start the server (npm start) on a fresh database, then: python3 evidence/ui_check.py [base_url] [password]"""
import sys, os, json
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3000"
PW = sys.argv[2] if len(sys.argv) > 2 else "CHANGE-ME"
OUT = os.path.join(os.path.dirname(__file__), "ui")
os.makedirs(OUT, exist_ok=True)
results = []
import time
def wait_until(fn, timeout=6.0):
    end = time.time() + timeout
    while time.time() < end:
        if fn(): return True
        time.sleep(0.1)
    raise TimeoutError("condition not met")
def check(name, ok, info=""):
    results.append({"check": name, "pass": bool(ok), "info": info})
    print(("PASS " if ok else "FAIL ") + name + (f"  [{info}]" if info else ""))

def login(page, user):
    page.goto(BASE)
    page.click("button[data-action=show-login]")
    page.fill("#login-username", user); page.fill("#login-password", PW)
    page.click("#login-form button[type=submit]")
    page.wait_for_selector("#account:has-text('(')")

with sync_playwright() as p:
    exe = next((x for x in ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"] if os.path.exists(x)), None)
    browser = p.chromium.launch(executable_path=exe, args=["--no-sandbox"]) if exe else p.chromium.launch()

    # ---- J1 browse (no login needed) ----
    page = browser.new_page(viewport={"width": 1200, "height": 900})
    errors = []; page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None); page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(BASE); page.wait_for_selector("#room-list li")
    check("J1 six rooms listed", page.locator("#room-list li").count() == 6)
    page.fill("#room-q", "whiteboard"); page.click("#room-filter button")
    wait_until(lambda: page.locator("#room-list li").count() == 3)
    check("J1 search 'whiteboard' filters rooms", page.locator("#room-list li").count() == 3, page.inner_text("#room-count"))
    page.fill("#room-capacity", "8"); page.click("#room-filter button")
    wait_until(lambda: page.locator("#room-list li").count() == 2)
    check("J1 capacity filter narrows further", page.locator("#room-list li").count() == 2)
    check("J1 booking form hidden when logged out", not page.locator("#book-form").is_visible())
    page.screenshot(path=f"{OUT}/01_browse_wide.png", full_page=True)

    # ---- J2 create ----
    login(page, "student1")
    page.fill("#room-q", ""); page.fill("#room-capacity", ""); page.click("#room-filter button")
    wait_until(lambda: page.locator("#room-list li").count() == 6)
    page.click("button[data-action=pick-room][data-id='3']")
    wait_until(lambda: page.input_value("#book-room") == "3")
    page.fill("#book-date", "2027-03-10"); page.dispatch_event("#book-date", "change")
    page.wait_for_selector(".slot.free")
    check("J2 availability grid shows 12 open hours", page.locator(".slot").count() == 12)
    # server-side validation error shown next to the field (empty purpose)
    page.click("#book-form button[type=submit]")
    page.wait_for_selector("#err-purpose:not([hidden])")
    check("J2 invalid form shows field error + aria-invalid", page.get_attribute("#book-purpose", "aria-invalid") == "true", page.inner_text("#err-purpose"))
    page.screenshot(path=f"{OUT}/02_validation_error.png", full_page=True)
    xss = "<img src=x onerror=window.__pwned=1>Study"
    page.select_option("#book-start", "10"); page.select_option("#book-end", "12")
    page.fill("#book-attendees", "4"); page.fill("#book-purpose", xss)
    page.click("#book-form button[type=submit]")
    page.wait_for_selector(".booking")
    check("J2 booking appears in list as pending", "pending" in page.inner_text(".booking .badge"))
    check("J2 XSS payload shown as text, not executed", page.evaluate("() => window.__pwned") is None and xss in page.inner_text(".booking"))
    page.wait_for_selector(".slot.taken")
    check("J2 availability now shows 10:00 and 11:00 taken", page.locator(".slot.taken").count() == 2)
    # double booking -> 409 message
    page.select_option("#book-start", "11"); page.select_option("#book-end", "13"); page.fill("#book-purpose", "Clash")
    page.click("#book-form button[type=submit]")
    page.wait_for_selector("#message.error")
    check("J2 overlapping booking refused with message", "already booked" in page.inner_text("#message"), page.inner_text("#message"))
    page.screenshot(path=f"{OUT}/03_conflict_message.png", full_page=True)

    # ---- J3 admin review ----
    page2 = browser.new_page(viewport={"width": 1200, "height": 900})
    login(page2, "admin")
    page2.wait_for_selector(".booking")
    check("J3 admin sees student's booking with username", "student1" in page2.inner_text(".booking"))
    page2.click("button[data-action=reject]")
    page2.wait_for_selector("#message.error")
    check("J3 reject without reason is refused", "reason" in page2.inner_text("#message").lower(), page2.inner_text("#message"))
    page2.click("button[data-action=approve]")
    page2.wait_for_selector(".badge.approved")
    check("J3 approve updates badge", True)
    page2.screenshot(path=f"{OUT}/04_admin_approved.png", full_page=True)

    # student refreshes and sees approval (persisted, not just client state)
    page.reload(); page.wait_for_selector(".badge.approved")
    check("J3 student sees approved status after reload (server state)", True)

    # ---- Keyboard / accessibility ----
    page3 = browser.new_page(viewport={"width": 1200, "height": 900}); page3.goto(BASE)
    page3.keyboard.press("Tab")
    check("A11y first Tab lands on skip link", page3.evaluate("() => document.activeElement.className") == "skip-link")
    page3.keyboard.press("Enter")
    check("A11y skip link moves to main", page3.evaluate("() => location.hash") == "#main")
    unlabeled = page3.evaluate("""() => [...document.querySelectorAll('input,select')].filter(e => !e.labels || e.labels.length === 0).map(e => e.id)""")
    check("A11y every input/select has a label", unlabeled == [], str(unlabeled))
    check("A11y page has lang, one h1, landmarks", page3.evaluate("() => document.documentElement.lang") == "en" and page3.locator("h1").count() == 1
          and page3.locator("main").count() == 1 and page3.locator("header").count() == 1)
    outline = page3.evaluate("""() => { const b = document.querySelector('#room-filter button'); b.focus(); return getComputedStyle(b).outlineStyle + ' ' + getComputedStyle(b).outlineWidth }""")
    check("A11y visible focus outline on buttons", "solid" in outline, outline)

    # ---- Responsive: narrow ----
    for w in (360, 768, 1200):
        pg = browser.new_page(viewport={"width": w, "height": 800}); pg.goto(BASE); pg.wait_for_selector("#room-list li")
        overflow = pg.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
        check(f"Responsive no horizontal scroll at {w}px", overflow <= 0, f"overflow={overflow}")
        if w == 360: pg.screenshot(path=f"{OUT}/05_narrow_360.png", full_page=True)
    pn = browser.new_page(viewport={"width": 360, "height": 800}); login(pn, "student1"); pn.wait_for_selector(".booking")
    check("Responsive logged-in view has no overflow at 360px", pn.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth") <= 0)
    pn.screenshot(path=f"{OUT}/06_narrow_loggedin.png", full_page=True)

    # 400/409 responses are produced on purpose by the negative checks above; anything else is a real problem.
    real = [e for e in errors if not ("status of 400" in e or "status of 409" in e)]
    check("No unexpected console errors (404/500/JS exceptions)", real == [], "; ".join(real))
    browser.close()

json.dump(results, open(os.path.join(OUT, "ui_results.json"), "w"), indent=2)
failed = [r for r in results if not r["pass"]]
print(f"\n{len(results)-len(failed)}/{len(results)} UI checks passed")
sys.exit(1 if failed else 0)
