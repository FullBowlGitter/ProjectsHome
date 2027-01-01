# PerkyLater changelog

## Unreleased
- Fixed warning toasts offering an Undo action that could revert unrelated changes; warnings now show no action button and stay visible longer than plain status messages
- Kept the screen-on setting from arming on browsers without the Wake Lock API, stopping repeated failed lock requests and console warnings on every tap
- Rendered malformed task due and start dates as absent instead of "NaN" day counts or raw text in task cards and list subtitles, and shared one strict date validator between backup validation and rendering
- Added a stable manifest `id` and a dedicated maskable icon so Android adaptive installs keep the artwork inside the safe zone
- Announced background app updates with a Reload action when a new service worker takes control of an already-open tab
- Limited service-worker runtime cache writes to precached app files and matched offline asset lookups by exact URL, so the cache cannot grow beyond the app shell or serve wrong query variants
- Removed a stale changelog instruction that contradicted the stable cache name, and fixed a date-dependent test that failed once the calendar passed its hardcoded year
- Made cross-tab saves revisioned and conflict-safe, with three-way merges, durable conflict copies, explicit resolution, and deferred dirty-sheet synchronisation
- Validated stored envelopes and nested data before hydration, preserved corrupt records for recovery, paused unsafe writes, and normalized malformed capture defaults before persistence
- Refused newer or unknown schema versions before migration, preserved their raw records with an update-required recovery path, and kept supported older migrations idempotent
- Required a verified durable safety copy before every import or previous-data restore, added local fallback and newest-copy recovery, and aborted without mutation when neither backend could preserve one
- Required confirmed persistence before success across capture, editors, quick actions, fitness, settings, Undo, exports, imports, restores, wipes, and Morning Brew, with in-memory Retry/Export recovery and post-commit cleanup
- Kept clean editors valid across remote updates with per-record revision tracking, persistent stale warnings, save/delete mismatch rejection, and fresh baselines when reopened
- Skipped calendar events without valid modification timestamps and reported them explicitly instead of silently retaining stale content
- Rejected invalid calendar export filter dates and blocked malformed saved filters from becoming unfiltered exports
- Exposed required-field instructions and programmatic required, invalid, and error associations, including keyboard-operable custom relationship selectors
- Made Undo toast dismissal remove expired actions from pointer, keyboard, and accessibility-tree interaction while preserving logical focus
- Raised search and toolbar form-control text to at least 16px and added narrow-screen and zoom regression checks
- Decoupled fresh network responses from cache writes while retaining background `waitUntil` writes and offline fallbacks
- Surfaced persistent-storage status and backup guidance in Backup without blocking startup or fallback actions
- Aligned static install background and theme colors with the default light presentation while retaining distinct light/dark browser media theme colors

## 0.1.0
- Switched to semantic versioning (MAJOR.MINOR.PATCH, currently 0.x while in MVP); the old `v54` integer counter is retired
- Service worker now uses network-first with a stable cache name (`perkylater-runtime`), so code fixes are picked up automatically without version bumps for cache busting
- Version bumps are now only for user-facing releases: PATCH for bug fixes, MINOR for features, MAJOR for breaking changes
- Scoped the swipe-to-delete click interceptor to the swiped row so it no longer blocks FAB and nav clicks

## v54
- Added type validation for known backup settings while preserving nulls, legacy strings, numeric compatibility, and unknown custom settings

## v53
- Final full-codebase audit fixes:
  - Preserved unknown quick-date tokens and rejected NaN-shaped backup dates
  - Added safe fallbacks for unknown saved list grouping fields
  - Normalized malformed default priorities across task creation, including non-coercible JSON values

## v52
- Isolated enum and settings lookups from inherited prototype names, preserving safe fallbacks for priorities, event metadata, holidays, habit groups, legacy migrations, quick input, and recurrence exports

## v51
- Final full-codebase audit fixes:
  - Preserved null-as-missing legacy event collections while retaining required-shape validation
  - Validated parsed calendar candidates before merge and rejected non-finite toggle numbers
  - Guaranteed 44px minimum hit targets for all disclosure summaries

