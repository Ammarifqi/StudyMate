"""StudyMate feature tests: tasks, filters, CSV/JSON export, backup round trip, goal, theme, timetable, AI button.

Setup (once):  pip install playwright && playwright install chromium
Run:           python3 tests/features_test.py
"""
import json, socket, subprocess, sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
ROOT = HERE if (HERE / "index.html").exists() else HERE.parent
with socket.socket() as _s:
    _s.bind(("", 0)); PORT = _s.getsockname()[1]
import subprocess
srv = subprocess.Popen([sys.executable,"-m","http.server",str(PORT),"--directory",str(ROOT)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(1); errors=[]; res=[]
def check(l,c,d=""): res.append(c); print(("PASS " if c else "FAIL ")+l, d)
try:
    with sync_playwright() as p:
        b=p.chromium.launch(); ctx=b.new_context(service_workers="block",accept_downloads=True); pg=ctx.new_page()
        pg.on("pageerror",lambda e:errors.append(str(e))); pg.on("dialog",lambda d:d.accept())
        pg.goto(f"http://localhost:{PORT}/index.html"); t=lambda s:pg.inner_text(s).strip()
        # add task via dashboard modal
        pg.click("#addTaskBtn"); pg.fill("#taskName","Write report"); pg.fill("#taskDate","2026-12-05")
        pg.select_option("#taskPriority","High"); pg.select_option("#taskCategory","Work"); pg.click("#taskForm button[type=submit]")
        check("add task: total 4", t("#totalTasks")=="4", t("#totalTasks"))
        pg.click(".nav-btn[data-page=tasks]")
        pg.fill("#taskSearch","report"); check("search finds 1", pg.locator("#allTasks .task").count()==1)
        pg.click("#clearTaskFilters"); check("clear filters shows 4", pg.locator("#allTasks .task").count()==4)
        pg.select_option("#taskPriorityFilter","High"); n=pg.locator("#allTasks .task").count()
        check("priority filter", 1<=n<4, str(n)); pg.click("#clearTaskFilters")
        # complete + progress
        pg.locator("#allTasks .task-check").first.click()
        pg.click(".nav-btn[data-page=progress]")
        check("progress counts update", t("#pTotal")=="4" and t("#pCompleted") in ("1","2"), f"{t('#pTotal')}/{t('#pCompleted')}")
        # delete
        pg.click(".nav-btn[data-page=tasks]"); pg.locator("#allTasks .delete-btn").first.click()
        check("delete reduces total", pg.locator("#allTasks .task").count()==3, str(pg.locator("#allTasks .task").count()))
        # csv + backup download
        with pg.expect_download() as d: pg.click("#exportCsvBtn")
        csv=Path(d.value.path()).read_text(encoding="utf-8-sig"); check("CSV has header + rows", csv.startswith('"Task"') and len(csv.splitlines())==4, csv.splitlines()[0])
        with pg.expect_download() as d2: pg.click("#backupJsonBtn")
        data=json.loads(Path(d2.value.path()).read_text()); check("backup JSON format", data["format"]=="StudyMate backup" and len(data["tasks"])==3)
        # round trip: import into fresh context
        ctx2=b.new_context(service_workers="block"); p2=ctx2.new_page(); p2.on("pageerror",lambda e:errors.append(str(e)))
        p2.goto(f"http://localhost:{PORT}/index.html"); p2.set_input_files("#importJsonInput", d2.value.path()); p2.wait_for_timeout(300)
        check("backup imports into a second browser profile", "Imported" in p2.inner_text("#taskActionStatus"), p2.inner_text("#taskActionStatus")); ctx2.close()
        # weekly goal
        pg.click(".nav-btn[data-page=dashboard]"); pg.click("#editWeeklyGoal"); pg.fill("#weeklyGoalInput","8"); pg.click("#weeklyGoalForm button[type=submit]")
        check("weekly goal saved", "of 8" in t("#weeklyGoalSummary"), t("#weeklyGoalSummary"))
        # theme toggle
        before=pg.evaluate("document.body.dataset.theme"); pg.click("#themeToggle"); after=pg.evaluate("document.body.dataset.theme")
        check("dark/light toggle", before!=after, f"{before}->{after}")
        # lecture timetable
        pg.click(".nav-btn[data-page=lectures]"); pg.fill("#lectureName","Physics"); pg.select_option("#lectureDay","Tuesday")
        pg.fill("#lectureStart","10:00"); pg.fill("#lectureEnd","11:00"); pg.click("#lectureForm button[type=submit]")
        check("lecture added to timetable", "Physics" in t("#lectureList"), t("#lectureList")[:60])
        # AI summary button state
        btn=pg.locator("#summarizeLecture")
        check("AI summary button is disabled and labelled as planned", btn.is_disabled() and "planned" in btn.inner_text().lower(), btn.inner_text().strip())
        pg.click(".nav-btn[data-page=dashboard]")
        check("dashboard banner grammar fixed", "you've achieved something" in pg.inner_text("body"))
        pg.reload(); pg.click(".nav-btn[data-page=tasks]")
        check("tasks persist after reload", pg.locator("#allTasks .task").count()==3)
        b.close()
finally: srv.terminate()
print("errors:",errors); print("ALL OK" if all(res) and not errors else "SOMETHING FAILED")
