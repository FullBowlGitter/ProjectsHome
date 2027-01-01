# Phase 2 cumulative audit — iteration 1

## Scope

- Cumulative committed diff from `main` through `b8be428`, covering PL-001 through PL-006 and interactions between storage, persistence, Undo, sheets, imports, and editors.
- Branch: `vibe/perkylater-audit-fixes-4506f3`; working tree clean at audit start.
- `git diff --check main...HEAD`: passed.
- Review included requirement coverage, correctness, boundary/failure states, concurrency and lifecycle, security/privacy, compatibility, performance, and test adequacy. No production files were edited before this report.

## Requirement coverage

- **PL-001 / PL-002:** the previously clean revisioned merge, conflict recovery, corrupt-data preservation, and startup/fallback protections remain present. Iteration 1 found a new interaction between unsaved attempts and later local/remote work (P2-AUD-001), so the cumulative phase is not clean.
- **PL-003:** newer-schema refusal, raw preservation, supported migrations, and restart coverage remain present.
- **PL-004:** durable import safety copies and abort behavior remain present. Wipe recovery cleanup has a separate verified-deletion gap (P2-AUD-003).
- **PL-005:** the caller inventory has no unclassified fire-and-forget `save()` calls, and success callbacks are persistence-gated. Concurrent unsaved workflows can still bypass operation-specific success/Undo behavior (P2-AUD-001), and async Undo can complete out of order (P2-AUD-002).
- **PL-006:** per-record identity/fingerprint tracking, stale marking, save/delete rejection, and fresh reopen baselines are present. Real two-tab checks passed for unrelated additions, same-record updates, deletion, routines, existing workouts, and new-workout source routines.

## Actionable findings

### P2-AUD-001 — High: a later workflow can commit and clear an earlier unsaved attempt

- **Locations:** `js/persistence.js:25-46` (single global panel and unconditional success cleanup), `js/app-helpers.js:82-95` (sync allowance does not consider unsaved state), `js/app.js:107-116` (visibility reset mutates before persistence).
- **Trigger:** operation A fails and leaves its panel open; operation B then succeeds. The reproduction used two confirmed deletes. Remote BroadcastChannel sync and visibility restoration provide additional paths that can mutate or replace `D` while A is unresolved.
- **Evidence:** `/workspace/perkylater-audit-artifacts/phase-2-audit-1-concurrency-repro.log` shows A=`false`, B=`true`, both records deleted in durable storage, no panel remaining, only B's success callback, and Undo depth 1 instead of independent A/B outcomes.
- **Impact:** B's whole-state save can commit A's mutation while A's `onSaved`, toast, and Undo snapshot are skipped. Clearing the only panel removes A's Retry/Export path. Remote replacement or a visibility reset can also overwrite the attempted in-memory state before Retry, leading to misleading recovery behavior.
- **Recommended fix:** contain user workflows while an unsaved attempt is unresolved, with focus containment and explicit Retry/Export/Reload actions; reject a second confirmed delete before mutation; pause remote sync and visibility resets while the panel is active. Add local two-operation and real two-tab remote-update regressions.

### P2-AUD-002 — Medium: async Undo restorations complete out of invocation order

- **Locations:** `js/undo.js:33-48`, `js/app-helpers.js:21-26`, `js/toast.js:16-25`.
- **Trigger:** two rapid Undo invocations before the first restoration settles, reproducible with rapid Ctrl/Cmd+Z and deferred persistence.
- **Evidence:** `/workspace/perkylater-audit-artifacts/phase-2-audit-1-undo-repro.log` records the second call completing `true` before the first completes `false`.
- **Impact:** restoration and success/failure UI can be applied out of order; an older failure panel can appear after a newer success, and users cannot reason about which snapshot is durable.
- **Recommended fix:** serialize Undo restoration through a queue while preserving invocation order, and add a deferred two-call regression. Recheck `clearUndo()` cancellation semantics during the fix audit.

### P2-AUD-003 — Medium: wipe reports success without verified recovery cleanup

- **Locations:** `js/state.js:475` (`clearBeforeImport()` is fire-and-forget and returns no status), `js/views.js:1552-1558` (wipe shows `All data deleted` regardless of cleanup outcome).
- **Trigger:** IndexedDB deletion aborts or localStorage removal is denied after the main wipe commit. Corrupt-marker removal is likewise not verified.
- **Evidence:** `/workspace/perkylater-audit-artifacts/phase-2-audit-1-cleanup-repro.log` shows no result value, the pre-import key still present, and the snapshot still recoverable after denied removal.
- **Impact:** sensitive recovery data can remain while the UI explicitly claims all data was deleted, creating a privacy/data-exposure risk and a false success confirmation.
- **Recommended fix:** make recovery cleanup asynchronous and verified across both backends, keep the remaining snapshot discoverable after partial failure, and show an accurate warning with a retry path instead of `All data deleted`. Cover IndexedDB and local cleanup failures.

## Verification performed

- Full gate at `b8be428`: **305/305 tests passed**, ESLint, module lint (83 files, 1036 imported bindings, 346 exports), bundle integrity (49 referenced assets and 53 precached files), 330 contrast checks, syntax/import checks, and benchmark passed. Log: `/workspace/perkylater-audit-artifacts/pl006-verification.log`.
- Focused sheet-workflow regressions: **17/17 passed**. Log: `/workspace/perkylater-audit-artifacts/pl006-targeted.log`.
- Real Chromium stale-editor checks: **7/7 scenarios passed**, including unrelated remote addition, stale save/delete, reopen/one-write commit, remote deletion, routine, existing workout, and new-workout source routine. Log: `/workspace/perkylater-audit-artifacts/pl006-browser.log`.
- Existing entity, fitness, and quick-action Chromium suites all passed after PL-006. Logs: `pl006-entity-browser.log`, `pl006-fitness-browser.log`, and `pl006-quick-browser.log` in the same artifact directory.
- Reproduction commands were `node /workspace/perkylater-audit-artifacts/repro-unsaved-concurrency.mjs`, `node /workspace/perkylater-audit-artifacts/repro-undo-race.mjs`, and `node /workspace/perkylater-audit-artifacts/repro-wipe-cleanup.mjs`.

## Pre-existing / out-of-scope observations

- PL-007 through PL-016 remain scheduled for later phases and are not dismissed by this report.
- The final full-codebase audit has not yet been performed; this is the cumulative Phase 2 audit.

## Residual risks and unverified areas

- Real-browser evidence remains Chromium-only; other engines and iOS-specific behavior remain for their scheduled checks.
- Phase 1 residual constraints still apply: non-cooperating writers can ignore the application lock, and localStorage-only operation cannot offer the same atomic guarantee as IndexedDB plus Web Locks.
- Undo cancellation when `clearUndo()` occurs during an already-running restoration needs explicit review during the P2-AUD-002 fix audit.

## Disposition

**Actionable findings: 3. Phase 2 remains open. Fix P2-AUD-001 through P2-AUD-003 with regressions, then repeat the entire cumulative audit.**
