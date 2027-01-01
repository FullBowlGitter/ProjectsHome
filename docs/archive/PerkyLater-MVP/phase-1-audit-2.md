# Phase 1 cumulative audit — iteration 2

## Scope

- Cumulative branch diff through `1a558e8`, including all PL-001/PL-002 implementation and the iteration-1 fixes.
- Rechecked conflict-error containment, later-edit acceptance, post-save fallback cleanup, startup cleanup, corruption recovery, and interactions between those paths.

## Requirement coverage

- P1-AUD-001 through P1-AUD-003: the new regressions now pass; the full suite increased to 280/280 and the complete static/browser gates passed after the fixes.
- PL-001 startup cleanup: one additional actionable race was found.
- PL-002: no new actionable finding in this iteration.

## Actionable finding

### P1-AUD-004 — CRITICAL: startup still unconditionally deletes a changed local fallback

- **Location:** `PerkyLater-MVP/js/state.js:348-355` (startup winner cleanup).
- **Trigger:** IndexedDB wins startup reconciliation, then the local fallback changes before the unconditional `clearLocalFallback()` call.
- **Evidence:** `node --test tests/sync-startup-fallback-race.test.mjs` fails because the newer local revision is deleted and never reconciled.
- **Impact:** A fallback written during startup can lose its only durable copy, recreating the iteration-1 data-loss path outside post-save acceptance.
- **Recommended fix:** Use the same expected-entry comparison as post-save cleanup, retain a changed entry, stop if that read detects corruption, and await reconciliation before the startup render callback.

## Verification

- Previous iteration fixes: `node --test` **280/280 passed**; full verification log `/workspace/perkylater-audit-artifacts/phase-1-audit-1-fix-verification.log`.
- Real two-tab sync and corruption browser suites after those fixes: **passed**; logs `/workspace/perkylater-audit-artifacts/phase-1-audit-1-fix-sync-browser.log` and `/workspace/perkylater-audit-artifacts/phase-1-audit-1-fix-corruption-browser.log`.
- New startup regression: **failed as expected**, confirming P1-AUD-004.

## Pre-existing / out-of-scope observations

- PL-003 through PL-016 remain for their scheduled phases.

## Residual risks and unverified areas

- localStorage has no compare-and-delete primitive. Browsers without Web Locks still require conservative behavior and remain a residual compatibility risk; the expected-entry check narrows but cannot alone eliminate every non-cooperating-writer interleaving.

## Disposition

**One actionable finding remains. Do not start Phase 2.** Fix P1-AUD-004 and repeat the cumulative audit.
