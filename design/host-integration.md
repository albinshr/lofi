# Host integration

Host capability tiers, adaptation rules, storage, keyboard routing, and agent transport.

[Design index](README.md) · [Previous: Visual system](visual-system.md) · [Next: MVP boundaries and acceptance criteria](mvp.md)

---

## Host adaptation

wireframe renders inside a host-provided tab, panel, webview, or companion window. It does not clone one host’s proprietary chrome.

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
- Treat MCP scene-content edits as staged proposals; only preview application mutates geometry. Treat version navigation, revert, and preview discard as explicit host-mediated review operations, not hidden autonomous calls. Preview application and approval remain canvas-only user actions.
- Without MCP, use the smallest portable send packet the host can transport.
- Use the best available host mechanism for sending context to the active agent.

### Intent-note transport

The current implementation cannot reliably wake a passive MCP host through the MCP tool connection itself. The canvas **Send batch** action queues the notes, dispatches an in-page `wireframe:intent-notes-queued` event, sends an `intentNotesQueued` bridge event when an authenticated bridge socket is connected, and prepares a manual host prompt, attempting to copy it to the clipboard. The agent-space server republishes authenticated canvas events on its token-scoped Server-Sent Events stream. Startup announces that the stream is ready without printing the stable token; derive `/events/<token>` from the `/mcp/<token>` URL in the user-private generated MCP config. Hosts that can subscribe to SSE can use that stream as a wake signal; it intentionally carries note ids/counts only, not the stable token or full note context.

- **SSE wake signal:** subscribe to `/events/<token>` on the same loopback agent-space server, then read pending notes through MCP after `intentNotesQueued` arrives. This is host automation outside the MCP tool session, not an MCP server notification.
- **MCP polling:** read pending notes through `get_pending_intent_notes`, `get_intent_notes`, or the `wireframe://artifact/current/intent-notes` and `wireframe://artifact/current/pending-intent-notes` resources. Packet projections can also carry active `intentNotes`, but they are not a substitute for the pending-note read when status filtering matters.
- **Manual fallback:** copy or display a concise host-conversation prompt: “Process the queued wireframe intent notes. Read the current packet, interpret each note against its explicit targetIds, stage one preview patch with sourceNoteId provenance, and do not mutate the scene directly.”

Never claim the agent was triggered when only a queue event was stored or emitted. Open-ended conversation remains in the host chat; intent notes carry structured correction intent and review status.

Implemented note lifecycle:

1. A user-authored note starts as `open` with explicit `targetIds` and `createdRev`.
2. The canvas **Send batch** button, or trusted host fallback `sendIntentNotes()`, changes open notes to `queued`, emits the queue event when a bridge event channel exists, and prepares a manual host prompt. This does not prove that any agent was triggered.
3. Agents read notes through `get_intent_notes`, `get_pending_intent_notes`, the matching MCP resources, or `window.wireframeHost.intentNotes()` / `pendingIntentNotes()`. Packet projections can carry active notes, but pending reads are the status-filtered path and include `queued`, `interpreting`, `preview-ready`, and `stale` notes.
4. When a staged patch carries `sourceNoteId` provenance on a patch operation or accepted explanation field, the canvas marks the referenced unresolved notes `preview-ready`. The patch is still only a preview.
5. Applying that preview marks the referenced notes `applied` and records resolution provenance (`rev`, `versionId`, `summary`, and `confidence`). If that preview is canceled or replaced before application, the referenced unresolved notes reopen as `open` and their resolution is cleared.
6. `interpreting`, `stale`, and `dismissed` are valid serialized statuses and can appear in imported or persisted artifacts. The current runtime does not automatically move notes into `interpreting` or `stale`. Apart from trusted-host `sendIntentNotes()` queueing open notes, the MCP/host API exposes no note-status mutation tools; in particular, agents cannot mark notes interpreting, stale, dismissed, applied, or resolved. Do not claim those transitions unless the canvas lifecycle above actually changed the note.
7. Implementation handoff is blocked while `open`, `queued`, `interpreting`, `preview-ready`, or `stale` notes remain. `applied` and `dismissed` notes do not block handoff and remain as audit metadata in the scene.

### Cross-agent MCP bridge

Distribution entry points:

