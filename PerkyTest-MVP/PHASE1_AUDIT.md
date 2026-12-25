# Phase 1 implementation audit

## Scope

Post-implementation review of the v27 changes for AUD-005, AUD-006, AUD-007, AUD-008, AUD-009, AUD-010, and AUD-017. The review covered the full diff, stale-pattern searches, custom sheet mutators, parked-event projections, module syntax/imports, and the automated test suite.

## Findings

### AUD-007-F1: Search restoration can close groups that were already open

- **Severity:** Medium
- **Evidence:** `filterCards()` restores keyed groups from `openG` rather than their actual pre-search `open` state. Groups rendered open because a task filter is active can therefore close when the query is cleared.
- **Required fix:** Snapshot keyed group state independently of `openG`, preserve it across live filtering, and add a regression test with an initially open group absent from `openG`.

### AUD-007-F2: Search feedback lowercases the user's query

- **Severity:** Low
- **Evidence:** The no-matches message uses the normalized lowercase query, so a search for ` Milk ` displays `No matches for “milk”.` instead of preserving the entered text.
- **Required fix:** Keep separate raw and normalized query values and use the trimmed raw value in feedback.

### AUD-017-F1: Parked-event help text does not describe the new behavior

- **Severity:** Low
- **Evidence:** `HELP.parked` still says the toggle hides events from Home and Tasks, while the implementation also hides them from Calendar and iCalendar export.
- **Required fix:** Update the help text to describe Home, Calendar, and export behavior accurately.

### AUD-007-F3: Live-search and parked-event recovery lack regression coverage

- **Severity:** Medium
- **Evidence:** The new tests cover recipe search text but do not exercise group expansion/restoration, no-matches feedback, or the recoverable Calendar section.
- **Required fix:** Add focused view tests with a lightweight DOM harness and a Calendar rendering assertion.

### AUD-007-F4: Restoration mutates saved group preferences

- **Severity:** Medium
- **Evidence:** The first fix synchronized restored `open` values back into `openG`. A group temporarily open because a task filter was active could therefore become explicitly saved as open and reopen under later, unfiltered renders.
- **Required fix:** Keep restoration separate from saved preferences, track only real summary toggles, and respect clicks whose default action was prevented.

### AUD-007-F5: Search callers still discard the raw query

- **Severity:** Low
- **Evidence:** `filterRenderedSearch()` and the `#lq` apply callback lowercased input before calling `filterCards()`, so the raw-feedback fix was not visible through the actual UI entry points.
- **Required fix:** Pass trimmed raw input into `filterCards()` and verify the behavior through `filterRenderedSearch()`.

## Resolution

- **AUD-007-F1:** Fixed with independent keyed snapshots of actual group open state and regressions for initially open and closed groups.
- **AUD-007-F2 / AUD-007-F5:** Fixed by normalizing only inside `filterCards()` and passing raw input through both UI entry points; the no-matches regression now runs through `filterRenderedSearch()`.
- **AUD-017-F1:** Updated the parked-event help text to describe Home, Calendar, and calendar-export behavior.
- **AUD-007-F3:** Added lightweight DOM-harness coverage for expansion, restoration, no-matches feedback, and user toggles, plus Calendar rendering coverage for parked-event recovery.
- **AUD-007-F4:** Separated real summary toggles from programmatic search expansion with `trackGroupToggle()`; restoration no longer mutates `openG`, and prevented clicks are ignored.

## Final verification

- `node --test tests/*.test.mjs` — 40 tests passed, 0 failed.
- `node --check` on all application, service-worker, and test JavaScript files — passed.
- `git diff --check` — passed.
- APP_VERSION, service-worker cache, changelog, and README all identify v27.
- No interactive browser binary is available in the sandbox, so the manual browser smoke checklist remains a recommended device check rather than a claimed completed verification.
