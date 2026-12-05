# Visual system

Color, tokens, typography, shell layout, selection UI, motion, and accessibility.

[Design index](README.md) · [Previous: Token-efficient architecture](token-efficiency.md) · [Next: Host integration](host-integration.md)

---

## Visual language

The artifact should look like a premium hand-drawn low-fidelity software sketch: light mode uses white paper, black ink, and gray placeholders; dark mode uses elevated graphite paper, off-white ink, and muted gray placeholders. Both modes keep confident stick-figure-like linework, continuous squircle corners, and no branding. Geometry is precise; humanity lives in restrained ink variation.

## Brand mark

The wireframe mark is a hand-drawn wireframe window inside a continuous squircle: a frame, one horizontal divider, and one nested content box. It uses the same ink, paper, curvature, and restrained irregularity as canvas artifacts. Production assets live in `public/`:

- `wireframe-mark.svg`: primary square mark.
- `wireframe-lockup.svg`: vector mark plus wordmark.
- `wireframe-lockup.png`: stable raster lockup for README and external documentation.
- `wireframe-icon-32.png`, `wireframe-icon-180.png`, `wireframe-icon-192.png`, and `wireframe-icon-512.png`: raster icon sizes.
- `wireframe-social.png`: social preview image.

Usage rules:

- Minimum mark size: `16px` digital.
- Minimum lockup width: `120px` digital.
- Keep clear space around the mark at least half the mark width.
- Use the black-on-paper version by default. Do not recolor the mark with the functional blue accent.
- Do not add shadows, gradients, extra strokes, or decorative effects to the mark.
- Do not redraw or randomize the window geometry per surface; the same deterministic geometry is the brand.
- Use the raster lockup where font availability cannot be controlled.

### Document palette

| Token | Light | Dark | Tailwind-style reference | Use |
|---|---:|---:|---|---|
| `color.paper` | `#FFFFFF` | `#202022` | `white` / dark graphite | Artboard and closed-shape fill |
| `color.outside` | `#E7E7E5` | `#131314` | `neutral-200` / dark graphite | Canvas outside artboard |
| `color.grid` | `#E9E9E7` | `#343438` | `neutral-200` / dark gray | Grid and template guides |
| `color.ink` | `#181714` | `#F5F5F3` | `neutral-900` / off-white | Primary strokes and text |
| `color.inkMuted` | `#6F6D68` | `#A8A8AD` | `neutral-500` / light gray | Secondary text and metadata |
| `color.placeholder` | `#D8D6D1` | `#3A3A3E` | `neutral-300` / dark gray | Placeholder fills |
| `color.accent` | `#2563EB` | `#0A84FF` | `blue-600` / system blue | Selection, focus, agent additions |
| `color.danger` | `#B91C1C` | `#FF6961` | `red-700` / system red | Errors and destructive warnings |

### Chrome palette

Chrome should use host theme variables when available. Fallbacks:

| Token | Light | Dark |
|---|---:|---:|
| `color.chrome.bg` | `#F7F7F6` | `#1C1C1E` |
| `color.chrome.bgHover` | `#EEEEED` | `#2C2C2E` |
| `color.chrome.border` | `#D6D6D3` | `#3A3A3C` |
| `color.chrome.text` | `#181714` | `#F2F2F2` |
| `color.chrome.textMuted` | `#6F6F6F` | `#A8A8AD` |

Chrome and artifact surfaces adapt to the system `prefers-color-scheme`; there is no in-app theme toggle. Dark mode is layered graphite, never flat pure black. Artifact paper darkens to `#202022`, artifact ink lightens to `#F5F5F3`, grid and placeholder tokens quiet down, and the functional accent lightens to `#0A84FF` so drawing and editing stay legible on the open canvas. Chrome surfaces derive from a separate chrome surface base token (`--wf-color-chrome-surface-base`), never from the artifact paper token, so shell elevation and artifact elevation can differ. Nested inset materials (keycaps, inputs, nested cards) use `--wf-chrome-inset`/`--wf-chrome-inset-deep`, and muted chrome text uses `--wf-color-chrome-text-muted` rather than the artifact muted-ink token.

### CSS variable and Tailwind alignment

Document tokens are emitted as CSS custom properties:

| Token | CSS variable |
|---|---|
| `color.paper` | `--wf-color-paper` |
| `color.outside` | `--wf-color-outside` |
| `color.grid` | `--wf-color-grid` |
| `color.ink` | `--wf-color-ink` |
| `color.inkMuted` | `--wf-color-ink-muted` |
| `color.placeholder` | `--wf-color-placeholder` |
| `color.accent` | `--wf-color-accent` |
| `color.danger` | `--wf-color-danger` |

`--wf-*` variables are the canonical design tokens. They are implementation hooks for the canvas shell, not a stable host-integration API.

Token rules:

