# StudyMate

A student productivity prototype that puts tasks, a focus timer, a weekly planner and lecture notes in one web page.

**Live site:** https://ammarifqi.github.io/StudyMate/

![tests](https://github.com/ammarifqi/StudyMate/actions/workflows/tests.yml/badge.svg)

> **Status: prototype.** Some features are still in progress (see the table below).

## Screenshots

![Dashboard](docs/screenshot-dashboard.png)

| Tasks | Weekly planner |
|---|---|
| ![My Tasks](docs/screenshot-tasks.png) | ![Weekly planner](docs/screenshot-planner.png) |

| Focus timer | On a phone |
|---|---|
| ![Focus timer](docs/screenshot-focus.png) | <img src="docs/screenshot-mobile.png" alt="StudyMate on a phone" width="260"> |

## Features

| Feature | Status | Notes |
|---|---|---|
| Task list with priority, category, due date, search, filter and sort | Working | Saved in this browser on this device |
| Export tasks to CSV, back up tasks as JSON, import a JSON backup | Working | Import adds tasks that are not already in the list |
| Focus timer (5-180 min, default 25) with a 5-minute break | Working | Can be linked to a task; the break can start automatically |
| Weekly study planner | Working | Add and remove activities; saved on this device |
| Weekly focus goal and progress report | Working | Counts tasks and focus sessions |
| Lecture timetable and audio recording | Working | Needs microphone permission and HTTPS or localhost |
| Live transcription | Depends on browser | May use the browser's online speech service |
| AI summary of a transcript | Not enabled | The page code is written, but the `summarize-lecture` Edge Function is not in this repository yet, so it cannot be deployed from here (see `SETUP.md`) |
| Sign-in and sync across devices | Not enabled | Needs a Supabase project (see `SETUP.md`) |
| Install as an app (PWA) | Working | Offline app shell |

## Run it locally

No build step is needed. From this folder run:

```
python3 -m http.server 8000
```

then open http://localhost:8000. Use `http://localhost` (or HTTPS) rather than opening the file directly, because the microphone, notifications and the service worker need a secure context.

## Where your data is stored

Tasks, focus sessions, the planner, lecture notes and settings are stored in your browser (local storage), and recordings in IndexedDB. Nothing is sent anywhere unless you turn on sync or ask for an AI summary. Clearing your browser data removes it, so use **Backup JSON** to keep a copy of your tasks.

## Project files

| File | Purpose |
|---|---|
| `index.html` | Page structure |
| `style.css` | Styles, light/dark themes |
| `script.js` | App logic |
| `service-worker.js`, `manifest.webmanifest`, icons | Offline use and installation |
| `supabase-config.js`, `supabase-schema.sql`, `SETUP.md` | Optional sync and AI summary setup |
| `tests/` | Browser tests (Playwright) |
| `.github/workflows/tests.yml` | Runs the tests on every push |

## Known limitations

- Feature access does not prove better grades. Controlled user trials would be needed to measure learning impact.
- Transcription quality and speed depend on the browser.
- Mobile layouts need more testing.
- Tested in desktop Chromium and at phone width (375px) only; other browsers and real phones are untested.

## Tests

Three browser test scripts cover the timer, task link, planner, JSON import, phone-width layout, tasks, filters, exports, weekly goal, theme, lecture timetable and damaged saved data. They also run automatically on GitHub (see `.github/workflows/tests.yml`):

```
pip install playwright
playwright install chromium
python3 tests/browser_test.py
python3 tests/features_test.py
python3 tests/storage_test.py
```

## License

MIT License. See [LICENSE](LICENSE).

## Author

Ammar Rifqi
