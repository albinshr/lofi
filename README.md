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

Design phase. No implementation yet.
