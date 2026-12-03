# Token-efficient architecture

Code-native rendering, compact serialization, response projections, revision sync, MCP, and token import.

[Design index](README.md) · [Previous: Agent interaction loop](agent-loop.md) · [Next: Visual system](visual-system.md)

---

## Token-efficient code-native architecture

Token efficiency is a product requirement, not an implementation detail. Agents should spend context on meaning, not on decoding pixels or repeatedly receiving unchanged state.

### Rendering contract

- Render the artifact as web-standard HTML/CSS/SVG, not WebGL or a proprietary scene format.
- Use HTML for shell controls and overlays.
- Use inline SVG for vector geometry, rendered text, guides, and selection affordances.
- Do not use raster `<canvas>` or WebGL as the source-of-truth renderer.
- Every rendered node exposes `data-node-id`, `data-role`, and `data-primitive`.
- Every rendered edge exposes `data-edge-id`, `data-from`, and `data-to`.
- Raster PNG export is derived output only, never the canonical representation.
- Use CSS custom properties for visual tokens. Do not inline raw colors when a semantic token exists.

This keeps the canvas inspectable with normal browser DOM/CSS knowledge. Agents can read the rendered structure directly, while the scene graph remains the precise source of truth.

### Compact serialization rules

- Use short stable IDs such as `n7` and `e2`; avoid long opaque IDs in common payloads.
- Use integer coordinates and dimensions whenever possible.
- Omit default values instead of serializing them repeatedly.
- Store token names such as `ink` and `paper`, not raw hex values.
- Store object references for connected edges, not duplicate endpoint geometry. Normalized endpoint anchors are allowed because they are relative attachment semantics, not world-space duplicates.
- `replaceArtifact` may carry the compact serialized shape. The patch boundary rehydrates omitted defaults before comparison or application.
- `rawStroke` is local correction provenance and stays out of normal compact payloads. When a compact replacement omits it, patch application carries it forward on matching node IDs.
- Intent notes are coordination/provenance metadata, not visual scene objects. Omit the collection when empty, include only notes relevant to the current intent in iterative payloads, and do not let note-only edits invalidate a visual-scene `baseRev`.
- Do not embed base64 PNGs in normal agent payloads.
- Prefer SVG references or generated snapshots over inline rendered markup.
- Group repeated structure instead of expanding it when repetition is semantically exact.
- Keep human-readable labels because they carry high semantic value per token.

### `.wf` line format

`.wf` is the edit-friendly interchange representation for whole scenes. It is plain UTF-8 text with one record per line, fixed core fields first, and optional nondefault fields as compact `key=value` pairs. LocalStorage may remain JSON because it is machine state; `.wf` is for files, agent handoff, and direct scene editing.

```text
!wf 1
a|id|kind|template|status|rev|title|metadata-key=value...
d|source=agent|confidence=.8
n|id|primitive|x|y|width|height|role|label|parentId|zIndex|key=value...
e|id|kind|from|to|role|label|key=value...
c|id|status|createdRev|targetIds|anchor|body|key=value...
```

Rules:

