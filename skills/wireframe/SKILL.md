---
name: wireframe
description: Operate a wireframe canvas through its MCP server or trusted window.wireframeHost companion-browser bridge. Use when creating, importing, refining, versioning, reviewing approval state, or implementing from wireframes and semantic diagrams.
---

# wireframe agent operator

wireframe is the pre-implementation correction surface. Create or import an editable artifact first, iterate through visible previews, and implement only from an explicitly approved implementation handoff.

The browser canvas is the scene authority. Prefer the wireframe MCP server when connected. Use `window.wireframeHost` only as the trusted companion-browser fallback described below.

## Connection and local credentials

- For Devin, prefer `npm run devin-space`. It starts the agent space, registers or discovers the user-scope MCP stdio adapter, opens the live canvas in an external browser through a user-private launcher, and reports authentication readiness. Devin browser preview is not supported for live MCP control; use that external browser tab or a validated IDE webview. If registration was added while the Devin session was already running and wireframe tools are absent, restart the session.
- Open the exact keyed agent-space canvas URL (`/?k=...`). An unkeyed or wrong-key page receives only the static canvas; it does not receive the per-process bridge config or credentials. The fixed `/canvas` WebSocket path is nonsecret; client and server prove key possession with mutual HMAC challenge responses before invocation. The key gates bootstrap injection and proof only; it is not access control for static canvas use or `window.wireframeHost` inside that page, and it is not a sandbox.
- The stable MCP bearer token is user-private configuration and remains stable across restarts by default; it is not material for prompts, logs, shell arguments, or shared files. Prefer the stdio adapter with no tokenized argument (`node /absolute/path/to/wireframe/scripts/wireframe-mcp-stdio.mjs`), which reads `~/.config/wireframe/mcp-config.generated.json`, or copy that generated `mcpServers.wireframe` entry into a private MCP host config.
- The adapter rejects tokenized URLs in argv. Resolution order is `WIREFRAME_MCP_URL`, then the trusted user-private generated config. Prefer the generated config; environment variables may be visible to same-user inspection or crash tooling.
- Legacy `LOFI_*` environment variables and user-private files under `~/.config/lofi/` remain read-only fallbacks; new configuration is written under `wireframe` names.
- The canvas key expires with the agent-space process, but while live it is still a canvas-control capability. It does not prove user identity and does not protect against software already running as the same OS user.

## Non-negotiable workflow

1. **Artifact before implementation.** Never start application implementation from the user's initial prompt alone. First generate or import a wireframe/diagram, then iterate until the user explicitly approves it.
2. **Infer the artifact type.** Use a UI wireframe for interfaces and a simple AI R&D system diagram for AI research or model-development systems. Ask only blocking questions.
3. **Preserve user intent.** Preserve exact labels, capitalization, naming conventions, IDs, layout intent, semantic roles, and manual edits. Do not regenerate a scene to make a small change.
4. **Preview before mutation.** Every agent-authored scene change must become a visible preview first. Never bypass the preview boundary.
5. **No silent application.** MCP has no apply tool. `stage_scene_patch`, replacement imports, `refine`, and `replace_wf` only stage previews. The scene is unchanged until the user applies the preview in the canvas.
6. **Say what actually happened.** After staging, say “preview staged; scene unchanged” or equivalent. Never say “updated,” “changed,” or “applied” until the user has applied it and you are reporting the resulting state accurately.
7. **Approval is explicit and canvas-only.** There is no MCP or host `approve` method. When the user says the artifact is ready, ask them to click **Approve** in the canvas if they have not already. Then use `implementation_handoff` as the implementation source of truth.

## Choose the creation path

Use the input-specific fast path. On an empty board these operations normally commit the first version immediately. On a nonempty board they stage a replacement preview instead; never overwrite existing work silently.

| User input | MCP creation call | Notes |
|---|---|---|
| Project prompt | `generate({ prompt })` | Generate a simple editable wireframe or AI R&D system diagram. Do not implement afterward. |
| Website URL | `import_website({ url, html })` | Fetch HTML outside the browser and pass it. The canvas never makes network requests. |
| Screenshot, sketch, mockup | `import_scene({ scene })` | The agent is the vision layer. Read the image, author the compact semantic scene, and include a `screen.mobile`/`screen.tablet`/`screen.desktop` group when the source shows a device frame. |
| `.wf` text/file | `import_wf({ text })` | Use for a separate `.wf` artifact or initial scene, not for round-trip edits of the current scene. |

