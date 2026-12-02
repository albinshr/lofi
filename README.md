# Wireframe

[![CI](https://github.com/albinshr/wireframe/actions/workflows/ci.yml/badge.svg)](https://github.com/albinshr/wireframe/actions/workflows/ci.yml)

Wireframe is a semantic sketchpad for software and AI system design inside agentic development tools. It lets people draw UI wireframes, AI R&D system diagrams, architecture diagrams, logic flows, design docs, and implementation ideas, then send structured artifacts to coding agents.

## Core ideas

- Draw rough shapes; the system snaps each stroke into one clean primitive or recognized low-fidelity control.
- Correct recognition without redrawing: select a sketched object to change box, ellipse, image, or annotation intent and edit its label or role.
- Use mobile, tablet, desktop, or open design-canvas templates.
- Start from a written prompt, website URL, or reference image; imports become editable semantic wireframes, not screenshots.
- Compose AI R&D systems from simple semantic blocks for hypotheses, datasets, training, models, evaluation, agents, compute, and feedback loops.
- Keep visual output minimal: black, white, gray, and one functional accent.
- Store artifacts as agent-readable scene graphs, not pixels.
- Render with web-standard HTML/CSS/SVG.
- Sync with agents through compact diffs and direct MCP where available.

## Project creation flow

1. User prompts the agent with the wireframe skill and describes the project, sends a website URL, or provides a reference image.
2. Agent generates a simple editable wireframe or AI R&D system diagram before implementation.
3. User views the artifact, moves or edits objects, and gives feedback.
4. Agent previews the recognized input, inferred action, affected targets, and uncertainty before any mutation.
5. Applying the preview creates an immutable version snapshot.
6. User navigates backward and forward through versions, compares, reverts, and repeats feedback.
7. After explicit approval, the agent builds from the approved semantic scene through the implementation handoff packet.

## Adoption standard

Wireframe is a tool for other people, not only a demo. Documentation and implementation should protect this adoption loop:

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

Quickstart:

1. Run `npm run dev` and open the local URL in the browser surface your agent can inspect.
2. In the host agent conversation, describe the app or AI research system, send only a website URL, or provide a reference image. The agent calls `window.wireframeHost.generate(prompt)`, imports the website, or imports the reconstructed scene and the first wireframe appears on the board.
3. Move blocks, edit text, draw shapes, or connect arrows.
4. Give feedback in the same agent conversation. The agent calls `refine(feedback)` or stages a structured patch. Review the preview on the canvas, then choose **Apply preview** only if the interpretation is correct.
5. Ask the agent to move backward or forward through versions, compare versions, or revert. The canvas renders the selected review state while the conversation stays in the host agent.
6. Ask the agent to approve the final wireframe. `implementationHandoff()` then returns a no-reprompt implementation brief with the approved scene embedded as token-efficient `.wf` text.

If the board already has content, `generate(prompt)` does not overwrite it. It stages a replacement preview first. The preview shows incoming geometry as a dotted gray ghost at its exact world-space position and scale; applying that preview is the only action that changes the working copy. Earlier content remains available in immutable versions.

A compact AI R&D feedback-loop example lives at [`examples/ai-rd-feedback-loop.json`](examples/ai-rd-feedback-loop.json), with the line-oriented interchange version at [`examples/ai-rd-feedback-loop.wf`](examples/ai-rd-feedback-loop.wf). The `.wf` format is specified in [Token-efficient architecture](design/token-efficiency.md#wf-line-format). A focused website-import fixture lives at [`examples/customer-service.html`](examples/customer-service.html), with its browser regression in [`tests/browser/website-import.js`](tests/browser/website-import.js).

On the board, press **V** for the pointer (Select), **D** for Shape, **A** for Arrow, **E** to erase, and **T** for text. Press **S** to toggle automatic shape snapping without switching tools. Press **Enter** to apply an active preview. Copy, cut, and paste selected objects with **Cmd/Ctrl+C**, **Cmd/Ctrl+X**, and **Cmd/Ctrl+V**. Export the scene as an editable `.wf` file with **Cmd/Ctrl+S**, or drag a `.wf` file onto the canvas to import it. Use **Cmd/Ctrl+=**, **Cmd/Ctrl+-**, and **Cmd/Ctrl+0** to navigate the board. These shortcuts do not run while editing text. Erase removes drawn objects and edges, not screen frames; use a frame's small **×** control to remove the frame and its contents.


## Open in your IDE

Wireframe ships as a small VS Code-compatible extension that opens the canvas in an editor panel beside your agent chat. It works in VS Code forks such as Devin, Windsurf, and Cursor.

```bash
npm run extension   # builds the standalone bundle and packages extension/wireframe-canvas.vsix
```

Install once with your IDE's CLI, for example:

```bash
/Applications/Devin.app/Contents/Resources/app/bin/devin-desktop --install-extension extension/wireframe-canvas.vsix
# or: code --install-extension extension/wireframe-canvas.vsix
```

Then reload the window once (**Developer: Reload Window**) and run **Wireframe: Open Canvas** from the command palette. The panel keeps its state while hidden, and scenes persist in the panel's local storage. Re-run `npm run extension` and reinstall to pick up canvas changes.

Tagged releases attach the portable `wireframe.html`, the packaged `wireframe-canvas.vsix`, and SHA-256 checksums.

## Host agent bridge

Wireframe does not embed its own agent conversation. The host agent owns prompts and feedback; the canvas owns drawing, preview, and confirmation. When the host can evaluate JavaScript in the browser surface, it uses `window.wireframeHost`:

```js
const host = window.wireframeHost;
host.summary();                    // compact artifact, preview, version, and viewport state
host.viewport();                   // camera plus visible world-space rectangle
host.scene();                      // compact full scene; valid replaceArtifact input
host.sceneWf();                    // token-efficient .wf text for direct whole-scene editing
host.packet('interpret', 'viewport'); // visible work area only; offscreen counts stay as counts
host.packet('interpret', 'summary');  // orientation detail scoped to the visible area
await host.generate('customer service dashboard');
await host.generate('https://example.com');      // convenience when the browser may read the site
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
await host.applyPreview();               // only after user confirmation
await host.previousVersion();
await host.nextVersion();
await host.compare();
await host.revert();
await host.approve();
await host.implementationHandoff();
```

Mutation methods return promises; await them before reading dependent state. `stagePatch` never mutates the scene directly. It creates the same reviewable canvas preview as `refine`, and rejects missing-target or no-effect patches before preview. An edited object returned by `scene()` can be passed directly as a `replaceArtifact` artifact. Wireframe fills omitted default fields during patch validation, so agents do not need to reconstruct the full object shape manually. `implementationHandoff()` fails while the working copy has unapproved node, edge, title, kind, template, or provenance changes, so the builder cannot receive a stale approved scene by accident. MCP remains the preferred host transport when available; this bridge is the companion-browser transport.

Website import keeps the user workflow URL-only. A URL-only `generate` call first tries a browser fetch, but most cross-origin websites block browser reads with CORS. When that fails, the host agent should fetch the URL with its own approved web capability, then call `importWebsite(url, html)`. Wireframe parses the HTML into editable navigation, hero, input, action, card, section, media-placeholder, and footer blocks. It does not execute page JavaScript, copy brand styling, capture screenshots, bypass authentication or paywalls, or promise pixel-perfect layout fidelity. If the board already has content, website replacement goes through the same preview boundary as every other generated artifact.

## Portable build

`npm run build` creates `dist/wireframe.html`, a single self-contained HTML file with all JavaScript and CSS inline. It does not need localhost, Vite, Node, network access, or external assets. Open it directly in a browser or load that file/html in an IDE webview, panel, or agent harness.

For Devin Desktop's in-IDE preview tab, run:

```bash
npm run preview
```

Then open `http://127.0.0.1:4173/wireframe.html` in the IDE Browser/Preview surface. The local server is only a loopback file server required by the host webview; the app itself remains self-contained and offline.


The implementation keeps recognition, scene graph, serialization, rendering, interaction, agent-loop staging, AI R&D generation, immutable versions, screen-flow containers, and persistence in separate modules under `src/`. The flow canvas supports multiple fixed-size mobile, tablet, and desktop screen frames, cross-screen arrows, and screen duplication for quick iteration. Trackpad input supports two-finger panning, cursor-centered zoom, optional click-to-draw strokes, and adaptive stroke smoothing. Snapped shapes render with deterministic rough ink while keeping exact semantic geometry.

## Contributing

Contributions are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md). Security reports follow [SECURITY.md](SECURITY.md) and must not become public issues. Participation is covered by [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

## License

Wireframe is released under the MIT License. See [LICENSE](LICENSE).