- The first noncomment line is exactly `!wf 1`. Blank lines and `#` comments are ignored on import.
- Geometry is exact world-space geometry. Integers are preferred; fractional numbers omit a leading zero when shorter (`.8`).
- Empty node `role` means `unknown`; empty `parentId` means no parent; empty `zIndex` means the default z-order.
- Connected edge endpoints are object IDs: node IDs for object attachments or edge IDs for edge attachments. Floating endpoints use `@x,y`.
- Default object fields are omitted. When every object shares the same nondefault `source`, `status`, `confidence`, or `intent`, the optional `d|` record stores it once.
- Node options include `stroke`, `fill`, `strokeWidth`, `cornerRadius`, `cornerSmoothing`, `snapped`, `snapTarget`, `sizeQuantum`, repeated `constraint`, and `points=x,y;x,y` when nondefault.
- Edge options include `strokeWidth` when nondefault. Connected edges include `fromAnchor=x,y` and `toAnchor=x,y` when the user chose a specific normalized attachment point. Node anchors are normalized bounds coordinates; edge-target anchor `x` is the normalized distance along the target edge. Meaningful provenance such as `source=agent` is preserved; `rawStroke` and ID-allocation metadata stay out of the interchange format.
- Intent-note `c|` records are optional. An empty note `status` field means `open`; nonempty statuses must be one of the documented intent-note status values. `targetIds` is a comma-separated list of percent-encoded IDs and may be empty; ordinary alphanumeric IDs remain unencoded, while `%`, commas, spaces, and other reserved characters use standard percent-encoding. `anchor` is `x,y` or empty. Resolution metadata uses optional keys such as `resolvedRev`, `version`, `outcome`, and `confidence`. Notes are coordination metadata, not visual objects, and do not affect the artifact `rev` embedded in the `a|` record.
- Escape `\` as `\\`, `|` as `\|`, newline as `\n`, and carriage return as `\r` inside fields.
- Importers must reject duplicate object or note IDs, dangling parents, dangling edge endpoints, cyclic edge endpoint references, malformed endpoints, malformed note anchors, and invalid enum values.

`Cmd/Ctrl+S` exports the current scene as `.wf`. Dragging a `.wf` file onto the canvas imports it through the same replacement-preview boundary as other generated input. `host.sceneWf()` exposes the text to agents; `host.replaceWf(text)` stages an edited round-trip as a `replaceArtifact` patch using the embedded `rev` as `baseRev`, preserving object IDs and matching `rawStroke` provenance. `host.importWf(text)` is for importing a separate `.wf` file or initial scene. The reproducible serialization benchmark in `evaluation/token-benchmark.md` (`npm run bench:tokens`) uses the local `utf8-byte-div4-estimate` method, `ceil(UTF-8 bytes / 4)`, rather than a vendor tokenizer. On the committed Amazon Send to Kindle fixture, `.wf` measures 551 estimated tokens versus 1,389 for equivalent minified compact JSON (39.7% of the JSON size, a 60.3% estimated reduction); the AI R&D fixture measures 303 versus 663 (45.7%, a 54.3% estimated reduction). These are serialization-size measurements only: they are not exact model-token counts and do not by themselves prove end-to-end agent-loop savings.

### Agent response modes

Agents should request the smallest useful projection:

| Mode | Contents | Use |
|---|---|---|
| `summary` | Artifact metadata, counts, top-level tree, labels, roles, edge summary | Orientation and planning |
| `diff` | Changes since a known revision | Iteration and sync |
| `selection` | Selected objects plus immediate edge, endpoint, and parent context | Focused editing |
| `viewport` | Nodes/edges intersecting a bounds rectangle, required endpoint/parent context, and omitted counts | Large canvas navigation |
| `full` | Complete scene graph | Export, final handoff, or first load |

`full` should not be the default iterative payload. In send packets, the narrative summary lives once in top-level `summaryMarkdown`; non-`summary` projections carry machine-readable detail, so their summaries stay at metadata and counts instead of duplicating object lists. Intent notes follow the same rule: include the active or requested notes plus required target context, not every historical note. `full` may include all notes for export, audit, or final handoff.

Viewport reads are spatially scoped. When the host supplies the live viewport, summary detail and open questions include only objects intersecting that region plus the minimum endpoint or parent context needed to interpret references. Projections report `total*`, `omitted*`, and `contextNodes` counts so agents know offscreen content exists without paying tokens for it. Agents request another explicit viewport or `full` only when they need offscreen detail.

Transport payloads should omit insignificant JSON whitespace. Pretty printing is for files and documentation, not clipboard or agent-sync payloads.

### Staged interpretation budget

Research favors feedforward, but continuous full-scene AI interpretation is too expensive. wireframe uses staged interpretation:

1. Local geometric recognition runs immediately without an LLM.
2. Agent interpretation happens only after explicit Send/Refine or a host-approved incremental trigger.
3. Agent requests use `diff`, `selection`, or `viewport` projections whenever possible.
4. Interpretation responses may include both preview and patch in one response, avoiding a second agent call after user confirmation.
5. Cache interpretation by artifact `rev` and changed object IDs; do not reinterpret unchanged objects.
6. Do not send continuous full-scene prompts in the background.

This preserves transparency without sacrificing token efficiency.

### Revision and diff sync

- Every applied visual mutation batch moves artifact `rev` forward to the next unused workspace revision. Within one linear branch this is usually exactly 1; branched version history may skip numbers to keep revisions monotonic. Intent-note-only coordination mutations do not move the visual `rev`.
- Agents pass `baseRev` when writing.
- The server rejects stale writes instead of silently overwriting newer user edits.
- Responses return `rev` and changed IDs; include an inverse patch only when requested.
- Unchanged objects are never resent in a diff response.
- Because visual `rev` cannot order note-only changes, every generated scene diff carries authoritative coordination state: `replaceIntentNotes` is the complete current compact note array (possibly `[]`) and `nextNote` is the current safe allocation counter, even when unchanged. Consumers replace local note state with `replaceIntentNotes`; `upsertIntentNotes` and `deleteIntentNotes` are legacy input-only channels and must not be combined with `replaceIntentNotes`.
- If the client has no local state, it may fetch `summary` first and hydrate only needed regions.

Patch operations use semantic verbs:

```json
{
  "baseRev": 12,
  "ops": [
    { "op": "move", "id": "n7", "x": 96, "y": 120 },
    { "op": "set", "id": "n7", "field": "role", "value": "button" },
    { "op": "connect", "edge": "e2", "from": "n7", "to": "n9" }
  ]
}
```

### Direct MCP sync

wireframe exposes an MCP server so agents can pull and push canvas changes directly. MCP is the preferred transport when the host supports it. `npm run agent-space` serves the canvas plus a tokenized Streamable HTTP endpoint on loopback; the open browser canvas remains the scene authority and executes each mutation through the normal preview boundary.

Current resources use the connected artifact:

- `wireframe://artifacts`
- `wireframe://artifact/current/summary`
- `wireframe://artifact/current/scene`
- `wireframe://artifact/current/scene.wf`
- `wireframe://artifact/current/viewport`
- `wireframe://artifact/current/selection`