Do not re-read the scene merely to confirm a successful create/import. Read it only when a follow-up mutation needs current generated IDs or geometry.

## Orient with the smallest useful read

Token efficiency is part of the product. Do not pull the full scene by habit.

1. Start with `get_artifact_summary`. Capture `artifact.rev`, artifact counts, active/approved version IDs, whether the working copy matches approval, active preview state, compare state, viewport, and bridge status.
2. Use `get_viewport` when the user refers to what is visible or when viewport-scoped context is enough.
3. Use `get_scene_diff({ sinceRev })` when you know an immutable revision to diff against. Treat `replaceIntentNotes` as the complete current note list even when it is empty or the visual revision is unchanged; never merge it with local notes or legacy upsert/delete channels. If it reports that the revision is unavailable, do not retry the same call; fall back to the smallest projection that can answer the question.
4. Use `get_packet` with `projection: "summary"`, `"viewport"`, or `"selection"` when a standard packet is useful. Prefer projections over full-scene reads.
5. Use `get_scene` only when you need missing structured node/edge fields, exact geometry, or IDs that smaller reads do not provide.
6. Use `get_scene_wf` only for direct whole-scene editing with `replace_wf`.

A revision used for `baseRev` must be current at staging time. If staging returns a stale-patch error, re-orient with `get_artifact_summary`, reconstruct the patch against the new revision, and stage once. Do not blindly retry.

## Iterate through previews

For broad conversational feedback, `refine({ feedback })` builds the deterministic interpretation preview. For precise agent-authored edits, use `stage_scene_patch`.

The deterministic interpreter handles a conservative vocabulary and stays silent when references are ambiguous, so do not rely on it for nuanced corrections. For UI wireframes it interprets: exact-quote renames (`rename "Close" to "Close ticket"`), removal with cascade (`remove the customer context panel`), repositioning (`move the search below the review queue`), relative resize (`make the invoice card taller`), labeled-control addition (`add a button labeled Mark spam to the ticket detail`), positional swaps (`swap the review queue and the ticket detail`), duplication (`duplicate the invoice discrepancy card`), absolute repositioning (`move the review queue to the right`), flow connections (`connect the close button to the review queue`), edge removal (`remove the arrow from the close button to the review queue`), ordinal references (`remove the second card`, `make the last card taller`), and compound instructions split at sentence boundaries or verb-led conjunctions (`remove the close button and move the search below the review queue`). Duplicating a container copies its descendants; contradictory instructions (adding to a container removed by the same feedback) are dropped with uncertainty. Plural type references apply to every match (`make the cards taller`, `delete the cards`), `the title` resolves to the document title, rename works with or without quotes (`rename Close to Close ticket`), resize verb synonyms are understood (`shrink the detail panel`, `widen the review queue`), comma-separated instructions split at verb boundaries, courtesy wrappers are ignored (`could you make the review queue taller please`), and multiple objects can be named in one removal (`remove the close button and the search`). Observational complaints (`the detail panel is too narrow`, `the cards look cramped`), positional wishes (`the search should be below the title`), desire phrasing (`I want the review queue to be wider`), and removal synonyms (`get rid of the close button`) are also interpreted. Pronouns and bare references (`remove it`) never resolve — correction targets must be named. Positional references disambiguate same-type candidates (`the panel on the right`), structural containers are valid targets (`add a button to the header`, `add a dropdown to the sidebar`), and negation or wish phrasing works (`we don't need the close button`, `put the search below the list`). Anything beyond that vocabulary — precise geometry, restyling, multi-object restructure, role changes — needs an explicit `stage_scene_patch` you author yourself.

Patch operations currently supported by the canvas runtime are:

- `move`: `{ op: "move", id, x, y }`
- `resize`: `{ op: "resize", id, width, height }`
- `set`: `{ op: "set", id, field: "role" | "label" | "status" | "intent" | "parentId", value }` — `parentId` reparents a node; the parent must exist and must not be the node itself or its descendant (cycles are rejected)
- `connect`: `{ op: "connect", edge, from?, to? }`; `from` and `to` may be node IDs or edge IDs. Edge-to-edge endpoint references must stay acyclic.
- `addNode`, `addEdge`, `remove`, and `replaceArtifact`

