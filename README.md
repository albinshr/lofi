# wireframe

<img src="public/wireframe-lockup.png" alt="wireframe logo" width="258">

[![CI](https://github.com/albinshr/wireframe/actions/workflows/ci.yml/badge.svg)](https://github.com/albinshr/wireframe/actions/workflows/ci.yml)

wireframe — an agent-native wireframe canvas for AI coding tools.

Its first use is pre-implementation correction of internal tools built with coding agents. Users draw and edit low-fidelity interface structure, workflows, diagrams, and implementation ideas. Then they hand agents approved semantic artifacts to build from.

## Try it now

![wireframe canvas showing a semantic support-console wireframe with versions and approval controls](docs/wireframe-support-console-screenshot.png)

### Choose the right canvas

| Static canvas on GitHub Pages | Full agent-controlled local canvas |
| --- | --- |
| Runs entirely in the browser; no Node, clone, or install. | Runs from this repository with Node.js and a local loopback server. |
| Draw and edit wireframes, use templates, navigate versions, and import/export `.wf` files. | Includes the static canvas plus MCP tools for generation, imports, refinement previews, version review, and implementation handoff. |
| Does not provide the supported MCP control channel or live agent-space connection. | Requires Node.js, a loopback agent-space server, a live external-browser or IDE-webview canvas, and MCP host registration. |

**Static canvas:** open [https://albinshr.github.io/wireframe/](https://albinshr.github.io/wireframe/). The GitHub Pages deployment is live. Use **Load support example** on the first-run canvas for an editable semantic tour.

**Full agent-controlled local quickstart:** use Node.js `^22.12.0 || ^24.0.0 || >=26.0.0`, git, and npm. On macOS or Linux, run:

```bash
curl -fsSL https://raw.githubusercontent.com/albinshr/wireframe/main/scripts/install-agent-space.cjs | node - --devin
```

On Windows PowerShell, run:

```powershell
Invoke-RestMethod -Uri https://raw.githubusercontent.com/albinshr/wireframe/main/scripts/install-agent-space.cjs | node - --devin
```

For a generic MCP host instead of the automated Devin setup, omit `--devin`:

```bash
curl -fsSL https://raw.githubusercontent.com/albinshr/wireframe/main/scripts/install-agent-space.cjs | node -
```

Run the bootstrap with `--help` instead of `--devin` to print installer options without installing. The installer clones or fast-forward updates a shallow checkout at `~/.local/share/wireframe/agent-space` (`%LOCALAPPDATA%\wireframe\agent-space` on Windows), runs `npm ci`, and starts the selected local canvas command. Re-run the same command to update. It writes only user-owned installation and wireframe configuration files, does not use sudo, and never discards uncommitted changes in an existing checkout. `--devin` may add or reuse the user-scope Devin MCP registration and open an external browser.

This is not an npm registry package install. It executes installer and project code fetched over HTTPS from GitHub and npm; inspect `scripts/install-agent-space.cjs` first if your security policy requires review. The stable MCP token stays in user-private generated configuration. The installer does not print it, place tokenized MCP URLs in shell arguments, or expose them in public pages.

Installer failures are explicit: unsupported Node.js, missing git or npm, an existing non-checkout at the install path, a dirty or non-fast-forward checkout, network or dependency installation failure, and runtime port/browser/Devin registration errors. To uninstall, stop the canvas process, remove `~/.local/share/wireframe/agent-space` (or the Windows install directory), and run `devin mcp remove -s user wireframe` if Devin registration was added. Remove `~/.config/wireframe` only if no other local wireframe installation needs it.

For Devin, the `--devin` path builds and starts the local agent space, registers or discovers the user-scope MCP stdio adapter, opens the live canvas in an external browser through a user-private launcher, and reports canvas authentication readiness. The keyed canvas URL is not placed in opener command-line arguments. If wireframe tools do not appear in an already-running Devin session, restart that session after first-time registration.

Use an external browser for the automated Devin flow. A validated IDE webview is also a supported live surface when the extension is installed. Devin browser preview is not supported for live MCP control. Other MCP hosts use the generic installer path and the generated configuration described in the detailed workflow below.

## Who it is for

wireframe is for technical founders, indie hackers, forward-deployed engineers, developers, and small teams building custom internal tools with Claude Code, Cursor, Codex, Devin, or similar agents. Most users will have little formal design experience. It favors rough intent, semantic structure, versioning, and agent review over visual polish. It is not a high-fidelity design suite for brand exploration, pixel-perfect comps, production visual assets, or general-purpose whiteboarding.

The beachhead niche, moat strategy, validation metrics, and expansion path are documented in [Positioning and moat](design/positioning.md).

## Core ideas

- Draw rough shapes; the system snaps each stroke into one clean primitive or recognized low-fidelity control. Use the Shape variant menu for direct squares, process rectangles, terminators, decisions, input/output shapes, documents, and databases.
- Think in boxes, arrows, lines, labels, versions, and flows instead of design-tool panels.
- Correct recognition without redrawing: select a sketched object to change box, ellipse, flowchart, database, image, or annotation intent and edit its label or role.
- Use mobile, tablet, desktop, or open design-canvas templates.
- Start from a written prompt, website URL, or reference image; imports become editable semantic wireframes, not screenshots.
- Compose AI R&D systems from simple semantic blocks for hypotheses, datasets, training, models, evaluation, agents, compute, and feedback loops.
- Keep visual output minimal: black, white, gray, and one functional accent.
- Store artifacts as agent-readable scene graphs, not pixels.
- Treat `.wf` as optional readable text interchange for agents, diffs, export, and version control; drawing never requires it.
- Render with web-standard HTML/CSS/SVG.
- Sync with agents through compact diffs and direct MCP where available.
- Anchor structured intent notes to objects, send them as a batch, and let agents interpret them through one visible correction preview.
- Keep the approval membrane in the canvas: agents can stage patches and read handoff state, but cannot apply previews or approve versions remotely.

## Project creation flow

1. User prompts the agent with the wireframe skill and describes the project, sends a website URL, or provides a reference image.
2. Agent generates a simple editable wireframe or AI R&D system diagram before implementation.
3. User views the artifact, moves or edits objects, and gives feedback.
4. Agent previews the recognized input, inferred action, affected targets, and uncertainty before any mutation.
5. User applies the preview in the canvas, creating an immutable version snapshot.
6. User navigates backward and forward through versions, compares, reverts, and repeats feedback.
7. After the user clicks **Approve** in the canvas, the agent builds from the approved semantic scene through the implementation handoff packet.

## Adoption standard

wireframe is a tool for other people, not only a demo. Documentation and implementation should protect this adoption loop:

1. Promise: state the outcome in one sentence and show the artifact early.
2. Install: put the fastest install or run path before advanced architecture.
3. First success: provide a copy-paste quickstart that produces a visible result in under five minutes.
4. Examples: keep focused examples for each major feature plus one canonical end-to-end example.
5. Defaults: work with no configuration; make configuration optional, explicit, and documented with exact defaults.
6. Compatibility: keep the canonical example and core input format working across releases; call out breaking changes explicitly.
7. Iteration: preserve fast feedback loops such as live reload or watch behavior where users author content.
8. Safety: make privileged behavior opt-in and document exact permission requirements.
9. Distribution: automate verification and release artifacts; do not rely on manual release steps.
10. Contribution: separate user documentation from maintainer documentation and ask for reproduction context in issue templates.

## Documentation

- [Design system index](design/README.md)
- [Positioning and moat](design/positioning.md)
- [Product and templates](design/product.md)
- [Research learnings](design/research.md)
- [Sketch recognition and snapping](design/sketch-recognition.md)
- [Interaction model](design/interaction-model.md)
- [Semantic scene graph](design/scene-graph.md)
- [Agent interaction loop](design/agent-loop.md)
- [Token-efficient architecture](design/token-efficiency.md)
- [Visual system](design/visual-system.md)
- [Host integration](design/host-integration.md)
- [MVP boundaries and acceptance criteria](design/mvp.md)
- [Agent working instructions](AGENTS.md)
- [wireframe agent operator skill](skills/wireframe/SKILL.md)

Reference sketches live in [`references/`](references/).

## Status

First browser MVP implemented with Vite, React, and TypeScript.

```bash
npm ci
npm run dev
npm test
npm run test:browser
npm run typecheck
npm run build
```

Component workbench:

```bash
npm run storybook                  # develop stories at http://127.0.0.1:6006
npx vitest --project storybook run # browser-test all stories
npm run build-storybook            # produce the static workbench
```

Detailed agent workflow:

1. For Devin, run `npm run devin-space`. The command builds the self-contained canvas, starts a loopback agent-space server, registers or discovers the user-scope MCP stdio adapter, opens the live canvas in an external browser through a user-private launcher, and reports readiness. The automated opener never receives the keyed URL as an argv token. If registration was added while Devin was already running and the wireframe tools do not appear, restart the Devin session.
2. Use the external browser tab opened by `npm run devin-space` as the default Devin live canvas surface. A validated IDE webview is also supported when the extension is installed; Devin browser preview is not supported for live MCP control. For non-Devin or manual MCP hosts, run `npm run agent-space` instead and open the printed keyed canvas URL, usually `http://127.0.0.1:4174/?k=<canvas-key>`, in an external browser or validated IDE webview. An unkeyed or wrong-key URL receives only the static canvas, without the bridge bootstrap needed for MCP control. Manual Devin registration remains `devin mcp add -s user wireframe -- node "/absolute/path/to/wireframe/scripts/wireframe-mcp-stdio.mjs"`; the runtime output prints the real absolute path. The adapter reads `~/.config/wireframe/mcp-config.generated.json`, written user-only by the running agent space. Generic MCP hosts that support Streamable HTTP can copy the `mcpServers.wireframe` entry from that generated file into their own private configuration.
3. In the host agent conversation, describe the app or AI research system, send only a website URL, or provide a reference image. The agent uses `generate`, `import_website`, or `import_scene`; the first wireframe appears on the open canvas immediately.
4. Move blocks, edit text, draw shapes, or connect arrows. Arrow endpoints snap to cardinal shape anchors or to the nearest point on an existing edge; drag an endpoint to reconnect or detach it. Agents read the current revision with `get_artifact_summary`, `get_viewport`, `get_scene_diff`, `get_scene`, or `get_scene_wf`.
5. Give feedback in the same agent conversation. The agent uses `refine` or `stage_scene_patch`. The preview appears live on the canvas; review it, then choose **Apply preview** only if the interpretation is correct. MCP intentionally has no apply tool, so an agent cannot silently apply its own staged patch.
6. Ask the agent to move backward or forward through versions, compare versions, or revert. The canvas renders the selected review state while the conversation stays in the host agent.
7. When the final wireframe is correct, click **Approve** in the canvas. The agent cannot approve it remotely. `implementation_handoff` then returns a no-reprompt implementation brief with the approved scene embedded as token-efficient `.wf` text. Open, queued, interpreting, preview-ready, or stale intent notes block handoff; the current runtime marks notes `applied` only when the user applies a note-aware preview, and there is no agent note-resolution tool.

The agent-space server binds only to `127.0.0.1` and rejects unexpected Host headers. It uses separate local secrets. By default the stable MCP bearer token is generated and stored in `~/.config/wireframe/agent-space.json` and embedded in the generated MCP config, with user-only file permissions where the platform supports them. The stored default remains stable across restarts; set `WIREFRAME_BRIDGE_TOKEN` to replace it for a process, or `WIREFRAME_PORT` to change the default port `4174`. The tokenized MCP URL is a local control capability: its holder can read the canvas, generate or import content, stage or discard previews, navigate versions, revert from compare mode, and request implementation handoff. It cannot apply a staged scene patch or approve an artifact; those remain canvas-only user actions. Keep the URL out of shell arguments, shared configuration, logs, and prompts. The stable MCP token is not embedded in canvas HTML or the canvas WebSocket bootstrap.

The canvas key is separate, random per agent-space process, and shorter-lived. Only an exact key match on the served canvas route receives HTML containing the fixed `/canvas` WebSocket URL and key in its bridge config; unkeyed and wrong-key requests receive the same static canvas without that config or any credential. The key is not sent as a WebSocket bearer token: canvas and server each prove key possession with mutual HMAC challenge responses before invoke traffic is accepted. Unauthenticated sockets expire after 7.5 seconds and are capped; one authenticated canvas is active per agent-space port. This gates live bridge bootstrap injection and proof only. It is not access control for static canvas use or `window.wireframeHost` inside that page, not a sandbox, and not protection against software already running as the same OS user. Do not share the keyed URL while that process is live. The key expires with the agent-space process; the stable MCP token does not. `~/.config/wireframe/canvas-bridge.json` stores the keyed canvas URL, WebSocket URL, and canvas key for local discovery, intentionally excludes the MCP token, and is removed on clean shutdown. The canvas remains the scene authority and shows connection and agent activity status in the upper-left corner.

If the board already has content, `generate(prompt)` does not overwrite it. It stages a replacement preview first. The preview shows incoming geometry as a dotted gray ghost at its exact world-space position and scale; applying that preview is the only action that changes the working copy. Earlier content remains available in immutable versions.

A compact AI R&D feedback-loop example lives at [`examples/ai-rd-feedback-loop.json`](examples/ai-rd-feedback-loop.json), with the line-oriented interchange version at [`examples/ai-rd-feedback-loop.wf`](examples/ai-rd-feedback-loop.wf). The `.wf` format is specified in [Token-efficient architecture](design/token-efficiency.md#wf-line-format). A focused website-import fixture lives at [`examples/customer-service.html`](examples/customer-service.html), with its browser regression in [`tests/browser/website-import.js`](tests/browser/website-import.js). The canonical internal-tool correction proof lives at [`examples/support-console/README.md`](examples/support-console/README.md), with its end-to-end browser regression in [`tests/browser/internal-tool-correction.js`](tests/browser/internal-tool-correction.js).

On the board, press **V** for the pointer (Select), **A** for Arrow, **D** for Shape, **E** to erase, **T** for text, and **L** for a nondirectional line. Press **S** to toggle automatic shape snapping without switching tools. Use **[** and **]** to move keyboard focus through semantic objects, **Enter/Space** to select the focused object, and arrow keys to nudge selection. Press **Enter** to apply an active preview. Copy, cut, and paste selected objects with **Cmd/Ctrl+C**, **Cmd/Ctrl+X**, and **Cmd/Ctrl+V**. Export the scene as an editable `.wf` file with **Cmd/Ctrl+S**, or drag a `.wf` file onto the canvas to import it. Use **Cmd/Ctrl+=**, **Cmd/Ctrl+-**, and **Cmd/Ctrl+0** to navigate the board. These shortcuts do not run while editing text. Erase removes drawn objects and edges, not screen frames; use a frame's small **×** control to remove the frame and its contents.


## Open in your IDE

wireframe ships as a small VS Code-compatible extension that opens the canvas in an editor panel beside your agent chat. It works in VS Code forks such as Devin, Windsurf, and Cursor.

```bash
npm run extension   # builds the standalone bundle and packages extension/wireframe-canvas.vsix
```

Install once with your IDE's CLI, for example:

```bash
/Applications/Devin.app/Contents/Resources/app/bin/devin-desktop --install-extension extension/wireframe-canvas.vsix
# or: code --install-extension extension/wireframe-canvas.vsix
```

Then reload the window once (**Developer: Reload Window**) and run **wireframe: Open Canvas** from the command palette. When a valid session file is available (normally because an agent space is running), the packaged extension validates the user-private `~/.config/wireframe/canvas-bridge.json` session and injects only its per-process canvas WebSocket URL and canvas access key into the bundled webview HTML. It never reads or injects `agent-space.json`, the generated MCP config, or the stable MCP token. Without a valid session it opens the same static local-only canvas. Start the agent space before opening the panel for live control; if the panel already opened in static mode, close and reopen it after starting the server. The panel keeps its state while hidden, and scenes persist in the panel's local storage. Re-run `npm run extension` and reinstall to pick up canvas changes.

Tagged releases attach the portable `wireframe.html`, the packaged `wireframe-canvas.vsix`, and SHA-256 checksums.

## Cross-agent MCP bridge

`npm run devin-space` is the supported Devin quickstart. It wraps the portable agent transport with MCP registration/discovery, external-browser launch, and readiness reporting. `npm run agent-space` remains the manual portable agent transport. It serves the self-contained canvas and a Streamable HTTP MCP endpoint from the same loopback process. The browser canvas remains the scene authority; the MCP server forwards validated tool calls to that open canvas over the mutually authenticated `/canvas` WebSocket control channel. The channel config is injected only into keyed canvas HTML or a validated IDE webview session, and both sides prove possession of the per-process canvas key before invocation. This keeps patch validation, revision checks, preview rendering, version history, and user confirmation in one implementation instead of cloning scene logic into the server.

Because every MCP-capable agent space connects to the same endpoint, separate conversations can inspect or refine the same visible artifact. Reads and writes use the existing revision rules: agents pass `baseRev` when staging writes, stale writes are rejected, and `get_scene_diff` avoids resending unchanged visual objects while carrying authoritative `replaceIntentNotes`/`nextNote` state so note-only edits survive same-revision sync. The canvas updates as soon as the agent call executes—there is no refresh or separate sync step.

Read tools:

- `list_artifacts`, `get_artifact_summary`, `get_scene`, `get_scene_wf`, `get_scene_diff`, `get_selection`, `get_viewport`, `get_packet`, `get_intent_notes`, `get_pending_intent_notes`
- MCP resources: `wireframe://artifacts`, `wireframe://artifact/current/summary`, `wireframe://artifact/current/scene`, `wireframe://artifact/current/scene.wf`, `wireframe://artifact/current/viewport`, `wireframe://artifact/current/selection`, `wireframe://artifact/current/intent-notes`, `wireframe://artifact/current/pending-intent-notes`

Creation and review tools:

- `generate`, `import_website`, `import_scene`, `import_wf`, `replace_wf`, `refine`, `stage_scene_patch`
- `discard_staged_patch`, `previous_version`, `next_version`, `compare`, `revert`, `implementation_handoff`

`stage_scene_patch` and replacement imports only stage a visible preview. The MCP server deliberately exposes neither preview application nor artifact approval; those require the canvas **Apply preview** and **Approve** controls. If the canvas is closed or has not completed authentication, MCP tools return a clear “No authenticated wireframe canvas is connected” error rather than mutating hidden state. The error includes the last canvas surface seen when one reached the server, states that Devin browser preview is unsupported for live MCP control, and points to the supported external-browser or IDE-webview surfaces.

For MCP hosts that only support stdio commands, use the bundled adapter without putting the tokenized URL in argv. With no URL argument it reads the generated user-private config:

```json
{
  "mcpServers": {
    "wireframe": {
      "command": "node",
      "args": ["/absolute/path/to/wireframe/scripts/wireframe-mcp-stdio.mjs"]
    }
  }
}
```

The adapter rejects tokenized URLs in argv because process listings can leak them. Resolution order is `WIREFRAME_MCP_URL`, then the trusted user-private `~/.config/wireframe/mcp-config.generated.json`. Prefer the generated file; environment variables may be visible to same-user process inspection or crash tooling. The adapter accepts only plain loopback HTTP URLs and forwards to the running agent-space process; it is not a second scene authority.

Legacy `LOFI_*` environment variables and user-private files under `~/.config/lofi/` remain read-only fallbacks from the previous product name; new configuration is written under `wireframe` names.

## Host agent bridge

wireframe does not embed its own agent conversation. The host agent owns prompts and feedback; the canvas owns drawing, preview, and confirmation. When the host can evaluate JavaScript in the browser surface, it uses `window.wireframeHost`:

```js
const host = window.wireframeHost;
host.summary();                    // compact artifact, preview, version, and viewport state
host.viewport();                   // camera plus visible world-space rectangle
host.scene();                      // compact full scene; valid replaceArtifact input
host.sceneWf();                    // token-efficient .wf text for direct whole-scene editing
host.packet('interpret', 'viewport'); // visible work area only; offscreen counts stay as counts
host.packet('interpret', 'summary');  // orientation detail scoped to the visible area
host.intentNotes();                   // all structured intent notes
host.pendingIntentNotes();            // notes awaiting agent/user resolution
await host.sendIntentNotes();         // trusted fallback only: queue open notes when the user asks
await host.generate('customer service dashboard');
await host.importWebsite('https://example.com', html);   // preferred: the host fetched html itself
await host.replaceWf(editedWfText);                      // stage edited .wf round-trip; ids survive
await host.importWf(wfText);                            // import a separate .wf file through the preview boundary
await host.importScene({                                  // image/sketch input: agent authors the scene
  title: 'Habit tracker home',
  template: 'mobile',
  nodes: [
    { id: 'cta', role: 'button', label: 'Add habit', x: 24, y: 760, width: 160, height: 44 }
  ]
});
await host.refine('close the feedback loop');
await host.stagePatch({
  baseRev: 3,
  ops: [{ op: 'set', id: 'n4', field: 'label', value: 'Metrics' }]
}, {
  inferredActions: ['rename n4 to Metrics'],
  affectedTargets: ['n4']
});
// Preview application and approval are intentionally absent.
// They are canvas-only user controls, not callable host methods.
await host.previousVersion();
await host.nextVersion();
await host.compare();
await host.compare();
await host.revert();                      // requires visible compare mode
await host.implementationHandoff();      // succeeds only after the user clicks Approve
```

Mutation methods return promises; await them before reading dependent state. `sendIntentNotes()` is not exposed through MCP or the remote canvas bridge; use it only in a trusted host flow when the user asks to queue open notes, and do not treat queuing as proof that an agent was triggered. `stagePatch` never mutates the scene directly. It creates the same reviewable canvas preview as `refine`, and rejects missing-target or no-effect patches before preview. The public host object does not expose `applyPreview()` or `approve()`; use the visible canvas controls for those decisions. An edited object returned by `scene()` can be passed directly as a `replaceArtifact` artifact. wireframe fills omitted default fields during patch validation, so agents do not need to reconstruct the full object shape manually. `implementationHandoff()` fails while the working copy has unapproved node, edge, title, kind, template, or provenance changes, so the builder cannot receive a stale approved scene by accident. Use the MCP bridge when available; this JavaScript bridge remains the companion-browser transport for hosts that can evaluate code in the canvas but cannot use MCP.

Website import keeps the user workflow URL-only while keeping network access outside the canvas. The host agent fetches the URL with its own approved web capability, then calls `importWebsite(url, html)` or MCP `import_website`. The canvas never makes network requests. wireframe parses the HTML into editable navigation, hero, input, action, card, section, media-placeholder, and footer blocks. It does not execute page JavaScript, copy brand styling, capture screenshots, bypass authentication or paywalls, or promise pixel-perfect layout fidelity. If the board already has content, website replacement goes through the same preview boundary as every other generated artifact.

## Portable build

`npm run build` creates `dist/wireframe.html`, a single self-contained HTML file with all JavaScript and CSS inline. It does not need localhost, Vite, Node, network access, or external assets. Open it directly in a browser or load that file/html in an IDE webview, panel, or agent harness. Direct static use is local-only; use `npm run agent-space` and open the printed keyed server URL, or a validated IDE webview session, when the canvas should receive live MCP control.

For Devin Desktop's in-IDE preview tab, run:

```bash
npm run preview
```

Then open `http://127.0.0.1:4173/wireframe.html` in the IDE Browser/Preview surface. The local server is only a loopback file server required by the host webview; the app itself remains self-contained and offline. This preview path is static-only and is not supported for live MCP control.

Board state persists in browser `localStorage`. Tabs in the same browser profile at the exact same origin live-sync pages and version history. Separate browsers, incognito windows, and different host or port origins have isolated storage; the static local-only build does not synchronize across those boundaries.


The implementation keeps recognition, scene graph, serialization, rendering, interaction, agent-loop staging, AI R&D generation, immutable versions, screen-flow containers, and persistence in separate modules under `src/`. The flow canvas supports multiple fixed-size mobile, tablet, and desktop screen frames, cross-screen arrows, and screen duplication for quick iteration. Trackpad input supports two-finger panning, cursor-centered zoom, optional click-to-draw strokes, and adaptive stroke smoothing. Snapped shapes render with deterministic rough ink while keeping exact semantic geometry.

## Contributing

Contributions are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md). Security reports follow [SECURITY.md](SECURITY.md) and must not become public issues. Participation is covered by [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

## License

wireframe is released under the MIT License. See [LICENSE](LICENSE).
