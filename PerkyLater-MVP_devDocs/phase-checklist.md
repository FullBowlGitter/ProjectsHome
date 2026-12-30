# Phase-by-Phase Implementation Checklist

Reports and logs are external to the repository in `/workspace/perkylater-audit-artifacts`.

## Phase 0 — Approvals and baseline

- [x] Read the complete original audit and implementation plan.
- [x] Record approved architecture and product decisions in `phase-0-approvals.md`.
- [x] Create `vibe/perkylater-audit-fixes-4506f3` from `main` at `7d4af71`.
- [x] Run and record the complete green baseline in `baseline-verification.log`.

## Phase 1 — Stop active data-loss paths

- [x] PL-001: Revisioned three-way merge, conflict copies/UI, dirty-sheet queue, visibility reconciliation, concurrency tests, full gate, phase audit.
- [x] PL-002: Stored-data validation, raw IndexedDB/local recovery copies, save pause, malformed-input tests, full gate, cumulative phase audit.
- [x] Phase 1 audit iteration is clean and all work is committed. Clean report: `phase-1-audit-4-clean.md`.

## Phase 2 — Startup, import, and editing integrity

- [x] PL-003: Startup schema guard and explicit supported migrations with no-write newer-schema tests.
- [x] PL-004: Durable safety-copy result and aborted imports on failure.
- [x] PL-005: Awaited persistence in capture, edit/delete, quick actions, fitness, import/wipe; failure preserves work.
- [x] PL-006: Editor identity/revision tracking and no detached-object saves.
- [x] Phase 2 cumulative audit iteration is clean and all work is committed. Clean report: `phase-2-audit-3-clean.md`; prior reports: `phase-2-audit-1.md`, `phase-2-audit-2.md`.

## Phase 3 — Calendar import

- [x] PL-007: Timestamp-less VEVENTs are skipped explicitly; valid timestamped updates still merge.
- [x] Phase 3 cumulative audit iteration is clean and all work is committed. Clean report: `phase-3-audit-1-clean.md`.

## Phase 4 — Accessibility

- [x] PL-008: Programmatic required state and persistent instructions; commit `04cd87e`.
- [x] PL-009: Hidden/non-interactive expired Undo actions with focus safety; commit `4660cd9`.
- [x] PL-010: At least 16px form-control text and computed-style regressions; commit `1c7f534`.
- [x] Phase 4 cumulative audit iteration is clean and all work is committed. Clean report: `phase-4-audit-1-clean.md`.

## Phase 5 — Low-risk hardening and documentation

- [x] PL-011: Accepted limitation documented with mandatory future-audit review and suggested improvements; commit `73fb5d6`. Baseline: `pl011-browser-baseline.md`.
- [x] PL-012: Network responses independent of cache writes; commit `8ba25d4`.
- [x] PL-013: Persistent-storage status in Backup UI; commit `5dc830e`.
- [x] PL-014: Light `#f3f2fb` manifest/splash colors; commit `039b193`.
- [x] PL-015: Correct root README version/cache guidance; commit `e522e98`.
- [x] PL-016: Record accepted current-navigation decision; no deep-link implementation; commit `fdfffd5`.
- [x] Phase 5 cumulative audit is clean and all work is committed. Reports: `phase-5-audit-1.md` (one documentation finding), `phase-5-audit-2-clean.md`; audit fix commit `ea175ec`.

## Final delivery

- [x] Repeat full-codebase audits until the latest report has zero actionable findings. Iteration 1: `final-audit-1.md` (FULL-001); fix commit `f5b3b12`; clean iteration 2: `final-audit-2-clean.md`.
- [x] Run the complete verification suite and review the cumulative diff. 344/344 tests, full static gate, and 28/28 Chromium scenarios passed; logs: `final-audit-2-verification.log` and `final-audit-2-browser-summary.log`.
- [ ] Push without force and create a PR targeting `main`; do not merge.
- [ ] PR includes phase/final report paths, verification, audit history, and residual risks.
