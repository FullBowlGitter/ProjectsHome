# PerkyLater Read-Only Audit

## Scope

- **Repository:** `FullBowlGitter/ProjectsHome`
- **Project:** `PerkyLater-MVP/`
- **Branch / commit:** `main` at `7d4af71`
- **Mode:** Read-only discovery and ranked findings; no apply phase
- **Result:** 2 CRITICAL, 4 HIGH, 4 MEDIUM, 5 LOW, 1 INFO
- **Working tree:** Clean before and after the audit; no files changed

## Verification Results

- `node --test` — **passed**, 268/268 tests on Node.js `v22.24.0`
- `npx --yes eslint@10.17.0 js sw.js tests scripts eslint.config.mjs` — **passed**
- `node scripts/lint-modules.mjs` — **passed**: 68 files, 869 imported bindings, 331 exports
- `node scripts/check-bundle.mjs` — **passed**: 47 referenced assets and 51 precached files
- `node scripts/check-contrast.mjs` — **passed**: 330 checks across 10 themes; lowest text ratio 4.52:1 and UI ratio 3.64:1
- Syntax checks for application, worker, test, and script modules — **passed**
- Application import check — **passed**
- `node scripts/benchmark.mjs` — **passed**
  - Tasks: 15.945 ms, 1,364,337 HTML characters for 1,200 tasks
  - Fitness: 18.58 ms, 416,057 HTML characters
  - Backup opening: 0.193 ms
  - Event range: 77.89 ms cold, 0.038 ms warm; results matched the reference scan
- Targeted in-memory reproductions confirmed the startup schema/corruption, safety-copy, false-save-success, and timestamp-less ICS findings below.
- Cross-tab and open-sheet findings are confirmed by code-path inspection; they still need real-browser reproduction.

## Ranked Findings

### PL-001 — Concurrent tabs can silently overwrite each other’s work

- **Severity:** CRITICAL
- **Category:** Storage / cross-tab synchronisation
- **Location:** `js/state.js:41-55`, `js/state.js:69-78`, `js/core.js:31-32`, `js/app-helpers.js:82-95`
- **Description:** Every save snapshots the entire document. A remote notification replaces local state with the newest stored whole document; there is no base revision, per-entity reconciliation, conflict copy, or delete tombstone. If a dirty sheet blocks synchronization, the notification is discarded rather than queued. Saving that sheet later writes its stale document over the newer remote document.
- **Impact:** Two tabs adding or editing different records can lose one tab’s changes without a conflict warning. Deferred dirty-sheet saves and deletes are particularly exposed.
- **Recommendation:** Introduce a monotonic document revision and base-revision checks. Reconcile concurrent changes per entity using reliable mutation timestamps and tombstones, or preserve both versions and require explicit conflict resolution. Queue blocked remote updates until sheets close rather than dropping them.
- **Verification:** In two real tabs, concurrently add distinct tasks, edit different fields of one task, and delete a record while the other tab has a dirty sheet. All non-conflicting changes must survive; genuine conflicts must produce visible resolution UI and recoverable copies.

### PL-002 — Parseable structural corruption is overwritten without a recovery copy

- **Severity:** CRITICAL
- **Category:** Storage / corruption recovery
- **Location:** `js/core.js:31`, `js/state.js:5-13`, `js/state.js:80-100`, `js/state.js:106-110`
- **Description:** `normStore()` performs only shallow object checks. Startup does not validate collection shapes before hydration, while `seed()` replaces non-array collections with empty arrays and saves the result. The corrupt-data marker is only used for JSON parse failures.
- **Impact:** Valid JSON with a damaged collection can be silently destroyed. A reproduction storing `tasks: "bad"` at schema 4 hydrated with `tasks: []`, overwrote the original record, and created no `perkylater-mvp-v1-corrupt` copy.
- **Recommendation:** Validate the envelope and complete stored-data shape before calling `fresh()` or `seed()`. On failure, pause saves and preserve the raw IndexedDB and localStorage records under dedicated recovery keys before offering restoration or wipe options.
- **Verification:** Repeat startup against malformed collection types, invalid envelopes, and invalid nested records in both IndexedDB and localStorage. The original bytes must remain recoverable and no automatic save or broadcast may occur.

### PL-003 — Startup rewrites newer-schema data instead of refusing it

