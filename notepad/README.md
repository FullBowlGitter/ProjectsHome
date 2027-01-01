# Turso Notes

A browser-based Markdown workspace with daily journals, backlinks, a graph view, and an outliner. Notes are stored in Turso; the browser saves the connection credentials in local storage. The app uses CDN-hosted editor and rendering dependencies and is not an offline PWA.

## Run and check

From the repository root, run `python3 -m http.server 8000 --bind 127.0.0.1` and open <http://127.0.0.1:8000/notepad/notepad-index.html>. The app's setup screen accepts a Turso database URL and token. Use a disposable development database for changes involving storage and never commit credentials or sample exports from a real vault.

Open <http://127.0.0.1:8000/notepad/tests.html> for the browser-based Markdown utility and linter tests. They need no database or credentials. For UI or persistence changes, also exercise the affected workflow using synthetic notes.

## Code map

| Area | Start here |
| --- | --- |
| Page and styles | [`notepad-index.html`](notepad-index.html), [`style.css`](style.css) |
| App state, views, and event wiring | [`app.js`](app.js) |
| Turso HTTP requests and schema | [`db.js`](db.js) |
| CodeMirror integration | [`editor.js`](editor.js) |
| Markdown helpers, lint rules, and their tests | [`md-utils.js`](md-utils.js), [`linter.js`](linter.js), [`tests.html`](tests.html) |