Prefer targeted operations. Use unique IDs for additions and never reuse existing IDs. If you are unsure how to construct a complete valid node or edge, use the `.wf` round-trip instead of guessing.

Always include a useful explanation so the canvas preview can show recognized input, inferred action, targets, and uncertainty:

```json
{
  "patch": {
    "baseRev": 7,
    "ops": [
      { "op": "set", "id": "n4", "field": "label", "value": "Metrics" },
      { "op": "move", "id": "n4", "x": 48, "y": 120 },
      { "op": "connect", "edge": "e2", "from": "n3", "to": "n4" }
    ]
  },
  "explanation": {
    "recognizedInput": ["feedback: “Rename Usage to Metrics and connect it to the report”", "target n4 label “Usage”"],
    "inferredActions": ["rename n4 to “Metrics”", "move n4", "connect e2 from n3 to n4"],
    "affectedTargets": ["n4", "e2", "n3"],
    "uncertainty": [],
    "changeList": ["set n4 label to “Metrics”", "move n4 to 48,120", "connect e2 from n3 to n4"],
    "confidence": 0.9,
    "note": "rename and connect Metrics"
  }
}
```

After a successful staging call, tell the user to inspect the canvas preview and apply it only if correct. If the user rejects it, use `discard_staged_patch` or let the user cancel it in the canvas. Do not stage another conflicting patch while an active preview exists unless the user asks you to replace or discard it.

### Whole-scene edits

For broad but deliberate edits, use the `.wf` round-trip:

1. `get_scene_wf`
2. Edit only the needed lines, preserving the embedded `rev` and existing object IDs.
3. `replace_wf({ text: editedWf })`

`replace_wf` uses the embedded revision as `baseRev`, preserves IDs, rejects stale or no-effect edits, and still only stages a preview. Do not use `import_wf` for this round-trip; it is for separate `.wf` files or initial scenes.

## Version review

Use `get_artifact_summary` to inspect version metadata without changing the canvas. Navigation tools change what the user is viewing, so use them when the user asks for review or when the feedback explicitly targets another version.

- `previous_version` / `next_version`: navigate immutable versions. wireframe checkpoints unsaved working-copy changes before navigation.
- `compare`: cycle the compare view through previous, current, and closed states.
- `revert`: restore the compare base as the working copy without deleting newer immutable versions. Treat this as destructive-adjacent, use it only when the user clearly asks to revert, and open visible compare mode first.
- New feedback applies to the currently viewed or explicitly selected version. Always use the current `artifact.rev` as the patch `baseRev`.

## Approval and implementation handoff

Implementation is blocked until explicit approval.

Correct sequence:

```text
# user clicks Approve in the canvas
implementation_handoff
```

Use the handoff's approved scene, `.wf` block, summary, semantic roles, labels, layout intent, and unresolved questions as the source of truth. Do not ask the user to restate the design. Do not fill unresolved questions silently; ask only when they block implementation, otherwise record the assumption in the implementation plan.

`implementation_handoff` also fails while `open`, `queued`, `interpreting`, `preview-ready`, or `stale` intent notes remain. `applied` and `dismissed` notes do not block handoff; they remain as audit metadata in the scene.

If `implementation_handoff` fails because the working copy has unapproved changes, stop. Do not implement from an older approved scene or a stale full-scene read. Ask the user to approve the current version in the canvas or restore the approved version. If it fails because unresolved intent notes remain, stop and ask the user how to handle them; do not implement around them or mark them resolved yourself.

## Intent-note protocol

Current wireframe MCP servers expose `get_intent_notes` and `get_pending_intent_notes`, plus the `wireframe://artifact/current/intent-notes` and `wireframe://artifact/current/pending-intent-notes` resources. The host bridge exposes `intentNotes()` and `pendingIntentNotes()`. Treat object-anchored notes as structured correction input, not chat decoration.

