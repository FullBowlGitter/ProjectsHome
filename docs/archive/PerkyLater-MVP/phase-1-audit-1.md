# Phase 1 cumulative audit — iteration 1

## Scope

- Branch: `vibe/perkylater-audit-fixes-4506f3`
- Commits reviewed: `0af668e` (PL-001) and `1e2d861` (PL-002), plus the cumulative diff from `main` and all uncommitted regression harnesses.
- Requirements: PL-001 conflict-safe cross-tab saves and PL-002 corrupt-storage preservation, including interactions between them.
- Review covered correctness, races, boundary conditions, storage failures, conflict recovery, security/data exposure, compatibility, performance, and test adequacy.

## Requirement coverage

- PL-001: revisioned envelopes, three-way merges, conflict UI/copies, dirty-sheet deferral, visibility resume, and online/offline browser coverage are present. Error-path coverage is incomplete; this phase is not clean.
- PL-002: strict envelope/nested validation, exact local and IndexedDB recovery copies, simultaneous-corruption handling, save/sync pause, valid legacy/current controls, and real recovery UI are present and passing.
- PL-003 through PL-016: not yet due; no requirement from those findings was used to dismiss a Phase 1 issue.

## Actionable findings

### P1-AUD-001 — CRITICAL: conflict-resolution errors bypass resolution through fallback storage

- **Location:** `PerkyLater-MVP/js/state.js:193-200` and `293-299`.
- **Trigger:** IndexedDB detects an overlapping edit, then conflict preservation or the conflict UI throws. The outer IndexedDB error handler treats that resolution error as an ordinary IndexedDB failure and retries in localStorage, where the conflicting remote entry is absent.
- **Evidence:** `node --test tests/sync-conflict-error.test.mjs` fails because `save()` returns `true` instead of `false`.
- **Impact:** The fallback can write a divergent local revision and report success without the required explicit resolution, potentially overwriting the remote winner on the next startup.
- **Recommended fix:** Contain preservation/UI errors inside the conflict path and return `false` without trying another backend. Keep the local working copy and remote record unchanged, and show an accurate unsaved/recovery message.

### P1-AUD-002 — CRITICAL: IndexedDB acceptance can delete a newer local fallback

- **Location:** `PerkyLater-MVP/js/state.js:118-124` and `161-172`.
- **Trigger:** A save reads local fallback entry A, commits IndexedDB, and another tab writes newer fallback entry B before the first tab's acceptance cleanup. Cleanup unconditionally removes the local key whenever `lsDirty` is set.
- **Evidence:** `node --test tests/sync-fallback-race.test.mjs` fails because the exact newer fallback is `undefined` after acceptance.
- **Impact:** A conforming fallback written after an IndexedDB failure in another tab can be deleted before it is merged, losing that tab's only durable copy.
- **Recommended fix:** Include the local entry actually read in the IndexedDB outcome and remove local storage only if it is still identical. Otherwise retain it and queue reconciliation.

### P1-AUD-003 — HIGH: later-edit preservation failure is acknowledged as success

- **Location:** `PerkyLater-MVP/js/state.js:176-180` and `200`.
- **Trigger:** A snapshot commits after remote resolution, a later edit conflicts with that committed outcome, and both conflict-copy writes fail. The rejection handler only logs and then finalizes normally.
- **Evidence:** `node --test tests/sync-later-conflict.test.mjs` fails because `save()` returns `true` instead of `false`.
- **Impact:** Callers can close or clear the only working draft even though the later edit was neither persisted nor preserved.
- **Recommended fix:** Finalize the already-committed base while retaining the later in-memory edit, but reject the acceptance as committed so the save returns `false` and no fallback write occurs.

## Verification

- `node --test` after PL-002: **passed, 277/277** before the three new audit regressions were added.
- Full PL-002 gate: ESLint, module lint, bundle integrity, 330 contrast checks, syntax, app import, and benchmark **passed**. Log: `/workspace/perkylater-audit-artifacts/pl002-verification.log`.
- Real Chromium corruption checks: **passed** for IndexedDB-only and simultaneous dual-backend corruption, recovery download, paused saves, and zero broadcasts. Log: `/workspace/perkylater-audit-artifacts/pl002-browser.log`.
- Real two-tab online/offline synchronization checks after PL-002: **passed**. Log: `/workspace/perkylater-audit-artifacts/pl002-sync-browser.log`.
- New audit reproductions: all three **failed as expected**, confirming the findings above.

## Pre-existing / out-of-scope observations

- PL-003 newer-schema startup refusal and PL-004 through PL-016 remain scheduled for their own phases; they are not closed by this report.
- No additional pre-existing issue was used to explain away these regressions.

## Residual risks and unverified areas

- Browsers without both IndexedDB and Web Locks were not available for real two-tab testing; the localStorage-only race guarantee remains a residual compatibility risk.
- The new regressions use controlled IndexedDB mocks; real-browser failure-injection for these exact interleavings remains to be rerun after fixes where practical.

## Disposition

**Actionable findings remain. Do not start Phase 2.** Fix P1-AUD-001 through P1-AUD-003, rerun the complete gate and cumulative audit, and create a new iteration report.
