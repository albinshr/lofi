# MVP boundaries and acceptance criteria

Scope boundaries and verifiable acceptance criteria for the first implementation.

[Design index](README.md) · [Previous: Host integration](host-integration.md)

---

## MVP boundaries

### Included

- Mobile UI, desktop UI, and design canvas templates.
- Select, Sketch, Text, Erase.
- Local geometric shape recognition and snapping.
- Connected arrows/edges.
- Semantic roles and editable labels.
- Design-doc text blocks and notes.
- Agent send packet.
- HTML/CSS/SVG inspectable rendering.
- CSS-variable token output.
- Diff-based revision sync.
- MCP pull/push interface where host support exists.
- Versioned agent refinement loop.
- Interpretation preview before agent mutation.
- Staged MCP patch application after user confirmation.
- Compare previous/refined version.
- Export or handoff of structured scene graph.

### Excluded

- Infinite canvas.
- Multiple pages.
- Manual shape tools for every primitive.
- Multi-stroke composite shape recognition.
- Rotation.
- Layers panel.
- Full style inspector.
- Brand colors or high-fidelity styling.
- Real image assets.
- Collaboration between multiple people.
- Hand-drawn rendering filters.
- Automatic background sending to agents.

## Acceptance criteria

The design is working when:

1. A user can choose mobile, desktop, or design canvas and produce a recognizable artifact in under two minutes.
2. Drawing a rough square-like stroke creates an exact square quantized to the standard `24px` size quantum, without choosing a rectangle tool.
3. Drawing a rough circle-like stroke creates a clean ellipse or circle.
4. Drawing a line with a head in the same stroke creates an arrow.
5. One completed stroke creates at most one primitive and never merges or splits strokes.
6. Low-confidence or ambiguous strokes remain editable annotations instead of becoming wrong shapes.
7. Arrows can connect objects and become first-class edges.
8. Every object has structured primitive, role, label, bounds, parent, and status data.
9. A design doc can contain editable headings, paragraphs, decisions, questions, diagrams, and notes.
10. The user can send the artifact to an agent as a compact structured packet plus optional rendered visual context.
11. The agent can refine alignment and semantics without needing image recognition.
12. Agent interpretation preview shows recognized input, inferred action, affected targets, and uncertainty before mutation.
13. Agent changes are visible and reversible.
14. The user can iterate repeatedly and send the final artifact for implementation.
15. The visual output remains black, white, gray, and one functional accent by default.
16. Rendered nodes and edges are inspectable HTML/CSS/SVG with stable data attributes.
17. Scene objects reference semantic token names rather than raw color values.
18. Iterative agent sync uses revision diffs instead of resending unchanged full scenes.
19. MCP-capable hosts can pull scene projections and stage scene patches directly.
20. Staged patches mutate the working scene only after user confirmation.
21. The UI exposes no tool or panel that does not serve the draw-send-refine loop.
