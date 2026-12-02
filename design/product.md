# Product and templates

Product frame, design principles, user experience, artifact types, and starter templates.

[Design index](README.md) · [Previous: Positioning and moat](positioning.md) · [Next: Research learnings](research.md)

---

## Product frame

wireframe is an **agent-native wireframe canvas for AI coding tools**. Its first wedge is the **pre-implementation correction canvas for coding-agent-built internal tools**. It turns rough drawing, direct visual edits, and pointed instructions into an approved semantic interface contract that coding agents can implement with less prompt ambiguity and less rework.

For the user, wireframe should feel like a simple design workspace for technical non-designers. They correct structure and intent by moving objects, drawing boxes and arrows, editing labels, and reviewing previews. They should not need design-tool vocabulary or visual craft.

The detailed market position, first niche, moat strategy, validation metrics, and expansion path live in [Positioning and moat](positioning.md). This file owns artifact types, templates, and product behavior.

wireframe still supports UI wireframes, AI R&D system diagrams, architecture diagrams, logic flows, design docs, and rough implementation ideas in one semantic scene graph. That breadth is the technical foundation. The market-facing proof loop is narrower: help developers correct what a coding agent is about to build before implementation.

The canvas is code-native: agents can inspect the same HTML/CSS/SVG structure and tokens that render the artifact.

### Primary loop

```text
user prompts agent with the wireframe skill
  -> agent generates or reconstructs a simple editable interface structure
  -> user views it, moves or edits objects, draws missing intent, and adds pointed instructions
  -> agent interprets the correction and previews recognized input, action, targets, and uncertainty
  -> user applies or cancels the preview
  -> applied updates become immutable versions
  -> repeat until the user approves the semantic contract
  -> agent builds the application from the approved scene
```

### Audience

Primary beachhead:

- Technical founders, indie hackers, forward-deployed engineers, and small teams with little design experience building custom internal tools with coding agents.
- Developers correcting agent-proposed UI before implementation.
- People working inside VS Code, Cursor, Claude Code, Codex, Devin, or similar tools.

Secondary and expansion audiences:

- Developers drawing architecture, data flow, or logic before implementation.
- AI researchers and small teams designing training, evaluation, experiment, and agentic research systems without large-lab infrastructure.
- Agents interpreting visual intent and editing structured diagrams.

## Non-negotiables

1. **Non-designer first.** Users express intent with boxes, arrows, labels, versions, and feedback. Visual design expertise is never required.
2. **Minimal tools.** Shape and Arrow cover drawing; do not expose one tool per shape or diagram type.
3. **Minimal styling.** Black, white, gray, and one functional accent color.
4. **Sketch-first input.** The user draws approximately; the system normalizes geometry.
5. **One primary object per stroke.** A stroke creates at most one primary object. Narrow deterministic composition is allowed for wireframe controls: an X inside a rectangle, a caret inside an input, a knob inside a pill, and exactly three aligned divider lines forming a menu icon.
6. **Software and AI-system scope.** UI wireframes, AI R&D system diagrams, architecture, flows, notes, and design docs share one model.
7. **Semantics first.** Every object has structure an agent can inspect without image recognition.
8. **Correction before implementation is core.** The user can always correct the current drawing, review the agent's interpretation, and approve the resulting contract before implementation.
9. **Shared scene graph.** People edit visually; agents edit structurally; both edit the same artifact.
10. **Token efficiency is architecture.** Use web-standard structure, compact diffs, token references, and direct MCP sync instead of repeated full-state descriptions.
11. **User intent wins.** Agents may clean up and infer, but must not silently rewrite meaning.
12. **Pointed instructions are structured intent, not chat.** Object-anchored notes carry targets, status, provenance, and resolution; the host conversation remains the place for open-ended dialogue.

## Core user experience

### Basic flow

1. User prompts the agent with the wireframe skill and describes the project, sends a website URL, or provides a reference image to use as a starting point.
2. Agent creates or opens a wireframe artifact and generates a simple first version. Website and image starts are semantic, editable low-fidelity structure rather than screenshots or pixel-perfect copies.
3. User views the wireframe, moves or edits objects, changes text, draws extra intent, and adds object-anchored instructions where pointing is clearer than prose.
4. User sends corrections through the host agent flow rather than an embedded canvas chat.
5. Agent updates the artifact through the preview boundary and commits the applied result as a new version.
6. User navigates backward and forward through versions or compares versions while deciding.
7. User repeats corrections until satisfied, then explicitly approves the semantic interface contract.
8. Agent uses the approved semantic scene as implementation context and starts building the application.

### Main rule

The user should never need to understand the object model or `.wf`. Those representations exist so agents, exports, diffs, and version control can understand the user. The canvas remains the primary interface.

## Artifact types and templates

One artifact can represent a UI wireframe, architecture sketch, logic flow, design doc, AI R&D system diagram, or mixed design artifact. The template provides starting structure only; it does not limit what can be drawn.

### AI R&D system diagrams

AI R&D diagrams help small teams design frontier-model experiments and autonomous research systems before building infrastructure. They use the same open design canvas, boxes, text, and edges as other artifacts. They must feel closer to rearranging simple logic pieces than to using a formal diagramming notation.

A first version should favor a small number of understandable blocks:

- Research objective or hypothesis
- Dataset or data pipeline
- Experiment or training run
- Model or checkpoint
- Evaluation or metric
- Agent, controller, or researcher feedback
- Compute, storage, or external infrastructure
- Output, deployment, or next experiment

