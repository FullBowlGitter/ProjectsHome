# Phase 1 cumulative audit — iteration 3

## Scope

- Cumulative PL-001/PL-002 diff through `a29160c`, the iteration-2 fix, and subsequent uncommitted lock-scope hardening.
- Reviewed cleanup atomicity, lock lifecycle, startup reconciliation, conflict errors, later-edit acceptance, corruption handling, and real-browser lock behavior.

## Requirement coverage

- P1-AUD-004 is fixed and its startup regression passes.
- One additional atomicity issue was found in the iteration-2 cleanup design; a fix is implemented in the working tree and requires a committed clean re-audit.
- PL-002 has no new actionable finding.

## Actionable finding and implemented fix

### P1-AUD-005 — CRITICAL: fallback comparison and deletion were not atomic

- **Location at discovery:** `PerkyLater-MVP/js/state.js` `clearLocalFallback()` and `commitWithStorage()` at `a29160c`.
- **Trigger:** Another tab writes the local fallback after the expected-entry read but before `removeItem()`. Post-save acceptance was outside the Web Lock, so the lock did not close this window.
- **Impact:** The newer fallback can still be deleted even though the preceding iteration added an expected-entry comparison. localStorage offers no compare-and-delete operation.
- **Recommended fix:** Hold the existing exclusive save lock through acceptance and cleanup; use the same lock for startup cleanup. Where no lock API exists, retain and reconcile rather than delete.
- **Implemented fix:** `commitWithStorage()` now awaits storage and `acceptOutcome()` inside `withSaveLock()`. Startup cleanup also uses `withSaveLock()`. `clearLocalFallback(..., true)` refuses deletion when Web Locks are unavailable, causing reconciliation instead. Legacy locked-cleanup tests use a serial `lockMock()`; race tests continue to cover no-lock retention.

## Verification

- Nine targeted synchronization suites: **passed**, including locked cleanup, no-lock retention, conflict errors, later-edit failures, and startup races.
- Full gate: **281/281 tests passed**, ESLint, module lint, bundle integrity, 330 contrast checks, syntax, app import, and benchmark passed. Log: `/workspace/perkylater-audit-artifacts/phase-1-audit-3-verification.log`.
- Real Chromium two-tab online/offline synchronization: **passed with no lock deadlocks**. Log: `/workspace/perkylater-audit-artifacts/phase-1-audit-3-sync-browser.log`.
- Real Chromium corruption recovery: **passed**. Log: `/workspace/perkylater-audit-artifacts/phase-1-audit-3-corruption-browser.log`.

## Pre-existing / out-of-scope observations

- PL-003 through PL-016 remain for their scheduled phases.

## Residual risks and unverified areas

- Non-cooperating writers that ignore the application's lock can still race any localStorage cleanup. Current-application tabs are serialized; no-lock environments retain rather than delete.
- LocalStorage-only operation without IndexedDB or Web Locks remains dependent on read-back conflict detection and cannot offer the same atomic guarantee as IndexedDB plus Web Locks.

## Disposition

**The finding has a verified working-tree fix but still requires a focused commit and clean cumulative re-audit. Do not start Phase 2 yet.**
