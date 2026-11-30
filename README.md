# Wireframe

Wireframe is a semantic sketchpad for software design inside agentic development tools. It lets people draw UI wireframes, architecture diagrams, logic flows, design docs, and implementation ideas, then send structured artifacts to coding agents.

## Core ideas

- Draw rough shapes; the system snaps one stroke into at most one clean primitive.
- Use mobile, desktop, or open design-canvas templates.
- Keep visual output minimal: black, white, gray, and one functional accent.
- Store artifacts as agent-readable scene graphs, not pixels.
- Render with web-standard HTML/CSS/SVG.
- Sync with agents through compact diffs and direct MCP where available.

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
npm install
npm run dev
npm test
npm run typecheck
npm run build
```

On the board, press **V** for the pointer (Select), **D** to draw, **E** to erase, and **T** for text. Press **A** to toggle automatic shape snapping without switching tools. These shortcuts do not run while editing text.

## Portable build

`npm run build` creates `dist/wireframe-standalone.html`, a single self-contained HTML file with all JavaScript and CSS inline. It does not need localhost, Vite, Node, network access, or external assets. Open it directly in a browser or load that file/html in an IDE webview, panel, or agent harness.

For Devin Desktop's in-IDE preview tab, run:

```bash
npm run preview
```

Then open `http://127.0.0.1:4173/wireframe-standalone.html` in the IDE Browser/Preview surface. The local server is only a loopback file server required by the host webview; the app itself remains self-contained and offline.


The implementation keeps recognition, scene graph, serialization, rendering, interaction, agent-loop staging, screen-flow containers, and persistence in separate modules under `src/`. The flow canvas supports multiple fixed-size mobile/desktop screen frames, cross-screen arrows, and screen duplication for quick iteration. Trackpad input supports two-finger panning, cursor-centered zoom, optional click-to-draw strokes, and adaptive stroke smoothing. Snapped shapes render with deterministic rough ink while keeping exact semantic geometry.
