# ProjectsHome

A home for small, self-contained web projects. Open the [live launcher](https://fullbowlgitter.github.io/ProjectsHome/) to browse the collection.

**Starting a task?** Read [AGENTS.md](AGENTS.md), then open the matching project guide below. For a coding agent, a prompt like “Read root `AGENTS.md`, then fix the Markdown linter in Turso Notes” points it to the project entry points and checks.

## Repository map

| Location | Purpose |
| --- | --- |
| [`index.html`](index.html), [`assets/launcher/`](assets/launcher/) | GitHub Pages launcher and its styles and script |
| [`projects/`](projects/) | Home for new projects |
| [`PWA-Boilerplate/`](PWA-Boilerplate/) | Copy-ready starter, shared design system, and release guidance |
| [`skills/`](skills/) | Audit, development, and language skills; choose one from [AGENTS.md](AGENTS.md#repository-skills) |
| [`docs/archive/`](docs/archive/) | Historical development evidence, not current guidance |

PerkyLater and Turso Notes stay in their existing top-level folders to preserve their published URLs.

## Projects

| Project | Entry point | Project guide | Description |
| --- | --- | --- | --- |
| Turso Notes | [`notepad/notepad-index.html`](notepad/notepad-index.html) | [Setup, code map, and tests](notepad/README.md) | A Markdown workspace with daily journals, backlinks, graph view, and an outliner. |
| PerkyLater (MVP) | [`PerkyLater-MVP/index.html`](PerkyLater-MVP/index.html) | [Setup, code map, and release checks](PerkyLater-MVP/README.md) | An offline-first personal workspace for tasks, habits, projects, recipes, and fitness. |

For PerkyLater releases, `js/model.js` defines `APP_VERSION` and the worker uses the stable `perkylater-runtime` cache. Follow the project's [Release checklist](PerkyLater-MVP/README.md#release-checklist) rather than the archived audit notes.

## Creating a project

The reusable [`PWA-Boilerplate/`](PWA-Boilerplate/) folder includes a no-build starter, design guidance, and tests. It was imported from [PWA-Boilerplate at `a08b424`](https://github.com/FullBowlGitter/PWA-Boilerplate/tree/a08b42419e4a7303c9be5f8ce258e75e70687f28) and adapted for this repository. The source folder is a template, not a place to build an individual project.

1. From the repository root, pick a new lowercase, hyphenated name under `projects/`. Copy the starter, then fill in the new project's `APP.md`. Record its published URL and the shared spec revision.

   ```sh
   mkdir projects/my-project && cp -R PWA-Boilerplate/. projects/my-project/
   ```

2. Follow the [starter instructions](PWA-Boilerplate/README.md) to rename the app, choose a unique and stable ID, replace the icons and sample screen, and update the offline asset inventory. Keep app assets and persistence inside the new app's scope. Replace the copied README with project-specific usage and release instructions.
3. Preview from the repository root:

   ```sh
   python3 -m http.server 8000 --bind 127.0.0.1
   ```

   Open <http://127.0.0.1:8000/projects/my-project/app/>. Run `node --test projects/my-project/tests/*.test.mjs` with Node.js 22 or newer, and follow the [release checklist](PWA-Boilerplate/docs/release-checklist.md) on the real HTTPS path before listing the project as ready. Use a physical iPhone for Safari and Home Screen checks.
4. Add the project to the launcher and this README using the steps below. The Pages entry point will be `https://fullbowlgitter.github.io/ProjectsHome/projects/my-project/app/`. Keep that path and manifest ID stable after release.

## Maintaining the project index

1. Add a list item to `#projects` in [`index.html`](index.html), or update the existing item when its name, description, or launch URL changes. Remove the entry when a project is retired. Use a relative link such as `./projects/my-project/app/` for a local project so it works under `/ProjectsHome/`; use a full HTTPS URL for an intentionally external project.

   ```html
   <li class="card">
     <h3><a class="action" href="./projects/my-project/app/">My Project</a></h3>
     <p>Describe what the project does in one sentence.</p>
   </li>
   ```

2. Make the same change in the **Projects** table above, including a link to the project's README. Keep the starter preview separate from released projects. Search and result counts use the HTML list automatically; no JavaScript edits are needed.
3. Open the launcher locally and on Pages after publishing. Check the changed link, search, keyboard focus, and appearance at narrow and wide widths. Follow the [design system](PWA-Boilerplate/docs/design-system.md) when editing the launcher: it uses the starter's Linen & Ink tokens and base styles, with launcher-specific styles in [`assets/launcher/home.css`](assets/launcher/home.css). The launcher does not install a service worker; each PWA controls only its own path.