- Treat `targetIds` as authoritative. Do not retarget a note to a nearer or more convenient object unless the user explicitly corrects it.
- Read `body`, `targetIds`, `createdRev`, `status`, and `resolution` before acting. Compact payloads omit the default `status: "open"`, so treat a missing status as `open`. Prefer `get_pending_intent_notes` over reimplementing status filtering. Pending reads include `queued`, `interpreting`, `preview-ready`, and `stale` notes. Skip `applied` or `dismissed` notes unless the user asks to review them.
- Notes normally start as `open`. The canvas **Send batch** button or trusted host `sendIntentNotes()` makes them `queued`. Queuing emits `intentNotesQueued` to the loopback SSE stream when the authenticated bridge is connected, but it does not prove that an agent was triggered; subscribe, use the manual host prompt, or poll. `sendIntentNotes()` has no MCP equivalent and is not exposed through the remote canvas bridge.
- When staging the correction, include `sourceNoteId` on the relevant patch operation when possible (or `sourceNoteId` / `sourceNoteIds` in the explanation for note-level provenance). Also include a human-readable entry such as `intent note c3` in `recognizedInput` or `note` so the preview remains understandable.
- A successfully staged note-aware preview makes the canvas mark referenced unresolved notes `preview-ready`. It still does not mutate the scene or resolve the notes.
- If that preview is canceled or replaced before application, the canvas reopens the referenced unresolved notes as `open`. If the user applies it, the canvas marks them `applied` with resolution provenance (`rev`, `versionId`, `summary`, and `confidence`).
- Apart from trusted-host `sendIntentNotes()` queueing open notes, there is no MCP or host note-status mutation tool. Never claim that you marked a note interpreting, stale, dismissed, applied, or resolved. `interpreting`, `stale`, and `dismissed` can appear in imported or persisted artifacts, but the current runtime does not provide agent-controlled transitions for them.
- If a target ID is missing or the note is stale, put that in `uncertainty` and ask or stage no change. Do not infer a replacement target silently. Never use intent notes to bypass the normal preview boundary.

Example note-aware patch shape:

```json
{
  "patch": {
    "baseRev": 12,
    "ops": [
      { "op": "set", "id": "n8", "field": "label", "value": "Export CSV", "sourceNoteId": "c3" }
    ]
  },
  "explanation": {
    "recognizedInput": ["intent note c3 on n8: “this should export CSV”"],
    "inferredActions": ["rename n8 to “Export CSV”"],
    "affectedTargets": ["n8"],
    "uncertainty": [],
    "changeList": ["set n8 label to “Export CSV”"],
    "confidence": 0.93,
    "note": "address intent note c3 through preview"
  }
}
```

This example still only stages a preview. It does not mutate the scene or resolve the note; the canvas changes note status only through the user-backed preview lifecycle above.

## Compact MCP sequences

### Create first, then stop for review

```text
generate({ prompt: "internal customer support dashboard" })
```

Then report that the editable artifact is ready for review. Do not implement.

For a website:

```text
import_website({
  url: "https://example.com",
  html: "<host-fetched HTML>"
})
```

For an image input, first inspect the image yourself, then import one compact scene:

```text
import_scene({
  scene: {
    title: "Habit tracker home",
    template: "mobile",
    nodes: [
      { "id": "screen", "primitive": "group", "role": "screen.mobile", "label": "Home", "x": 0, "y": 0, "width": 390, "height": 844 },
      { "id": "list", "role": "list", "label": "Today", "x": 24, "y": 140, "width": 342, "height": 240, "parentId": "screen" },
      { "id": "cta", "role": "button", "label": "Add habit", "x": 24, "y": 760, "width": 160, "height": 44, "parentId": "screen" }
    ],
    edges: [{ "fromId": "cta", "toId": "list" }]
  }
})
```

### Iterate on feedback

```text
get_artifact_summary
get_viewport                         # only if visible-area context matters
get_scene_diff({ sinceRev: 4 })       # only when rev 4 is a known immutable base
stage_scene_patch({ patch, explanation })
```

Then say the preview is staged and the scene is unchanged. The user applies or rejects it in the canvas.

### Review versions

```text
get_artifact_summary
previous_version                     # when asked to go back
compare                              # cycles previous/current/closed
next_version                         # when asked to go forward
revert                               # only after explicit user intent and visible compare mode
```

### Implement only after approval

```text
# user clicks Approve in the canvas after explicit approval
implementation_handoff
```

Build from the returned handoff, not from memory or an earlier scene read.

## Trusted `window.wireframeHost` fallback

Use `window.wireframeHost` only when the host itself controls a trusted companion-browser surface and can evaluate JavaScript in the open wireframe canvas. It is not an equivalent security boundary to MCP: it is an in-page API, and any script running in that page context could call it. Prefer the MCP loopback server whenever available.

