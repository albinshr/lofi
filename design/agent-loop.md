# Agent interaction loop

Send/refine workflows, review behavior, agent input/output contracts, and preservation rules.

[Design index](README.md) · [Previous: Semantic scene graph](scene-graph.md) · [Next: Token-efficient architecture](token-efficiency.md)

---

## Agent interaction model

The product supports two agent operations.

### 1. Send

**Send** packages the current artifact for an agent. It is a host-conversation action, not an embedded Wireframe chat panel.

The send packet contains:

- Artifact metadata and revision.
- Compact plain-language summary of nodes, labels, roles, edges, and sketch intents.
- Scene graph reference or smallest useful projection.
- Rendered SVG reference when visual context is useful.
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
  "rendered": {
    "svg": "wireframe://artifact/a1/render.svg",
    "png": null
  },
  "summaryMarkdown": "",
  "context": {
    "projectPrompt": "Train a small model with evaluation feedback",
    "activeVersionId": "v3",
    "approvedVersionId": "v3",
    "pendingFeedback": "close the feedback loop"
  },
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

Project creation starts when the user prompts the agent with the wireframe skill. The agent creates a simple editable wireframe before implementation. The user can view the artifact, move or edit objects, draw additional intent, and respond with feedback in the normal conversation.

Every applied agent update creates an immutable version snapshot. Version navigation must let the user move backward and forward through snapshots without losing the working artifact. Feedback applies to the currently viewed or explicitly selected version. If the user gives feedback while viewing an older version, the agent must treat that version as the base and say so before applying changes.

The agent must not start application implementation only because a wireframe exists. Implementation starts after the user explicitly approves the wireframe or asks the agent to build from it. The implementation handoff uses the approved version as its source of truth.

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

### Review behavior

- A refinement response may contain both preview and patch, so confirmation does not require a second agent call.
- Applying a preview creates a new version snapshot.
- The refined scene becomes the working copy only after Apply.
- A host-mediated **Compare** action toggles between previous and refined versions while the canvas shows the selected review state.
- Version navigation exposes previous and next snapshots, not only the latest compare pair.
- User-edited working copies may be checkpointed as immutable versions when needed to avoid losing work before navigation or approval.
- Compare mode exposes **Revert**. Selecting it restores the previous snapshot as the working copy without deleting newer snapshots.
- Review state ends when the user edits, reverts, sends, or refines again.
- User approval marks the selected version as `ready` for implementation.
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

Research shows users prefer repairing interpretation by improving the sketch, not by switching into special modes. Wireframe therefore prioritizes these repair paths:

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
