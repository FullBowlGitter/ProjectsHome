# ProjectsHome instructions

- Follow [Creating a project](README.md#creating-a-project) for new PWAs. Copy `PWA-Boilerplate/` into a new project folder, fill in the new `APP.md`, and follow its `AGENTS.md` and release checklist. Keep each app's launch URL, manifest identity, service worker scope, and storage namespaces separate from its siblings.
- When adding, renaming, moving, or retiring a listed project, update both `index.html` and the README's **Projects** table as described in [Maintaining the project index](README.md#maintaining-the-project-index).
- Follow the [Linen & Ink design system](PWA-Boilerplate/docs/design-system.md) for changes to the launcher. Keep it usable without JavaScript, use relative local links, and do not register a service worker at the repository root.