## v50
- Final full-codebase audit fixes:
  - Stamped routine, checklist, rest-day, group-membership, and area-reset mutations so timestamp-based merges retain edits
  - Rejected non-finite numeric backup values and guarded legacy routine set-count fallbacks
  - Enabled service-worker registration on documented IPv4/IPv6 loopback origins
  - Removed delayed sheet-focus races and added a manual Copy backup fallback when Clipboard API access is unavailable

## v49
- Preserved null-as-missing values in nested legacy exercises, ingredients, contacts, and quotes without relaxing required-field validation

## v48
- Restricted backup schema detection to own collection names, preserving prototype-named custom data without inherited-schema crashes

## v47
- Preserved supported null-as-missing legacy backup values while retaining schema-aware malformed-record rejection

## v46
- Final audit import and merge hardening:
  - Protected merge previews and updates from prototype-named collections and day keys
  - Added schema-aware backup validation with explicit legacy-shape compatibility and safe routine sorting for undated workouts

## v45
- Final full-codebase audit fixes:
  - Corrected captured-date habit rendering and enforced the three-priority Do next limit across every action
  - Escaped legacy record markup, constrained inline colors and local project images, and handled invalid quick settings safely
  - Preserved unrelated origin caches and hardened Fitness CSV and ICS exports against formula, markup, and malformed-field injection

## v44
- Audit implementation phase 6 — new product capabilities:
  - Added optional File System Access backup linking with IndexedDB handle storage, readwrite permission checks, safe writes, and Download/Import fallbacks
  - Added the opt-in three-step Morning Brew for overdue triage, energy and Do next priorities, and today's agenda
  - Preserved undo, keyboard operation, reduced-motion behavior, daily dismissal state, and offline precache coverage

## v43
- Audit implementation phase 5 — existing feature polish:
  - Added quoted-project and event-time Quick Capture tokens with consistent Note tag stripping
  - Added workout rest chimes, vibration, Stop/+30s controls, stale-callback protection, and linked exercise history
  - Added direct Home backup actions and RFC 5545 calendar import through the existing safety-copy merge preview

## v42
- Audit implementation phase 4 — modularization, hygiene, and performance:
  - Decomposed core, task views, Day Flow, data replacement, undo, and toast into focused modules and reduced entry-point test APIs
  - Removed the dead quick-capture parser and legacy ingredient residue; added version and precache integrity verification
  - Scoped delete snapshots, made backup file reading reusable, cached tags, and restored task filters with full-database undo
  - Added safe event-range prefilters and versioned memoization with mutation invalidation and a 4,000-event benchmark

## v41
- Audit implementation phase 3 — workflow ergonomics and undo consistency:
  - Prevented search fields and read-only sheets from triggering false discard prompts
  - Shared project WIP decisions across editing, activation, and inline creation; fixed inline selectors and empty placeholders
  - Centralized collection-scoped undo feedback for quick actions, habit history, and day overrides
  - Added dirty-safe linked-sheet breadcrumbs with parent restoration and explicit history clearing

## v40
- Audit implementation phase 2 — accessibility and design compliance:
  - Added semantic contrast tokens and a 330-check verification script across all ten light/dark palettes
  - Standardized 44px targets, explicit form labels/groups, accurate FAB ARIA state, and modal-safe FAB behavior
  - Replaced audited inline layouts and magic layering with shared classes and semantic z-index tokens

## v39
- Audit implementation phase 1 — critical reliability and data integrity:
  - Bounded case-insensitive recurrence calculations and safe handling of invalid repeat data
  - Change-driven startup persistence, isolated save snapshots, normalized cross-tab state, and stale-undo invalidation
  - Weekly/monthly rest-day streak protection, accurate merge previews, leap-day age parity, and corrected ICS/holiday recurrence behavior
  - Neutral relation-type forms and diagnostic storage migration logging

## v38
- Audit phase 6 — memorable people quotes:
  - Added accessible, reorderable quote and context rows with stable identities and responsive 44px controls
  - Added quote editing, escaped detail display, and global-search indexing while preserving optional schema-v4 data compatibility

## v37
- Audit phase 5 — ICS export and checklist quick-add:
  - Added stable-UID single-event exports and bulk ICS filters for dates, event types, and birthdays, with persisted settings and recurring start-date guidance
  - Preserved RFC 5545 folding, CRLF, all-day DTEND, and recurrence UNTIL formatting across filtered exports
  - Added accessible checklist quick-add controls with Enter submission, focus restoration, and task-collection undo

