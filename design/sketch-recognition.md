# Sketch recognition and snapping

Sketch tools, local shape recognition, confidence behavior, endpoint snapping, and standardized sizing.

[Design index](README.md) · [Previous: Research learnings](research.md) · [Next: Interaction model](interaction-model.md)

---

## Sketch-first input model

### Tools

Only six drawing tools are visible:

| Tool | Shortcut | Purpose |
|---|---|---|
| Select | `V` | Select, move, resize, edit, toggle controls |
| Arrow | `A` | Drag straight directional connectors |
| Shape | `D` | Draw recognized shapes and controls, or directly construct the selected shape variant |
| Erase | `E` | Remove objects by clicking or dragging over them |
| Text | `T` | Create or edit explicit text |
| Line | `L` | Drag straight nondirectional lines |

There are no separate rectangle, ellipse, database, or flowchart tools. The one Shape tool includes a compact variant menu for Square, Rectangle, Start/End, Ellipse, Decision, Input/Output, Document, and Database. Clicking the active Shape toolbar button opens that menu. A click inserts the selected variant at its fixed scene-unit default size; a mostly straight drag constructs it from the drag bounds. Other strokes use local recognition. Decision, input/output, document, and database become flow/architecture primitives; Start/End remains a box with the `flow.terminal` role. Arrow and Line are explicit connector tools because directionality is user intent, not a shape-family guess.

### Sketch recognition

Direct variant clicks and mostly straight drags bypass classification because the user already chose the primitive. For other released sketch strokes, classify the input into the closest primitive:

| Sketched input | Snapped output |
|---|---|
| Large mobile-, tablet-, or desktop-ratio rectangle | Screen frame group |
| Rough closed four-sided shape | Rectangle/container |
| Rough square at least `28px` | Square |
| Rough circle or oval at least `28px` | Circle/ellipse |
| Straight open stroke | Horizontal or vertical line; arrow when it connects separate flow targets |
| Straight stroke with a head or barb drawn in one stroke | Arrow edge |
| Closed shape with diagonals | Image placeholder |
| Smooth horizontal wave or stacked copy lines | Placeholder text block |
| Wide short rectangle, at least `2.5:1` | Button or text input by size threshold |
| Small square below `28px` | Checkbox |
| Small circle below `28px` | Radio button |
| Three short aligned horizontal lines | Menu icon |
| Unclassifiable or ambiguous stroke | Path/annotation |

Composite control recognition is intentionally narrow:

- An X drawn inside an existing plain rectangle converts that rectangle into an image placeholder.
- A small downward caret inside the right side of an input-like rectangle converts it into a dropdown.
- A small circle inside a pill-shaped outline converts the pill into a toggle; knob position chooses `off` or `on`.
- Exactly three nearby, aligned, similar horizontal divider lines can merge into one menu icon.
- A standalone caret, X, wave, or ambiguous mark remains ink unless its evidence matches one of those compositions.
- Text labels are not OCRed. Use the Text tool for literal words; double-click button, input, and dropdown controls to edit their labels.

Recognition should normalize a recognizable stroke to the closest supported primitive. The path/annotation fallback is not a competing shape candidate; it is used only when the stroke has no clear structural match or two shape interpretations are genuinely too close.

### Recognition architecture

Use an original lightweight geometric recognizer, informed by shape-snapping behavior in notes apps and by public stroke-recognition research. Do not copy implementations, gesture templates, visual design, or interaction details verbatim.

Recognition pipeline:

1. Capture ordered pointer points, timestamps, and stroke ID locally.
2. Remove noise and duplicate points.
3. Resample the stroke into a small fixed number of points.
4. Normalize position and scale for comparison while retaining original bounds for final output.
5. Compute geometric features: closure distance, bounding-box ratio, orientation-independent rectangle fit, straightness, corner count, endpoint proximity, direction changes, and fixed-size end-hook structure.
6. Compare the normalized stroke against a small original prototype set for supported primitives.
7. Combine prototype score with geometric rules.
8. Emit the best primitive only when confidence and winner margin are high enough.
9. Quantize the recognized primitive using the standard size rules.

Initial prototype set:

- Box-like closed stroke.
- Ellipse-like closed stroke.
- Straight line.
- Arrow-like line.

One-primary-object rule:

- One completed stroke produces at most one recognized primary object.
- The recognizer never splits one stroke into multiple objects.
- Composition is deterministic and control-specific rather than general multi-stroke shape merging: X-in-rectangle, caret-in-input, knob-in-pill, and three-line menu composition are the only supported cross-stroke cases.
- Ambiguous composite marks remain independent ink instead of guessing a control.
- Endpoint snapping still allows users to construct connected diagrams from multiple independent strokes.

Implementation notes:

- Recognition runs locally. It does not require an LLM.
- Recognition cost should remain small enough for real-time use on a laptop or tablet.
- The recognizer is replaceable. Better single-stroke recognizers can be added later without changing the scene graph or UX.
- Raw input strokes are local editing data, not semantic scene data. Exclude them from normal agent packets unless explicitly requested for debugging or correction.

### Recognition confidence and correction