- Tailwind-style references are interoperability mappings, not a requirement that the host project uses Tailwind.
- Scene objects store semantic token names such as `ink`, not raw hex values.
- Spacing uses a 4px base scale matching Tailwind spacing conventions.
- Radius, typography, spacing, color, and stroke tokens use the same named-token model.
- Updating a token value updates every rendered element that references it.
- Imported project tokens keep their original CSS variable or Tailwind names as aliases.
- Imported project tokens do not automatically recolor the low-fi sketch; applying them is an explicit refinement step.

### Shape style

| Property | Default |
|---|---:|
| Stroke width | `2px` |
| Stroke quality | deterministic smooth rough ink; slight bow and jitter; underlying scene geometry stays exact |
| Box fill | `color.paper` |
| Placeholder fill | `color.placeholder` |
| Box corner geometry | continuous squircle; role-based radius plus `0–100` smoothing |
| Line cap | round |
| Rectangle construction | one continuous squircle outline; deterministic low-amplitude ink undulation |
| Structure rule | no semantic rotation, skew, or noise; hand-drawn character lives only in rendered strokes |
| Arrowhead length | `10px` |
| Image placeholder | rectangle with diagonal X |

Corner hierarchy:

| Element class | Radius | Smoothing | Examples |
|---|---:|---:|---|
| Micro controls | `8px` | `60` | badges, chips, checkboxes, menu controls |
| Small controls | `12px` | `62` | buttons, inputs, dropdowns |
| Medium containers | `16–22px` | `72–78` | rows, cards, panels, media frames |
| Large surfaces | `24–32px` | `80–85` | modals, sheets, desktop frames |
| Mobile screen frames | `36px` | `86` | `screen.mobile` |
| Capsules | half height | `65` | toggles and pills |

`cornerRadius` and `cornerSmoothing` are optional node style fields. Radius is world-space pixels. Smoothing uses `0` for a circular corner and `100` for the deepest supported squircle. Missing values use the role hierarchy above. Nested elements should approximately follow `child radius = parent radius - inset`, clamped to the control minimum.

Squircle outlines use translated superellipse corners. Straight sides remain straight; curvature starts at zero at the tangent point and increases continuously through the corner. Rendered ink may vary by about `±0.18–0.45px`, deterministically seeded by object ID. Scene geometry never carries that noise.

Chrome surfaces use continuous corners where the rendering engine supports them. Chrome corners form a concentric squircle family: the floating toolbar uses about `22px` outer radius with `6px` padding and `16px` inner controls; panels and popovers use `20–24px` outer radius with `12–16px` inner controls; small standalone controls use `8–10px`. Nested chrome follows `child radius = parent radius - inset` so curvature stays concentric.

Elevated chrome uses a hairline low-opacity boundary, a `1px` inner top highlight, and tonal elevation: one tight contact shadow plus one soft ambient shadow. Do not stack many diffuse shadow layers. Artifact rectangles, controls, and labels do not cast shadows. These values are exposed as tokens: `--wf-radius-*` for the radius scale, `--wf-chrome-hairline`, `--wf-chrome-inner-highlight`, `--wf-chrome-surface`, and `--wf-chrome-shadow-low`/`--wf-chrome-shadow-high`.

### Color rules

- Default sketch content is grayscale.
- Accent blue is functional only: interactive and selected chrome states, keyboard focus, intent-note chrome, and agent-proposed changes. It never appears as decoration.
- Errors and destructive warnings use `color.danger` red, not accent blue.
- Approving or accepting an agent proposal is a mostly neutral action; reserve accent blue for the proposed content and interactive affordances, not for large filled approval buttons.
- No gradients.
- No decorative shadows or gloss on artifact objects. Drawn controls read as ink on paper. Depth is reserved for artboards, floating chrome, popovers, and modals.
- Imported project colors remain available as tokens but are not applied unless the user or agent intentionally raises fidelity.
- Exported low-fi output uses the document palette only.

## Typography

wireframe uses two font stacks with a strict split. Artifact and canvas object text — recognized labels, free text, document titles, exports — always uses the legible hand-print stack so the artifact reads as ink on paper. Chrome text — toolbar, menus, popovers, panels, status chrome — uses the system UI stack (`-apple-system`/`SF Pro Text` and fallbacks, exposed as `--wf-font-chrome`) for Apple-grade legibility at small sizes. The hand-drawn character belongs to the artifact, not the shell. Snapped geometry stays exact in the scene graph; only rendered artifact strokes and lettering carry the hand-drawn character. The exact hand-print fallback font file can still vary by platform because wireframe does not bundle a font yet.

Use one shared semantic ink width for screen frames, recognized shapes, paths, lines, and arrows. Camera zoom scales those strokes together so their relative thickness stays consistent. Interface overlays such as selection handles and grid lines may use zoom-compensated widths because they are chrome, not artifact ink.

