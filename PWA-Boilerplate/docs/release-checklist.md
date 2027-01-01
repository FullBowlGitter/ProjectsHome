# Release checklist

Record the deployed URL and release, device and iOS version, and what was observed. Mark inapplicable items with a reason; an untested case is not a pass. Use a physical iPhone for Safari and Home Screen checks; desktop emulation is useful but not a substitute.

## Install, offline, update

- [ ] From the real HTTPS path, open in Safari, add to the Home Screen, and launch successfully. Verify the installed name, icon, standalone layout, and app scope. If co-hosted, confirm a sibling app's assets and data are untouched.
- [ ] Complete initial setup online in Safari and in the installed context. After each reports offline readiness, enable airplane mode, terminate and relaunch, and create, edit, and retrieve representative records. Confirm data persists after relaunch. Test initial offline access separately; it is not advertised as supported.
- [ ] Update from a populated prior release and repeat the primary workflow. Test an interrupted update and an in-progress edit. Confirm the previous release remains usable on failed download, that applying a successful update doesn't mix asset versions, and that records survive.

## Storage and recovery

- [ ] Export to Files, restore in a clean context via the iPhone file picker, and compare record counts and representative values. A wrong-app, malformed, or unsupported-version backup cannot mutate data. Cancel an import and verify nothing changes.
- [ ] Exercise blocked or full storage, failed writes, and migration failure. Verify actionable errors, no false “saved” confirmation, and no automatic reset. Confirm reset affects only this app and requires consent.
- [ ] Inspect requests during representative use. No third-party runtime requests and no record data sent to the static host. Confirm the data screen explains storage loss, no sync, and plaintext backups.

## Look, feel, access

- [ ] Confirm System follows system appearance changes, manual Light/Dark overrides survive relaunch, and both appearances use the approved token pairings. Check contrast and focus in real screens, including form errors and disabled-control explanations.
- [ ] Use the primary workflow at 320 CSS px and with text enlarged to 200%. Check touch targets, wrapping, safe areas, bottom bars, keyboard overlap, and rotation. Complete the workflow with VoiceOver and external keyboard navigation.
- [ ] Verify each motif still looks crisp at its rendered size in both appearances. It never replaces a label, runs on idle, or announces save success prematurely. With Reduce Motion on or art unavailable, the same workflow and feedback remain usable.
