# PerkyLater Design System

- **Status:** Phase 0 foundation for all subsequent UI work
- **Scope:** Visual language, component patterns, interaction, motion, and accessibility

This document is the design contract for PerkyLater. It preserves the app's practical, local-first character while giving it a recognizable handmade personality. New UI must follow these standards; existing screens should converge on them when those screens are next changed. This document does not itself implement later-phase features.

## Philosophy

PerkyLater should feel like a well-used personal notebook: calm, capable, warm, and slightly playful. The interface helps someone capture a thought, make a plan, and return to it later without friction.

- **Content and tasks before decoration.** Clear hierarchy, readable text, and reliable workflows take priority over thematic artwork.
- **Handmade, not noisy.** Small pixel-art details and tactile controls provide character without turning every screen into a game.
- **Coffee, companionship, and curiosity.** Coffee rituals, schnauzer companions, and travel or adventure provide a flexible visual vocabulary.
- **Themes are seasoning, not structure.** Use a motif only when it clarifies or appropriately delights. Do not force coffee, dog, or travel artwork into dense forms, data displays, errors, or destructive workflows.
- **Accessible by default.** Keyboard operation, visible focus, sufficient contrast, reduced motion, and generous touch targets are requirements rather than polish.
- **Local-first clarity.** Status, offline behavior, save state, and destructive actions must be understandable without relying on decoration or animation.

## Visual Foundations

Use the existing CSS custom properties rather than introducing one-off colors. `--bg`, `--card`, `--ink`, `--mute`, `--line`, `--acc`, `--soft`, `--accink`, and the semantic warning, success, amber, grey, and priority colors form the shared palette.

Every palette must work in light and dark mode. Body text and meaningful icons must meet WCAG AA contrast: at least 4.5:1 for normal text and 3:1 for large text and UI-component boundaries. Do not communicate status by color alone; pair color with text, shape, or an icon with an accessible name.

The default visual language combines soft rounded surfaces, compact pixel details, subtle borders, and small tactile shadows. Gradients are reserved for prominent moments such as the Home hero and primary actions, not stacked throughout ordinary forms.

## Pixel Art Guidelines

Pixel art is PerkyLater's primary illustrative voice.

- Use handcrafted inline SVG or canvas rectangles on an integer grid. Keep `shape-rendering="crispEdges"` and `image-rendering:pixelated` where applicable.
- Build icons from deliberate square or rectangular clusters rather than smoothly scaled bitmap artwork. Avoid blurry resampling, fractional coordinates, and excessive detail at small sizes.
- Reuse the shared pixel-icon library for navigation, the Home coffee scene, FAB symbols, flags, streaks, history, search, and empty states. Extend that library instead of duplicating near-identical artwork.
- Use theme variables or `currentColor` when artwork must adapt to palettes. Reserve fixed colors for intentional details such as coffee, steam, or celebration particles.
- Mark decorative artwork `aria-hidden="true"`. A meaningful standalone icon needs an accessible name; never make an icon the only way to understand an action or status.
- Prefer pixel art for navigation, mascots, empty states, milestones, and small status markers. Use ordinary typography and simple controls for body copy, dense metadata, form instructions, and data-dense views.
- Test artwork at its rendered size in every palette. If pixel detail disappears or reduces legibility, simplify the artwork rather than enlarging visual noise.

## Coffee Influence

Coffee supplies both the mascot and a useful metaphor for transforming raw input into something enjoyable. The existing steaming mug remains the Home hero's anchor.

| Motif | Appropriate design use |
| --- | --- |
| Coffee beans | Small captures, saved ideas, collections, and the starting point of a workflow |
| Grinders | Refining quick capture, processing input, or turning a rough note into structured data |
| Moka pot | Brewing routines, repeatable rituals, and multi-step preparation |
| Filter | Search, filtering, and reducing a large collection to what matters |
| Batch | Batch export, grouped review, and processing several records together |
| Espresso | Fast, focused actions such as quick capture or a compact primary action |

Use these motifs selectively. A filter icon should accompany a real filter, not appear as unrelated decoration; a batch icon must not imply that an action affects multiple records when it does not. Coffee-brown accents may enrich suitable palettes such as Midnight Mocha, but semantic colors and text contrast remain authoritative. Do not add coffee artwork to every empty state or use it to obscure validation and error messages.

## Schnauzer Influence

The schnauzer mascot represents loyal companionship, alertness, and a distinctive rectangular silhouette with expressive eyebrows and a beard. Translate those traits into simple, recognizable pixel clusters rather than realistic fur texture.

Use a schnauzer occasionally for People and relationship moments, encouraging empty states, milestones, or a friendly brand mascot. Keep its expression neutral and supportive. Do not use the mascot for destructive confirmations, alarming errors, or dense productivity views, and do not let decorative artwork displace the action a person needs to take.

A schnauzer illustration is optional. When no suitable mascot moment exists, the interface should remain complete and coherent without one.

