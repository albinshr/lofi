# wireframe design system

Design documentation is split by work area so agents can read only the context they need.

## Reading order

1. [Positioning and moat](positioning.md) — first niche, competitive boundaries, defensibility, validation metrics, and expansion paths.
2. [Product and templates](product.md) — what the product is, who it serves, and which artifact templates exist.
3. [Research learnings](research.md) — evidence from relevant sketch/AI research and how it changed product decisions.
4. [Sketch recognition and snapping](sketch-recognition.md) — how rough strokes become clean primitives.
5. [Interaction model](interaction-model.md) — drawing, editing, navigation, and shortcuts.
6. [Semantic scene graph](scene-graph.md) — how artifacts, nodes, edges, roles, intent notes, and relationships are represented.
7. [Agent interaction loop](agent-loop.md) — how Send, Refine, Compare, Revert, intent-note processing, and implementation handoff work.
8. [Token-efficient architecture](token-efficiency.md) — how code-native rendering, compact sync, MCP, and token imports minimize agent context usage.
9. [Visual system](visual-system.md) — grayscale visual language, typography, shell chrome, motion, and accessibility.
10. [Host integration](host-integration.md) — how the same artifact appears in tabs, panels, webviews, and companion windows.
11. [MVP boundaries and acceptance criteria](mvp.md) — what is in scope and how success is verified.

## Routing by task

| Task | Read first |
|---|---|
| Positioning, niche, moat, expansion strategy | [positioning.md](positioning.md) |
| Product direction or templates | [product.md](product.md) |
| Research evidence or design rationale | [research.md](research.md) |
| Drawing, shape recognition, snapping, sizing | [sketch-recognition.md](sketch-recognition.md) |
| Editing behavior, keyboard shortcuts, pan/zoom | [interaction-model.md](interaction-model.md) |
| Scene schema, semantic roles, object/edge model | [scene-graph.md](scene-graph.md) |
| Send/refine loop, agent changes, review | [agent-loop.md](agent-loop.md) |
| MCP, token-efficient sync, HTML/CSS/SVG rendering | [token-efficiency.md](token-efficiency.md) |
| Colors, typography, layout, accessibility | [visual-system.md](visual-system.md) |
| IDE or agent-host integration | [host-integration.md](host-integration.md) |
| MVP scope or acceptance testing | [mvp.md](mvp.md) |

## Cross-cutting rules

- One stroke produces at most one primary object; only the documented deterministic control compositions may consume or merge simple marks.
- The rendered artifact uses web-standard HTML/CSS/SVG, never raster canvas or WebGL as source of truth.
- The scene graph is semantic and agent-readable.
- Agent sync uses compact projections and revision diffs instead of repeated full-state payloads.
- Agent mutation requires transparent preview: recognized input, inferred action, and affected targets.
- Intent notes are structured object-anchored correction metadata, not embedded chat or threaded comments.
- Default artifacts are black, white, gray, and one functional accent.
- Shape recognition is original work inspired by research and notes-app behavior; do not copy implementations, templates, or interactions verbatim.
