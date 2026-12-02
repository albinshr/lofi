# Host integration

Host capability tiers, adaptation rules, storage, keyboard routing, and agent transport.

[Design index](README.md) · [Previous: Visual system](visual-system.md) · [Next: MVP boundaries and acceptance criteria](mvp.md)

---

## Host adaptation

LoFi renders inside a host-provided tab, panel, webview, or companion window. It does not clone one host’s proprietary chrome.

### Capability tiers

1. **Native tab or editor surface** when the host exposes tabs or editor panes.
2. **Embedded panel or webview** when tabs are unavailable.
3. **Companion desktop/browser window** for terminal-first tools without UI extension points.

### Host rules

- Use host theme variables where available.
- Keep the artboard white in every host.
- Respect host keyboard routing.
- Capture drawing shortcuts only while the wireframe surface is focused.
- Store the artifact scene graph in host-appropriate workspace storage.
- Prefer direct MCP sync when the host supports MCP.
- Treat MCP writes as staged proposals; apply them only after explicit user confirmation in the host conversation or wireframe surface.
- Without MCP, use the smallest portable send packet the host can transport.
- Use the best available host mechanism for sending context to the active agent.

### Intent-note transport

Intent notes use capability-dependent activation because a passive MCP server cannot always wake the host agent:

1. **Notification-capable host:** emit a compact `intentNotesQueued` notification with artifact id, visual scene revision, note ids, and count.
2. **Bridge-connected host without notifications:** forward the same event over the local canvas bridge when the bridge supports events; otherwise keep it queued for polling.
3. **MCP polling host:** expose pending notes through `get_pending_intent_notes`, `get_intent_notes`, packet projections, or the `lofi://artifact/current/intent-notes` resource.
4. **Manual fallback:** copy or display a concise host-conversation prompt: “Process the queued LoFi intent notes. Read the current packet, interpret each note against its explicit targetIds, stage a preview patch, and do not mutate the scene directly.”

Never claim the agent was triggered when only a queue event was stored. Open-ended conversation remains in the host chat; intent notes carry structured correction intent and review status.

### Cross-agent MCP bridge

`npm run agent-space` builds the standalone canvas, serves it from `127.0.0.1` (default port `4174`), and exposes a tokenized Streamable HTTP MCP endpoint from the same process. The browser canvas remains the scene authority. MCP calls are forwarded to the open canvas over a tokenized WebSocket control channel and execute through the normal `window.lofiHost` implementation, so recognition, patch validation, revision checks, previews, versions, and persistence are not duplicated in the server.

Bridge behavior:

- Any MCP-capable agent space can use the same endpoint after the user configures the tokenized URL.
- The token is local bearer capability. It is stored user-only at `~/.config/lofi/agent-space.json` by default and can be overridden with `LOFI_BRIDGE_TOKEN`.
- Keep one canvas connected per agent-space port. When a replacement tab connects, it becomes the control authority and the stale canvas is displaced, so two independent local copies cannot diverge silently.
- MCP reads and staged writes update the visible canvas immediately; no refresh or background full-scene synchronization is needed.
- MCP exposes reads, generation/import, refinement staging, version navigation, approval, and implementation handoff. It does not expose staged-patch application because the protocol cannot prove that the user confirmed; the canvas **Apply preview** button remains the application boundary.
- If no canvas is connected, MCP calls fail with an explicit connection error instead of mutating hidden state.
- The canvas displays bridge connectivity and current agent activity in a small status pill.
- Streamable HTTP is the primary transport. `scripts/lofi-mcp-stdio.mjs <tokenized-mcp-url>` adapts the same tools for hosts that only spawn stdio MCP servers; it is a forwarding client of the running agent-space daemon, not a second scene authority.

### IDE webview extension

For VS Code-compatible hosts (Devin, Windsurf, Cursor), `extension/` builds a minimal extension that opens LoFi in a webview panel beside the agent conversation. The extension injects the self-contained `dist/lofi.html` build, so the canvas needs no dev server inside the IDE. `npm run extension` rebuilds the bundle and packages `extension/lofi-canvas.vsix`; install it once with the IDE's `--install-extension` CLI and open it with the **LoFi: Open Canvas** command. The panel reuses one instance, keeps state while hidden, and persists scenes in the webview origin's local storage. This is the tier-1 host surface for local drawing; use the agent-space server URL when live MCP control is required, and keep the companion browser bridge below as the fallback for hosts without extension points.

### Companion browser bridge

When the host can evaluate JavaScript inside the LoFi browser surface but does not have MCP scene sync, LoFi exposes `window.lofiHost` as `lofi-host-api/v1`. The host agent conversation uses this bridge; LoFi does not embed a parallel prompt or feedback panel.