## Travel & Adventure

Travel artwork expresses wayfinding, exploration, and making progress beyond the immediate day. Maps, compass points, trails, pins, luggage, tents, planes, and trail markers are appropriate visual references. Existing Travel and Vacation event symbols remain part of this vocabulary.

Use travel motifs for Places, journeys, upcoming adventures, linked destinations, and occasional empty-state illustrations. Navigation should borrow the clarity of a good map: clear labels, predictable hierarchy, visible current location, and obvious routes back.

Do not turn routine task lists, settings, backup tools, or forms into decorative travel scenes. Adventure imagery must never imply that data is synced or available remotely; PerkyLater remains local-first.

## Typography

Use the existing rounded system font stack for a friendly but highly legible interface. Pixel artwork must never replace readable body text.

| Usage | Standard |
| --- | --- |
| Body and controls | 16px with a 1.4 line height; form inputs remain at least 16px to avoid iOS focus zoom |
| Page title (`h1`) | 27px, weight 800, tight letter spacing |
| Section title (`h2`) | 21px, weight 800 |
| Group label (`h3`) | 12px, weight 800, uppercase, subtle letter spacing, muted color |
| Supporting text | 13px or larger in the muted color, with sufficient contrast |
| Numeric or compact status text | Existing monospace stack, using tabular numbers where alignment matters |

Keep line lengths comfortable, allow text to wrap instead of truncating essential content, and preserve a clear heading hierarchy. Buttons and pills use concise labels; accessible names may be more explicit than visible text when an icon-only control requires it.

## Spacing & Layout

Use a **4px base unit** for new layout work. Preferred spacing steps are 4, 8, 12, 16, 24, and 32px. Existing compact 2px, 6px, 10px, and 14px values are legacy patterns, not a reason to rewrite unrelated screens; new components should use the base system or document a deliberate exception.

- Use 8px for gaps within rows and between related controls, 12–16px for card padding, and 16–24px between major sections.
- Keep related labels close to their controls and separate unrelated groups with visibly larger space.
- Use flexible rows that wrap when necessary. Controls must shrink safely with `min-width:0`; avoid fixed widths that overflow narrow screens.
- Preserve safe-area insets, bottom-navigation clearance, and sheet action clearance on mobile.
- Retain the responsive progression: compact mobile layout, wider multi-column layouts from 700px, split calendar layouts from 900px, and side navigation from 1100px. New work must remain usable at 320 CSS px and at 200% zoom.
- Use the established radius language: approximately 8px for pills, 12–14px for controls, 18px for cards, and 24–28px for groups, heroes, and sheets. Consistency matters more than adding new radii.

## Interactive Element Standards

### Touch Targets

Every new or modified interactive control must have a target of at least **44×44 CSS px**, retaining PerkyLater's v29 standard. This intentionally exceeds WCAG 2.2 AA's 24×24 CSS px minimum while following its target-size and spacing guidance.

- Measure the actual hit area, not only the visible icon or text.
- Inputs, selects, textareas, buttons, clickable pills, add/remove controls, and reorder grips must meet the minimum in both dimensions.
- Icon-only controls need a 44×44px target and an accessible name.
- Do not solve a compact layout by shrinking targets. Increase spacing, wrap controls, or move secondary actions into a sheet.
- Adjacent targets need enough separation to prevent accidental activation.

### Focus Indicators

All keyboard-operable controls must have a clearly visible **3px solid accent outline** using `var(--acc)`, normally with a 2px offset:

```css
:focus-visible {
  outline: 3px solid var(--acc);
  outline-offset: 2px;
}
```

Apply the indicator to the actual interactive element, including custom controls and clickable pills. Never remove an outline without providing an equally visible replacement. Check focus contrast against card, soft, accent, and dark backgrounds. Modal focus must be trapped while open and returned to a logical control when closed.

### Buttons and Pills

- **Default button:** card background, 1.5px line border, 14px radius, readable ink, and a minimum 44px target.
- **Primary button:** the existing accent gradient, strong label contrast, and a restrained tactile shadow. Use one clear primary action per immediate workflow.
- **Destructive button:** warning color plus explicit text or an accessible warning label; color alone is insufficient. Keep destructive actions separate from routine primary actions.
- **Small button:** compact padding and typography are allowed, but the target remains at least 44×44px.
- **Non-interactive pill:** use a `span` or equivalent non-focusable element for priority, due date, tags, and other metadata.
- **Clickable pill:** use a real `button` or link with visible hover, pressed, and focus states. AUD-005 may use a compact 32px visual height, but only if padding or a pseudo-element expands the actual hit area to at least 44×44px. A bare 32px clickable target is non-compliant.
- Place card pills in a `.card-pills` container that is a sibling of `.card-open`, not inside it. Card navigation uses the planned `data-nav-type`/`data-nav-id` attributes so it does not conflict with detail-sheet `data-linked-type` handlers.

