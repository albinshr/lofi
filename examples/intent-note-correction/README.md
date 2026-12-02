# Intent-note correction proof

This is the canonical user-presentable intent-note correction example. It uses the same dense support-console shape as the internal-tool beachhead: queue navigation, ticket list, ticket detail, ownership and escalation controls, and customer context.

Unlike `examples/support-console`, this proof intentionally uses intent notes. The user anchors corrections to existing controls; the agent interprets those notes through the preview boundary instead of mutating the canvas directly.

## Files

- [`support-console-draft.json`](support-console-draft.json) — compact starting scene imported onto the empty board.
- [`correction-patch.json`](correction-patch.json) — readable agent patch plus preview explanation. The host API takes `patch` and `explanation` as separate arguments; this file combines them only for documentation and test reuse.
- [`approved-intent-note-correction.wf`](approved-intent-note-correction.wf) — exact `.wf` capture after the fresh-board proof is applied and approved.
- [`../../tests/browser/intent-note-correction.js`](../../tests/browser/intent-note-correction.js) — executable proof and regression test.

## Exact reproduction

From the repository root:

```bash
node tests/browser/run.mjs intent-note-correction.js
```

Expected result:

```text
PASS intent-note-correction.js: intent-note correction proof passed
1 browser regression file(s) passed.
```

The runner starts a fresh Vite server and browser context, clears local storage, and performs the flow against the real canvas UI. No external service is required.

## What the user does

The proof first imports the dense support-console draft as the starting artifact. The user-visible flow then is:

1. Uses the Select tool to click **Assign**, presses **C**, writes “Connect this action to the owner selector.”, and saves the note with Ctrl+Enter.
2. Repeats that object-anchored note flow on **Escalate** with “Connect this action to Tier 2 support.”
3. Clicks the visible **Send batch** control.
4. Reviews the agent preview, cancels it once, confirms that both notes reopen without scene mutation, sends the batch again, and reviews the restaged preview.
5. Clicks **Apply preview**.
6. Clicks **Approve version**.

## What the agent does

In a real host integration, the agent reads the queued notes and target context from the packet, reasons about them, and stages one patch. In the regression, `stagePatch` is the agent-side host call; it stages the packaged patch with:

- `sourceNoteId: "c1"` on the operation that adds `assignFlow` from `assignBtn` to `ownerSelect` with `ui.assigns` semantics;
- `sourceNoteId: "c2"` on the operation that adds `escalateFlow` from `escalateBtn` to `tier2Target` with `ui.escalates` semantics;
- a separate per-note explanation containing recognized input, inferred action, affected targets, uncertainty, and rationale.

## What is proved

- Note creation uses real selection, the real **C** composer, typing, and Ctrl+Enter.
- Notes are object-anchored, start open, preserve `targetIds` and canvas anchors, and do not increment the visual scene revision.
- **Send batch** queues both notes without changing the visual scene. The agent packet exposes the note ids, bodies, explicit target ids, target context, and creation revisions.
- Staging produces a visible preview with per-note groups while the canvas remains unmutated: no `assignFlow`, no `escalateFlow`, and still rev 0.
- Canceling the preview reopens both notes and does not mutate the scene; the same notes can be sent and staged again.
- Applying the preview commits the semantic correction as a new version. In this deterministic fresh-board run the applied version is v3 at rev 1.
- Both notes become `applied` and retain resolution provenance: rev 1, version v3, a patch-level outcome summary, and confidence.
- Approval succeeds only after application, and implementation handoff succeeds for the clean approved working copy. The handoff embeds `.wf` containing both connected semantic flows and both applied-note audit records.

## Current limitations

- Sending a batch does **not** wake, push, or invoke an MCP-connected agent automatically. The UI exposes/copies a manual host prompt. When the authenticated bridge is connected, the agent space republishes `intentNotesQueued` on its loopback SSE stream, but hosts that cannot subscribe still need polling or that prompt.
- `sourceNoteId` is patch/preview provenance. The final `.wf` format preserves the applied notes and their resolution provenance, but it does not currently annotate each edge line with the source note id.
- Applied notes currently share the patch-level resolution summary when one preview resolves multiple notes. The per-note semantic rationale is visible in the preview explanation, not duplicated into each final note resolution.