- The supported one-command installer is `curl -fsSL https://raw.githubusercontent.com/albinshr/wireframe/main/scripts/install-agent-space.cjs | node - --devin` for Devin, or the same command without `--devin` for the generic agent space. It requires Node.js `^22.12.0 || ^24.0.0 || >=26.0.0`, git, npm, and network access to GitHub plus the npm registry.
- The installer uses a user-owned checkout at `~/.local/share/wireframe/agent-space` (`%LOCALAPPDATA%\wireframe\agent-space` on Windows), clones with `--depth 1`, fast-forward updates on repeat runs, refuses dirty checkouts, and runs `npm ci` before starting the selected command. It never discards local changes and does not use sudo.
- `--devin` may create or reuse the user-scope Devin MCP registration and open an external browser. Both modes preserve the agent-space credential boundary: the stable MCP token remains in trusted user-private generated configuration, tokenized MCP URLs are not printed or placed in installer/opener argv, and the per-process canvas key is carried only by the private launcher or keyed URL.
- The installer is intentionally not an npm registry package. Registry naming, authentication, publishing, and release provenance remain separate product decisions. `tests/install-agent-space.test.mjs` exercises install, fast-forward update, dirty-checkout refusal, and argument validation in CI.

`npm run devin-space` is the supported Devin quickstart. It builds and starts the agent space, registers or discovers the user-scope Devin MCP stdio adapter without exposing the stable token, writes a user-private launcher HTML file, opens that launcher in an external browser, and polls loopback health until the canvas has completed mutual authentication. The launcher file contains the per-process canvas key with user-only permissions where supported; the opener process receives only the launcher file path in argv, never the keyed URL. If authentication does not arrive, the command names the attempted external-browser surface and tells the user to open that launcher in an external browser. Devin browser preview is not a supported live-control surface. A validated IDE webview remains supported, but the zero-extension automated Devin path uses the external browser.

`npm run agent-space` builds the standalone canvas, serves it from `127.0.0.1` (default port `4174`), and exposes a tokenized Streamable HTTP MCP endpoint from the same process. The browser canvas remains the scene authority. MCP calls are forwarded to the open canvas over a per-process WebSocket control channel and execute through the normal `window.wireframeHost` implementation, so recognition, patch validation, revision checks, previews, versions, and persistence are not duplicated in the server.

Local credential boundary:

- By default the stable MCP bearer token is generated and stored at `~/.config/wireframe/agent-space.json` and embedded in `~/.config/wireframe/mcp-config.generated.json`, both written with user-only permissions where the platform supports them. The stored default remains stable across restarts; `WIREFRAME_BRIDGE_TOKEN` replaces it for a process. The tokenized MCP URL is a local control capability: its holder can read the artifact, generate or import content, stage or discard previews, navigate versions, revert from compare mode, and read implementation handoff. It cannot apply a staged scene patch or approve an artifact; those remain canvas-only user actions. The stable MCP token is not embedded in canvas HTML or the canvas WebSocket bootstrap.
- Loopback binding, exact Host validation, and browser Origin checks narrow exposure to network or cross-origin abuse. They do not protect against software already running as the same OS user; treat both the MCP token and canvas key as local capabilities, not as proof of user identity.
- The canvas access key in the printed `/?k=...` URL is random per agent-space process. Only an exact key match on the served canvas route receives HTML with the bridge config injected. Unkeyed and wrong-key requests receive the static canvas without the config or credentials, so they cannot use the live bridge merely by loading `/`.
- The WebSocket path is fixed at `/canvas` and nonsecret. The key is not sent as a bearer token: the server and canvas exchange fresh nonces and prove key possession with mutual HMAC-SHA256 responses before invocation. Unauthenticated sockets expire after 7.5 seconds and are capped; one authenticated canvas is active per agent-space port.
- The key gates bridge-bootstrap injection and mutual proof only. It is not access control for static canvas use or `window.wireframeHost` inside that page, not a sandbox, and not a substitute for keeping the stable MCP token private. Treat a leaked key as a live canvas-control capability for actors that can reach the loopback service until that agent-space process exits.
- `~/.config/wireframe/canvas-bridge.json` records the keyed canvas URL, fixed WebSocket URL, and canvas access key for trusted local discovery. It is user-private where supported, intentionally omits the stable MCP token, and is removed on clean shutdown.

Bridge behavior:

- Any MCP-capable agent space can use the same endpoint after the user configures it. Direct HTTP hosts can copy the `mcpServers.wireframe` entry from the generated user-private config into their own private configuration.
- Keep one canvas connected per agent-space port. When a replacement tab or webview connects, it becomes the control authority and the stale canvas is displaced, so two independent local copies cannot diverge silently.
- MCP reads and staged writes update the visible canvas immediately; no refresh or background full-scene synchronization is needed.
- MCP exposes reads, generation/import, refinement staging, version navigation, implementation handoff, and intent-note reads. It does not expose staged-patch application or artifact approval because the protocol cannot prove that the user confirmed; the canvas **Apply preview** and **Approve** controls remain the membrane.
- If no canvas is connected, MCP calls fail with an explicit connection error instead of mutating hidden state. When a websocket attempt reached the server, the error names that surface class and gives the next supported action; Devin browser preview is documented as unsupported for live MCP control.
- The canvas displays bridge connectivity and current agent activity in a small status pill.
- Streamable HTTP is the primary transport. `scripts/wireframe-mcp-stdio.mjs` adapts the same tools for hosts that only spawn stdio MCP servers; it is a forwarding client of the running agent-space daemon, not a second scene authority. It rejects tokenized URLs in argv because process listings can leak them. Resolution order is `WIREFRAME_MCP_URL`, then the trusted user-private `~/.config/wireframe/mcp-config.generated.json`; the file must be a regular user-owned file with no group or world permissions where POSIX applies. Prefer the generated file. Environment variables can be visible to same-user inspection or crash tooling.

Legacy `LOFI_*` environment variables and user-private files under `~/.config/lofi/` remain read-only fallbacks; new configuration is written under `wireframe` names.

### IDE webview extension

For VS Code-compatible hosts (Devin, Windsurf, Cursor), `extension/` builds a minimal extension that opens wireframe in a webview panel beside the agent conversation. The extension injects the self-contained `dist/wireframe.html` build, so the canvas needs no dev server inside the IDE. `npm run extension` rebuilds the bundle and packages `extension/wireframe-canvas.vsix`; install it once with the IDE's `--install-extension` CLI and open it with the **wireframe: Open Canvas** command.

When a valid session file is available (normally because an agent space is running), the extension reads `~/.config/wireframe/canvas-bridge.json`, validates its exact session shape, loopback URLs, matching port, and user-private file permissions where the platform exposes them, then injects only `window.wireframeAgentBridgeConfig.url` and `.key` with the per-process canvas WebSocket URL and canvas access key. It does not read `agent-space.json`, read the generated MCP config, or use the stable MCP token. If the session file is missing, malformed, non-private, or otherwise invalid, the webview receives the uninjected static build and remains local-only. The extension does not independently verify that the recorded PID is still alive. Discovery is reread each time the Open Canvas command runs; start the agent space first, or rerun the command after starting it if the panel opened in static mode.

The panel reuses one instance, keeps state while hidden, and persists scenes in the webview origin's local storage. This is the tier-1 host surface for local drawing and, when a valid bridge session exists, live MCP control. Keep the companion browser bridge below as the fallback for hosts without extension points.

### Companion browser bridge

When the host can evaluate JavaScript inside the wireframe browser surface but does not have MCP scene sync, wireframe exposes `window.wireframeHost` as `wireframe-host-api/v1`. The host agent conversation uses this bridge; wireframe does not embed a parallel prompt or feedback panel.

`window.lofiHost`, `data-lofi-scene`, LoFi clipboard payloads, and LoFi local-storage keys remain compatibility inputs or aliases; wireframe names are canonical for new integrations.

Read methods:

- `summary()` returns artifact metadata, version state, whether the working copy still matches the approved version, active preview, compare state, live viewport bounds, and the latest bridge status without embedding full scenes.
- `viewport()` returns camera state, screen size, and the current world-space viewport rectangle.
- `scene()` returns the compact full scene when the agent needs exact offscreen geometry.
- `sceneWf()` returns the full scene in the line-oriented `.wf` format when the agent will read or edit the whole scene as text.
- `sceneDiff(sinceRev)` returns unchanged-object-free visual changes since a known immutable version revision plus authoritative current intent-note state. `replaceIntentNotes` (possibly empty) and safe `nextNote` are present even when `sinceRev` equals the current visual revision; consumers must replace, not merge, local notes. It fails when that revision is unavailable.
- `selection()` returns the current selected object IDs.
- `intentNotes()` returns all structured intent notes with explicit target ids, creation revision, status, and resolution provenance. Compact payloads omit the default `status: "open"`; treat a missing status as `open`.
- `pendingIntentNotes()` returns only `queued`, `interpreting`, `preview-ready`, and `stale` notes awaiting agent/user resolution.
- `packet(intent, projection, options?)` returns the standard `wireframe-agent-packet/v1` payload. `summary` and `viewport` packets default to the live viewport unless `options.viewport` supplies another world-space rectangle.