## v36
- Audit phase 4 — merge preview:
  - Added a pure merge diff with accurate added, updated, unchanged, and habit/routine log-union results
  - Added an escaped, focus-managed preview with field-level changes, per-section limits, and explicit non-deletion behavior before merging
  - Protected the preview from duplicate confirmation and stale cross-tab replacement while preserving schema validation and Replace restoration

## v35
- Audit phase 3 — linked navigation and task hierarchy:
  - Made project, event, location, and people pills keyboard-accessible links outside card title buttons, with 44px hit areas and separate `data-nav-*` handling
  - Added checklist conversion to child tasks with parent/child links, circular-reference validation, O(n) indexes, delete orphaning, and undo for conversion and checklist toggles
  - Repeat spawning now clears `parentTask` and does not clone existing children; schema v4 blocks hierarchy-unaware cross-tab sync while older backups remain restorable

## v34
- Audit phase 2 — neutral relationships and contextual creation:
  - Removed the People gender field so relationship labels no longer assume gender; names and options throughout the app now use neutral relation-type names
  - Preserved existing hidden `sex` values and the seven-element RT tuple layout for backward compatibility
  - Added schema-aware Create actions to the Quick Menu for supported entity views and More subviews

## v33
- Audit phase 1 — contact methods and action formatting:
  - Added labelled multi-method phone, email, and address contacts for People and Locations, with idempotent legacy migration
  - Added contact editing, detail actions, summaries, global-search indexing, and schema-v3 backups with newer-import protection
  - Preserved raw contact display values while cleaning dial, email, and map actions and blocking URI-scheme inputs
  - Added schema-aware cross-tab synchronization and responsive, keyboard-accessible contact rows

## v32
- Audit phase 0 — design system foundation:
  - Added `DESIGN.md` with shared pixel-art, coffee, schnauzer, and travel/adventure guidelines
  - Defined typography, 4px-base spacing, button and pill patterns, responsive form rows, animation, and accessibility standards
  - Established 44×44px touch targets, 3px accent focus indicators, and a prohibition on nested interactive controls for subsequent UI phases

## v31
- Audit phase 5 — product enhancements and new capabilities:
  - Made Home Day Flow interactive and included all-day events plus tasks due today
  - Added Project logo compression, error cleanup, Clear image, and detail-sheet rendering
  - Added guarded BroadcastChannel synchronization with dirty-sheet protection
  - Added shared quick-input tokens and live previews for Quick Capture and Tasks quick-add
  - Added four-week SVG insights and Fitness CSV, Recipes Markdown, and filtered Tasks Markdown exports

## v30
- Audit phase 4 — code hygiene, performance, and automated test expansion:
  - Pruned module APIs and private state, added module-API and parser-backed linting, and documented test/release workflows
  - Consolidated live-task logic and settings defaults, removed dead refactor artifacts, and guarded imported note timestamps
  - Added per-render entity indexes, memoized birthday maps, and indexed relationship-graph closure
  - Scoped routine undo snapshots to affected collections and deferred async-confirmation snapshots
  - Made text backup generation on demand and added a 1,000+ record render/backup benchmark

## v29
- Audit phase 3 — accessibility, focus management, and keyboard ergonomics:
  - Restored focus to the exact post-render control, including navigation, filter chips, and sort/group selects
  - Unified modal focus trapping and Escape handling, including nested dialogs, Recovery, and in-place sheet title/focus updates
  - Labelled custom dropdowns, day choices, ingredient/checklist/workout inputs, and converted linked rows to keyboard-accessible buttons
  - Enlarged core mobile touch targets to 44px and removed nested Call/Email interactive markup
  - Added global Cmd/Ctrl+Z undo, Quick Menu arrow/Escape/focus handling, editable Weekly Review titles, and Restore controls plus a Parked toggle for tasks

## v28
- Audit phase 2 — domain accuracy, referential integrity, and PWA reliability:
  - Completed deletion cascades for people, groups, places, saved list filters, and task filters, with timestamps on modified parent records
  - Corrected ACT Canberra Day and non-leap-year Feb 29 birthday indexing
  - Matched timed iCalendar DTSTART/DTEND value types and added UTF-8-safe 75-octet line folding
  - Made offline HTML and module loading atomic within the active cache version and awaited runtime cache writes
  - Included standalone strength entries in fitness personal bests and prevented concurrent or late wake-lock leaks