Hover styling is supplemental. Every action must remain identifiable and operable by keyboard and touch.

### No Nested Interactive Elements

**Never nest one interactive control inside another.** This includes buttons, links, inputs, selects, textareas, summaries used as controls, and elements with interactive roles or tabindex inside a button or link.

In particular, do not place clickable pills, Call/Email actions, checklist buttons, or convert buttons inside `.card-open` or another button. Make them siblings within the card or row. Keep event-delegation attributes distinct so one activation cannot trigger two handlers.

Native label-to-input association and a `details` element's own `summary` are valid HTML patterns; this rule prohibits nested *controls*, not valid label association. Validate rendered markup, not only the template source.

### Form Row Patterns

Forms must remain readable, labelled, and keyboard operable at narrow widths.

- Give every input, select, textarea, custom dropdown, reorder grip, and remove button an explicit accessible label. Link validation errors to the control and expose invalid state programmatically.
- Use a labelled group for a repeated field. Each repeater row belongs to a row container; its Add button follows that container as an adjacent element so delegated `previousElementSibling` insertion is reliable.
- Keep row controls as siblings. Do not nest Remove, Add, drag, link, or conversion controls inside another interactive element.
- For AUD-001 contact rows, use a consistent structure: reorder grip, kind selector, custom-label input, value input, and Remove button. The value input must suit the selected kind, and every part needs a label and a 44×44px minimum target.
- For AUD-011 quote rows, use: reorder grip, quote-text input, context input, and Remove button. Use stable quoted data selectors such as `[data-q="text"]` and `[data-q="context"]`; preserve row identity when saving.
- Use flexible widths and wrapping or a responsive grid so three-part contact rows and two-part quote rows do not overflow. Avoid placing essential controls off-screen in a horizontal scroller.
- Reordering must have a keyboard-operable alternative to dragging. Focus should remain on the moved row's grip after reordering.
- Use 4px-base spacing, normally an 8px row gap and 8px vertical separation. Existing compact 6px repeater gaps may be retained where changing them is unrelated to the work.
- Preserve entered text exactly for display; trim or normalize only when the feature's data rules explicitly require it.

## Animation

Motion should explain a change or add a small moment of delight, never delay access to content.

- Keep routine transitions subtle and approximately 100–250ms. Use stepped timing for pixel effects and gentle easing for sheets and presses.
- Reserve steam, twinkle, pop, particle bursts, and similar effects for appropriate mascot, completion, streak, and milestone moments.
- Do not animate layout repeatedly while someone types, and do not use infinite motion to attract attention to routine actions.
- Honor `prefers-reduced-motion: reduce` by disabling non-essential animation and transitions. Also honor the existing Pixel particle effects setting.
- Never make animation the only indicator of saving, completion, failure, or new content. Provide persistent text or programmatic status equivalent.
- Ensure focus restoration does not depend on a timer or animation frame racing the render.

## Accessibility

Accessibility is a release criterion for every UI-changing phase.

- Use semantic HTML before adding ARIA. Provide one obvious keyboard path for every pointer action, including reordering and custom controls.
- Maintain visible 3px accent focus indicators, logical tab order, modal focus trapping, Escape behavior, and focus restoration.
- Meet the 44×44px project target minimum and WCAG 2.2 target-size guidance. Do not rely on hover to reveal essential actions.
- Meet WCAG AA contrast in every palette and mode. Pair color with text, shape, or an accessible icon name.
- Use explicit labels and instructions, programmatic invalid state, and error associations. Required fields must not be indicated by color alone.
- Use polite live regions for non-urgent status such as toasts; urgent errors need an appropriate alert behavior and persistent explanation.
- Support reduced motion, text resizing, 200% zoom, narrow screens, safe areas, and touch keyboards without clipped controls or lost content.
- Test rendered markup for nested interactives, duplicate IDs, missing labels, and conflicting delegated handlers.

## Phase Acceptance Checklist

Before a later UI phase is considered complete, verify all applicable items:

- [ ] The work follows this document and does not force an unsuitable theme.
- [ ] Text, controls, and artwork work in every light/dark palette with sufficient contrast.
- [ ] Every interactive target is at least 44×44px, including compact pill hit areas and form-row controls.
- [ ] Every control has a 3px solid accent focus indicator and a logical keyboard interaction.
- [ ] Rendered HTML contains no nested interactive controls or conflicting activation handlers.
- [ ] Buttons, non-interactive pills, and clickable pills use the correct element and pattern.
- [ ] Form rows are labelled, responsive, keyboard operable, and built on the 4px spacing system.
- [ ] Animation and particles respect reduced-motion and user settings.
- [ ] Tests cover the new interaction and important edge cases; existing tests are not weakened.
- [ ] Verification includes the full test suite, linting, syntax and import checks, benchmark, and inspection of the complete diff.
