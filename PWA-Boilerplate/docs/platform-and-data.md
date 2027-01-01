# Platform and data

## Delivery and installation

Ship static HTML, CSS, JavaScript modules, icons, and local assets over HTTPS. No server code, accounts, sync, analytics, runtime CDN, or mandatory build step. Test tooling can have development dependencies. A typical root contains `index.html`, `styles.css`, `manifest.webmanifest`, `sw.js`, `js/`, `icons/`, and `assets/`.

Use relative asset URLs so the app works at a site root or a GitHub Pages project path. Keep the service worker at the app root and its scope within that path. Set an explicit stable manifest `id`, `start_url`, and `scope`, all resolving within the app's deployed path. Use `display: standalone`, `name`, `short_name`, and local PNG icons at 192 and 512 px. Also link a 180 px Apple touch icon from the HTML. Treat the deployed origin and identity as stable; moving host or path is a migration, not an automatic transfer of data.

- Installing is optional. In Safari, explain how to use the share menu's **Add to Home Screen** and enable **Open as Web App** where shown. The app must also work in an ordinary Safari tab; don't gate features behind installation.
- Include `viewport-fit=cover`; apply `env(safe-area-inset-*)` to edges under cutouts and the Home indicator. Test fixed bars and dialogs with the on-screen keyboard, rotation, and Safari's changing viewport. Don't disable pinch zoom.
- Default to a single entry point and a predictable launch screen. If adding deep links or persisted navigation, document how cold starts, Back/Forward, and offline reloads work.

## Offline and release updates

**A first visit needs a connection.** Show “Ready for offline use” only after the current page has a controlling worker and that worker confirms the required assets were cached. Prompt for a reload if needed to bring the first page under control. The installed app may need its own initial online launch. Once ready, the core workflow, history, settings, and backup/import must work in airplane mode.

Precache the complete app shell, including its transitive module graph and essential icons, as one versioned release; a failed install must not displace the previous working release. Use app-prefixed cache names and a release-consistent asset strategy: serve active-release files from its cache, not a mix of unversioned network responses and cached modules. Intercept only in-scope same-origin GETs. Serve the cached shell for supported app navigations; unknown paths must not become silent successes. Never use Cache Storage for user records.

Let updates wait while the app is open. The starter activates a waiting release only after all old clients close. If an app adds an explicit apply-and-reload action, enable it only after pending writes settle and unsaved input is protected. Reload controlled clients before continuing work with the new release; if that cannot be coordinated, keep the default close-to-update behavior. Delete only the app's obsolete caches, never other apps' caches or IndexedDB. Failed downloads leave the existing release usable. A code rollback must not downgrade or erase user data; if the storage is newer than the running app, block writes and guide the user to a compatible version.

## Local records and recovery

Use **IndexedDB** as the single source of truth for records and `localStorage` only for small noncritical preferences such as appearance. Use an app-specific namespace for databases, storage keys, and caches. Shared-host apps are not separated by origin merely because their paths differ; use separate origins where app-to-app isolation matters. Assume Safari and the installed app may have different storage; offer export/import rather than promising records will follow automatically.

Version the schema and use transactional migrations. A write is “saved” only after its transaction completes. If opening, migrating, or writing fails, retain the previous data and any unsaved input where possible, show a clear failure/recovery path, and do not silently create a fresh dataset. Local storage is not guaranteed permanent: users may clear it, browsers may evict it, and losing the device can mean losing records. Say so in the data settings.

Provide **Export backup** and **Import backup** in the app. The baseline is a downloadable JSON file and a standard file picker; test both with Files on iPhone without relying on linked-file APIs. Each export includes `appId`, `schemaVersion`, an ISO 8601 `exportedAt`, and the records needed to restore. It contains personal data in plaintext; explain this before saving or sharing it. Do not include diagnostics or app caches in the backup.

Validate the file against the app ID, supported version, and record constraints before mutating storage. Preview its date and counts, show whether import will replace existing records, and give the user a chance to export current data before they confirm. Apply the import atomically; cancellation or failure leaves the previous dataset intact. Merge is optional and requires a documented conflict policy. Provide a separate, confirmed reset that affects only this app's records.

Treat records and backups as untrusted data: use text-safe rendering, never interpolate them as HTML, and never send them to the static host or third parties. Collect only fields the workflow needs, especially in apps about children, health, or location. If the app cannot safely support a use case without background execution, cloud recovery, or secure access controls, say so and leave that use case out of scope.

References: [Apple's iPhone installation guide](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios) and [WebKit's storage policy](https://webkit.org/blog/14403/updates-to-storage-policy/).
