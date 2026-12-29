# PerkyLater

PerkyLater is a local-first, zero-dependency personal organization PWA. The application uses native ES modules and stores data on the current device. There is no build step or runtime package installation. Verification uses Node.js built-ins plus a pinned ESLint version executed by `npx`; ESLint is not an application dependency.

## Included workflows

- Home Day Flow opens events and edits tasks/habits, with working completion buttons and all-day/due items first. The opt-in **☕ Plan my day** Morning Brew guides overdue triage, energy and up to three Do next priorities, and today's agenda through three keyboard-accessible steps.
- Quick Capture and Tasks quick-add support `#tag`, `!priority`, `@date`, and `+Project` tokens with live previews. Quick Capture also accepts quoted multi-word projects such as `+"Home Renovation"` and Event times such as `@14:30`.
- Project logos use WebP compression with PNG fallback, error cleanup, and a Clear image control.
- Cross-tab saves synchronize through `BroadcastChannel` when available; open dirty sheets are protected from remote replacement.
- Linked entity sheets offer dirty-safe Back breadcrumbs, while search and read-only sheets close without false discard prompts.
- Snooze, project activation, habit-history toggles, and day overrides provide collection-scoped Undo feedback.
- Weekly Review and exercise details include four-week SVG trends. More → Backup and data offers Fitness CSV, Recipes Markdown, and current-filter Tasks Markdown exports.
- Calendar and Backup views import supported RFC 5545 `.ics` events through the same safety-copy preview used for JSON merges. Supported browsers can also link a local JSON backup file for one-tap saves.

## Navigation behavior

PerkyLater intentionally starts at `index.html` and keeps tab, subview, and list-query state in memory only. Reloads and installed cold starts open the default view. Direct tab URLs, deep links, route restoration, and manifest shortcuts are not supported. Back/Forward traverse browser documents, not application tabs. This is accepted product behavior (PL-016), not an unfinished routing implementation. Any future change requires a separate design for URL/history state, cold starts, Back/Forward, and shortcuts with online and offline verification.

## Run locally

Serve this directory on loopback, then open the displayed loopback URL. HTTPS or a loopback origin (`localhost`, `127.0.0.1`, or `::1`) is required for service-worker registration.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

## Project layout

- `js/model.js`: application version, live data, defaults, and schema version
- `js/core.js`: compatibility facade for schemas, merge, storage reconciliation, and undoable-action coordination, with focused domain modules beside it
- `js/state.js`: IndexedDB/local-storage persistence, migrations, and import safety copies
- `js/ui.js`: dialogs, forms, theme, and wake-lock behavior
- `js/views.js`: views, rendering, actions, and per-render entity indexes, with focused view-domain helpers beside it
- `js/app.js`: application startup and event wiring
- `tests/`: Node tests and lightweight DOM/service-worker mocks
- `scripts/`: bundle integrity, module-API lint, ten-theme contrast checks, and performance benchmark
- `eslint.config.mjs`: parser-backed undefined/unused variable checks

Module imports and exports are intentionally limited to consumed APIs. Private caches and mutable implementation state stay inside their modules.

## Verification

Run all commands from this directory with Node.js 22 or newer. The first ESLint run may download the pinned development tool into the npm cache; it does not install application packages.

```sh
node --test
npx --yes eslint@10.17.0 js sw.js tests scripts eslint.config.mjs
node scripts/lint-modules.mjs
node scripts/check-bundle.mjs
node scripts/check-contrast.mjs
for f in js/*.js sw.js tests/*.mjs scripts/*.mjs eslint.config.mjs; do node --check "$f" || exit; done
node -e 'import("./js/app.js").then(() => console.log("App import passed"))'
node scripts/benchmark.mjs
```

ESLint enforces `no-undef` and `no-unused-vars` across application, service-worker, test, and script modules, with browser, worker, and Node/test globals scoped separately. The zero-dependency module linter separately checks unconsumed exports, missing export bindings, and application-module loading. The bundle-integrity check validates that `APP_VERSION` is semantic, resolves HTML assets and application ES imports, and rejects missing or stale precache entries. The test suite uses Node's built-in test runner and does not require browser packages.

The contrast script evaluates 330 text, filled-control, gradient, badge, and UI-token pairs across all ten light/dark palette combinations. It requires 4.5:1 for normal text and 3:1 for the checked UI boundary.

The benchmark creates 1,200 tasks and 1,200 workouts (2,400 sets), then measures Tasks and Fitness rendering through the real `render()` path and Backup tab opening. It also compares 4,000 events across 31 days with the original occurrence-scan algorithm, requires identical results, and measures cold and warm versioned-cache queries. It fails on incorrect event results, cache misses, eager Backup serialization, or timings above documented limits. These are Node performance smoke checks, not real-browser frame-rate or mobile-layout measurements.

### Accepted rendering limitation

The current full-view `innerHTML` renderer does not meet the 100 ms long-task and input-latency budgets in every tested scenario. Chromium measured 69 ms / 56 ms with 1,200 records at normal CPU speed, but 265 ms / 264 ms with 1,200 records at 4× CPU throttling and 124 ms / 112 ms with 2,400 records at normal CPU speed (maximum long task / Event Timing input duration). The current renderer is retained by explicit product decision; these results are an accepted limitation, not a passing mobile performance certification.

**Future performance audits must revisit this limitation**, especially after rendering changes or dataset growth. Suggested improvements are targeted pagination or windowing for large Tasks and Fitness collections, keyed incremental DOM updates instead of replacing the whole view, and deferring non-urgent work. Any refactor must preserve search, filters, exports, keyboard focus, and the zero-dependency/no-build architecture. Re-measure long tasks, Event Timing latency, frame intervals, and memory at 1,200 and 2,400 records on real mobile hardware as well as throttled Chromium; do not treat the Node benchmark as proof of responsiveness.

## Backup behavior

Download `.json` remains the primary backup path and is always available. The Backup text area is empty on opening and accepts pasted restore data. **Generate text backup** serializes the current database only when explicitly requested; **Copy backup** requires generated or pasted text.

On browsers with the File System Access API, **Link local backup file** stores only the selected file handle in IndexedDB under `perkylater-storage`; application data and localStorage never contain the handle. **Save to linked file** rechecks `readwrite` permission and writes a complete JSON backup through a closable writable stream. **Unlink** forgets the handle without deleting the file. Unsupported browsers, denied permission, and storage failures retain the Download/Import fallback.

## Release checklist

`APP_VERSION` follows semantic versioning (MAJOR.MINOR.PATCH). The app is pre-1.0 (MVP), so the major version stays at `0` until the first stable release. Bump it only for user-facing releases:

- **PATCH** (0.1.0 → 0.1.1): bug fixes, no new features
- **MINOR** (0.1.x → 0.2.0): new backwards-compatible features
- **MAJOR** (0.x.x → 1.0.0): first stable release, or breaking changes after 1.0

The service worker uses network-first with a stable cache name (`perkylater-runtime`), so code changes are picked up automatically — no version bump is needed for cache busting.

1. Bump `APP_VERSION` in `js/model.js` according to the semvar rules above.
2. Add a release entry to `CHANGELOG.md` describing only the included changes.
3. Run every verification command above and inspect the complete diff, including untracked files.

Internal-only changes (refactoring, test updates, CI) do not require a version bump.
