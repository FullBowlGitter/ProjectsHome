# PerkyLater Full-Codebase Audit — Iteration 1

## Scope and disposition

- **Scope:** entire `PerkyLater-MVP` project at `ea175ec`, including application modules, styles, HTML/manifest, service worker, scripts, configuration, documentation, and the complete test suite; not only the cumulative branch diff.
- **Branch / base:** `vibe/perkylater-audit-fixes-4506f3` / `main` at `7d4af71638a67dff35f103f5735c6283b656873c`.
- **Inventory:** 15,576 lines across `js/*.js`, `scripts/*.mjs`, `tests/*.mjs`, and `sw.js`, plus the remaining project assets and configuration.
- **Actionable findings:** **1** (`FULL-001`). No production files were edited before this report.
- **Disposition:** fix `FULL-001` with regressions, then repeat the entire full-codebase audit.

## Requirement coverage

- Phases 0–5 remain implemented and committed. Their clean reports are `phase-1-audit-4-clean.md`, `phase-2-audit-3-clean.md`, `phase-3-audit-1-clean.md`, `phase-4-audit-1-clean.md`, and `phase-5-audit-2-clean.md` in this artifact folder.
- PL-001–PL-010 storage, recovery, persistence, editing, calendar, and accessibility requirements remain covered by the passing complete Node suite and prior browser scenarios.
- PL-011 is an explicitly accepted performance limitation, not a new finding. Future audits must revisit it with targeted pagination/windowing, keyed incremental DOM updates, and deferring non-urgent work while preserving search, filters, exports, focus, and the zero-dependency architecture.
- PL-012–PL-015 cache, storage-status, install-color, and release-guidance requirements remain covered.
- PL-016 memory-only navigation remains an accepted product decision; no deep-link or route-restoration work is required.
- This full audit additionally reviewed pre-existing code, as required; `FULL-001` is pre-existing and therefore included rather than dismissed.

## Finding FULL-001 — Invalid ICS filter dates fail open and can export an unfiltered calendar

- **Severity:** Medium (privacy/data-integrity; requires malformed saved preferences, then a user-initiated export).
- **Origin:** pre-existing code; `js/backup.js` is unchanged from `main` on this branch.
- **Locations:**
  - `js/backup.js:146-151`, especially line 149: `icsExport.dateFrom` and `dateTo` are checked only for string type, not calendar-date validity.
  - `js/ics.js:40-45` and `js/ics.js:55-82`: non-string filters become `""`; malformed strings are used in lexicographic comparisons; birthdays bypass date filters.
  - `js/views.js:1174-1217`: saved values are rendered into native date inputs and then read back before export. A browser sanitizes an invalid date-input value to `""`, which is assigned back to state and persisted before `buildICSLines()` runs.
- **Triggering scenario:** saved preferences contain `dateFrom: "not-a-date"` (also reproduced with impossible dates such as `2026-02-30` and invalid `dateTo` values). Open Calendar Export and choose Export. Chromium renders the invalid native input as empty; the handler clears the saved filter and exports all events. Direct calls to `buildICSLines()` with malformed nonempty filters can likewise include records instead of failing closed.
- **Observed impact:** the downloaded file contained both `inside@perkylater` and `outside@perkylater`, although the saved filter was intended to restrict the export. The invalid preference was overwritten with an empty filter and the UI reported `Calendar export downloaded`. This can include unrelated personal events or birthdays in a file the user may share.
- **Evidence:**
  - `isValidBackup(fresh({ settings: { icsExport } }))` returned `true` for `{"dateFrom":"2026-02-30","dateTo":""}`, `{"dateFrom":"not-a-date","dateTo":"2026-01-31"}`, and `{"dateFrom":"","dateTo":"2026-13-01"}`.
  - Chromium reproduction log: `/workspace/perkylater-audit-artifacts/full-audit-1-ics-browser-repro.log`.
- **Recommended fix:**
  1. Add failing backup and ICS regressions for impossible/malformed nonempty dates while preserving null/empty optional values.
  2. Reject invalid nonempty `icsExport` dates in `validSettings()` using the existing date validator.
  3. Make `buildICSLines()` emit no `VEVENT` for invalid nonempty filter dates, including birthday output, so callers fail closed.
  4. Guard the export sheet before reading sanitized input values back into state or persisting preferences. Invalid saved state must not be silently cleared into an unfiltered export; users must be able to re-enter valid dates and then export normally.
  5. Add a sheet-level regression simulating the browser’s empty-value sanitization, plus a real Chromium verification.

## Verification commands and results

The complete pre-fix gate passed, demonstrating that existing tests do not cover this case:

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

- **341/341 tests passed**; ESLint, module lint (87 files), bundle integrity, 330 contrast checks, syntax checks, app import, and benchmark all passed.
- Log: `/workspace/perkylater-audit-artifacts/full-audit-1-baseline-verification.log`.
- The focused Chromium reproduction completed and demonstrated the unintended two-event download; its log is linked above.

## Reviewed and excluded candidates

- Backup object URLs are revoked; no leak finding.
- Best-effort IndexedDB abort cleanup and non-cooperating writers are documented limitations, not newly demonstrated regressions.
- Tag and event cache invalidation paths were traced through save, edit, delete, merge, undo, and `setD`; no reproducible staleness finding.
- Recipe, event, place, contact, and image URL rendering is escaped and scheme-restricted on the reviewed user-data paths.
- Inline-created reference options do not currently affect required-field semantics: all required reference fields are plain `ref`; inline creation is on optional `ref+` fields.
- Quick Capture’s disabled type buttons are not independently actionable because the mandatory unsaved-change panel blocks interaction until a successful retry closes the sheet or reload discards it.
- Raw Markdown/HTML suspicions without a concrete injection path were not reported.

## Pre-existing / out-of-scope observations

- PL-011’s measured rendering limitation and PL-016’s navigation decision remain explicitly accepted by the user.
- Non-cooperating writers can ignore the application Web Lock; localStorage-only atomicity remains documented.
- No additional actionable finding is recorded for these accepted decisions.

## Residual risks and unverified areas

- Browser evidence is Chromium-only; no physical screen reader, iOS device, or physical mobile hardware was available.
- Real iOS focus zoom and actual OS installed-splash animation remain unverified; computed styles, responsive Chromium layouts, and parsed/rendered manifest surfaces pass.
- The accepted PL-011 limitation still misses the interaction budget at 4× CPU and at 2,400 records under normal CPU. It must be revisited in future performance audits with the improvements listed above.
