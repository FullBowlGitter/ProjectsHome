## Phased Implementation Plan

**Status:** Planning only; no implementation has started.

**Ordering rule:** Address one finding at a time in the order below, beginning with CRITICAL items. Add a failing regression test before each fix, then make the smallest compatible change that satisfies that finding’s recommendation.

**Delivery rule:** Land phases sequentially from the latest `main` after the preceding phase merges; do not stack phase PRs by default. Use one focused commit per finding. Critical/high fixes should be released before lower-risk polish where practical.

### Phase 0 — Design and approval gates

Before editing production code, confirm:

1. **PL-001 architecture:** Approve the concurrency model, conflict UI, and whether additive revision metadata is acceptable. This is a core-storage refactor and may exceed the normal 3–4-file change limit.
2. **PL-003 compatibility:** Confirm that newer-schema data must be preserved and refused rather than migrated by an older bundle.
3. **PL-005 refactor scope:** Approve vertical-slice conversion of fire-and-forget saves across the affected workflows.
4. **PL-007 product behavior:** Recommended default is to reject timestamp-less VEVENTs as unsupported and report them as skipped. Automatic content-based conflict resolution requires a separate design.
5. **PL-011 performance budget:** Agree on real-browser interaction budgets before considering a rendering refactor.
6. **PL-014 and PL-016 intent:** Confirm the desired installed-splash appearance and whether deep links/route restoration are actual requirements.
7. **Compatibility constraint:** Preserve the zero-dependency, no-build-step architecture. Stop if a fix requires a dependency, build step, authentication/security change, incompatible schema migration, or uncertain semver decision.

Record the approved designs beside the relevant audit findings so implementation does not guess product intent.

### Phase 1 — Stop active data-loss paths

### PL-001: Make cross-tab saves conflict-safe

- **Depends on:** Phase 0 architecture approval.
- **Implementation:**
  1. Build a controllable two-tab storage harness covering distinct additions, same-record edits, edit-versus-delete, dirty-sheet deferral, and delayed visibility resumption.
  2. Replace timestamp-only ordering with revisioned envelopes and a recorded base revision/snapshot. Serialize the read-reconcile-write sequence and re-read current storage before committing.
  3. Automatically reconcile only changes that are provably non-overlapping. Preserve both versions and block automatic persistence for overlapping edits or delete conflicts.
  4. Queue remote updates while a dirty sheet is open, then rebase or request resolution when it closes. Reconcile on visibility restoration as well as BroadcastChannel messages.
  5. Keep `SCHEMA_VERSION` unchanged only if the envelope and recovery behavior remain backward-compatible; otherwise stop for an explicit migration/version decision.
- **Exit evidence:** The new concurrency tests pass, followed by the full verification gate and a real two-tab browser test online and offline. No silent whole-document overwrite remains.

### PL-002: Preserve and refuse structurally corrupt stored data

- **Depends on:** No production dependency on PL-001; share validation primitives where practical.
- **Implementation:**
  1. Add malformed-envelope and malformed-collection fixtures for both IndexedDB and localStorage.
  2. Introduce stored-envelope validation before `fresh()` or `seed()`. Share low-level validators with backup validation without rejecting supported legacy stored data unintentionally.
  3. On validation failure, pause saves and preserve raw IndexedDB data under a dedicated recovery key and raw localStorage data under the existing corrupt-data key.
  4. Route recovery through the existing backup/restore UI without automatically normalizing or overwriting the source record.
- **Exit evidence:** Corrupt inputs remain byte-for-byte recoverable, no startup save or broadcast occurs, and valid current/legacy fixtures still start normally. Run the full verification gate.

### Phase 2 — Restore integrity guarantees for startup, import, and editing

### PL-003: Enforce schema compatibility during startup

- **Depends on:** PL-002 validation and Phase 0 compatibility approval.
- **Implementation:**
  1. Add startup fixtures for older, current, newer, and invalid schema versions in both storage backends.
  2. Check compatibility before hydration or migration. Refuse newer/unknown versions without writing or broadcasting and offer the update/recovery path.
  3. Restrict `seed()` migrations to explicitly supported older versions; do not use it as an unconditional downgrade mechanism.
