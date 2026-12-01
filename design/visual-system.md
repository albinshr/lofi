# Visual system

Color, tokens, typography, shell layout, selection UI, motion, and accessibility.

[Design index](README.md) · [Previous: Token-efficient architecture](token-efficiency.md) · [Next: Host integration](host-integration.md)

---

## Visual language

The artifact should look like a hand-drawn low-fidelity software sketch: white paper, black ink, gray placeholders, rough stick-figure-like linework, and no branding.

### Document palette

| Token | Value | Tailwind-style reference | Use |
|---|---:|---|---|
| `color.paper` | `#FFFFFF` | `white` | Artboard and closed-shape fill |
| `color.outside` | `#E5E5E5` | `neutral-200` | Canvas outside artboard |
| `color.grid` | `#E5E5E5` | `neutral-200` | Grid and template guides |
| `color.ink` | `#171717` | `neutral-900` | Primary strokes and text |
| `color.inkMuted` | `#737373` | `neutral-500` | Secondary text and metadata |
| `color.placeholder` | `#D4D4D4` | `neutral-300` | Placeholder fills |
| `color.accent` | `#2563EB` | `blue-600` | Selection, focus, agent additions |
| `color.danger` | `#B91C1C` | `red-700` | Errors and destructive warnings |

### Chrome palette

Chrome should use host theme variables when available. Fallbacks:

| Token | Light | Dark |
|---|---:|---:|
| `color.chrome.bg` | `#F7F7F7` | `#1C1C1E` |
| `color.chrome.bgHover` | `#ECECEC` | `#2C2C2E` |
| `color.chrome.border` | `#D2D2D2` | `#3A3A3C` |
| `color.chrome.text` | `#171717` | `#F2F2F2` |
| `color.chrome.textMuted` | `#6F6F6F` | `#A8A8AD` |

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
| Box corner radius | `4px` |
| Line cap | round |
| Rectangle construction | four independent edge strokes with small deterministic corner overdraw |
| Structure rule | no semantic rotation, skew, or noise; hand-drawn character lives only in rendered strokes |
| Arrowhead length | `10px` |
| Image placeholder | rectangle with diagonal X |

### Color rules

- Default sketch content is grayscale.
- Accent blue is functional only: selection, focus, and agent additions.
- No gradients.
- No decorative shadows.
- Imported project colors remain available as tokens but are not applied unless the user or agent intentionally raises fidelity.
- Exported low-fi output uses the document palette only.

## Typography

Chrome uses the host/system font. Artifact labels use a legible hand-print font stack so the board reads as a paper sketch while remaining editable text. Snapped geometry stays exact in the scene graph; only rendered strokes and lettering carry the hand-drawn character.

Use one shared semantic ink width for screen frames, recognized shapes, paths, lines, and arrows. Camera zoom scales those strokes together so their relative thickness stays consistent. Interface overlays such as selection handles and grid lines may use zoom-compensated widths because they are chrome, not artifact ink.

| Token | Value | Use |
|---|---|---|
| `font.family` | `system-ui, -apple-system, "Segoe UI", sans-serif` | Toolbar, menus, and host chrome |
| `font.family.hand` | `"Noteworthy", "Marker Felt", "Segoe Print", "Comic Sans MS", cursive` | Artifact labels and canvas text |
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

This is the only semantic editing surface needed for the MVP.

## Motion and feedback

- Snapping happens immediately on pointer-up.
- A short 120ms settle animation may show the difference between rough stroke and snapped shape.
- Tool activation feedback is immediate.
- Compare toggles without animation in reduced-motion mode.
- No ambient animation.
- No animated drawing effects.

## Accessibility

- Every toolbar action has a visible label or accessible name.
- Keyboard focus uses a 2px accent ring.
- Text contrast is at least 4.5:1.
- Selection is indicated by outline and handles, not color alone.
- Semantic object metadata must be inspectable without relying on pixels.
- Reduced-motion disables settle and fade animation.
