# Support-console correction proof

This is the canonical beachhead example: a dense internal tool is corrected before implementation instead of being re-prompted from scratch. The scene is a desktop support console/review queue with navigation, a dense queue, ticket detail, customer context, assignment, escalation, and close actions.

The proof intentionally does **not** use intent notes. The correction path uses only direct selection edits, ordinary scene semantics, the host preview boundary, version controls, approval, and implementation handoff. For the companion object-anchored intent-note proof on a reduced version of this scene, see [`../intent-note-correction/README.md`](../intent-note-correction/README.md).

## Files

- [`approved-support-console.wf`](approved-support-console.wf) — exact `.wf` capture of the approved support-console scene, v3 at rev 2.
- [`implementation-handoff.md`](implementation-handoff.md) — example implementation handoff captured immediately after approval.
- [`correction-patch.json`](correction-patch.json) — readable copy of the agent patch and preview explanation. The host API takes the patch and explanation as separate arguments; this file combines them only for documentation.
- [`../../tests/browser/internal-tool-correction.js`](../../tests/browser/internal-tool-correction.js) — executable proof and regression test.

## Exact reproduction

From the repository root:

```bash
npm run test:browser -- internal-tool-correction.js
```

Expected result:

```text
PASS internal-tool-correction.js: internal-tool correction proof passed
1 browser regression file(s) passed.
```

The browser runner creates a fresh Vite server and browser context, clears local storage, reloads the board, and evaluates the real UI/host flow. No seed data or network service is required.

## What the proof exercises

1. **Generated draft.** The agent authors a compact desktop scene and imports it through `window.wireframeHost.importScene`. On an empty board this commits immediately as immutable v1, rev 0. The draft is realistic but incomplete: assignment and escalation arrows exist as unconnected draft arrows rather than semantic flows.
2. **User-style correction.** The test clicks the **Escalate** button with the Select tool and uses the visible selection context bar to rename it to **Escalate to Tier 2**. This is a direct user edit, not an agent patch. The working copy advances to rev 1 with user provenance.
3. **Agent staged patch.** The agent stages six small operations with `stagePatch`: connect `assignFlow` from `assignBtn` to `ownerSelect`, connect `escalateFlow` from `escalateBtn` to `tier2Target`, and label both edges with conservative `ui.assigns`/`ui.escalates` semantics.
4. **Visible preview without mutation.** Before apply, the test asserts that the Agent preview panel is visible, shows recognized input/inferred action/affected targets/uncertainty, and that the scene is still rev 1 with `escalateFlow` still unconnected. Staging is not application.
5. **User apply.** The test clicks the real **Apply preview** button. Applying checkpoints the user's direct edit as v2, then commits the agent correction as v3, rev 2. The scene now contains connected assignment and escalation flows.
6. **Version navigation and compare.** The test uses the real previous/next buttons to inspect v1, v2, and v3. It verifies that v1 still says **Escalate**, v2 preserves the user's rename but still has floating arrows, and v3 has the applied connections. It then cycles the real compare control through previous/current/off states.
7. **Approval and handoff.** The test clicks **Approve**, calls `implementationHandoff`, and verifies that the markdown names approved v3 rev 2, preserves **Escalate to Tier 2**, embeds `.wf`, and records no unresolved questions.
8. **Post-approval safety.** The test makes one more direct user edit, renaming **Close** to **Resolve**, without approving it. `implementationHandoff` must refuse with an unapproved-changes error. This proves that approval is tied to the exact working scene, not just a version id.

## Why this scene

Internal tools are the beachhead because their value is operational structure rather than visual polish. The example keeps that structure dense but compact:

- left navigation for queue selection;
- a review queue with three realistic tickets;
- a central ticket-detail panel with priority, description, owner, tier, and action controls;
- a customer context panel with account, SLA, and history;
- semantic edges for opening a ticket, displaying customer context, assigning ownership, and escalating to tier 2.

All visible objects use the default grayscale `ink`/`paper` token semantics. No raster renderer, custom color system, intent notes, or embedded agent chat are involved.

## Reusing the artifacts

`approved-support-console.wf` is durable line-oriented scene text. It can be inspected directly or imported onto an empty board with `importWf`/`import_wf` for review. Because it represents the **approved** scene, its artifact record is `ready` at rev 2 and its refined flow edges carry `status=refined`.

`implementation-handoff.md` is an example capture, not a live contract. Regenerate it by running the browser proof or by repeating the same host sequence and calling `implementationHandoff` before any post-approval edit.
