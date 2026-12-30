# ProjectsHome

A home for my small, self-contained web projects. The repo is published as a GitHub Pages site at
<https://fullbowlgitter.github.io/ProjectsHome/>.

The root `index.html` is a launcher hub (Solarized-themed) that links to each project in the repo.
Each subfolder is an independent project that can be opened directly in a browser.

## Sub-projects

### PerkyLater-MVP — PerkyLater (MVP)

PerkyLater is an offline-first personal workspace app. This folder holds the current MVP: a
prototype implementation used to understand the feature set and data structure before building a
proper version 1.

**Feature set:** tasks (priorities, checklists, grouping, filtering), habits (streaks and history),
projects, people and groups, events (including recurring and yearly repeats), recipes, fitness
routines and workout sessions, places, notes, a calendar, global search, and JSON backup/restore.
The app is a self-contained pixel-art PWA with multiple color palettes and light/dark mode.

**Data structure:** all data stays on the device in IndexedDB (with a `localStorage` fallback),
as one JSON document with collections for `tasks`, `habits`, `projects`,
`people`, `groups`, `events`, `recipes`, `workouts`, `routines`, `places`, `notes`, `areas`,
`rels`/`relTypes`/`relRules`, `days`, and `settings`. Entities have UUIDs plus `created_at` and
`updated_at` timestamps.

- `index.html` — the app shell. Open this file to use the app; it loads `styles.css`, `manifest.webmanifest` and the ES modules in `js/`. The current semantic version is maintained as `APP_VERSION` in `js/model.js`
- `manifest.webmanifest` + `icons/` — static PWA manifest and icons
- `js/core.js` — domain logic and shared state (dates, recurrence, streaks, holidays, relationships, schemas)
- `js/state.js` — storage and persistence (IndexedDB with localStorage fallback)
- `js/ui.js` — sheets, forms and shared UI helpers
- `js/views.js` — views, rendering and actions
- `js/app.js` — entry point and event wiring
- `styles.css` — app styles
- `sw.js` — the service worker that caches the app shell so PerkyLater loads offline (network-first,
  falling back to the cache). It uses the stable `perkylater-runtime` cache name; app changes do not require cache busting.
- `CHANGELOG.md` — version history for the app.
- `tests/core.test.mjs` — regression tests for the domain logic. Run with `node --test tests/core.test.mjs`

See the [Release checklist](PerkyLater-MVP/README.md#release-checklist) in the project README for the authoritative versioning, cache-policy, verification, and release instructions.