## v27
- Audit phase 1 — critical and high-severity workflow and data-safety fixes:
  - Fixed More list multi-select filters and removed legacy stray filter state during initialization
  - Protected pre-import rollback snapshots from Merge mutations and restored snapshots by clone
  - Extended unsaved-change prompts to custom form controls, repeaters, reordering, workout buttons, and Quick Capture Cancel
  - Fixed recipe search and made task live search expand matching groups, restore prior group state, and report no matches
  - Made Quick Capture use the current default priority, reject tag-only Task/Event titles, and support editable Event tags
  - Preserved workout session notes and historical exercise titles when editing; routine deletion now clears workout references and supports Undo
  - Wired parked Events out of Home, Calendar, day-type calculations, and iCalendar export while keeping them recoverable in Calendar

## v26
- Audit phase 6 — new product features:
  - Added read-first detail sheets for People, Projects, Areas, Events, and Locations with quick actions, linked items, relationship backlinks, notes, and an explicit Edit button
  - Added a Calendar toggle for projected recurring tasks and explicitly scheduled weekly/monthly habits, without mutating stored tasks
  - Added recipe serving multipliers and an Add ingredients to Tasks action that creates or appends to a Groceries checklist with scaled quantities
  - Fixed Area summaries to use the shared live-record rule after modularization

## v25
- Audit phase 5 — performance and workout parity:
  - Memoized workout sets and personal-best calculations, invalidating them only for workout or routine mutations
  - Limited relationship graph invalidation to relationship-related changes instead of every save
  - Added shared date-range event indexing for Upcoming and Calendar, including MM-DD birthday indexing and reusable day-type data
  - Added a live total-volume pill to the workout sheet; date editing, deletion, and routine/standalone separation are retained

## v24
- Audit phase 4 — accessibility, form ergonomics and workflow alignment:
  - Restored modal focus return and dialog labelling; recovery is now a theme-aware, labelled alert dialog with focus management
  - Removed the duplicate priority label and corrected priority/switch ARIA states
  - Replaced nested interactive card semantics with dedicated card-open buttons, keeping toggle, checklist and habit controls as siblings
  - Linked validation errors to their controls with per-field clearing; dropdown markup is rendered directly and conditional fields update without timers
  - Made async actions await confirmation before committing structuredClone undo snapshots, with a 10-entry stack and no 30 ms toast race
  - Preserved focus and scroll across renders, aligned FAB quick-menu accessibility metadata, and made Tasks quick-add save to Inbox

## v23
- Audit phase 3 — domain accuracy, offline/PWA reliability and import safety:
  - Fixed Australian holiday dates: VIC Melbourne Cup Day is now the first Tuesday of November and ACT Reconciliation Day the first Monday on or after 27 May
  - Fixed iCalendar export to RFC 5545: all-day DTEND is now exclusive (+1 day) and RRULE UNTIL matches the DTSTART value type
  - Service worker now awaits cache writes inside waitUntil() and refreshes both app-shell cache keys
  - Replaced the runtime Blob-URL manifest with a static manifest.webmanifest and static PNG icons (180/192/512), linked in index.html and precached
  - Pre-import safety snapshots are now stored in IndexedDB before both Merge and Replace imports, with one-tap restore
  - Runtime errors now show a non-destructive recovery overlay (Save backup / Reload / Dismiss); the destructive wipe is only offered for actual corrupt-data parse failures and requires confirmation

## v22
- Audit phase 2 — modular architecture, code hygiene and automated tests:
  - Split the single-file script into zero-build ES modules: js/core.js (domain logic and shared state), js/state.js (storage and persistence), js/ui.js (sheets and form engine), js/views.js (views and actions), js/app.js (entry point and event wiring)
  - Moved styles to styles.css; index.html now loads js/app.js as a module
  - Added a node --test regression suite (tests/core.test.mjs) covering dates, recurrence, streaks, holidays, relationships, merge, iCalendar export and storage reconciliation
  - Unified the global keyboard handlers into one dispatcher and merged the visibilitychange listeners; replaced inline onclick handlers with delegated data-act actions
  - Removed dead code: unused .chip.ovc styles, redundant role="status" assignment and the dead undo===2 branch
  - sw.js now precaches all module and style files

