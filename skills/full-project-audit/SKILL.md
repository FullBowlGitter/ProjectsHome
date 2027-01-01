---
name: full-project-audit
description: Audit an entire ProjectsHome app or the launcher for workflow, design, accessibility, data reliability, compatibility, performance, and release readiness. Use for major releases and explicit project audits, not routine PRs.
---

# Full project audit

## Scope and setup

1. Read the relevant links in the [root instructions](../../AGENTS.md), the project README or `APP.md`, and its release checklist. Identify the project, revision, deployed path, supported devices, core workflows, data model, and documented acceptance criteria. Record which criteria are unspecified rather than inventing a pass threshold.
2. Establish a baseline before changing anything. Use synthetic fixtures, isolated browser profiles, and a disposable Turso database if needed. Record the commands, build or commit, browser and version, device, OS, fixture sizes, and any unavailable environment.
3. Exclude security and privacy reviews, including access control, vulnerability scanning, policy, and decisions about which data should be encrypted. The only exception is the applicable Turso encryption mechanism check below. Audit first; use the [development strategy](../development-strategy/SKILL.md) if implementation is requested separately.

## Run the applicable checks

| Area | What to verify |
| --- | --- |
| Core workflows | Exercise each main task end-to-end with empty, populated, invalid, and interrupted states. Verify feedback, cancellation, undo where offered, and persistence on relaunch. Trace failures to concrete files and lines. |
| Design and accessibility | Use the project's own design contract. Check keyboard focus, names and labels, contrast, 320 CSS px layout, 200% text sizing, target sizes, appearance modes, reduced motion, and relevant assistive technology. Include touch, rotation, safe areas, and on-screen keyboard where relevant. |
| Data reliability | Verify commit-before-success, failure recovery, migration from representative older data, and supported export/restore round trips. Check cancelled or invalid restores leave data intact. For remote writes, test a rejected request and interrupted or repeated saves against a disposable backend. |
| Compatibility and delivery | Exercise the real Pages-style subpath and resolve app assets and entry points. For an installable PWA, test first visit, offline relaunch, updates, and isolation of sibling app caches and storage. Distinguish desktop results from physical iPhone Safari and Home Screen results. |
| Performance | Use representative and stress fixtures and the project's published budgets. Record sizes, hardware, timings and thresholds for launch, key interactions, or large renders as applicable. Distinguish scripted benchmarks from real-device measurements. |
| Regression and release | Run the documented automated checks, compare failures with the baseline, and check release metadata, docs, and root launcher links as applicable. Use the [language and units skill](../australian-english-and-metric/SKILL.md) for new user-facing text. |

## ProjectsHome specifics

- **PerkyLater:** Use its own [design](../../PerkyLater-MVP/DESIGN.md), [verification and benchmark](../../PerkyLater-MVP/README.md#verification), and [release checklist](../../PerkyLater-MVP/README.md#release-checklist). Cover IndexedDB and fallback, backup/restore and the download fallback, and current navigation semantics. Revisit the documented rendering limitation when auditing performance. Do not apply the starter's service worker cache policy here.
- **Starter and derived PWAs:** Use the [design system](../../PWA-Boilerplate/docs/design-system.md) and [release checklist](../../PWA-Boilerplate/docs/release-checklist.md); check the copied app's `APP.md` first. Cover release-consistent offline assets, stable manifest identity, local records and backups where implemented, and physical-device checks. The blank starter has no record store to audit.
- **Turso Notes and other Turso-backed apps:** Use [Turso Notes' guide](../../notepad/README.md) for its browser tests. Exercise Markdown editing and saving, journals, backlinks, graph and outliner as applicable. Check connection failures and recovery, and use a disposable database for writes. Do not require PWA installation or offline guarantees from Turso Notes.
- **Launcher:** Use the [root index maintenance guide](../../README.md#maintaining-the-project-index). Check project URLs, search and empty results, appearance and keyboard navigation; links must work without JavaScript and there must be no root service worker.

## Turso encryption mechanisms only

Run this section only if a Turso-backed app implements or explicitly requires application-level encryption. If not implemented, report that plainly; do not infer encryption from HTTPS, Turso hosting, or an unrelated storage setting. Use the project's agreed encryption boundary without classifying data or choosing which fields to encrypt.

- Trace the write/read path between client, backend, and Turso. Distinguish transport encryption, provider storage encryption, and application ciphertext. Verify that the agreed payload becomes ciphertext before the intended storage boundary.
- Verify a standard authenticated-encryption implementation using an established API or library, with unique nonces per key and authentication on decrypt. Inspect the versioned ciphertext format and key identifiers, key generation or derivation, custody separate from ciphertext, and documented key recovery and rotation. Check that older supported versions can still be read or migrated as intended.
- Using synthetic records and test-only keys, verify round trips and inspect the stored representation. Wrong keys, tampering, truncated payloads, and unsupported formats must fail explicitly without returning or overwriting data. Where rotation or migration exists, test an interrupted run and a retry. Do not log or commit keys, tokens, or real records.

## Deliver the findings

Summarise readiness, then list findings ordered by impact. For each, give expected versus observed behaviour, evidence or reproduction, affected file or workflow, and a recommended next step. Separate regressions from baseline failures and accepted limitations. Mark checks **pass**, **fail**, **blocked**, **not run**, or **not applicable**, with a reason for each unresolved or skipped check. If the project uses [numbered reports](../../PWA-Boilerplate/docs/reports/README.md), save the report and synthetic artefacts using its convention.