Read methods:

- `summary()` returns artifact metadata, version state, whether the working copy still matches the approved version, active preview, compare state, live viewport bounds, and the latest bridge status without embedding full scenes.
- `viewport()` returns camera state, screen size, and the current world-space viewport rectangle.
- `scene()` returns the compact full scene when the agent needs exact offscreen geometry.
- `sceneWf()` returns the full scene in the line-oriented `.wf` format when the agent will read or edit the whole scene as text.
- `sceneDiff(sinceRev)` returns unchanged-object-free changes since a known immutable version revision, or fails when that revision is unavailable.
- `selection()` returns the current selected object IDs.
- `intentNotes()` is the planned intent-note MVP read method; it returns open and queued notes with explicit target ids. Do not advertise it in user-facing quickstarts until implemented.
- `packet(intent, projection, options?)` returns the standard `lofi-agent-packet/v1` payload. `summary` and `viewport` packets default to the live viewport unless `options.viewport` supplies another world-space rectangle.

Mutation and review methods return promises. Await them before reading dependent state:

- `generate(prompt)` creates the first artifact on an empty board. If content already exists, it stages a replacement preview instead of overwriting the working copy. A standalone URL prompt imports the website instead.
- `importScene(scene)` imports a tolerant compact scene for image or sketch reconstruction: nodes need only `x`, `y`, `width`, `height`; ids, primitives, edge endpoints, z-order, and style defaults are filled in. The agent is the vision layer; the canvas never interprets pixels.
- `importWf(text)` imports a `.wf` scene. On an empty board it commits as v1; with content present it stages a replacement preview instead of overwriting the working copy.
- `replaceWf(text)` stages edited `.wf` text as a whole-scene replacement patch. The artifact `rev` embedded in the text becomes `baseRev`, so stale edits are rejected before preview; object IDs survive instead of being rebased as newly imported content.
- `importWebsite(url, html?)` converts website HTML into a semantic desktop wireframe. Host agents should fetch the HTML outside the browser and pass it, because browser-side fetch usually fails on cross-origin reads. Without `html`, LoFi attempts a direct browser fetch first.
- `refine(feedback)` builds a deterministic interpretation preview from conversation feedback.
- `stagePatch(patch, explanation)` stages an agent-authored scene patch with recognized input, inferred action, affected targets, uncertainty, and confidence. Missing-target, duplicate-ID, dangling-endpoint, and no-effect patches are rejected before preview instead of creating phantom versions.
- `applyPreview()` commits the active preview only after the user confirms in the host conversation or clicks Apply in the canvas.
- `cancelPreview()` discards the active preview without changing the revision.
- `previousVersion()`, `nextVersion()`, `compare()`, and `revert()` control version review.
- `approve()` marks the active version ready for implementation.
- `implementationHandoff()` returns the approved no-reprompt implementation brief as Markdown, including unresolved `doc.question` nodes. It fails while the working copy has unapproved node, edge, title, kind, template, or provenance changes; approve the current version again or restore the approved version first.

Bridge rules:

- Staging must never mutate the working scene. Only preview application mutates it.
- Wholesale replacement preserves noncolliding agent-authored node and edge IDs plus their parent and endpoint references; only colliding IDs are rebased. Applying replacement uses the replacement's provenance metadata rather than leaking stale source metadata, and fits the camera to the replacement content.
- `replaceArtifact` accepts the compact shape returned by `scene()` directly. Patch validation hydrates omitted object defaults before comparing or applying the replacement, and carries forward `rawStroke` on matching node IDs because compact reads omit that local provenance.
- Agents pass the current `baseRev` when staging patches. Stale patches are rejected before preview.
- Agents use `summary()` for orientation, `packet(intent, 'viewport')` for the visible work area, and `scene()` or a full packet only when exact offscreen geometry is necessary. Use `sceneWf()` plus `replaceWf()` when the next step is direct whole-scene text editing or `.wf` file handoff; do not use them for every incremental read.
- Website import produces editable semantic blocks from HTML structure. It does not execute page JavaScript, capture screenshots, bypass authentication or paywalls, copy brand styling, or promise pixel-perfect layout fidelity.
- Remote website fetching is host-mediated. LoFi must not require a permissive proxy or broad network permission just to render an import.
- The host must treat `applyPreview()` as a user-confirmed operation. Untrusted or autonomous sessions must not stage and apply their own patches in one hidden step.
- The bridge is a companion-window transport, not a replacement for MCP. MCP remains the preferred transport when the host supports it.