## v21
- Audit phase 1 — critical and high-severity reliability fixes, no feature changes:
  - Fixed inline "+ New" creation writing to the wrong label field, which corrupted Area records (now derives the field from the entity schema, with a repair migration for existing bad records)
  - Fixed modal focus restoration on dialog close and added dialog labelling for screen readers
  - Fixed standalone fitness log entries opening an empty routine editor; they now use the standard edit form, and routine workout sheets gained Date and Delete controls
  - Fixed a storage race that could overwrite newer local data with stale IndexedDB state (entries now carry savedAt timestamps with newest-wins reconciliation, and writes are serialized)
  - Added null guards to checklist toggles, blocked Delete on protected rows, and added relationship-type cascade cleanup
  - Fixed daily habit best-streak inflation from rest days
  - Fixed the workout rest timer leaking when a sheet is dismissed, and partial-edit drift in corrupt-data wipe, backup merge, and relationship records

## v20
- Code hygiene release, no feature changes: consolidated duplicate CSS rules, extracted shared helpers (month calendar grid, list filtering, habit frequency), clarified naming, and synced APP_VERSION with the service worker cache name.


## v8 to v19
- Home sections, habit scheduling with missed flags, areas, parking lot and WIP limit, task checklists, fitness routines and workout sessions,
  quick-add menu, filters and grouping on every list, swipe to delete with undo, recipe ingredient rows, Solarized palette,
  responsive layout for iPad and desktop, merge or replace import, crash recovery, recurring tasks.

## v7
- UI/UX & pixel art refresh:
  - Added handcrafted inline pixel-art SVG icons across the app (bottom navigation bar, animated steaming PerkyLater coffee mug hero mascot with time-of-day pixel sun/moon & twinkling stars, pixel plus and lightning bolt FAB, red overdue pennant flag, animated streak flame, history calendar, search magnifying glass, and empty-state pixel art).
  - Added a segmented pixel "Daily Perk Meter" in the Home hero card tracking combined daily tasks and habits progress.
  - Added a lightweight Canvas pixel-confetti/sparkle burst effect when completing tasks, logging habits, or hitting streak milestones (respects OS reduced motion and adds a Pixel particle effects toggle in Settings).
  - Added 4 selectable colour palettes in Settings (Indigo Brew, Matcha Cafe, Sunset Arcade, Midnight Mocha), each with full Light and Dark mode support.
  - Smooth bottom-sheet entrance transitions, tactile press states, and improved mobile spacing/accessibility.
- Quick capture FAB: remains anchored in the bottom-right corner even after pressing once on an entity page (no longer jumps to the top right). While a sheet is open it switches to the pixel lightning bolt icon for Quick capture; otherwise it opens the quick menu.
- Task overhaul:
  - Added 4-tier priority system from highest to lowest with colour-coded check circles and badges: Essential (Red), Important (Amber), Optional (Blue), and Misc (Grey), with helper definitions shown in the Task form. Existing High/Normal/Low tasks migrate automatically.
  - Added overdue flags (red pixel pennant + days-late badge) on incomplete past-due tasks across Home, Tasks, and Calendar.
  - Added Projects (with status, colour, target date, and notes) accessible under More and directly from Tasks, plus inline "+ New" project creation inside the Task form.
  - Tasks can now link to an Event and/or multiple People, and support freeform/reusable Tags with clickable tag suggestions.
  - Added Suggested start date with a "Show on Home from start date" toggle so tasks surface on Home once their start date arrives.
  - Added Task grouping (Priority, Project, Due date, Start date, Tag, Person, Event, None), sorting (Priority, Due date, Start date, Title, Project, Newest), live search, and quick filter chips (All, Overdue, Today & active, and Projects).
- People & multiple groups:
  - People now have a Nickname field (plus Company and Address), displayed across lists, birthdays, search, and linked selectors, plus quick Call/Email buttons on saved profiles.
  - Added first-class Groups (Sports team, Family group, Friendship group, Colleagues, Household, Club / Community, Other) so any person can belong to multiple groups at once via tappable group chips on their profile or via More > Groups, with group filter pills at the top of the People screen. Legacy relationship groups migrate automatically.
  - Added default Sports team, Family group, Friendship group, and Club / Community relation types.
