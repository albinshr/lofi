# Agent interaction loop

Send/refine workflows, review behavior, agent input/output contracts, and preservation rules.

[Design index](README.md) · [Previous: Semantic scene graph](scene-graph.md) · [Next: Token-efficient architecture](token-efficiency.md)

---

## Agent interaction model

The product supports two agent operations.

### 1. Send

**Send** packages the current artifact for an agent. It is a host-conversation action, not an embedded wireframe chat panel.

The send packet contains:

- Artifact metadata and revision.
- Compact plain-language summary of nodes, labels, roles, edges, and sketch intents.
- Scene graph reference or smallest useful projection.
- User intent when available.
- Open questions detected by the agent or user.
- Available context needed to avoid reprompting: project prompt, active or approved version, and pending feedback. Omit empty fields.

Packet format:

```json
{
  "format": "wireframe-agent-packet/v1",
  "intent": "interpret",
  "artifact": { "id": "a1", "rev": 12, "kind": "architecture" },
  "scene": "wireframe://artifact/a1/scene",
  "summaryMarkdown": "",
  "context": {
    "projectPrompt": "Train a small model with evaluation feedback",
    "activeVersionId": "v3",
    "approvedVersionId": "v3",
    "pendingFeedback": "close the feedback loop"
  },
  "intentNotes": [
    {
      "id": "c1",
      "body": "close the feedback loop",
      "targetIds": ["n7"],
      "createdRev": 12,
      "status": "queued"
    }
  ],
  "openQuestions": []
}
```

Send transport is host-specific:

- MCP-capable host: send the artifact URI, revision, summary, and intent; the agent pulls detailed projections only as needed.
- Embedded host without MCP: insert the compact packet into the active agent conversation or workspace context.
- Companion window: use the `window.wireframeHost` bridge when JavaScript evaluation is available; otherwise copy the packet to clipboard or write it to a workspace file.
- Manual fallback: include the full scene graph only when no direct sync mechanism exists.

### 2. Refine

**Refine** asks the agent to improve the artifact itself from feedback in the normal host conversation. Refinement has an explicit preview boundary: the agent proposes an interpretation and patch, but the client must not mutate the working scene until the user applies the preview.

The agent may:

- Align objects to the template grid.
- Normalize spacing and repeated sizes.
- Infer missing semantic roles.
- Infer whether marks act as artifact, command, parameter, target, or context.
- Group related elements into containers.
- Turn floating arrows into connected edges.
- Label unknown elements conservatively.
- Convert repeated visual patterns into lists, cards, services, or flow steps.
- Extract design-doc sections from headings and paragraphs.
- Summarize open questions.

The agent must not:

- Delete user objects silently.
- Apply changes before user confirmation.
- Turn the artifact into high-fidelity visual design.
- Add branding, colors, imagery, or decorative styling.
- Rewrite user labels unless they are obvious placeholders.
- Change project naming, casing, formatting, or style conventions.
- Treat low-confidence inference as fact.

### Intent-note refinement

Intent notes are the pointed-correction path into the same Refine operation. They are not a separate chat channel and must not bypass the interpretation preview boundary.

Workflow:

1. User selects an object or edge, writes an intent note, and optionally queues more notes.
2. Sending locks the included notes and packages their ids, bodies, explicit `targetIds`, creation revisions, and the smallest useful target context.
3. The host agent receives the batch through the best available transport. wireframe emits a compact `intentNotesQueued` event to the loopback SSE stream when the authenticated canvas bridge is connected. Hosts that cannot subscribe still use MCP polling or the copied host-conversation prompt. wireframe must not claim the agent was triggered when the transport cannot trigger it.
4. Agent treats `targetIds` as authoritative. It does not infer a different target unless a target id is missing.
5. Agent interprets each note as a proposed mutation, parameter, question, or context. Ambiguous notes produce uncertainty or questions, not guessed mutations.
6. Agent stages one patch against the current visual `baseRev`. Patch operations should carry optional `sourceNoteId` provenance when the implementation supports it.
7. The explanation groups recognized input, inferred action, affected targets, uncertainty, and rationale by note whenever possible.
8. Applying the preview resolves included notes with the resulting revision/version. Canceling returns them to `open` without mutation.
9. Unresolved instruction notes block implementation handoff unless the user dismisses them or explicitly carries them into unresolved questions.