Method mapping is direct and camel-case:

| MCP | `window.wireframeHost` |
|---|---|
| `get_artifact_summary` | `summary()` |
| `get_viewport` | `viewport()` |
| `get_scene_diff` | `sceneDiff(sinceRev)` |
| `get_scene` | `scene()` |
| `get_scene_wf` | `sceneWf()` |
| `get_intent_notes` | `intentNotes()` |
| `get_pending_intent_notes` | `pendingIntentNotes()` |
| `stage_scene_patch` | `stagePatch(patch, explanation)` |
| `replace_wf` | `replaceWf(text)` |
| `implementation_handoff` | `implementationHandoff()` |

Other bridge methods use the same camel-case pattern: `generate`, `importWebsite`, `importScene`, `importWf`, `refine`, `previousVersion`, `nextVersion`, `compare`, and `revert`. MCP `discard_staged_patch` corresponds to `cancelPreview()`. `sendIntentNotes()` exists only on the trusted host fallback; call it only when the user explicitly asks to queue open notes. The public host object intentionally has no `approve()` method.

Mutation methods return promises; await them before reading dependent state. The fallback does not expose `applyPreview()` or `approve()`. Those decisions belong to the visible canvas controls; do not try to synthesize clicks or otherwise bypass the user membrane.

```js
const summary = window.wireframeHost.summary();
await window.wireframeHost.stagePatch({
  baseRev: summary.artifact.rev,
  ops: [{ op: 'set', id: 'n4', field: 'label', value: 'Metrics' }]
}, {
  recognizedInput: ['feedback: “rename Usage to Metrics”'],
  inferredActions: ['rename n4 to “Metrics”'],
  affectedTargets: ['n4'],
  uncertainty: [],
  changeList: ['set n4 label to “Metrics”'],
  confidence: 0.9,
  note: 'rename Metrics'
});
// Preview only. The scene is unchanged until user confirmation.
```

## Incorrect and correct behavior

| Incorrect | Correct |
|---|---|
| Generate a wireframe, then immediately implement the app. | Generate/import first, iterate, wait for explicit approval, then implement from `implementation_handoff`. |
| Call `get_scene` at the start of every turn. | Start with `get_artifact_summary`; use viewport, diff, selection, or packet projections where sufficient. |
| Reimport or regenerate the whole scene to rename one object. | Stage a targeted `set` patch preserving IDs and unrelated geometry. |
| Say “I updated the canvas” after `stage_scene_patch` succeeds. | Say “I staged a preview; the scene is unchanged until you apply it.” |
| Retry the same patch after a stale `baseRev` error. | Re-orient, rebuild against the current rev, then stage once. |
| Treat `import_scene` on a nonempty board as replacement. | Treat it as a replacement preview and wait for the user to apply or reject it. |
| Infer an intent-note target from nearby geometry. | Use the note's `targetIds` as authoritative and preserve `sourceNoteId` provenance when available. |
| Mark an intent note resolved because a patch was staged. | Say only that the preview is staged; the canvas marks the note `applied` only if the user applies that preview. |
| Try to approve because the design looks complete or the user approved in chat. | Wait for the user to click **Approve** in the canvas, then read `implementation_handoff`. |
| Implement when `implementation_handoff` reports unapproved changes. | Stop and ask the user to approve the current version in the canvas or restore the approved version. |
| Treat `window.wireframeHost` as a portable trust boundary. | Use it only in a trusted companion browser; prefer MCP. |

## Honest limits

- wireframe does not embed agent chat. The host conversation owns prompts and feedback; the canvas owns drawing, preview, correction, and confirmation.
- MCP cannot apply a staged preview or approve an artifact. If the canvas is closed, MCP calls fail rather than mutating hidden state.
- Website import parses HTML into editable semantic structure. It does not execute page JavaScript, bypass authentication or paywalls, copy brand styling, capture screenshots, or promise pixel-perfect fidelity.
- Recognition is conservative. Ambiguous drawn intent remains annotation-like; do not upgrade it to implementation requirements without user confirmation.

Related design references: [agent interaction loop](../../design/agent-loop.md), [token-efficient architecture](../../design/token-efficiency.md), and [semantic scene graph](../../design/scene-graph.md).