- Habits:
  - Added Current streak calculation (for Daily, Weekly, and Monthly habits) with a pixel flame badge on every habit card, plus Best streak and total completions.
  - Added a mini 7-day pixel activity strip on habit cards and an interactive Habit History sheet with a full multi-month calendar where any past or current date can be tapped to toggle historical completions in-place.
- Events:
  - "Show under Upcoming" now includes a "Don’t show" option (lead = 0) to suppress events from Home’s Coming up section.
  - Added Yearly repeat, linked People (attendees), and an optional Link/meeting URL field.
- Entity fields & extra improvements:
  - Recipes: Meal type (Breakfast, Lunch, Main meal, Snack, Dessert, Side, Drink), Prep time, Cook time, Cuisine, Dietary/tags, and Source/URL.
  - Fitness log: Activity type (Strength, Cardio, Mobility/Stretch, Sport, Walk/Run, Class, Other), Duration, Distance, and Effort level.
  - Locations: Category, Suburb/City, Phone, and Website/Maps link.
  - Notes: Optional Title, Category, Tags, Pinned status, and one-tap "Convert to Task" / "Convert to Event" actions.
  - Habits: Optional Trigger/cue field.
  - Global Search overlay accessible from the Home hero (searches across all entities including nicknames and tags).
  - Calendar: Added "Jump to today" button, subtle due-task indicator dots, shows tasks due on the selected day alongside events, and lets you add either an Event or a Task due on that day.
  - Backup & data: Added one-tap Download .json backup and Import .json file alongside text copy/restore; backup schema includes projects and groups.
  - Service worker cache bumped to perkylater-v7 in sw.js.

## v6
- Birthdays show an age ("Turns 46") when the birth year is known. Each person has a Birth year setting (Known or Unknown); with Unknown only the day and month are used and no age is shown.
- Date and time fields no longer run wider than the form on iPhone.
- Settings added under More: appearance (System, Light or Dark), week start (Monday or Sunday), default event type, default habit time of day, and how far ahead Coming up looks.
- Quick menu button: the floating button opens Quick note and configurable navigation shortcuts. While a sheet is open, it switches to Quick capture; on Home and other views the menu provides the capture and navigation shortcuts.
- Home no longer has Quick capture and Add event at the top. They sit at the bottom with Add task.
- Relationships module (More): People have a gender (used for names such as brother and sister), a relation to you, and a Relationships screen for links to other people and groups. Relation types are editable records (name, optional female and male names, description, and kind: Directed with an opposite, Mutual, or Group). Defaults cover parent, child, sibling, half-sibling, spouse, partner, grandparent, grandchild, aunt or uncle, niece or nephew, cousin, in-laws, friend, and the groups colleague and household.
- Inheritance rules are editable records of the form: if X is A of Y and Y is B of Z, then X is C of Z. Defaults give, for example, that a brother of yours is a sibling both ways, his children are your nieces and nephews, and his parents are also your parents. Opposites are added automatically.
- Inherited links can be changed per pair: choose a different type (for example half-sibling) or Not related to hide it. Removing your setting restores the inherited link.
- Other improvements: modal sheets have dialog roles, close with Escape and stop scrolling the page behind them; Me record added to People so relations can point to you; backups include settings and relationship data.

## v5
- New look: indigo and violet scheme, rounded type, floating icon tab bar, bordered groups on Home, gradient header.
- Events have colours and default icons by type, a selectable icon, and a per-event or per-type lead time for the Coming up group on Home (birthdays 14 days).
- Calendar dots take the colour of the event type.

## v4
- Home with Quick capture (note, task or event), unprocessed notes count, and Notes under More.
- Events with start and end dates and times (end can be on a later day), types, and birthdays shown as yearly events.
- Habits: daily, weekly or monthly targets; Morning, Afternoon, Evening and Anytime groups; green, amber and grey status dots.
- Day types (work day, weekend, holiday, day off) with automatic rules, built-in New South Wales public holidays, vacation and day-off events, and a manual override per day.

## v3
- Service worker (sw.js) added so the app opens offline. Change the cache name in sw.js whenever index.html changes.

## v1 and v2
- First single-file version: local events with repeat, habits, tasks, fitness log, people, locations and recipes; data kept on the device; backup and restore as text.
