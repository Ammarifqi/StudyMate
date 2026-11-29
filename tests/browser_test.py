"""StudyMate browser tests.

Setup (once):  pip install playwright && playwright install chromium
Run:           python3 tests/browser_test.py
"""
import json, os, socket, subprocess, sys, tempfile, time
from pathlib import Path
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
ROOT = HERE if (HERE / "index.html").exists() else HERE.parent   # works from the repo root or tests/
PAGES = ["dashboard", "tasks", "planner", "lectures", "focus", "progress"]
failures = []

def check(label, condition, detail=""):
    print(("PASS  " if condition else "FAIL  ") + label + (f"  [{detail}]" if detail else ""))
    if not condition:
        failures.append(label)

def free_port():
    with socket.socket() as s:
        s.bind(("", 0))
        return s.getsockname()[1]

port = free_port()
server = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "--directory", str(ROOT)],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
errors, dialogs = [], []

try:
    with sync_playwright() as p:
        browser = p.chromium.launch()

        # ---------- desktop: timer, task link, planner, import ----------
        ctx = browser.new_context(service_workers="block")
        page = ctx.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("dialog", lambda d: (dialogs.append(d.message), d.accept()))
        page.clock.install()
        page.goto(f"http://localhost:{port}/index.html")
        text = lambda sel: page.inner_text(sel).strip()

        page.select_option("#dashboardFocusTask", label="Review lecture notes")
        check("task picker lists open tasks", page.locator("#focusTaskSelect option").count() == 3)
        page.click(".nav-btn[data-page=focus]")
        page.click("#startTimer")
        page.clock.run_for(2000)
        page.clock.fast_forward(10 * 60 * 1000)      # simulate a frozen tab
        page.clock.run_for(1000)
        check("timer stays accurate after a 10-minute freeze", text("#mainTimer") in ("14:56", "14:57", "14:58", "14:59"), text("#mainTimer"))
        page.click("#pauseTimer")
        held = text("#mainTimer")
        page.clock.run_for(5000)
        check("pause holds the time", text("#mainTimer") == held)
        page.click("#startTimer")
        page.clock.run_for(15 * 60 * 1000)
        check("focus ends and the break starts automatically", text("#timerMode") == "SHORT BREAK")
        check("completion notice names the task", "Review lecture notes" in text("#timerNotice"))
        check("session counted", text("#pSessions") == "1")
        page.clock.run_for(5 * 60 * 1000 + 1000)
        check("break ends and timer returns to focus", text("#timerMode") == "FOCUS SESSION" and text("#mainTimer") == "25:00")
        check("no blocking pop-ups were used", not dialogs, str(dialogs))

        page.click(".nav-btn[data-page=planner]")
        check("planner starts with 12 suggested items", page.locator("#plannerGrid .planner-item").count() == 12)
        page.fill("#plannerTime", "07:30")
        page.fill("#plannerText", "Morning <b>revision</b>")
        page.click("#plannerForm button")
        check("planner item added and HTML escaped",
              page.locator("#plannerGrid .planner-item").count() == 13 and page.locator("#plannerGrid b").count() == 0)
        page.reload()
        page.click(".nav-btn[data-page=planner]")
        check("planner survives a reload", page.locator("#plannerGrid .planner-item").count() == 13)
        page.click("#plannerReset")
        check("planner reset works", page.locator("#plannerGrid .planner-item").count() == 12)

        page.click(".nav-btn[data-page=tasks]")
        before = page.locator("#allTasks .task").count()
        backup = {"format": "StudyMate backup", "version": 1, "tasks": [
            {"id": "imp-1", "name": "Imported task", "date": "2026-12-01", "priority": "High", "category": "Study", "completed": False},
            {"id": 1, "name": "Duplicate of a default task", "date": "2026-12-01", "priority": "Low", "category": "Study", "completed": False},
            {"id": "bad", "name": "", "date": "not-a-date", "priority": "Urgent", "category": "Study", "completed": "no"},
        ]}
        tmp = Path(tempfile.mkdtemp())
        good = tmp / "good.json"; good.write_text(json.dumps(backup))
        page.set_input_files("#importJsonInput", str(good))
        page.wait_for_timeout(300)
        check("import adds valid task and skips duplicate/invalid",
              page.locator("#allTasks .task").count() == before + 1 and "Imported 1 task; skipped 2" in text("#taskActionStatus"), text("#taskActionStatus"))
        bad = tmp / "bad.json"; bad.write_text("this is not json")
        page.set_input_files("#importJsonInput", str(bad)); page.wait_for_timeout(300)
        check("import rejects a non-JSON file", "not valid JSON" in text("#taskActionStatus"), text("#taskActionStatus"))
        wrong = tmp / "wrong.json"; wrong.write_text(json.dumps({"hello": "world"}))
        page.set_input_files("#importJsonInput", str(wrong)); page.wait_for_timeout(300)
        check("import rejects a file that is not a StudyMate backup", "not a StudyMate backup" in text("#taskActionStatus"), text("#taskActionStatus"))
        ctx.close()

        # ---------- phone width: no sideways scrolling ----------
        shots = Path("/home/claude/shots"); shots.mkdir(exist_ok=True)
        mctx = browser.new_context(viewport={"width": 375, "height": 812}, service_workers="block")
        m = mctx.new_page()
        m.on("pageerror", lambda e: errors.append(str(e)))
        m.goto(f"http://localhost:{port}/index.html")
        for name in PAGES:
            m.evaluate(f"document.querySelector('.nav-btn[data-page={name}]').click()")
            m.wait_for_timeout(150)
            overflow = m.evaluate("document.documentElement.scrollWidth - window.innerWidth")
            check(f"phone width (375px): '{name}' page has no sideways scroll", overflow <= 1, f"overflow {overflow}px")
            m.screenshot(path=str(shots / f"mobile_{name}.png"), full_page=True)
        mctx.close()
        browser.close()
finally:
    server.terminate()

check("no JavaScript errors", not errors, "; ".join(errors))
print("\nALL TESTS PASSED" if not failures else f"\n{len(failures)} TEST(S) FAILED: {failures}")
sys.exit(1 if failures else 0)
