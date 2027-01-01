# App brief: [App name]

Fill this in when creating a new app. Remove prompts once decisions are recorded. Follow the shared design, motif, and platform contracts; document any approved exception and why it is needed.

| Decision | Answer |
| --- | --- |
| App ID, deployment URL, and shared spec revision | [Stable ID, HTTPS URL with path, source tag or commit] |
| User and situation | [Who uses it, where, and what prompts them to open it?] |
| Core job | [When X happens, I want to do Y so I can Z.] |
| Launch screen and primary action | [What can the user do immediately?] |
| MVP and explicit non-goals | [Smallest useful workflow, plus what not to build] |
| Supported devices | [Oldest iOS version you will test; other browsers/devices if promised] |
| Motif pack | [Coffee / schnauzer / running / babies / none / proposed pack] |

## Workflow and states

Describe the shortest path from opening the app to a confirmed outcome. Name the primary action, required inputs, accessible feedback, and how to correct mistakes. Specify what happens with no records, with an existing history, when offline, during a failed save, and after a cold start. Identify any features outside the offline contract and how the UI makes that limitation clear.

## Records and privacy

List record types, fields and units, required constraints, and what is intentionally not collected. Decide how timestamps, local dates, and time-zone changes are handled where relevant. Describe schema versioning, what export contains, and how the UI explains replace/import and reset. State if records are sensitive and what protecting the exported file means for the user.

## Visual identity

State the icon silhouette, decorative asset inventory or link, and where the motif appears. For each animation, record its trigger, duration, and still frame. Define the no-art and reduced-motion experiences. Use the shared light/dark tokens unchanged.

## Acceptance scenarios

Write app-specific outcomes in observable terms. Include one complete offline scenario, one failure with a safe recovery, and one backup round trip. Example for a coffee log: “After an online setup, I can record a brew in airplane mode, terminate and reopen the app, and see the brew with the same timestamp and notes.” Add these scenarios to the [release checklist](release-checklist.md).