- **Severity:** HIGH
- **Category:** Storage / migrations and forward compatibility
- **Location:** `js/state.js:80-100`, `js/state.js:157`, `js/app-helpers.js:68-79`, `js/views.js:1191-1194`
- **Description:** Schema guards exist for cross-tab messages and imports, but not for startup hydration. `seed()` unconditionally assigns the running bundle’s `SCHEMA_VERSION` and startup persists the migrated result.
- **Impact:** An older cached bundle can open newer local data, run older migrations against it, and mark it as the older schema. A valid schema-999 reproduction was rewritten and persisted as schema 4 without a recovery copy.
- **Recommendation:** Before hydration or migration, compare the stored schema with the running schema. Refuse newer or unknown versions without writing or broadcasting, preserve the raw record, and present an update/recovery path. Run explicit migrations only for known older versions.
- **Verification:** Start with newer-schema records in each storage backend. Confirm zero writes, zero broadcasts, preserved raw data, and a clear update-required message.

### PL-004 — Imports proceed when the pre-import safety copy fails

- **Severity:** HIGH
- **Category:** Storage / backup and restore
- **Location:** `js/state.js:166-174`, `js/views.js:967-975`, `js/views.js:1203-1205`, `js/views.js:1212-1213`
- **Description:** `saveBeforeImport()` catches persistence errors and returns no failure status. Merge, replace, and previous-restore callers await it but continue mutating data regardless. Replace even reports that the previous data was kept.
- **Impact:** Quota or IndexedDB failures can leave no durable recovery snapshot before destructive imports. The in-memory snapshot disappears on reload, and the success message can falsely assure the user that recovery is available.
- **Recommendation:** Return success only after the IndexedDB transaction completes or localStorage write succeeds. Abort the import on failure, keep the current data untouched, re-enable confirmation controls, and show an explicit recovery-copy failure message.
- **Verification:** Force IndexedDB and localStorage snapshot writes to fail for merge, replace, calendar import, and previous-restore. No mutation or success toast should occur, and no durable-copy claim should be made.

### PL-005 — Most workflows report success without awaiting persistence

- **Severity:** HIGH
- **Category:** Storage / core workflows
- **Location:** `js/state.js:69-78`, `js/capture.js:5-10`, `js/capture.js:28-44`, `js/views.js:275`, `js/views.js:849-880`, `js/views.js:967-975`
- **Description:** There are 45 unawaited `save()` calls and only one awaited call. Capture mutates memory, ignores the save promise, and returns success; callers close sheets and display success messages without knowing whether storage committed.
- **Impact:** Users can believe data is saved when it is only in memory and will disappear on reload. In a quota-failure reproduction, capture returned `true` and the final toast was `Saved as task` while nothing persisted.
- **Recommendation:** Make mutation helpers return the save promise and await it before closing sheets, clearing drafts, or showing success. On failure, preserve the entered data and mark it unsaved; offer retry/export. Centralize this behavior in the action wrapper to avoid per-view drift.
- **Verification:** Inject localStorage quota errors, IndexedDB write/abort errors, and dual-storage failure into capture, edit, delete, quick actions, merge, replace, and wipe. Success UI must appear only after a confirmed commit.

### PL-006 — Remote replacement leaves clean edit sheets attached to stale objects

- **Severity:** HIGH
- **Category:** Storage / cross-tab UI integrity
- **Location:** `js/state.js:41-50`, `js/app.js:165-172`, `js/app-helpers.js:82-95`, `js/views.js:155-160`, `js/views.js:263-275`
- **Description:** Clean sheets are allowed during remote synchronization. `applyRemote()` replaces all data objects, but the synchronization callback only rerenders the main view. Existing edit closures retain their original record reference and later save through `Object.assign()` on that detached object.
- **Impact:** A user can open a clean edit sheet, receive a remote update, then enter and save changes that silently do not reach current state. The visible form can also remain stale after the underlying record changes.
- **Recommendation:** Close or rebuild open edit sheets after remote replacement. At save time, re-resolve the record by ID and check its revision before applying changes; present a conflict rather than writing to a detached object.
- **Verification:** Open the same record in two tabs, leave one sheet clean, update it in the other tab, then edit and save the first sheet. The intended fields must update exactly once with no detached-object write or stale form.

### PL-007 — Timestamp-less ICS events are accepted but cannot be updated on re-import

