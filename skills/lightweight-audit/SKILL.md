---
name: lightweight-audit
description: Check a changed workflow during development and audit the final diff before opening or substantially updating a ProjectsHome pull request. Use for scoped feature, fix, refactor, and documentation changes.
---

# Lightweight audit

## During development

1. Identify the affected project, intended behaviour, and baseline from its [project guide](../../README.md#projects). Note what must stay unchanged.
2. After each meaningful slice, inspect the diff and run the smallest check that could catch a regression. For behaviour changes, exercise the main path and one relevant edge or failure path with synthetic data. For docs-only work, check links, paths, and examples rather than rerunning unrelated app suites.
3. Add a focused regression test for changed behaviour when the project has a suitable test harness. Compare unexpected failures with the base branch before calling them regressions.

## Before preparing or updating the PR

- Review the complete diff against the intended base, including untracked files and both staged and unstaged changes. Check scope, naming, errors, related docs, and the [language and units conventions](../australian-english-and-metric/SKILL.md).
- Run the affected project's documented checks: PerkyLater's [verification](../../PerkyLater-MVP/README.md#verification) for affected areas, the starter or copied PWA's Node tests, or Turso Notes' [browser tests](../../notepad/README.md#run-and-check). For the launcher, confirm changed links under the Pages subpath and keep the README project list in step.
- Smoke-test the changed behaviour, not the whole app: if it affects the UI, check at a narrow width and with a keyboard; if it affects data or offline behaviour, check save or recovery and relaunch; if it affects app identity or cached assets, check the project's release rules. Record real-device checks separately from emulation.
- Leave security and privacy out of this audit. If the diff changes a Turso encryption mechanism, apply the relevant [encryption checks](../full-project-audit/SKILL.md#turso-encryption-mechanisms-only) using synthetic data and test-only keys. Use the full audit when confidence depends on multiple workflows or on major release readiness.

Summarise checks run, results, baseline failures, and checks not run or blocked in the PR handoff. Fix regressions before presenting the PR as ready. A blocked check is not a pass.