- **Exit evidence:** Newer data remains untouched, supported older data migrates exactly once, and restart is idempotent. Run the full verification gate.

### PL-004: Make durable safety copies mandatory for imports

- **Implementation:**
  1. Add failure-injection tests for IndexedDB transaction errors/aborts and localStorage quota errors.
  2. Make `saveBeforeImport()` return a explicit success/failure result only after durable completion.
  3. Abort merge, replace, calendar import, and previous-restore when the snapshot fails; leave current data untouched and re-enable confirmation controls.
  4. Remove or correct success messaging that claims a safety copy exists.
- **Exit evidence:** Every failed-snapshot path performs zero mutations, and a successful import can recover its snapshot after reload. Run the full verification gate.

### PL-005: Acknowledge writes only after persistence succeeds

- **Depends on:** Phase 0 refactor approval; coordinate with PL-004.
- **Implementation:**
  1. Inventory all fire-and-forget `save()` callers and convert them in vertical slices: capture, entity edit/delete, quick actions, fitness, then import/wipe.
  2. Return and await the persistence result from mutation helpers. Close sheets, clear drafts, and show success only after a confirmed commit.
  3. On failure, preserve entered data and mark it unsaved; offer retry, undo, or backup export rather than discarding the in-memory work.
  4. Audit the final caller list to ensure no success path bypasses the result.
- **Exit evidence:** Quota and IndexedDB failure tests never show false success or close away the only copy of user input. Run the full verification gate after each vertical slice and again when the finding is complete.

### PL-006: Keep open editors valid across remote updates

- **Depends on:** PL-001 revision behavior and PL-005 awaited saves.
- **Implementation:**
  1. Add a two-tab regression test with a initially clean editor, a remote update, and a subsequent local save.
  2. Track open editor identity and revision. Close, rebuild, or explicitly mark editors stale when remote state replaces their records.
  3. Re-resolve records by ID at save time and reject revision mismatches instead of mutating detached objects.
- **Exit evidence:** No editor saves through a stale object reference; users receive a refresh or conflict choice. Run the full verification gate and the real two-tab browser check.

### Phase 3 — Correct calendar re-import behavior

### PL-007: Handle timestamp-less ICS events explicitly

- **Depends on:** Phase 0 product decision.
- **Implementation:**
  1. Add same-UID re-import fixtures with changed content and missing timestamps.
  2. Under the recommended policy, reject VEVENTs without a usable required timestamp and include them in the existing skipped-event count/message.
  3. If automatic import is approved instead, implement the separately designed content-conflict policy rather than relying on empty timestamp comparisons.
- **Exit evidence:** Changed content is never silently reported as an unchanged successful merge. Valid timestamped updates still merge correctly. Run the full verification gate.

### Phase 4 — Close accessibility gaps

### PL-008: Expose required state before form submission

- **Implementation:**
  1. Add rendered-markup/accessibility-tree tests for every required native and custom control.
  2. Add persistent required instructions plus native `required` or appropriate `aria-required` semantics.
  3. Preserve the existing invalid-state and error-association behavior.
- **Exit evidence:** Required state, label, instructions, and errors are programmatically determinable before and after submission. Run the full verification gate and a screen-reader smoke test.

### PL-009: Make Undo toast dismissal non-interactive and focus-safe

- **Implementation:**
  1. Add fake-timer tests for pointer hit-testing, tab order, focus, and accessibility-tree exposure after dismissal.
  2. Separate the polite status region from the Undo action container.
  3. On dismissal, hide and disable/remove the action, reset pointer events, and restore focus logically; do not time out while focus remains inside.
- **Exit evidence:** No invisible control remains clickable or focusable. Run the full verification gate and keyboard/browser smoke tests.

### PL-010: Bring all form-control text to at least 16px

- **Implementation:**
  1. Add computed-style regression coverage for search inputs and toolbar selects.
  2. Raise the specific offending rules without reducing target sizes or causing narrow-screen overflow.