- **Severity:** MEDIUM
- **Category:** Storage / calendar import
- **Location:** `js/ics.js:246-267`, `js/core.js:303-328`, `js/core.js:348-354`
- **Description:** ICS import defaults missing `LAST-MODIFIED`, `DTSTAMP`, and `CREATED` values to an empty `updated_at`. Merge logic updates only when the incoming timestamp is strictly newer, so two empty timestamps never compare as newer.
- **Impact:** Changed events from real-world calendar files without timestamps are reported as unchanged and silently retain the old content. A reproduction re-importing the same UID with a changed summary produced zero updates and preserved `Original`.
- **Recommendation:** Either reject timestamp-less events as unsupported with an explicit skipped count or define a content-based conflict policy. Do not present an unchanged successful merge when incoming content differs but cannot be ordered.
- **Verification:** Import the same UID twice with changed summary/date fields and no timestamps. The second import must either apply a documented resolution or clearly report a conflict/skip.

### PL-008 — Required fields are not programmatically identified as required

- **Severity:** MEDIUM
- **Category:** Accessibility / forms
- **Location:** `js/ui.js:129-175`, `js/views.js:243-260`
- **Description:** Required fields receive a visual asterisk with `aria-hidden="true"`, but their inputs and custom controls receive no `required` or `aria-required` state. Requiredness is exposed only after failed submission through validation errors.
- **Impact:** Screen-reader users are not told which fields are required before attempting submission, contrary to the design contract.
- **Recommendation:** Add persistent visible “required” text and native `required` where applicable. Expose `aria-required="true"` on custom controls or appropriate groups and connect instructions with `aria-describedby`.
- **Verification:** Inspect the accessibility tree for every required schema field before submission and confirm required state, label, instructions, invalid state, and error association are announced.

### PL-009 — Expired Undo toasts remain invisible but interactive

- **Severity:** MEDIUM
- **Category:** Accessibility / interaction
- **Location:** `js/toast.js:5-20`, `styles.css:234-236`
- **Description:** Undo toasts set inline `pointer-events: auto`. Their timer only removes the `on` class, leaving opacity at zero without clearing pointer events, hiding the container, disabling or removing the button, or managing focus.
- **Impact:** An invisible Undo control can continue intercepting pointer input and remain in keyboard tab order. Focus can also remain on a control that is no longer visible.
- **Recommendation:** Separate the polite status region from the action container. On dismissal, reset pointer events and set `hidden`, disable/remove the action, and restore focus logically. Do not auto-dismiss while focus is inside the action.
- **Verification:** Advance fake timers past five seconds and inspect hit-testing, tab order, and the accessibility tree. Repeat with keyboard focus on Undo and immediately after activating Undo.

### PL-010 — Search inputs and toolbar selects violate the 16px form-control contract

- **Severity:** MEDIUM
- **Category:** Accessibility / mobile usability
- **Location:** `styles.css:152-158`, `styles.css:228-230`; `DESIGN.md` Typography and Accessibility sections
- **Description:** `.sbox input` is 15px and `.bar-row select` is 13px. Their specificity overrides the later generic 16px form-control rule.
- **Impact:** These controls violate the project’s explicit minimum and can trigger focus zoom on iOS, disrupting narrow-screen and keyboard workflows.
- **Recommendation:** Raise all text-entry and selection controls to at least 16px and add a computed-style regression check rather than relying only on target-size tests.
- **Verification:** Check computed styles and real iOS focus behavior for global search, list filters, and toolbar selects at 320 CSS px and 200% zoom.

### PL-011 — Full-view HTML replacement has unmeasured real-browser scaling cost

- **Severity:** LOW
- **Category:** Performance / rendering
- **Location:** `js/views.js:789-803`, `scripts/benchmark.mjs:45-60`, `scripts/benchmark.mjs:94-106`
- **Description:** Every render rebuilds the complete view through `innerHTML`. The passing Node benchmark generated approximately 1.36 MB of Tasks HTML and 416 kB of Fitness HTML, but it does not measure browser HTML parsing, DOM construction, layout, or frame rate.
- **Impact:** Larger personal datasets may cause main-thread interruptions on mobile even though the Node timing gates pass.
- **Recommendation:** Add pagination or incremental rendering for large collections and establish real-browser interaction benchmarks before optimizing further.
- **Verification:** Measure long tasks, frame rate, input latency, and memory in a real mobile browser with the existing 1,200-record dataset and a larger dataset.

### PL-012 — Service-worker cache writes delay fresh network responses

