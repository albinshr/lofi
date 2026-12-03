# MVP boundaries and acceptance criteria

Scope boundaries and verifiable acceptance criteria for the first implementation.

[Design index](README.md) · [Previous: Host integration](host-integration.md)

---

## MVP boundaries

### Included

- Mobile UI, tablet UI, desktop UI, and design canvas templates.
- Select, Arrow, Shape, Erase, Text, Line.
- Local geometric shape recognition and snapping.
- Compact direct-shape variants inside the single Shape tool for square, rectangle, terminator, ellipse, decision, input/output, document, and database construction.
- Connected arrows/edges.
- Multi-screen user flows on the design canvas using fixed-size screen frames.
- AI R&D system diagrams using simple semantic blocks and typed edges.
- Screen duplication for fast iteration.
- Semantic roles and editable labels.
- Targeted intent notes for object and edge correction instructions, including batching, status, persistence, and resolution provenance.
- Design-doc text blocks and notes.
- Website HTML import into an editable low-fidelity desktop wireframe through the host agent bridge.
- Reference-image reconstruction through agent-authored compact scene import; the canvas does not interpret pixels.
- Agent send packet.
- HTML/CSS/SVG inspectable rendering.
- CSS-variable token output.
- Diff-based revision sync.
- MCP pull/push interface where host support exists.
- Versioned agent refinement loop.
- Interpretation preview before agent mutation, grouped by intent note when note provenance is available.
- Staged MCP patch application after user confirmation.
- Compare previous/refined version.
- Backward and forward navigation through version snapshots.
- Explicit wireframe approval before implementation handoff.
- Export or handoff of structured scene graph.

### Excluded

- Infinite canvas is the default drawing surface; infinite-canvas-specific minimaps/navigators.
- Multiple independent page documents or a page panel. Multi-screen flows use screen frames on one shared design canvas instead.
- A full manual shape palette for every primitive beyond the compact Shape variant menu.
- General multi-stroke composite shape recognition beyond the documented control compositions.
- Rotation.
- Layers panel.
- Full style inspector.
- Brand colors or high-fidelity styling.
- Real image assets.
- Pixel-perfect website cloning, JavaScript execution during website import, or bypassing authentication and paywalls.
- Collaboration between multiple people.
- Embedded agent chat, threaded comment conversations, reactions, or a persistent comment sidebar.
- Untargeted canvas-region intent notes; the first implementation requires an explicit object or edge target.
- Selective per-note application inside one batch. MVP batches apply atomically.
- Live-browser feedback overlays on running applications.
- Runtime dynamic interface generation or adaptation.
- Hand-drawn rendering filters.
- Automatic background sending to agents.
- Executable visual logic, experiment orchestration, or infrastructure provisioning.

## Acceptance criteria

The design is working when:

1. A user can choose mobile, tablet, desktop, or design canvas and produce a recognizable artifact in under two minutes.
2. Drawing a rough square-like stroke creates an exact square quantized to the standard `24px` size quantum without choosing a rectangle tool; choosing Square in the Shape variant menu and clicking or straight-dragging also creates an exact square directly.
3. Drawing a rough circle-like stroke creates a clean ellipse or circle.
4. Dragging with the Arrow tool creates a directional connector; dragging with the Line tool creates a nondirectional edge; drawing a line with a head in the same Shape stroke also creates an arrow, and a straight connector between separate flow targets becomes directional.
5. One completed stroke creates at most one primary object and never splits strokes. Only deterministic control composition may consume a mark or merge exactly three aligned divider lines.
6. Low-confidence or ambiguous strokes remain editable annotations instead of becoming wrong shapes.
7. Arrows can connect objects or existing edges and become first-class edges, including objects in different screen frames.
8. A user can add, move, duplicate, and connect multiple mobile, tablet, or desktop screen frames in one flow.
9. Every object has structured primitive, role, label, bounds, parent, and status data.
10. A user can compose a simple AI R&D experiment system with objective, dataset, training run, model, evaluation, and feedback edges without choosing specialized tools.
11. The agent can infer AI R&D node and edge roles conservatively from labels and layout, leaving uncertain semantics unknown.
12. A design doc can contain editable headings, paragraphs, decisions, questions, diagrams, and notes.
13. The user can send the artifact to an agent as a compact structured packet plus optional rendered visual context.
14. The agent can refine alignment and semantics without needing image recognition.
15. Agent interpretation preview shows recognized input, inferred action, affected targets, and uncertainty before mutation.
16. Agent changes are visible and reversible.
17. The user can iterate repeatedly, navigate backward and forward through versions, approve the final artifact, and send that approved version for implementation.
18. The agent does not start application implementation before explicit canvas approval; a build request does not substitute for it.
19. The visual output remains black, white, gray, and one functional accent by default.
20. Rendered nodes and edges are inspectable HTML/CSS/SVG with stable data attributes.
21. Scene objects reference semantic token names rather than raw color values.
22. Iterative agent sync uses revision diffs instead of resending unchanged full scenes.
23. MCP-capable hosts can pull scene projections and stage scene patches directly.
24. Staged patches mutate the working scene only after user confirmation.
25. The UI exposes no tool or panel that does not serve the draw-send-refine loop.
26. A user can send a website URL to the host agent; the agent imports the page HTML and wireframe shows an editable semantic wireframe with navigation, hero, inputs, actions, cards or sections, media placeholders, and footer content when present.
27. A user can send a reference image; the host agent reconstructs it as a compact semantic scene and wireframe imports editable nodes, labels, parent structure, z-order, noncolliding IDs, and edges without mutating existing content before preview confirmation.

28. Shape recognition distinguishes screen frames, rectangles, squares, circles, lines, image placeholders, text blocks, buttons, text inputs, dropdowns, checkboxes, radio buttons, toggle switches, menu icons, and arrows using the documented size, aspect, and composition rules.
29. Checkbox, radio, and toggle controls expose durable state, render checked/selected/on affordances, and change state when clicked with Select.
30. Button, input, and dropdown labels can be edited by double-clicking; control state survives compact scene serialization and `.wf` export/import.
31. With one object or edge selected, pressing `C` opens an adjacent intent-note composer that captures the explicit target ID without requiring the user to describe the target in prose.
32. Intent notes render as canvas chrome pins, never as artifact content, and do not affect layout, hit-testing, or visual scene equivalence.
33. The user can edit or delete open notes, queue multiple notes, and send one locked batch through the best available host transport.
34. Agent packets include queued note IDs, bodies, target IDs, creation revisions, and the smallest useful target context rather than defaulting to full-scene payloads.
35. A note-driven staged patch appears as the normal preview, groups interpretation by note when provenance exists, and never mutates the working scene before Apply.
36. Applying a note-driven preview marks included notes applied with revision/version provenance; canceling returns them to open without changing `rev`.
37. Creating or editing an open note does not increment the visual scene `rev`, while applying the corresponding scene patch does.
38. Intent notes survive local persistence, compact serialization, and `.wf` export/import when present.
39. Open, queued, interpreting, preview-ready, or stale instruction notes block implementation handoff unless dismissed or explicitly carried into unresolved questions.
40. First-run canvas copy tells a technical non-designer to describe the project or draw rough boxes, arrows, lines, and text without requiring scene-graph, `.wf`, or design-tool knowledge.
41. A user can complete the draw-review-refine loop without reading or writing `.wf`; `.wf` remains optional export and agent interchange.
