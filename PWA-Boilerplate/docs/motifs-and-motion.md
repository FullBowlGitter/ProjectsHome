# Motifs and motion

A motif pack gives an app its personality through its icon, pixel sprites, and optional short animations. It does not change UI colours, typography, navigation, accessibility semantics, or the meaning of an action. Start with one pack per app and a no-art fallback; an in-app motif picker is not required.

| Pack | Pixel silhouette | Good animation moment | Avoid |
| --- | --- | --- | --- |
| Coffee | Mug, beans, moka pot | One curl of steam after a brew is logged | Using a coffee metaphor instead of a clear action label |
| Schnauzer | Square head, brows, beard | A single ear perk after an entry is saved | Using the mascot for failures or destructive confirmations |
| Running | Shoe, track stripe, trail marker | Two footfalls after a run is recorded | Animating the timer or distracting during a workout |
| Babies | Sock, blocks, moon | A short star twinkle on the first routine entry | Celebratory motion over nighttime entry or sensitive reminders |

## Asset rules

- Draw small icons on an integer 16 × 16 grid and illustrations on a 32 × 32 or 48 × 48 grid. Prefer inline SVG with `shape-rendering="crispEdges"` or local raster sprite sheets with `image-rendering: pixelated`. Render at integer multiples of the native grid where practical; judge legibility on the phone, not just in the source file.
- Use `currentColor` or shared palette roles for inline art. Raster art may use values from the shared palette, with a light and dark variant when needed. Home Screen icons use a fixed composition made from the same palette, recognizable by silhouette alone. Do not add pack-specific colours. Serve all art locally.
- Decorative art is hidden from assistive technology (`aria-hidden="true"` for inline SVG or `alt=""` for images). If a mark conveys information, provide an equivalent text label. A missing sprite must not remove directions, controls, or status.
- Record the pack ID, asset paths, origin or licence, purpose and placement, and each animation's trigger, duration, and still frame in the app brief or a linked asset list. Keep destructive, error, backup, and dense data screens art-free by default.

## Motion rules

Use event-driven motion: up to one small animated sprite per view at a time. A motif animation plays once, for at most 1.2 seconds, at roughly 6–10 discrete frames per second. Play success animations only after a committed save or other confirmed outcome, never while success is still uncertain. No idle loops, flashing, parallax, or motion required to read content. Keep the sprite's layout box stable.

Under `prefers-reduced-motion: reduce`, show the still frame and remove nonessential transitions; a local motion-off setting, if offered, can only reduce motion further. Do not start animations when the document is hidden, and cancel them if it becomes hidden or reduced motion becomes active. Text feedback appears immediately in all modes.
