# ProjectsHome

A home for my small, self-contained web projects. The repo is published as a GitHub Pages site at
<https://fullbowlgitter.github.io/ProjectsHome/>.

The root `index.html` is a launcher hub (Solarized-themed) that links to each project in the repo.
Each subfolder is an independent project that can be opened directly in a browser.

## Sub-projects

### PerkyTest-MVP — Perkylate (MVP)

Perkylate is an offline-first personal workspace app. This folder holds the current MVP: a
prototype implementation used to understand the feature set and data structure before building a
proper version 1.

**Feature set:** tasks (priorities, checklists, grouping, filtering), habits (streaks and history),
projects, people and groups, events (including recurring and yearly repeats), recipes, fitness
routines and workout sessions, places, notes, a calendar, global search, and JSON backup/restore.
The app is a self-contained pixel-art PWA with multiple color palettes and light/dark mode.

**Data structure:** all data stays in the browser under a single `localStorage` key
(`perkylate-mvp-v1`) as one JSON document with collections for `tasks`, `habits`, `projects`,
`people`, `groups`, `events`, `recipes`, `workouts`, `routines`, `places`, `notes`, `areas`,
`rels`/`relTypes`/`relRules`, `days`, and `settings`. Entities have UUIDs plus `created_at` and
`updated_at` timestamps.

- `index.html` — the current Perkylate MVP app (APP_VERSION v20). Open this file to use the app.
- `CHANGELOG.md` — version history for the app.
- `sw.js` — the service worker that caches the app shell so Perkylate loads offline (network-first,
  falling back to the cache). Bump the cache name in this file whenever `index.html` changes.