- **Exit evidence:** All form controls meet the 16px contract at 320 CSS px and 200% zoom. Because CSS changes, rerun contrast, the full verification gate, and an iOS focus-zoom check.

### Phase 5 — Low-risk hardening and documentation

### PL-011: Establish a real-browser rendering budget before optimizing

- **Depends on:** Phase 0 performance-budget approval.
- **Implementation:**
  1. Capture real-browser long-task, input-latency, memory, and frame-rate baselines using the existing large fixtures.
  2. If budgets are missed, prototype pagination or incremental rendering as a separately approved refactor; avoid a speculative whole-view rewrite.
  3. Retain the Node benchmark as a correctness/smoke check, not as proof of browser responsiveness.
- **Exit evidence:** Agreed browser budgets pass, or any remaining limitation is explicitly accepted and documented. Run the full verification gate and benchmark.

### PL-012: Decouple network responses from cache writes

- **Implementation:**
  1. Extend the service-worker test with a deliberately blocked `cache.put()`.
  2. Return the fresh network response independently while keeping the cloned response’s cache write in `waitUntil()`.
  3. Recheck offline navigation/module fallback and cache-failure logging.
- **Exit evidence:** Fresh responses do not wait for Cache Storage, offline behavior remains intact, and the full verification gate passes.

### PL-013: Surface persistent-storage status

- **Implementation:**
  1. Test granted, denied, and rejected `navigator.storage.persist()` outcomes.
  2. Handle both `false` and rejection without blocking startup.
  3. Expose an accurate storage/backup recommendation in the Backup view.
- **Exit evidence:** The UI matches each browser outcome and existing download/import fallbacks remain available. Run the full verification gate.

### PL-014: Align installed splash colors with the approved theme behavior

- **Depends on:** Phase 0 visual-design decision.
- **Implementation:** Update the static manifest colors or document the intentional dark splash, then inspect installed launches in light and dark modes.
- **Exit evidence:** Launch appearance matches the approved design and bundle/contrast checks pass.

### PL-015: Remove contradictory contributor instructions

- **Implementation:** Update the root README’s version and cache-policy references and link to the project README as the release-policy source.
- **Exit evidence:** Documentation matches `APP_VERSION`, `sw.js`, and the release checklist. Run the full verification gate and bundle this internal-only change with a user-facing release rather than merging it alone.

### PL-016: Resolve the navigation product decision

- **Depends on:** Phase 0 product-intent decision.
- **Implementation:**
  - If deep links/restoration are not required, record the current behavior as accepted and close the INFO item without code changes.
  - If required, separately design URL/history state, cold-start restoration, Back/Forward behavior, and any manifest shortcuts before implementation.
- **Exit evidence:** Approved navigation behavior passes online/offline reload, direct-entry, and Back/Forward tests, or the INFO item is explicitly accepted as out of scope.

## Verification and Release Gates

**Gate A — after every finding:**

- New regression test fails on the unfixed code and passes afterward.
- `node --test`
- `npx --yes eslint@10.17.0 js sw.js tests scripts eslint.config.mjs`
- `node scripts/lint-modules.mjs`
- `node scripts/check-bundle.mjs`
- `node scripts/check-contrast.mjs` whenever CSS or theme tokens change
- Syntax checks for every modified module
- Application import check
- Benchmark when storage, synchronization, rendering, or worker behavior changes
- Focused real-browser/offline check where the finding affects runtime behavior

**Gate B — before marking a phase complete:**

- Review the complete diff for unrelated files, generated artifacts, and secrets.
- Update `CHANGELOG.md` for user-facing changes.
- Every merge to `main` includes an appropriate `APP_VERSION` update. Bug-fix-only releases normally use PATCH (`0.1.0` → `0.1.1`, then subsequent patches); stop for approval if schema or compatibility changes alter that decision.
- Do not mark a finding resolved while a required real-browser/manual gate is unavailable; report it as blocked instead.

**Final acceptance:** All CRITICAL/HIGH findings are closed with regression and browser evidence. MEDIUM/LOW items are either fixed and verified or explicitly accepted by the user. PL-016 requires an explicit product decision rather than an assumed implementation.
