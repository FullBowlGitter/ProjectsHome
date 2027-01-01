---
name: development-strategy
description: Plan and deliver ProjectsHome features, fixes, and audit findings in small reviewable phases using branches, optional Git worktrees, and regular merges.
---

# Development strategy

## Start from a known base

1. Read the [root instructions](../../AGENTS.md) and the target project's guide. Confirm the intended base (`main` unless specified), inspect `git status --short --branch` and `git worktree list`, then fetch the base from its remote. Preserve existing edits and investigate unexpected overlap before proceeding.
2. Use one branch per independently mergeable slice. Work in the current checkout for a single focused change when it is available. Use a separate worktree for concurrent slices, experiments, or a clean baseline while keeping local work intact. Do not check out the same branch in two worktrees.
3. For example, from the main checkout, after confirming the path and branch are unused:

   ```sh
   git fetch origin main
   git worktree add -b feature/turso-notes-linter ../projectshome-notes-linter origin/main
   ```

   Run commands in the worktree that owns the branch. If the environment cannot create sibling worktrees, use its supplied checkout or a permitted worktree location; do not disturb another checkout.

## Plan and deliver in phases

| Phase | What to produce |
| --- | --- |
| Define | State the user outcome, non-goals, acceptance criteria, risks, and what must remain compatible. For an audit, establish the baseline and prioritise findings by impact and dependencies before implementation. |
| Explore, if needed | Prove the riskiest unknown with the smallest isolated spike and synthetic data. State a measurable pass criterion. If the spike has an evidence UI, include a one-tap **Copy JSON evidence** button. Record the observation and remaining uncertainty. |
| Implement | Build one end-to-end behaviour or fix one coherent group of findings at a time. Pair behaviour, focused tests and relevant docs. Name dependencies between slices; work in parallel only where edits and contracts are independent. |
| Verify and merge | Run the [lightweight audit](../lightweight-audit/SKILL.md), open a PR with scope, acceptance evidence and limitations, and merge once required reviews and checks are satisfied and the user has authorised it. Start the next dependent slice from the updated base. |

Prefer small, regular merges over one large late merge. Keep each phase safe to ship on its own; do not publish half a migration or incomplete user-facing behaviour. If a dependent phase must start early, document the dependency and target its actual parent rather than mixing unrelated changes into one PR. After the parent merges, update the child to the agreed base and audit the resulting diff before merging.

Keep branch changes focused on their project; update the root index only when launch metadata changes. Follow repository merge protections and do not force-push or discard local work as a shortcut. After merge, check that the worktree contains no unique changes before removing it or deleting its branch. For a major release, run the [full audit](../full-project-audit/SKILL.md) and the project's release checklist.