Current intent-note resources are `wireframe://artifact/current/intent-notes` and `wireframe://artifact/current/pending-intent-notes`. Planned token resources remain `wireframe://artifact/{id}/tokens`. There is no `render.svg` resource: SVG is the most token-expensive scene representation, while `.wf` covers structure and editing and `render_snapshot` covers visual verification.

Core read tools:

- `list_artifacts`
- `get_artifact_summary`
- `get_scene`
- `get_scene_wf`
- `get_scene_diff`
- `get_selection`
- `get_viewport`
- `get_packet`

Current intent-note read tools are `get_intent_notes` and `get_pending_intent_notes`.

Core creation and review tools:

- `generate`
- `import_website`
- `import_scene`
- `import_wf`
- `replace_wf`
- `refine`
- `stage_scene_patch`
- `discard_staged_patch`
- `previous_version`
- `next_version`
- `compare`
- `revert`
- `implementation_handoff`

Planned token and rendering tools remain `get_tokens`, `upsert_tokens`, `import_codebase_tokens`, and `render_snapshot`; they are not part of the current MCP MVP.

MCP rules:

- `get_scene_diff` requires `sinceRev` when the agent has prior state; treat its `replaceIntentNotes` array as authoritative even when empty, unchanged, or returned for an unchanged visual revision.
- `stage_scene_patch` requires `baseRev` and does not mutate the working scene.
- Do not expose staged-patch application or artifact approval over MCP unless the transport can prove user confirmation. The current MCP server intentionally omits both; the user applies previews and approves versions through visible canvas controls.
- `discard_staged_patch` drops a rejected proposal without changing `rev`.
- Reads default to `summary`; agents explicitly opt into heavier projections.
- Subscriptions or notifications may be used when both client and server support them; otherwise agents poll `rev` cheaply.
- MCP responses use the same compact serialization rules as the send packet.

### Codebase token import

Agents can import design tokens from a repository instead of recreating style rules manually.

Import sources may include:

- CSS custom properties.
- Tailwind theme configuration.
- Existing utility-class conventions.
- Component-level constants when explicitly provided.

The importer maps source tokens into wireframe token names, records the source mapping, and preserves original names as aliases. This makes later code generation more direct and reduces translation tokens.
