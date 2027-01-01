# PL-005 final caller inventory

Command:

```sh
grep -R -n -E '\bsave\(' js --include='*.js'
```

## Remaining calls and classification

- `js/persistence.js:49` — intentional centralized call inside `persist()`; `confirmSave()` awaits the result and gates every registered success callback.
- `js/state.js:269` — awaited inside remote reconciliation; failure returns `false` and stops that reconciliation path.
- `js/state.js:371` — awaited during storage initialization before startup completes.
- `js/state.js:441-442` — `setRel()` and `delRel()` return the save promise; their callers use `confirmSave()` and were converted in the entity slice.
- `js/capture.js:11` — `addRecord()` returns the save promise; capture and quick-add callers use `confirmSave()` and were converted in the capture slice.

There are no remaining direct `save()` calls in `js/app.js` or `js/views.js`, and no unawaited `save({...})` callers outside the storage module.

## Success-path evidence

- Capture, inline quick-add, entity edit/delete, relationships, quick actions, habit history, day overrides, fitness routines/workouts, and wake settings use confirmed persistence with stable attempt IDs and Retry.
- Settings, list grouping/filtering, and visibility area resets gate theme/render/sync on confirmation.
- Undo restoration returns an awaited boolean; toast dismissal waits for it and keyboard handling awaits restoration.
- Calendar preferences remain dirty on failure; calendar and JSON downloads wait for confirmation. Linked-backup success messaging also checks the metadata save result.
- Merge reuses the attempted merge on Retry; replace, previous-restore, and wipe gate success and recovery/Undo cleanup on confirmation.
- Morning Brew Finish, Dismiss, backdrop Close, and sheet Back use confirmed completion; a pre-close hook vetoes closing on failure and sheet identity guards prevent stale Retry from closing or focusing a newer sheet.

## Verification artifacts

- Node and static gates: `pl005-*-verification.log`
- Chromium failure/Retry evidence: `pl005-*-browser.log`
- Browser scripts: `/workspace/perkylater-browser/persistence-*-check.mjs`

## P2-AUD-003 addendum

- Wipe now uses `persistWithCleanup()` in `js/persistence.js`. Its only direct `save()` remains beside the existing centralized `persist()` call and is awaited before the cleanup stage.
- The helper resumes at the failed stage: main-save Retry repeats the confirmed write; cleanup Retry does not rewrite the main reset. `onCommitted` runs only after the main commit, and `onSaved` runs only after verified recovery cleanup.
- There are still no direct `save()` calls in `js/app.js` or `js/views.js`.
- Verification: `/workspace/perkylater-audit-artifacts/phase-2-audit-1-cleanup-verification.log`, `/workspace/perkylater-audit-artifacts/phase-2-audit-1-cleanup-persistence-import-check.log`, and `/workspace/perkylater-audit-artifacts/phase-2-audit-1-recovery-cleanup-browser.log`.