Runtime agent protocol:

```text
When the user asks you to process wireframe intent notes, or when wireframe reports queued intent notes:

1. Read the smallest useful packet or projection.
2. Treat each note's targetIds as authoritative. Do not infer a different target unless the target is missing.
3. Interpret every note as a proposed scene mutation, question, parameter, or context.
4. Preserve user labels, naming conventions, formatting conventions, and low-fi visual constraints.
5. If a color or high-fidelity style is requested, prefer imported semantic tokens or implementation intent. Do not introduce arbitrary raw colors into the low-fi artifact unless the user explicitly raises fidelity.
6. If interpretation is uncertain, do not guess. Put the uncertainty in the preview and omit that mutation.
7. Stage one patch with the current baseRev. When possible, annotate patch operations with the source note id.
8. The explanation must map each note to recognized input, inferred action, affected targets, uncertainty, and a short rationale.
9. Never mutate the working scene directly. The user must apply the preview in the canvas.
10. After the user applies or cancels, continue from the resulting revision. Do not reuse stale baseRev.
```

### Interpretation preview

Before any agent mutation is applied, show a compact preview inside the same canvas surface. Do not require a separate prompt editor or modal workflow.

The preview contains four required parts:

1. **Recognized input.** Nodes, edges, text, and annotations the agent believes it saw.
2. **Inferred action.** What the agent plans to do, in plain language.
3. **Affected targets.** Objects, containers, or edge endpoints that will change.
4. **Uncertainty.** Low-confidence interpretations and questions that block safe action.

Preview behavior:

- Changed targets are highlighted in-place on the canvas.
- Wholesale replacement previews identify the input source accurately and summarize the incoming artifact before Apply: title, template, node and edge counts, and a few key labels. They render incoming nodes and edges as noninteractive dotted muted-ink ghost geometry at exact world-space positions and scale. Their affected-target copy may say the entire current artifact is affected instead of dumping every raw ID.
- Text explanations stay compact and adjacent to the current work.
- **Apply** commits the pending patch.
- **Cancel** discards the pending patch without incrementing the artifact revision.
- The user may edit the artifact and request refinement again.
- The MVP does not require editing the agent’s natural-language plan directly.

### Iteration states

```text
Draft
  -> Interpretation requested
  -> Preview
  -> Review after Apply
  -> Draft again if edited
  -> Ready when final version is sent with implementation intent
```

Send is an action available in any state, not a lifecycle state by itself. Canceling a preview returns to the prior state without mutation.

### Project creation versions

Project creation starts when the user prompts the agent with the wireframe skill. The agent creates a simple editable wireframe before implementation. The user can view the artifact, move or edit objects, draw additional intent, add targeted intent notes, and respond with feedback in the normal conversation.

Every applied agent update creates an immutable version snapshot. Version navigation must let the user move backward and forward through snapshots without losing the working artifact. Feedback applies to the currently viewed or explicitly selected version. If the user gives feedback while viewing an older version, the agent must treat that version as the base and say so before applying changes.

The agent must not start application implementation only because a wireframe exists. Implementation starts after the user explicitly approves the wireframe in the canvas. A chat build request before approval is not approval; ask the user to click **Approve** first. Approval is canvas-only: neither MCP nor the public host API exposes an approve method. The implementation handoff uses the approved version as its source of truth.

Implementation handoff packet:

```json
{
  "format": "wireframe-implementation-handoff/v1",
  "approvedVersion": {
    "id": "v3",
    "rev": 8,
    "baseVersionId": "v2",
    "origin": "refinement",
    "note": "close the feedback loop"
  },
  "artifact": { "id": "a1", "rev": 8, "kind": "ai-rd-system", "status": "ready" },
  "scene": { "id": "a1", "nodes": [], "edges": [] },
  "summaryMarkdown": "# AI R&D system",
  "unresolvedQuestions": [],
  "agentBriefMarkdown": "# Implementation handoff"
}
```