| Token | Value | Use |
|---|---|---|
| `font.family` | `"Noteworthy", "Marker Felt", "Segoe Print", "Comic Sans MS", cursive` | Artifact and canvas object text |
| `font.family.hand` | Alias of `font.family` | Compatibility for artifact-label and canvas-text references |
| `font.family.chrome` | `-apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", Roboto, sans-serif` | Toolbar, menus, panels, popovers, status chrome |
| `font.size.ui` | `12px` | Toolbar and status text |
| `font.size.body` | `13px` | Menus and popovers |
| `font.size.canvas` | `16px` | Default canvas text |
| `font.size.canvasSmall` | `13px` | Dense labels |
| `font.size.docTitle` | `24px` | User-created document title |

Text rules:

- Sentence case.
- Real labels beat placeholder lines because labels help agents.
- Placeholder text may be short and generic, such as `Headline`, `Service`, or `Button`.
- Text inside objects should remain editable.
- Object labels default to horizontal and vertical centering within their container.
- Free text uses transparent bounds, centered text, and content-fitted width and height; the editing overlay uses rough accent ink rather than an opaque box.
- Long text blocks are valid objects, not second-class annotations.

## Layout and chrome

### Shell layout

```text
+------------------------------------------------------------------+
|                 [cursor] [pen] [eraser] | [phone] [monitor] [+]  |
|                                                                  |
|                  infinite paper/grid drawing surface             |
|                                                                  |
+------------------------------------------------------------------+
```

### Toolbar rules

- Floating compact toolbar.
- Tool buttons: `32 × 32px`.
- Tools use simple icons without text labels.
- Persistent chrome is minimized so the board dominates.
- No layers panel in the MVP.
- No full property inspector in the MVP.

### Selection context

When one object is selected, show a compact context bar or popover with:

- Semantic role.
- Primitive correction when the object came from sketch recognition.
- Editable label.
- Dimensions or edge endpoints.
- Parent/container when relevant.
- A compact intent-note action for sending targeted correction instructions to the host agent flow.

This is the only semantic editing surface needed for the MVP.

### Intent-note chrome

- Notes render as small numbered pins in the accent color, with muted ink for resolved or dismissed states.
- Pins are canvas chrome, not artifact ink. They do not cast artifact shadows, participate in layout, or appear as design content.
- The composer is a compact adjacent popover with the target label/id, one textarea, and explicit save/cancel affordances.
- Queued notes may use a small batch count in chrome. Do not add a persistent comment sidebar in the MVP.
- Preview-ready notes use the same accent halo language as other affected targets; applied notes become muted markers with resolution provenance available on demand.

## Motion and feedback

- Snapping happens immediately on pointer-up.
- A short 120ms settle animation may show the difference between rough stroke and snapped shape.
- Tool activation feedback is immediate.
- Chrome motion is short and tactile: fast control feedback around `120ms`, general UI transitions around `180ms`, and panel presentation up to `260ms`, using the spring-like `cubic-bezier(0.32, 1.2, 0.4, 1)` token (`--wf-motion-spring`) for small-scale movement and a calm ease (`--wf-motion-ease`) for color and opacity changes. Durations are exposed as `--wf-motion-fast`, `--wf-motion-ui`, and `--wf-motion-panel`.
- Compare toggles without animation in reduced-motion mode.
- Reduced-motion disables settle, fade, and spring animation; chrome state changes become instant.
- No ambient animation.
- No animated drawing effects.

## Accessibility

- Every toolbar action has a visible label or accessible name.
- Keyboard focus uses a 2px accent ring.
- Text contrast is at least 4.5:1.
- Selection is indicated by outline and handles, not color alone.
- Semantic object metadata must be inspectable without relying on pixels.
- Keyboard users can navigate semantic objects without a pointer. The focused object receives a visible high-contrast halo and a meaningful accessible name; selection state is announced politely.
- Toolbar and canvas chrome remain usable in narrow viewports down to 320px without overlapping critical actions.
- Reduced-motion disables settle and fade animation.

## Visual regression contract

`tests/browser/visual-states.playwright.mjs` pins structural visual behavior at the fixed 1440 × 900 browser viewport: centered empty state, token contrast, fixture geometry and clipping, connector endpoints and label halos, preview ghost opacity and affected-target halos, compare dimming and locked chrome, and dark-mode token values. `tests/browser/arrow-connections.js` separately pins edge-to-edge endpoint geometry through real pointer input.

The suite uses DOM geometry, computed styles, and exact design tokens instead of screenshot baselines. This keeps CI independent of platform font rasterization while still catching geometry, contrast, ghosting, and connector-endpoint regressions. When an intentional visual change alters one of these values, update the fixture expectation in the same change and call out the visual reason in the pull request. Do not lower the 4.5:1 text contrast requirement or remove a state without replacing its coverage.