- Automatic snapping happens on pointer-up. No draw-and-hold gesture is required because the Sketch tool already means structural drawing.
- Autosnap is user-toggleable. When off, even confident shape-like strokes remain editable paths; endpoint attachment and manual resize quantization remain independent editing conveniences.
- Snap automatically when the closest shape confidence is at least `0.62` and it beats the second-best shape candidate by at least `0.08`.
- Compare shape candidates against other shape candidates. Do not let the annotation fallback suppress an otherwise clear shape merely because the stroke is messy.
- Below that threshold, preserve the stroke as a path/annotation.
- Store recognition confidence on the resulting object.
- Store detailed recognition features locally for debugging, but omit them from normal agent payloads.
- Show the recognized primitive in the selection context so users can notice and correct misrecognition.
- Do not force users to choose semantic roles before drawing. Infer first; correct later.
- The selection popover must allow correcting the primitive, such as changing a box-like result to an ellipse, diamond, parallelogram, document, database, image, or annotation.
- Undo after a mistaken snap removes the created object. A later version may support reverting to the original stroke without deleting it.

### Recognition quality bar

Best-practice targets for the MVP recognizer:

- Deterministic: the same input stroke produces the same result.
- Position- and scale-invariant.
- Tolerant of moderate rotation, while final wireframe shapes still snap axis-aligned.
- Fast: median recognition under `5ms` and p95 under `10ms` for ordinary input strokes on a modern laptop.
- High precision: when uncertain, preserve an annotation instead of creating wrong structure.
- Target at least `95%` correct recognition on a fixture set of clear boxes, circles, lines, and arrows.
- Target under `2%` false shape activation on scribble, handwriting-like, and annotation fixture input.
- Test mouse, trackpad, touchscreen, and stylus input separately.
- Keep a local fixture corpus of corrected mistakes. Do not send raw strokes to agents or servers unless the user explicitly requests debugging help.

### Scene units and camera zoom

All `px` values in this document are scene/template units, not CSS pixels, device pixels, or viewport pixels. Camera zoom may affect pointer acquisition affordances such as input sampling density and hit-target sizing, but it must never affect emitted semantic bounds, size quanta, semantic thresholds, or handoff geometry. Once a stroke has been converted to world coordinates, the same world-space stroke must produce the same primitive, endpoints, confidence, quantized bounds, and control-composition result at every zoom.

Position and size snapping run in template/world coordinates, never in stroke-local or viewport-local coordinates. `recognizeStrokeAtZoom` is only a compatibility shim for older call sites; it ignores zoom. New code should call `recognizeStroke` directly.

### Snapping behavior

- Shapes become axis-aligned.
- Rectangles get straight edges and consistent corners.
- Ellipses become true ellipses.
- Lines become straight.
- Arrows become straight edges with one arrowhead.
- Position and size snap to the template grid when within `12px`.
- Edges snap to nearby objects or existing edges when within `12px`.
- Stroke endpoints snap to object boundaries, endpoints, centers, corners, and edge midpoints when within `12px`.
- Arrow endpoints snap to cardinal object anchors or to the nearest point on an existing edge when within `12px`.
- While drawing a line-like stroke, show cardinal snap points and connector dots at the predicted attachment points.
- A straight stroke that connects separate screen frames, separate canvas objects, or objects in different screens becomes a directional arrow in the direction it was drawn. A line between elements inside the same screen remains a line. Connected endpoints on recognized shapes snap to cardinal edge-midpoint anchors; endpoints deep inside an object use the direction toward the other endpoint when the drawn position is ambiguous. Endpoints connected to existing edges snap to the nearest point on the target edge and keep that normalized position as the target edge geometry changes.
- Endpoint targeting uses the nearest visible boundary when boundaries are close; inside overlapping content it chooses the innermost containing element, with the containing screen as fallback.
- Snap must not move an object far from the user’s drawn intent.
- Agent refinement may make larger layout changes, but only as a reviewable proposal.

### Standard size snapping

wireframe uses a `24px` scene/template-unit size quantum for regular shapes.

- Square-like input has a width/height ratio between `0.75` and `1.33`.
- Square-like input becomes an exact square.
- The square side is the average drawn side rounded to the nearest `24px` increment.
- Circle-like input becomes an exact circle using the same rule for diameter.
- Minimum square side or circle diameter is `24px`.
- Rectangular containers round width and height to the nearest `8px`; they do not use fixed sizes because layouts need flexible containers.
- If a new shape is within `12px` of a similar existing shape’s size, it snaps to that existing size.
- Manual resizing snaps to `8px` increments.
- Holding `Option/Alt` while resizing bypasses size quantization as an escape hatch.

Example: a rough `103 × 97` square-ish sketch becomes an exact `96 × 96` square. A rough `138 × 142` sketch becomes `144 × 144`.

This gives agents consistent dimensions without making the user think about exact pixels.

### Geometry and meaning are separate

Examples:

- Primitive `box` + role `button`
- Primitive `box` + role `service`
- Primitive `box` + role `doc.section`
- Primitive `ellipse` + role `avatar`
- Primitive `ellipse` + role `decision`
- Primitive `text` + role `doc.paragraph`
- Edge `arrow` + role `depends-on`

The agent uses primitive, role, label, position, size, containment, and edges to infer meaning.

### Recognition is not intent interpretation

Geometric recognition only determines what shape was drawn. It does not determine what the user means. The same arrow may represent flow, dependency, movement, context, or an instruction target. Semantic intent must remain uncertain until the user labels it, connects it unambiguously, or reviews an agent interpretation preview.

This boundary keeps local recognition cheap and prevents silent overinterpretation.
