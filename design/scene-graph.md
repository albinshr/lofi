# Semantic scene graph

Artifact, node, edge, role, and relationship models shared by people and agents.

[Design index](README.md) · [Previous: Interaction model](interaction-model.md) · [Next: Agent interaction loop](agent-loop.md)

---

## Semantic scene graph

The source of truth is a structured scene graph. Rendering uses web-standard HTML/CSS/SVG, and the artifact is never only pixels.

### Artifact

```json
{
  "id": "a1",
  "kind": "ui-wireframe",
  "template": "desktop",
  "title": "Checkout redesign",
  "status": "draft",
  "rev": 3,
  "nodes": [],
  "edges": [],
  "intentNotes": [],
  "metadata": {
    "createdBy": "user",
    "updatedBy": "agent"
  }
}
```

Artifact kinds:

- `ui-wireframe`
- `architecture`
- `flow`
- `design-doc`
- `ai-rd-system`
- `mixed`

The kind may be inferred from the template and content, but the user or agent can correct it.

### Intent notes

Intent notes are structured correction instructions anchored to objects, edges, or world-space positions. They are coordination and provenance metadata, not artifact content. They must not render as boxes, text, or other design objects and must not affect layout, hit-testing, or visual scene equivalence.

```json
{
  "id": "c1",
  "body": "make it light blue",
  "targetIds": ["n7"],
  "anchor": { "x": 320, "y": 240 },
  "createdRev": 12,
  "status": "queued",
  "resolution": {
    "rev": 13,
    "versionId": "v4",
    "summary": "changed the fill token",
    "confidence": 0.86
  }
}
```

Fields:

- `id`: short stable note id such as `c1`.
- `body`: user-written instruction or question.
- `targetIds`: explicit node or edge ids. Empty means the note is spatial or ambiguous.
- `anchor`: optional world-space pin position.
- `createdRev`: visual scene revision when the note was created.
- `status`: `open`, `queued`, `interpreting`, `preview-ready`, `applied`, `dismissed`, or `stale`.
- `resolution`: optional applied revision, version, concise outcome, and confidence.

Revision rules:

- `rev` tracks semantic visual scene content: nodes, edges, artifact type, template, title, and visual provenance.
- Creating or editing an open note does not increment `rev` because the visual artifact has not changed.
- Sending locks the included notes so their text cannot race agent interpretation.
- Applying a note-driven patch increments `rev` as part of the user-confirmed scene mutation and writes resolution metadata to the included notes.
- Canceling a preview returns included notes to `open` without changing `rev`.
- Independent notes created while another batch is being interpreted do not invalidate that batch; the batch is bound to the locked note ids and the visual `baseRev`.
- Unresolved instruction notes must be resolved, dismissed, or explicitly carried into `unresolvedQuestions` before implementation handoff.

Intent notes are not chat threads. They may store one concise outcome summary, but open-ended conversation stays in the host agent conversation.

### Node model

```json
{
  "id": "n7",
  "primitive": "box",
  "role": "service",
  "label": "Billing API",
  "bounds": { "x": 320, "y": 240, "width": 192, "height": 72 },
  "parentId": "n3",
  "zIndex": 4,
  "source": "user",
  "status": "draft",
  "confidence": 0.82,
  "style": {
    "stroke": "ink",
    "fill": "paper",
    "strokeWidth": 2,
    "cornerRadius": 12,
    "cornerSmoothing": 62
  },
  "layout": {
    "snapped": true,
    "snapTarget": "template.design.grid",
    "sizeQuantum": 24,
    "constraints": []
  }
}
```

Required node fields:

- `id`
- `primitive`
- `role`
- `label`
- `bounds`
- `parentId`
- `zIndex`
- `source`: `user`, `agent`, or `template`
- `status`: `draft`, `proposed`, or `refined`
- `confidence`

Optional style fields include `stroke`, `fill`, `strokeWidth`, `cornerRadius`, and `cornerSmoothing`. Omit corner fields when the role-based visual hierarchy should choose them.

All bounds and layout numbers are scene/template units. Design documents sometimes denote those units as `px`; they are not viewport CSS pixels or device pixels. `layout.sizeQuantum` is stable provenance recording the scene-unit quantum used when the node was created or quantized. It must not vary with camera zoom and must be preserved through sync, export, and handoff unless the user or an approved scene mutation intentionally resizes the object.

Recognized wireframe controls use ordinary primitives plus semantic roles rather than separate node types:

| Control | Primitive | Role | Optional state |
|---|---|---|---|
| Screen frame | `group` | `screen.mobile`, `screen.tablet`, or `screen.desktop` | — |
| Button | `box` | `button` | — |
| Text input | `box` | `input` | — |
| Dropdown | `box` | `dropdown` | — |
| Checkbox | `box` | `checkbox` | `unchecked` or `checked` |
| Radio button | `ellipse` | `radio` | `unselected` or `selected` |
| Toggle switch | `box` | `toggle` | `off` or `on` |
| Menu icon | `box` | `menu` | — |
| Placeholder copy | `text` | `text.block` | — |

`state` is optional and omitted for stateless objects. It is persisted in compact scene JSON and `.wf` files so control affordances survive sync and export.

Primitive types:

- `box`
- `ellipse`
- `diamond`
- `parallelogram`
- `document`
- `database`
- `text`
- `image`
- `path`
- `group`

