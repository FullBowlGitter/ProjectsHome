# Phase 2 cumulative audit — iteration 2

## Scope

- Cumulative PL-001 through PL-006 review began at `848921f`, including storage, persistence, Undo, import/wipe, recovery, editors, and their interactions.
- Branch: `vibe/perkylater-audit-fixes-4506f3`; base: `main` at `7d4af71638a67dff35f103f5735c6283b656873c`.
- Review covered requirement coverage, correctness, boundary and failure states, concurrency and lifecycle, security/privacy, compatibility, performance, and test adequacy.
- `git diff --check main...HEAD` passed. Generated reports and browser scripts remain outside the implementation diff.

## Requirement coverage

- **PL-001 / PL-002:** revisioned conflict-safe saves, corrupt-data preservation, startup/fallback protections, and recovery downloads remain present. Iteration 2 found additional overlap and recovery-discard paths requiring fixes.
- **PL-003:** newer-schema refusal and supported migration behavior remain covered.
- **PL-004:** durable import safety copies and non-destructive failure behavior remain covered. Verified wipe cleanup was added in `848921f`.
- **PL-005:** success callbacks remain persistence-gated. Overlapping pre-panel workflows could still obscure operation-specific outcomes (P2-AUD-004), and wipe rendered recovery actions before cleanup settled (P2-AUD-005).
- **PL-006:** editor identity/revision tracking and stale-editor rejection remain covered by unit and real two-tab tests.
- **Recovery interaction:** the older recovery-dialog discard path still used unverified fire-and-forget deletion (P2-AUD-006).

## Actionable findings and dispositions

### P2-AUD-004 — High: overlapping mutations could commit and clear an earlier failed attempt

- **Locations:** `js/persistence.js` (`confirmSave`, `persistDelete`), `js/app-helpers.js` (`runAction`).
- **Trigger:** two deletes or quick actions were invoked before the first failure settled. The later whole-state save could succeed, commit both mutations, clear the first panel, and record only the later callback/Undo.
- **Evidence:** `phase-2-audit-2-overlap-failing.log` recorded first=`false`, second=`true`, both records deleted, no panel, and only B's callback/Undo. `phase-2-audit-2-workflow-failing.log` also failed the pending-interaction and rapid-quick-action regressions.
- **Impact:** the earlier operation lost its Retry/Export path and operation-specific success/Undo behavior, recreating the P2-AUD-001 impact before the panel appeared.
- **Fix:** `15a9000` serializes deletes and quick actions before mutation and contains trusted interactive events while confirmation is pending. Non-interactive scrolling, Tab, and untrusted internal events remain allowed.
- **Verification:** `phase-2-audit-2-workflow-verification.log` — 319/319 tests and all static checks passed. `phase-2-audit-2-workflow-browser.log` and seven existing persistence/containment browser suites passed.

### P2-AUD-005 — Medium: wipe rendered stale recovery actions before cleanup settled

- **Locations:** `js/persistence.js` (`persistWithCleanup`), `js/views.js` (wipe), `js/data-view.js` (`hasPrev`).
- **Trigger:** the main reset committed and rendered while `beforeImport` still referenced the old snapshot; cleanup then removed or retained snapshots without another render.
- **Evidence:** `phase-2-audit-2-render-failing.log` failed the requirement that the last render follow cleanup on both failure and Retry.
- **Impact:** Previous-restore visibility could contradict the actual remaining snapshots after partial cleanup or successful Retry.
- **Fix:** `185316a` adds `onSettled` to `persistWithCleanup()` and moves wipe theme/render work after cleanup, while Undo clearing remains gated on the main commit.
- **Verification:** `phase-2-audit-2-render-verification.log` — 319/319 tests and all static checks passed. Import and recovery-cleanup Chromium suites passed.

### P2-AUD-006 — High: recovery-dialog discard did not verify main or recovery deletion

- **Locations:** `js/ui.js` (recovery `#rk` handler), `js/state.js` (cleanup helpers).
- **Trigger:** local removal was denied and the IndexedDB main-key deletion aborted. The old handler closed the dialog and reinitialized without awaiting or verifying either backend.
- **Evidence:** a detached-worktree run at `185316a` using the corrected failure injector timed out waiting for a verified-cleanup warning: `phase-2-audit-2-discard-baseline-failing.log`.
- **Impact:** destructive recovery could close without an accurate failure state or stable Retry path, leaving source/recovery data behind while the user was led through a fresh-start flow.
- **Fix:** `06b9a3f` adds verified `clearAllData()`, keeps `BAD` and the dialog intact on failure, disables actions during deletion, and resets/reinitializes only after verified success.
- **Verification:** `phase-2-audit-2-discard-verification.log` — 319/319 tests and all static checks passed. `phase-2-audit-2-discard-browser.log` and the existing corruption browser suite passed.

## Verification commands and results

- Strict gate used after each fix: `node --test`; ESLint 10.17.0; module lint; bundle integrity; contrast; syntax checks; app import; benchmark.
- Latest iteration-2 fix gate: **319/319 tests passed**, 83 modules, 1,047 imported bindings, 352 exports, 49 referenced assets and 53 precached files, 330 contrast checks, syntax/import and benchmark passed.
- Focused failing-before logs: `phase-2-audit-2-overlap-failing.log`, `phase-2-audit-2-workflow-failing.log`, `phase-2-audit-2-render-failing.log`, and `phase-2-audit-2-discard-baseline-failing.log`.
- Real-browser evidence remains Chromium-only.

## Pre-existing / out-of-scope observations

- PL-007 through PL-016 remain scheduled for later phases and are not dismissed by this report.
- Non-cooperating writers can ignore the application Web Lock; localStorage-only operation cannot provide the same atomic guarantee as IndexedDB plus Web Locks.

## Residual risks and unverified areas

- Other browser engines, iOS-specific behavior, screen readers, installation, and zoom remain for their scheduled checks.
- Direct module calls can bypass DOM event containment; delete and quick-action queues cover their respective programmatic paths, and trusted user events are contained across workflows.

## Disposition

**Iteration 2 found 3 actionable findings. All three have separate fixes and passing focused/full verification. Repeat the entire cumulative audit at `06b9a3f` (iteration 3) before closing Phase 2.**