Mutation and review methods return promises. Await them before reading dependent state:

- `sendIntentNotes()` queues all currently open intent notes and prepares the manual host prompt. It is a trusted companion-browser method, not an MCP tool, and does not guarantee that an agent was triggered.
- `generate(prompt)` creates the first artifact on an empty board. If content already exists, it stages a replacement preview instead of overwriting the working copy. A standalone URL prompt returns the website host-fetch instruction because the canvas never makes network requests.
- `importScene(scene)` imports a tolerant compact scene for image or sketch reconstruction: nodes need only `x`, `y`, `width`, `height`; ids, primitives, edge endpoints, z-order, and style defaults are filled in. The agent is the vision layer; the canvas never interprets pixels.
- `importWf(text)` imports a `.wf` scene. On an empty board it commits as v1; with content present it stages a replacement preview instead of overwriting the working copy.
- `replaceWf(text)` stages edited `.wf` text as a whole-scene replacement patch. The artifact `rev` embedded in the text becomes `baseRev`, so stale edits are rejected before preview; object IDs survive instead of being rebased as newly imported content.
- `importWebsite(url, html)` converts host-fetched website HTML into a semantic desktop wireframe. Host agents must fetch the HTML outside the browser and pass it; the canvas never makes network requests.
- `refine(feedback)` builds a deterministic interpretation preview from conversation feedback.
- `stagePatch(patch, explanation)` stages an agent-authored scene patch with recognized input, inferred action, affected targets, uncertainty, and confidence. Missing-target, duplicate-ID, dangling-endpoint, cyclic-endpoint, and no-effect patches are rejected before preview instead of creating phantom versions.
- `cancelPreview()` discards the active preview without changing the revision.
- `previousVersion()`, `nextVersion()`, `compare()`, and `revert()` control version review. Remote `revert()` requires visible compare mode.
- `implementationHandoff()` returns the approved no-reprompt implementation brief as Markdown, including unresolved `doc.question` nodes. It fails while unresolved intent notes remain or while the working copy has unapproved node, edge, title, kind, template, or provenance changes. Address applicable notes through the preview lifecycle; otherwise keep handoff blocked and ask the user rather than silently implementing around them. For unapproved artifact changes, the user must approve the current version again or restore the approved version first.

Bridge rules:

- Staging must never mutate the working scene. Only preview application mutates it.
- Wholesale replacement preserves noncolliding agent-authored node and edge IDs plus their parent and endpoint references; only colliding IDs are rebased. Applying replacement uses the replacement's provenance metadata rather than leaking stale source metadata, and fits the camera to the replacement content.
- `replaceArtifact` accepts the compact shape returned by `scene()` directly. Patch validation hydrates omitted object defaults before comparing or applying the replacement, and carries forward `rawStroke` on matching node IDs because compact reads omit that local provenance.
- Agents pass the current `baseRev` when staging patches. Stale patches are rejected before preview.
- Agents use `summary()` for orientation, `packet(intent, 'viewport')` for the visible work area, and `scene()` or a full packet only when exact offscreen geometry is necessary. Use `sceneWf()` plus `replaceWf()` when the next step is direct whole-scene text editing or `.wf` file handoff; do not use them for every incremental read.
- Website import produces editable semantic blocks from HTML structure. It does not execute page JavaScript, capture screenshots, bypass authentication or paywalls, copy brand styling, or promise pixel-perfect layout fidelity.
- Remote website fetching is host-mediated. wireframe must not require a permissive proxy or broad network permission just to render an import.
- `applyPreview()` and `approve()` are not part of the public host API. They are internal canvas controls so autonomous sessions cannot stage and apply or approve their own patches in one hidden step.
- The bridge is a companion-window transport, not a replacement for MCP. MCP remains the preferred transport when the host supports it.