Edges describe data flow, control flow, dependency, selection, evaluation, triggering, or feedback. Feedback loops are first-class because AI R&D systems often use evaluation results to choose the next experiment.

Agent-generated diagrams should be based on what the user wants to build, not on a fixed template. The agent should infer the minimum useful structure from the prompt, ask only blocking questions, and leave uncertain roles unknown. Users repair the design by moving blocks, editing labels, connecting edges, or giving feedback in conversation.

Generation guidance:

- Use artifact kind `ai-rd-system` for research, experiment, training, evaluation, model-development, and agentic-workflow prompts unless the user is clearly designing an interface.
- Start with the smallest readable loop: objective, data, experiment or training run, model or checkpoint, evaluation, feedback, and output.
- Add hypothesis, metric, agent, researcher, compute, storage, or data-pipeline blocks only when the prompt implies them.
- Use semantic edge roles such as `ai.consumes`, `ai.trains`, `ai.evaluates`, `ai.triggers`, and `ai.feeds-back`; do not use visual formatting to encode meaning.
- Keep feedback loops explicit and editable. A typical training loop connects evaluation or metric results to feedback, then feedback to the next experiment or training run.

Canonical compact example: [`examples/ai-rd-feedback-loop.json`](../examples/ai-rd-feedback-loop.json).

The MVP uses these diagrams as design artifacts. It does not execute visual logic, provision infrastructure, or orchestrate experiments.

Template reference images are stored locally:

- `../references/template-reference-a.png`
- `../references/template-reference-b.png`

The references inform the low-fidelity visual language. Canonical geometry below wins over reference image dimensions.

### Mobile UI template

Canonical size: `390 × 844`.

```text
+--------------------------------------+
| status / device top area             |
+--------------------------------------+
| header / navigation                  |
+--------------------------------------+
|                                      |
| scrollable content stack             |
|                                      |
+--------------------------------------+
| bottom navigation or action area     |
+--------------------------------------+
```

Mobile layout tokens:

| Token | Value |
|---|---:|
| `template.mobile.width` | `390px` |
| `template.mobile.height` | `844px` |
| `template.mobile.margin` | `16px` |
| `template.mobile.columns` | `4` |
| `template.mobile.gutter` | `12px` |
| `template.mobile.headerHeight` | `56px` |
| `template.mobile.bottomBarHeight` | `64px` |

Default semantic regions:

- `device.frame`
- `navigation.header`
- `content.scroll`
- `navigation.bottom` optional

### Tablet UI template

Canonical size: `834 × 1112`.

```text
+------------------------------------------------------+
| header / navigation                                  |
+------------------------------------------------------+
|                                                      |
| scrollable content stack                             |
|                                                      |
+------------------------------------------------------+
| bottom navigation or action area                     |
+------------------------------------------------------+
```

Tablet layout tokens:

| Token | Value |
|---|---:|
| `template.tablet.width` | `834px` |
| `template.tablet.height` | `1112px` |
| `template.tablet.margin` | `24px` |
| `template.tablet.columns` | `8` |
| `template.tablet.gutter` | `16px` |
| `template.tablet.headerHeight` | `64px` |
| `template.tablet.bottomBarHeight` | `72px` |

Default semantic regions:

- `navigation.header`
- `content.scroll`
- `navigation.bottom` optional

### Desktop UI template

Canonical size: `1440 × 900`.

```text
+------------------------------------------------------------------+
| browser chrome                                                   |
+------------------------------------------------------------------+
| site navigation                                                  |
+------------------------------------------------------------------+
| margin | 12-column content grid                         | margin |
|                                                                  |
+------------------------------------------------------------------+
| footer                                                           |
+------------------------------------------------------------------+
```

Desktop layout tokens:

| Token | Value |
|---|---:|
| `template.desktop.width` | `1440px` |
| `template.desktop.height` | `900px` |
| `template.desktop.browserChromeHeight` | `40px` |
| `template.desktop.navigationHeight` | `64px` |
| `template.desktop.margin` | `64px` |
| `template.desktop.columns` | `12` |
| `template.desktop.gutter` | `24px` |
| `template.desktop.footerHeight` | `80px` |

Default semantic regions:

- `browser.chrome`
- `navigation.header`
- `content.main`
- `content.sidebar` optional
- `footer`

### Design canvas template

Canonical size: `3200 × 2400`, large enough for multiple fixed mobile, tablet, or desktop screen frames in one user flow.

Use for architecture diagrams, logic flows, data models, implementation plans, design docs, and multi-screen user flows. It starts blank except for a light grid. Users can add fixed-size mobile, tablet, or desktop screen frames and connect them with edges.

```text
+------------------------------------------------------------------+
|                                                                  |
|                  open software-design canvas                     |
|                                                                  |
+------------------------------------------------------------------+
```

Design canvas tokens:

| Token | Value |
|---|---:|
| `template.design.width` | `3200px` |
| `template.design.height` | `2400px` |
| `template.design.grid` | `24px` |
| `template.design.margin` | `48px` |

### Template rules

- One outer artboard per artifact in the MVP.
- The design canvas may contain multiple fixed-size screen frame objects; these are flow containers inside one infinite board, not separate page documents.
- Template choice happens at creation time.
- Template regions are ordinary semantic objects after creation.
- The canvas outside the artboard is neutral gray.
- The artboard itself remains white.
- Template switching is not required in the MVP.
