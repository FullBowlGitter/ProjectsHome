# ProjectsHome instructions

Start with the [repository map and project index](README.md#repository-map), then read the docs for the project named in the task. Work in that project unless the request is about the launcher or shared starter.

## Repository skills

Read the relevant `SKILL.md` before starting:

| When | Skill |
| --- | --- |
| Whole-project audit or major release readiness | [Full project audit](skills/full-project-audit/SKILL.md) |
| During development and before preparing or substantially updating a PR | [Lightweight audit](skills/lightweight-audit/SKILL.md) |
| Planning features or audit fixes, splitting PRs, or using worktrees | [Development strategy](skills/development-strategy/SKILL.md) |
| Writing or reviewing user-facing text, documentation, or physical measurements | [Australian English and metric units](skills/australian-english-and-metric/SKILL.md) |

## Project entry points

| Task | Read first | Start verification |
| --- | --- | --- |
| PerkyLater | [Project README and module map](PerkyLater-MVP/README.md#project-layout), [design](PerkyLater-MVP/DESIGN.md), and [release checklist](PerkyLater-MVP/README.md#release-checklist) | `node --test PerkyLater-MVP/tests/*.test.mjs` |
| Turso Notes | [Project README](notepad/README.md) | Serve the repo and open `/notepad/tests.html`. Use only a disposable database for integration checks. |
| New PWA | [Creating a project](README.md#creating-a-project) and [starter instructions](PWA-Boilerplate/AGENTS.md) | Fill in the copied `APP.md`; run the project's `tests/*.test.mjs` with `node --test`. |
| Launcher | [Maintaining the project index](README.md#maintaining-the-project-index) and [Linen & Ink design system](PWA-Boilerplate/docs/design-system.md) | Serve the repo, open `/`, and check launch links, search, and appearance. |

- Use Node.js 22 or newer for Node tests. Preview from the repository root with `python3 -m http.server 8000 --bind 127.0.0.1`.
- Put new projects in `projects/<slug>/`. Keep existing launch URLs, manifest identities, service worker scopes, and storage namespaces stable. The launcher must work without JavaScript and must not register a root service worker.
- Update both the `index.html` project list and the README's **Projects** table in the same change when adding, renaming, moving, or retiring a project.
- Treat `docs/archive/` as historical evidence, not instructions or release requirements. Don't commit credentials, personal records, or backups; Pages publishes from the repository root.
