# AGENTS.md

Project instructions for coding and design agents.

## Read only what you need

Start with the row matching the task. Do not read every design file by default.

| Task | Required reading |
|---|---|
| Product direction, artifact types, templates | `design/product.md` |
| Research evidence or design rationale | `design/research.md` |
| Drawing input, shape recognition, snapping, sizing | `design/sketch-recognition.md` |
| Editing behavior, keyboard shortcuts, pan/zoom | `design/interaction-model.md` |
| Scene schema, nodes, edges, semantic roles | `design/scene-graph.md` |
| Send/refine loop, agent review behavior | `design/agent-loop.md` |
| MCP, compact sync, HTML/CSS/SVG rendering, token import | `design/token-efficiency.md` |
| Colors, typography, shell layout, accessibility | `design/visual-system.md` |
| IDE/host integration | `design/host-integration.md` |
| Scope decisions, acceptance tests | `design/mvp.md` |
| Broad architecture work | `design/README.md` plus relevant rows above |

## Non-negotiable implementation rules

1. Keep tools minimal: Select, Draw, Erase.
2. One completed stroke produces at most one primitive in the MVP.
3. Recognition must be conservative. Ambiguous strokes remain annotations.
4. Do not copy external recognizer implementations, gesture templates, visual designs, or interactions verbatim.
5. The semantic scene graph is the source of truth.
6. Render source-of-truth artifacts with HTML/CSS/SVG. Do not use raster canvas or WebGL as the canonical renderer.
7. Use compact IDs, exact world-space geometry, token references, and omission of defaults in agent payloads.
8. Use revision diffs and projections for agent sync. Do not resend unchanged full scenes.
9. Prefer direct MCP pull/push sync where the host supports it.
10. Keep default artifacts grayscale with one functional accent.
11. Preserve user labels, naming conventions, formatting conventions, and intent. Agent changes must be visible and reversible.
12. Do not add command brushes or special intent tools. Use ordinary draw, selection, erase, and edge semantics.
13. Agent mutations require preview before application: recognized input, inferred action, and affected targets.

## Documentation maintenance

- Update the specific file that owns the changed topic.
- Update `design/README.md` routing when adding or renaming design areas.
- Keep `DESIGN.md` as a slim router, not a second full design document.
- Keep this file current when implementation rules change.

## Verification

After changing design documentation:

1. Validate every fenced `json` example parses.
2. Validate top-level links resolve.
3. Check for stale references to removed scope or interaction rules.

Implementation verification commands:

```bash
npm run dev
npm test
npm run typecheck
npm run build
```

`npm run lint` currently aliases the strict TypeScript check.