The handoff scene is the full compact scene from the approved immutable version, not the mutable working copy. Approval metadata does not rewrite the stored scene snapshot. `agentBriefMarkdown` is the copyable no-reprompt brief: it instructs the implementation agent to use the approved scene as the source of truth, includes the handoff metadata, summary, unresolved questions, and embeds the scene as `.wf` text. The structured handoff object still carries the compact JSON `scene` for backward compatibility. The host must not hand off while the working copy has unapproved node, edge, title, kind, template, or provenance changes; the user approves the current version again or restores the approved version first.

Open, queued, interpreting, preview-ready, or stale instruction notes are unapproved intent. They block implementation handoff unless the user applies or dismisses them, or explicitly carries their substance into `unresolvedQuestions` as accepted risk.

The handoff also carries deterministic `findings`: machine-checkable contract-quality problems (floating arrows, unlabeled controls, unknown roles, duplicate labels, overlapping controls, missing primary action, open questions) with severity, target IDs, and suggested corrections. Findings are advisory. They inform implementation but never block it and do not replace canvas approval.

### Review behavior

- A refinement response may contain both preview and patch, so confirmation does not require a second agent call.
- Applying a preview creates a new version snapshot.
- The refined scene becomes the working copy only after Apply.
- A host-mediated **Compare** action toggles between previous and refined versions while the canvas shows the selected review state.
- Version navigation exposes previous and next snapshots, not only the latest compare pair.
- User-edited working copies may be checkpointed as immutable versions when needed to avoid losing work before navigation or approval.
- Compare mode exposes **Revert**. Selecting it restores the previous snapshot as the working copy without deleting newer snapshots.
- Review state ends when the user edits, reverts, sends, or refines again.
- User approval through the canvas control marks the selected version as `ready` for implementation.
- Editing or branching from a ready artifact returns the working artifact to draft state until the user approves a version again.

### Change visibility

- Existing unchanged objects: solid ink.
- Agent-changed objects: dashed ink outline.
- Agent-added objects: dashed accent outline.
- Preview-affected objects: solid translucent accent halo, visually distinct from dashed agent-generated output.
- Incoming replacement objects: dotted muted-ink ghost geometry before Apply.
- Deleted objects: visible only in compare mode.
- Selected object: accent outline and handles.

### Repair behavior

Research shows users prefer repairing interpretation by improving the sketch, not by switching into special modes. wireframe therefore prioritizes these repair paths:

- Redraw or edit the misunderstood object.
- Add or edit a short text label.
- Connect an arrow to clarify target or dependency.
- Remove unnecessary marks.
- Narrow the target scope with selection or containment.
- Correct the primitive or role in the selection popover.

Do not add command brushes for add, delete, replace, or reference. Those meanings should be inferred from ordinary objects, labels, context, and explicit targets.

## Agent refinement contract

### Agent input

The agent receives:

- Artifact kind, template, layout tokens, and current `rev`.
- Compact summary plus the smallest useful scene projection.
- Scene URI or MCP connection details when direct sync is available.
- Rendered snapshot only when multimodal context is useful.
- User-created labels, notes, and explicit sketch intents.
- Local naming, formatting, and style conventions when implementation intent exists.
- Diff since the last known revision.
- Current intent: interpret, refine, implement, or review.

### Agent output

The agent returns:

- Interpretation preview with recognized input, inferred action, affected targets, and uncertainty.
- Pending scene patch with `baseRev` when editing.
- Optional per-operation `sourceNoteId` and per-note result mapping when processing intent notes.
- Change list.
- Short rationale per meaningful change.
- Confidence per inferred role, edge, or sketch intent.
- Questions only when intent is genuinely ambiguous.
- Implementation summary when the packet is sent for build.

Example change list entries:

```text
aligned Practice #1 and Practice #2 to the same width
grouped Practice title and buttons into a card
inferred circular 65% object as progress
connected Billing API arrow to Postgres database
kept user label “Learn” unchanged
```

### Preservation rules

- Preserve IDs for unchanged and modified objects.
- Never reuse an ID for a different object.
- Mark merged or removed objects explicitly in the change list.
- Preserve user naming, casing, formatting, and local project conventions.
- Preserve user-written labels even when the agent disagrees with them; question them instead of rewriting them.
- Do not remove ephemeral instruction marks until the user has reviewed the resulting change.
- Prefer conservative inference over confident wrongness.
- Keep unknown roles as `unknown` rather than inventing precision.
- Keep unresolved arrows floating rather than guessing connections.
