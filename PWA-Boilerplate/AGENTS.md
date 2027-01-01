# Instructions for coding agents

Read [APP.md](APP.md) for product decisions and acceptance scenarios. Read the relevant shared contracts in [README.md](README.md) before changing design, offline behavior, or data. If APP.md is blank, write down a small proposed core workflow and non-goals from the user's request; ask only about decisions that materially change the product or data model.

1. **Explore:** List the biggest unknown and test it with the smallest useful spike. Use synthetic records, state the success criterion up front, and keep spike-only code separate from the production app. If the spike includes an evidence UI, include a one-tap **Copy JSON evidence** button. Record the result and what it does not prove in `APP.md`.
2. **Build:** Replace the placeholder screen with one end-to-end workflow at a time. Start with native controls and a clear label for the primary action. Keep app-specific logic separate from the shell. Use the shared semantic colour tokens unchanged; motif assets and copy provide personality. Do not add runtime dependencies, accounts, sync, analytics, or network calls for records by default.
3. **Persist:** Once an MVP accepts real records, implement IndexedDB persistence and safe backup/restore alongside the core workflow. Use transactional writes and migrations; don't claim a save before commit. Preserve edits on failure. Don't present a temporary spike as safe for real records.
4. **Ship:** Keep all essential assets local, in the worker's release inventory, and available under subpath hosting. Bump `RELEASE` on cached changes. Run `node --test` and manually exercise the relevant [release checks](docs/release-checklist.md). Distinguish automated checks from Safari/Home Screen results; never claim iPhone verification from a desktop browser alone.

Keep decisions and evidence short: assumption, change, observed result, and remaining risk. Keep the MVP within the scope defined in `APP.md`.

For every feature report or audit, create the next numbered folder in [`docs/reports/`](docs/reports/README.md), for example `001_Feature_2027-01-01`. Put `REPORT.md` and all related artefacts in that folder, follow the naming rules there, and run `node --test` to check it.
