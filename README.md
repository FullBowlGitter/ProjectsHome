# ProjectsHome

A home for my small, self-contained web projects. The repo is published as a GitHub Pages site at
<https://fullbowlgitter.github.io/ProjectsHome/>.

The root `index.html` is a launcher hub (Solarized-themed) that links to each project in the repo.
Each subfolder is an independent project that can be opened directly in a browser.

## Sub-projects

### PerkyTest — Perkylate

Perkylate is an offline-first personal workspace app (a self-contained PWA) for tasks, habits,
projects, people, events, recipes, fitness logs, locations, and notes, with a calendar, global
search, and JSON backup/restore. It features a pixel-art UI, multiple color palettes, and light/dark
mode. All data stays in the browser.

- `index.html` — the current Perkylate app. Open this file to use the app.
- `perkyIndex.html` — an earlier single-file version of Perkylate, kept for reference.
- `sw.js` — the service worker that caches the app shell so Perkylate loads offline (network-first,
  falling back to the cache). Bump the cache name in this file whenever `index.html` changes.
