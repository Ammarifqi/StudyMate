"""StudyMate: damaged saved data must not break the app.

Run: python3 tests/storage_test.py
"""
import socket, subprocess, sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
ROOT = HERE if (HERE / "index.html").exists() else HERE.parent

with socket.socket() as s:
    s.bind(("", 0))
    port = s.getsockname()[1]
server = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "--directory", str(ROOT)],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
failures = []

def check(label, ok):
    print(("PASS  " if ok else "FAIL  ") + label)
    if not ok:
        failures.append(label)

BAD_VALUES = {
    "studymate_tasks": "{not json",
    "studymate_session_history": "[[[",
    "studymate_auth": "oops",
}

try:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(service_workers="block")
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(f"http://localhost:{port}/index.html")
        page.evaluate("v => { for (const k in v) localStorage.setItem(k, v[k]); }", BAD_VALUES)
        page.reload()
        page.wait_for_timeout(500)
        check("no JavaScript errors with damaged saved data", not errors)
        check("sample tasks shown instead of a blank app",
              page.locator("#allTasks .task").count() >= 1)

        # a valid-JSON value of the wrong type must also be ignored
        page.evaluate("localStorage.setItem('studymate_tasks', '42')")
        page.reload()
        page.wait_for_timeout(500)
        check("wrong-type tasks value does not crash", not errors)
        browser.close()
finally:
    server.terminate()

print("ALL TESTS PASSED" if not failures else f"{len(failures)} FAILED")
sys.exit(1 if failures else 0)
