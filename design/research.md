# Research learnings

External research that informs wireframe, translated into product decisions. These are inspirations and evidence inputs, not designs to copy.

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

| Research learning | wireframe decision |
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

wireframe does not copy the paper’s implementation, prompts, gestures, brush set, prototype interface, or study design. In particular:

- No command brushes.
- No checkmark/cross accept-reject gestures.
- No direct copy of the paper’s cascading architecture.
- No assumption that sketches overlay literal code text in the MVP.

### Open design tension

The paper shows value in always-on AI interpretation. wireframe also requires strict token efficiency. The resolution is staged interpretation:

1. Local geometric recognition is immediate and cheap.
2. Agent interpretation is explicit or revision-scoped, not continuous full-scene prompting.
3. Any agent mutation shows a compact preview before application.
4. Richer ambient feedforward can be added later only if it remains incremental and token-efficient.

## Diagram Design repository

Source: [cathrynlavery/diagram-design](https://github.com/cathrynlavery/diagram-design), examined 2026-12-02. Observed adoption signal: about 77k GitHub stars and 5.4k forks within months of publication. Stars prove distribution attention, not retention or correctness.

Diagram Design is an agent skill that produces branded editorial diagrams as self-contained HTML/SVG. It is useful research because it shows how an agent-native visual artifact becomes broadly adoptable: strong constraints, host-native packaging, imports, examples, and automated verification.

### Evidence worth carrying forward

1. **Distribution follows host workflows.** The project meets users inside Claude Code, Codex, Copilot, Cursor-like hosts, MCP, CI, and plugin marketplaces instead of asking them to adopt a separate destination first.
2. **The first screen sells the outcome.** Its README leads with the finished artifact, a one-command install, direct example prompts, and a gallery before architecture.
3. **Constraints create recognizable quality.** A small design system, semantic color roles, a 4px grid, connector rules, complexity budgets, and explicit anti-patterns make output consistent across many artifact types.
4. **Verification is part of the product.** Geometry checks, accessibility checks, contrast checks, skin linting, render checks, type-specific semantic verifiers, adversarial fixtures, and CI annotations turn taste and correctness into repeatable gates.
5. **Machine checks do not replace looking.** The workflow pairs deterministic validation with a rendered visual review, then requires named defects or explicit reasons none apply.
6. **Import is an adoption multiplier.** Users can bring existing Mermaid, draw.io, Excalidraw, and PlantUML artifacts instead of starting from a blank canvas.
7. **Output dials make one input fit many contexts.** Format, size, detail, and audience are explicit bounded choices rather than open-ended prompt folklore.
8. **A fidelity ledger builds trust.** Import reports what was kept, collapsed, merged, or dropped. Users can audit transformation instead of guessing.
9. **Honest limitations increase credibility.** The documentation states where the tool is worse than alternatives instead of claiming universal superiority.
10. **Router documentation controls token cost.** The main skill routes to small references instead of loading every type specification at once.
11. **Profiles support repeated real work.** Saved project/client configuration prevents users from redoing setup while preserving local control.
12. **Diagnostics and reporting reduce friction.** Doctor commands, issue drafting, privacy documentation, and security boundaries treat operations as part of the product.
13. **Breadth follows a stable kernel.** Many diagram types share one design system, validation model, output contract, and packaging surface.

### Translation into wireframe

| Diagram Design lesson | wireframe response |
|---|---|
| Meet users inside agent hosts | Keep MCP, IDE panel, portable HTML, and host-agent ownership of conversation; add doctor-style diagnostics when the packaging surface stabilizes |
| Lead with outcome and examples | Show the full prompt → correction → preview → approval → implementation handoff loop, not only the canvas |
| Constraints create quality | Preserve grayscale plus one accent, minimal tools, exact geometry, semantic roles, and conservative recognition |
| Verification creates trust | Build correction regression tests and adversarial cases for target selection, stale writes, no-effect patches, intent-note provenance, edge connectivity, and implementation fidelity before expanding artifact types |
| Fidelity ledger | Extend import and refine previews with a compact ledger of recognized, inferred, changed, uncertain, omitted, and preserved user intent |
| Bounded output dials | Keep only workflow-relevant dials: artifact kind, template/device, density, and implementation target; do not expose open-ended design-system configuration in the MVP |
| Semantic pattern routing | Infer recurring interface/system patterns such as CRUD, review queue, dashboard, approval flow, onboarding flow, and AI feedback loop without adding specialized drawing tools |
| Profiles enable repeated work | Store project profiles for framework, component conventions, naming preferences, tokens, and host capabilities; profiles must not turn the low-fi artifact into brand design by default |
| Gallery drives understanding | Maintain canonical examples for internal tools and AI R&D loops, each showing input, correction, approved contract, and handoff |
| Honest boundaries | Position `.wf` as a diffable editable source of truth; do not compete with publishing-polish diagram tools |
| CI is product surface | Later validate approved `.wf` contracts in CI and detect implementation drift against them |

### Explicitly not copied

- Do not copy its editorial visual identity, diagram catalog, layout algorithms, examples, commands, prompts, verifier implementation, or documentation structure verbatim.
- Do not expand into a general diagram-type library before the correction loop wins.
- Do not make polished publishing output the goal; wireframe's artifact is an approved semantic interface or system contract.
- Do not copy the static-output model. Diagram Design itself acknowledges that generated HTML is not an editable canvas or diff-friendly source format. wireframe's `.wf`, live canvas, version history, and correction provenance are the differentiating answer to that gap.
- Do not make brand onboarding the first-run gate. wireframe's first-run gate should be successful correction, with project tokens and conventions optional.

### Strategic conclusion

Diagram Design validates demand for agent-native visual artifacts when output quality, packaging, examples, and verification are treated as one product. It does not weaken wireframe's position. Its center of gravity is final presentation; wireframe's center of gravity is live correction, transparent interpretation, approval, and implementation fidelity. The durable lesson is operational: encode the correctness standard in tests and user-visible ledgers, then distribute the loop everywhere agents already work.