`diamond`, `parallelogram`, `document`, and `database` are semantic flow/architecture shapes available through the Shape variant menu, correction, import, and agent-authored scenes. Sketch recognition does not infer them automatically.

### Edge model

Arrows and meaningful lines are first-class edges, not decorative strokes.

```json
{
  "id": "e2",
  "kind": "arrow",
  "role": "depends-on",
  "label": "reads from",
  "fromId": "n7",
  "toId": "n9",
  "fromAnchor": { "x": 1, "y": 0.5 },
  "toAnchor": { "x": 0, "y": 0.5 },
  "direction": "forward",
  "source": "user",
  "confidence": 0.9
}
```

Required edge fields:

- `id`
- `kind`: `line` or `arrow`
- `role`
- `label`
- `fromId`
- `toId`
- `direction`
- `source`
- `confidence`

Edges may be floating when the user has not connected them to objects yet. Floating endpoints store coordinates instead of object IDs. Connected endpoints may reference either a node or another edge; cyclic edge endpoint references are invalid. Connected endpoints may store optional `fromAnchor` and `toAnchor` normalized coordinates. For node targets, anchor coordinates are normalized in the endpoint object's bounds. For recognized non-path shapes, anchors resolve to the four cardinal perimeter snap points: top `{ "x": 0.5, "y": 0 }`, right `{ "x": 1, "y": 0.5 }`, bottom `{ "x": 0.5, "y": 1 }`, and left `{ "x": 0, "y": 0.5 }`. Legacy or imported intermediate anchors resolve to the nearest directional cardinal snap point. Path shapes may keep continuous anchors on their visible ink. For edge targets, anchor `x` is the normalized distance along the target edge from its `from` endpoint (`0`) to its `to` endpoint (`1`); anchor `y` is ignored. Anchors preserve the chosen attachment semantics when target geometry changes.

### Sketch intent and persistence

Research on free-form code sketching shows that marks can communicate operations, details, or edit scope rather than final visual content. wireframe therefore separates geometric shape from sketch intent.

Optional `intent` values for nodes and edges:

| Intent | Meaning | Default persistence |
|---|---|---|
| `artifact` | Part of the design artifact itself | Persistent |
| `command` | Requests an operation or transformation | Ephemeral |
| `parameter` | Adds constraints, details, or pseudocode for a command | Ephemeral |
| `target` | Marks the object, group, or region an operation should affect | Ephemeral |
| `context` | Provides explanatory reference material | Persistent unless deleted |
| `unknown` | Intent cannot yet be inferred safely | Persistent until reviewed |

Rules:

- `artifact` is the default and should be omitted from compact payloads.
- Instruction intents are optional metadata, not separate drawing tools.
- Do not introduce command brushes or special-purpose intent modes.
- Ephemeral instruction marks may be consumed by an agent refinement and then hidden or removed only after user review.
- If intent is ambiguous, leave it `artifact` or `unknown`; do not invent a command.
- Edges may carry intent too. An arrow can be artifact structure, a target reference, or a command depending on context.

### Role vocabulary

Keep the base vocabulary small. Agents and users can add namespaced roles when needed.

General roles:

- `frame`
- `container`
- `section`
- `note`
- `annotation`
- `instruction`
- `pseudocode`
- `reference`
- `unknown`

UI roles:

- `screen.mobile`
- `screen.tablet`
- `screen.desktop`
- `navigation`
- `sidebar`
- `content`
- `card`
- `button`
- `input`
- `image`
- `avatar`
- `text`
- `list`
- `progress`
- `divider`

Software architecture roles:

- `client`
- `service`
- `api`
- `database`
- `queue`
- `cache`
- `worker`
- `external-system`
- `function`
- `data`
- `state`

Flow roles:

- `start`
- `end`
- `process`
- `decision`
- `input-output`

AI R&D system roles:

- `ai.objective`
- `ai.hypothesis`
- `ai.dataset`
- `ai.data-pipeline`
- `ai.experiment`
- `ai.training-run`
- `ai.model`
- `ai.checkpoint`
- `ai.evaluation`
- `ai.metric`
- `ai.agent`
- `ai.researcher`
- `ai.feedback`
- `ai.compute`
- `ai.storage`
- `ai.output`

Useful AI R&D edge roles:

- `ai.consumes`
- `ai.produces`
- `ai.trains`
- `ai.evaluates`
- `ai.selects`
- `ai.triggers`
- `ai.depends-on`
- `ai.feeds-back`

These roles are semantic hints, not visual shapes or executable logic. Keep confidence low when the correct role is uncertain.

Design-doc roles:

- `doc.title`
- `doc.section`
- `doc.paragraph`
- `doc.decision`
- `doc.question`
- `doc.todo`

### Agent-readable relations

Store relationships explicitly when knowable:

- Containment through `parentId`. Screen-frame membership is also spatially inferable, but editing materializes it into `parentId` when containment is unambiguous.
- Ordering through `zIndex` and layout order.
- Connectivity through edge `fromId` and `toId`.
- Intended operation scope through optional `intent` and connected target edges.
- Repetition through optional `repeats` metadata.
- Template slot through optional `slotId`.
- Document sections through nested text/group structure.

Do not require agents to recover structure from pixels.