- **Severity:** LOW
- **Category:** PWA / runtime performance
- **Location:** `sw.js:36-49`, `tests/sw.test.mjs:83-100`
- **Description:** The shared `net` promise includes `caches.open()` and `c.put()`. Both `waitUntil()` and `respondWith()` await that promise, so a slow cache write delays the fresh response instead of occurring only in the background.
- **Impact:** Online requests can be slowed by Cache Storage even though network-first behavior and offline fallback are correct.
- **Recommendation:** Return the network response independently and keep the clone/cache-write promise solely in `waitUntil()`. Extend the worker test to prove the response settles before a deliberately blocked cache write is released.
- **Verification:** Delay `cache.put()` indefinitely and confirm the fresh response still arrives while the extendable event remains pending.

### PL-013 — Persistent-storage denial is silent

- **Severity:** LOW
- **Category:** Storage / eviction resilience
- **Location:** `js/app.js:158-162`
- **Description:** `navigator.storage.persist()` has an empty rejection handler, and a resolved `false` result is ignored.
- **Impact:** Users receive no indication that the browser may evict local data, weakening the local-first recovery model and making backup guidance less informed.
- **Recommendation:** Handle both `false` and rejection, record the status, and expose a concise persistent-storage/backup recommendation in the Backup view.
- **Verification:** Mock granted, denied, and rejected persistence requests and confirm the UI accurately represents each state without blocking startup.

### PL-014 — Manifest colors match only the dark theme

- **Severity:** LOW
- **Category:** PWA / install experience
- **Location:** `manifest.webmanifest:6-7`, `index.html:16-18`, `styles.css:1-3`
- **Description:** The manifest uses `#0e0d1a` for both colors, while the default CSS background and light media theme color are `#f3f2fb`.
- **Impact:** Light-mode installed launches can show a dark splash/status surface before switching to the light application.
- **Recommendation:** Choose and document an intentional static splash color, or align the manifest with the default light presentation; a static manifest cannot independently follow `prefers-color-scheme`.
- **Verification:** Inspect installed launch appearance in both light and dark system modes.

### PL-015 — Root documentation contradicts current versioning and cache policy

- **Severity:** LOW
- **Category:** Hygiene / documentation
- **Location:** `README.md:28-37` at repository root; `PerkyLater-MVP/js/model.js:3`; `PerkyLater-MVP/README.md:65-79`
- **Description:** The root README still says `APP_VERSION v26` and instructs maintainers to bump the cache name for every app change. The implementation uses `0.1.0` and the stable `perkylater-runtime` cache.
- **Impact:** Contributors can follow obsolete release instructions and create unnecessary cache/version changes.
- **Recommendation:** Update the root document and link to the project README as the single release-policy source.
- **Verification:** Compare both documents against `APP_VERSION`, `sw.js`, and the current release checklist.

### PL-016 — Navigation restoration and deep links are absent; product intent needs confirmation

- **Severity:** INFO
- **Category:** PWA / navigation
- **Location:** `manifest.webmanifest:4`, `js/views.js:1224-1229`
- **Description:** The manifest always starts at `index.html`; tab, subview, and list query state are memory-only. There is no URL, History API, or session-restoration handling.
- **Impact:** Reloads and installed cold starts do not restore the previous view, and there are no direct links or shortcuts to application tabs. Whether this is undesirable depends on product intent.
- **Recommendation:** Clarify whether deep links and route restoration are requirements. If so, define URL-state behavior before implementation rather than inferring it during a fix.
- **Verification:** If required, test reload, Back/Forward, direct tab URLs, and installed shortcuts online and offline.

## Positive Observations

- Manifest `start_url`, standalone display, icon dimensions, Apple touch icon, `lang="en-AU"`, viewport safe-area coverage, and CSS safe-area insets are present.
- The service worker uses network-first with a stable cache, complete precache coverage, navigation fallback, and scoped old-cache deletion.
- Backup validation covers known record shapes, nested values, non-finite numbers, and prototype-named keys; merge rendering escapes imported markup.
- JSON is the complete recovery format; ICS, CSV, and Markdown paths are selective exports.
- Reduced-motion CSS, focus indicators, 44px target rules, dialog focus trapping, and the ten-theme contrast suite are substantial strengths.
- Module discipline is good: no missing bindings, unconsumed exports, runtime dependencies, or build step were found.

## Coverage Limitations

- No real-browser installation, offline transition, cross-tab, screen-reader, iOS keyboard, touch, 200% zoom, or storage-eviction testing was performed.
- Node DOM and service-worker mocks cannot establish actual browser rendering, accessibility-tree, or frame-rate behavior.
- Australian locale defaults and holiday implementations were inspected, but every regional holiday rule was not independently checked against official calendars.
- These findings are audit recommendations only; no fixes, version bumps, commits, or changelog changes were made.
