# Product and templates

Product frame, design principles, user experience, artifact types, and starter templates.

[Design index](README.md) · [Next: Research learnings](research.md)

---

## Product frame

Wireframe is a semantic sketchpad for software design inside agentic development tools. It lets people draw UI wireframes, architecture diagrams, logic flows, design docs, and rough implementation ideas, then send those drawings to an agent as structured context.

It is not only a UI wireframing tool. It is a shared visual thinking surface for people and coding agents. The canvas is code-native: agents can inspect the same HTML/CSS/SVG structure and tokens that render the artifact.

### Primary loop

```text
draw rough idea
  -> snap into clean structure
  -> send to agent
  -> agent interprets or edits it
  -> user reviews and draws more
  -> repeat
  -> final handoff for implementation
```

### Audience

- Developers sketching UI before asking an agent to build it.
- Developers drawing architecture, data flow, or logic before implementation.
- Agents interpreting visual intent and editing structured diagrams.
- People working inside VS Code, Cursor, Claude Code, Codex, Devin, or similar tools.

## Non-negotiables

1. **Minimal tools.** Do not expose one tool per shape or diagram type.
2. **Minimal styling.** Black, white, gray, and one functional accent color.
3. **Sketch-first input.** The user draws approximately; the system normalizes geometry.
4. **One shape at a time.** One stroke produces at most one primitive; recognition never merges or splits strokes in the MVP.
5. **Software-design scope.** UI wireframes, architecture, flows, notes, and design docs share one model.
6. **Semantics first.** Every object has structure an agent can inspect without image recognition.
7. **Agent handoff is core.** The user can always send the current drawing to an agent.
8. **Shared scene graph.** People edit visually; agents edit structurally; both edit the same artifact.
9. **Token efficiency is architecture.** Use web-standard structure, compact diffs, token references, and direct MCP sync instead of repeated full-state descriptions.
10. **User intent wins.** Agents may clean up and infer, but must not silently rewrite meaning.

## Core user experience

### Basic flow

1. User opens a wireframe tab or companion window.
2. User chooses a starting template.
3. User draws rough boxes, circles, arrows, labels, and notes.
4. Each stroke snaps into a clean primitive when released.
5. User selects **Send** to give the artifact to the agent.
6. Agent interprets the drawing, asks questions, or edits the scene graph.
7. User reviews changes, draws more, and sends again.
8. When satisfied, user sends the final version as implementation context.

### Main rule

The user should never need to understand the object model. The object model exists so the agent can understand the user.

## Artifact types and templates

One artifact can represent a UI wireframe, architecture sketch, logic flow, design doc, or mixed design artifact. The template provides starting structure only; it does not limit what can be drawn.

Template reference images are stored locally:

- `../references/template-reference-a.png`
- `../references/template-reference-b.png`

The references inform the low-fidelity visual language. Canonical geometry below wins over reference image dimensions.

### Mobile UI template

Canonical size: `390 × 844`.

```text
+--------------------------------------+
| status / device top area             |
+--------------------------------------+
| header / navigation                  |
+--------------------------------------+
|                                      |
| scrollable content stack             |
|                                      |
+--------------------------------------+
| bottom navigation or action area     |
+--------------------------------------+
```

Mobile layout tokens:

| Token | Value |
|---|---:|
| `template.mobile.width` | `390px` |
| `template.mobile.height` | `844px` |
| `template.mobile.margin` | `16px` |
| `template.mobile.columns` | `4` |
| `template.mobile.gutter` | `12px` |
| `template.mobile.headerHeight` | `56px` |
| `template.mobile.bottomBarHeight` | `64px` |

Default semantic regions:

- `device.frame`
- `navigation.header`
- `content.scroll`
- `navigation.bottom` optional

### Desktop UI template

Canonical size: `1440 × 900`.

```text
+------------------------------------------------------------------+
| browser chrome                                                   |
+------------------------------------------------------------------+
| site navigation                                                  |
+------------------------------------------------------------------+
| margin | 12-column content grid                         | margin |
|                                                                  |
+------------------------------------------------------------------+
| footer                                                           |
+------------------------------------------------------------------+
```

Desktop layout tokens:

| Token | Value |
|---|---:|
| `template.desktop.width` | `1440px` |
| `template.desktop.height` | `900px` |
| `template.desktop.browserChromeHeight` | `40px` |
| `template.desktop.navigationHeight` | `64px` |
| `template.desktop.margin` | `64px` |
| `template.desktop.columns` | `12` |
| `template.desktop.gutter` | `24px` |
| `template.desktop.footerHeight` | `80px` |

Default semantic regions:

- `browser.chrome`
- `navigation.header`
- `content.main`
- `content.sidebar` optional
- `footer`

### Design canvas template

Canonical size: `3200 × 2400`, large enough for multiple fixed mobile or desktop screen frames in one user flow.

Use for architecture diagrams, logic flows, data models, implementation plans, design docs, and multi-screen user flows. It starts blank except for a light grid. Users can add fixed-size mobile or desktop screen frames and connect them with edges.

```text
+------------------------------------------------------------------+
|                                                                  |
|                  open software-design canvas                     |
|                                                                  |
+------------------------------------------------------------------+
```

Design canvas tokens:

| Token | Value |
|---|---:|
| `template.design.width` | `3200px` |
| `template.design.height` | `2400px` |
| `template.design.grid` | `24px` |
| `template.design.margin` | `48px` |

### Template rules

- One outer artboard per artifact in the MVP.
- The design canvas may contain multiple fixed-size screen frame objects; these are flow containers inside one infinite board, not separate page documents.
- Template choice happens at creation time.
- Template regions are ordinary semantic objects after creation.
- The canvas outside the artboard is neutral gray.
- The artboard itself remains white.
- Template switching is not required in the MVP.
