# iOS PWA design template

Design contracts and a standalone, no-build starter for small, installable web apps that do one useful thing well, work offline after setup, and keep user records on the device. This repository contains the starter, design guidance, and checks needed to begin; no other project is required.

## Start here

In ProjectsHome, follow [Creating a project](https://github.com/FullBowlGitter/ProjectsHome#creating-a-project) to copy this folder into `projects/<slug>/` and publish a new app alongside the other projects. Do not customize the shared starter for an individual app. To preview just the starter, run this from `PWA-Boilerplate/`:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open `http://localhost:8000/app/`. The starter includes the app shell, System/Light/Dark appearance, a reduced-motion-aware pixel sprite, an install manifest, and offline shell caching. It has **no record store or backup workflow** yet. Service workers require HTTPS outside localhost; use a static HTTPS preview for physical iPhone testing, not a plain HTTP LAN address.

| Replace | Where |
| --- | --- |
| Product brief, MVP boundary, and acceptance scenarios | [`APP.md`](APP.md) |
| Brand name, primary workflow, copy, and decorative sprite | [`app/index.html`](app/index.html); put domain logic in new modules beside [`app/main.mjs`](app/main.mjs) |
| Stable app ID, names, description, and Home Screen icons | [`app/manifest.webmanifest`](app/manifest.webmanifest), [`app/icons/`](app/icons/), and the HTML title, `data-app-id`, and Apple touch icon link |
| App-specific assets, offline release number and cache inventory | [`app/sw.js`](app/sw.js); bump `RELEASE` whenever deploying changes to cached assets |

Keep the shared palette in [`app/styles.css`](app/styles.css). Use the same slug for the HTML `data-app-id` and manifest `id` (the manifest uses a `./` prefix); it namespaces the appearance preference. Choose a unique slug before deployment and keep it stable. Before publishing, run `node --test` from the copied project folder with Node.js 22 or newer. Its `app/` directory is the public entry point and service worker scope; keep app assets relative to that directory. ProjectsHome publishes from the repository root, so do not commit private records, backups, or secrets anywhere in the repository.

| Document | Use it to decide |
| --- | --- |
| [Design system](docs/design-system.md) | Shared colours, typography, components, layout, and accessibility |
| [Motifs and motion](docs/motifs-and-motion.md) | How apps get their own identity without changing the palette |
| [Platform and data](docs/platform-and-data.md) | How installation, offline use, updates, storage, and backups work |
| [App brief](docs/app-brief.md) | What to define before building each new app |
| [Release checklist](docs/release-checklist.md) | What to prove before calling an app ready |
| [Reports](docs/reports/README.md) | Where numbered feature reports, audits, and their artefacts go |

**Shared across the collection:** colour tokens, component and interaction conventions, motion rules, and the offline/data safety contract. **Owned by each app:** its name and icon, primary workflow, data model, optional motif pack, and any additional capabilities. Light and dark are appearance modes; a motif is not an appearance mode. An app without illustration should still look and behave like part of the collection.

## Building an app

1. Fill in `APP.md`. Define the smallest useful workflow and the actions that must work offline.
2. Build that workflow with the shared components and appearance tokens before applying a motif. Prefer native HTML, CSS, and JavaScript modules.
3. Run the release checklist against the deployed app, including on a physical iPhone in Safari and as a Home Screen app.

Point a coding agent to [`AGENTS.md`](AGENTS.md) and `APP.md` before starting. Copies are independent: record the shared spec revision in each app brief and review shared changes explicitly rather than assuming they propagate.
