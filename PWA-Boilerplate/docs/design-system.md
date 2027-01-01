# Design system

The collection should feel like a well-used notebook: warm, readable, and calm. Use paper-toned surfaces and deep teal actions, with pixel art for character rather than instruction. The task at hand should remain clear without artwork, colour perception, or motion.

## The shared palette: Linen & Ink

This is one semantic palette with two appearances. Use these CSS custom properties as the only source for UI colours. A motif pack may reference them but must not redefine them.

| Token | Light | Dark | Role |
| --- | --- | --- | --- |
| `--canvas` | `#F7F3EA` | `#171E22` | Page and browser chrome |
| `--surface` | `#FFFCF6` | `#212B30` | Cards, forms, sheets |
| `--surface-raised` | `#EFE7D9` | `#2C393F` | Selected or grouped surface; not the sole selection cue |
| `--text` | `#232A2D` | `#F5F0E6` | Primary text, labels |
| `--text-muted` | `#4D595B` | `#B8C3C1` | Secondary text, hints |
| `--border` | `#788080` | `#81918F` | Meaningful outlines and dividers |
| `--accent` | `#00665B` | `#80D6C5` | Primary action fill, links, selected marker |
| `--on-accent` | `#FFFFFF` | `#102927` | Content on the accent fill only |
| `--focus` | `#694397` | `#D6B5FF` | Focus ring |
| `--success` | `#255F3F` | `#A3DDB2` | Confirmed or saved |
| `--warning` | `#744600` | `#FFD18A` | Warning or attention needed |
| `--danger` | `#A33338` | `#FFACAE` | Errors and destructive-action labels |

- Default to **System** via `prefers-color-scheme`. Settings offer **System**, **Light**, and **Dark**. Persist the explicit preference locally; choosing System resumes following live system changes. Set CSS `color-scheme` and the document's `theme-color` to match the effective mode. The manifest declares the light fallback for launch metadata; OS chrome may not honour runtime changes everywhere.
- The approved pairs are `--text`, `--text-muted`, `--accent`, `--success`, `--warning`, and `--danger` on any of the three neutral surfaces; `--on-accent` on `--accent`; and `--border` and `--focus` against the three neutral surfaces. Aim for at least 4.5:1 for normal text (3:1 for qualifying large text), and 3:1 for meaningful boundaries, icons, and focus indicators. Do not create new pairs by tinting tokens with opacity. Status must include words or another cue; links in prose are underlined.
- Use a 2 CSS px focus outline with at least a 2 CSS px offset so the ring is drawn against a neutral surface, including around solid primary buttons. Keep focus visible when navigating near sticky UI. Forced-colour settings should be allowed to override the palette.

## Layout and type

Use the system font stack (`-apple-system, BlinkMacSystemFont, system-ui, sans-serif`), with 1rem body text at 1.5 line height; keep editable inputs at least 16 CSS px. Titles use 1.75rem bold, section headings 1.25rem bold, and secondary copy at least 0.875rem. Use tabular numerals where values line up. Never use pixel lettering for controls, form instructions, or data.

Use a 4 CSS px spacing grid (4, 8, 12, 16, 24, 32), 12 px control radii, 16 px cards, and 24 px sheets. Give the main content 16 px side padding plus any required safe-area clearance. Start with one column; keep readable content near 40rem wide when there is space. At 320 CSS px and with text enlarged to 200%, the primary workflow must remain usable without sideways page scrolling. Let labels wrap.

## Component contract

| Component | Shared pattern |
| --- | --- |
| App shell | Show the screen title and its primary action. Use standard links and buttons. Add labelled bottom navigation only for real peer destinations; indicate the current destination visually and programmatically. |
| Buttons | One dominant action per task region; secondary actions are neutral. Buttons, icon controls, and nav items have at least 44 × 44 CSS px hit areas. Give icon-only controls accessible names. Never make a swipe the only route to an action. |
| Entries and forms | Use visible labels, native inputs, explicit units, and inline errors associated with fields. Preserve edits when a save fails. Provide undo for reversible operations or confirmation for destructive ones. |
| Sheets and dialogs | Use a named modal only for a focused task. Keep background inert, manage initial and return focus, and provide a visible close or cancel button. Keep fields and actions reachable above the iPhone keyboard. |
| Empty, offline, and error states | Explain what happened, what data is safe, and what to do next. Announce meaningful status changes without moving focus. Don't show an offline warning merely because the network is down if the current action still works. |

Use logical focus order, support keyboard activation, and test with VoiceOver. Navigation, validation, save confirmations, and system status must not depend on sprite animation.
