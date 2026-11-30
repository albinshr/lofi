# Research learnings

External research that informs Wireframe, translated into product decisions. These are inspirations and evidence inputs, not designs to copy.

[Design index](README.md) · [Previous: Product and templates](product.md) · [Next: Sketch recognition and snapping](sketch-recognition.md)

## Code Shaping paper

Source: [Code Shaping: Iterative Code Editing with Free-form AI-Interpreted Sketching](https://arxiv.org/html/2502.03719v2), Yen, Zhao, and Vogel, 2025.

The paper studies programmers iteratively editing code with free-form sketch annotations interpreted by an AI model. Its central finding is relevant here: sketching is powerful because it is flexible and spatial, but ambiguity makes model transparency and repair workflows essential.

### Evidence worth carrying forward

1. **Ambiguity is unavoidable.** The same arrow can mean context, target, dependency, movement, or replacement depending on surrounding material.
2. **Black-box interpretation causes frustration.** Participants struggled when they could not tell what the model recognized, what action it planned, or which code would be affected.
3. **Useful interpretation feedback has four parts:** recognized items, recognized text, inferred action, and affected target/context.
4. **Control brushes were not effective.** Participants preferred ordinary sketches, arrows, textual instructions, pseudocode, and explicit references over special-purpose brush modes.
5. **Context switching breaks flow.** Moving between separate canvas and editor layers created errors and friction. Interpretation and correction should happen close to the drawing surface.
6. **Explicit commit boundaries matter.** Participants preferred finishing a batch of sketches, reviewing interpretation, then committing changes instead of continuous hidden mutation.
7. **Feedforward increases confidence.** Showing planned actions and affected areas before committing made participants more willing to proceed.
8. **Users repair intent by changing the sketch.** Common repair strategies were redrawing, adding precise text, adding references, removing unnecessary marks, or narrowing target scope.
9. **Sketches act as commands, parameters, and targets.** They are not only visual objects; they can communicate operations, supplemental details, and edit scope.
10. **There is a cost of structure.** People prefer minimal-effort annotations when those are effective. Do not force detailed semantic labeling upfront.
11. **Users may compromise their natural expression to fit recognizer behavior.** Correction feedback should reduce this adaptation pressure.
12. **AI must preserve local conventions.** The paper observed unwanted style drift such as changing naming conventions. Agents must preserve project style and user-written labels.
13. **Gesture overloading causes accidents.** Common marks such as X can collide with command gestures. Avoid assigning destructive or commit behavior to common drawing marks.

### Adopted product decisions

| Research learning | Wireframe decision |
|---|---|
| Ambiguity is unavoidable | Conservative recognition; ambiguous strokes stay annotations |
| Interpretation must be transparent | Agent preview must show recognized objects, inferred action, and affected objects before mutation |
| Control brushes were ineffective | No command brushes or special intent tools in MVP |
| Context switching hurts flow | Review and correction stay inside the same canvas surface |
| Explicit commit boundaries matter | Refine and Send remain explicit user actions |
| Feedforward increases confidence | Local recognition feedback is immediate; agent mutation requires preview/confirmation |
| Repair by redraw/reference | Correction prioritizes editing objects, labels, and edge targets over mode switching |
| Commands/parameters/targets | Scene graph includes optional sketch intent metadata |
| Cost of structure | Semantic roles are inferred first; manual correction is lightweight |
| Preserve conventions | Agent refinement contract requires preserving naming, formatting, and user labels |
| Gesture overloading accidents | No commit/destructive behavior assigned to X, checkmarks, or ordinary letters |
| Token efficiency | Agent feedforward uses diffs and projections, not repeated full-scene descriptions |

### Explicitly not copied

Wireframe does not copy the paper’s implementation, prompts, gestures, brush set, prototype interface, or study design. In particular:

- No command brushes.
- No checkmark/cross accept-reject gestures.
- No direct copy of the paper’s cascading architecture.
- No assumption that sketches overlay literal code text in the MVP.

### Open design tension

The paper shows value in always-on AI interpretation. Wireframe also requires strict token efficiency. The resolution is staged interpretation:

1. Local geometric recognition is immediate and cheap.
2. Agent interpretation is explicit or revision-scoped, not continuous full-scene prompting.
3. Any agent mutation shows a compact preview before application.
4. Richer ambient feedforward can be added later only if it remains incremental and token-efficient.
