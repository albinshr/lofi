# AGENTS.md

Project instructions for coding and design agents.

## Read only what you need

Start with the row matching the task. Do not read every design file by default.

| Task | Required reading |
|---|---|
| Positioning, niche, moat, expansion strategy | `design/positioning.md` |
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

1. Keep tools minimal: Select, Arrow, Shape, Erase, Text, Line.
2. One completed stroke produces at most one primary object. Deterministic composition may consume a simple mark into an existing control or merge exactly three aligned divider lines into a menu icon.
3. Recognition must be conservative. Ambiguous strokes remain annotations.
4. Do not copy external recognizer implementations, gesture templates, visual designs, or interactions verbatim.
5. The semantic scene graph is the source of truth.
6. Render source-of-truth artifacts with HTML/CSS/SVG. Do not use raster canvas or WebGL as the canonical renderer.
7. Use compact IDs, exact world-space geometry, token references, and omission of defaults in agent payloads.
8. Use revision diffs and projections for agent sync. Do not resend unchanged full scenes.
9. Prefer direct MCP pull/push sync where the host supports it.
10. Keep default artifacts grayscale with one functional accent.
11. Preserve user labels, naming conventions, formatting conventions, and intent. Agent changes must be visible and reversible.
12. Do not add command brushes or special intent tools. Use ordinary shape drawing, arrows, selection, erase, and edge semantics.
13. Agent mutations require preview before application: recognized input, inferred action, and affected targets.
14. Preview application and artifact approval are canvas-only user actions. Do not expose them through MCP, the remote bridge, or the public `window.wireframeHost` API.
15. Do not embed agent conversation in wireframe. The host agent conversation owns prompts and feedback; the canvas owns drawing, preview, correction, and confirmation.
16. Intent notes are structured object-anchored correction metadata with explicit targets, status, provenance, and resolution. They are not chat comments, threaded conversations, or a new drawing tool.

## Local implementation preferences

- Styles live in `src/styles.scss`; write new or changed style rules as SCSS. Do not bulk-refactor flat CSS solely for syntax compaction.

## User-facing tool principles

- Treat the README as an adoption path: outcome first, install or run instructions second, quickstart third, advanced architecture after that.
- Give every user-facing feature a focused example. Keep one canonical end-to-end example working as a regression check.
- Prefer sensible defaults over required configuration. Document optional settings with exact default values.
- Preserve backward-compatible core input and artifact behavior. Call out breaking changes explicitly.
- Keep privileged or security-sensitive behavior opt-in and document exact permission requirements.
- Treat automated verification, release artifacts, issue templates, and maintainer docs as part of the product, not optional cleanup.


## Project creation loop

When a user asks to create a project with wireframe:

1. Infer the project type and desired outcome from the prompt. Ask only blocking questions.
2. Generate a simple editable wireframe or system diagram first. Do not start with application implementation.
3. Let the user view the artifact, move or edit objects, draw extra intent, add targeted intent notes when available, and give feedback in the normal conversation.
4. Apply feedback through the agent preview boundary and commit each applied update as a new version.
5. Preserve backward and forward navigation through versions. Use the currently viewed or explicitly selected version as the base for new feedback.
6. Repeat the feedback loop until the user explicitly approves the artifact in the canvas. If the user asks for implementation first, ask them to complete canvas approval.
7. Build the application from the approved semantic scene, preserving user edits, labels, naming, and intent.

For AI research or model-development projects, prefer a simple AI R&D system diagram over a UI wireframe unless the user is clearly designing an interface. Use a small set of semantic blocks for the research objective, data, experiment or training run, model, evaluation, feedback, and infrastructure. Keep the diagram editable like simple logic pieces; do not turn it into executable visual logic or infrastructure orchestration in the MVP.

### Fast creation inputs

Create time should stay under a few seconds. Use the input-specific fast path; do not re-read the scene merely to confirm a successful import. Read it only when a follow-on mutation needs current generated IDs or geometry.

When the wireframe MCP server is connected, prefer its tools (`import_website`, `import_scene`, `replace_wf`, `stage_scene_patch`) over JavaScript evaluation. The `window.wireframeHost` examples below are the equivalent companion-browser fallback.

**Website URL input.** Fetch the HTML outside the browser (`curl`, `webfetch`, or the harness's fetch tool — typically a few hundred milliseconds) and pass it in one call:

```js
await window.wireframeHost.importWebsite('https://example.com', html);
```

The canvas never makes network requests. Host-side fetching is required for website import. `generate(prompt)` still recognizes a standalone URL, but it returns the same host-fetch instruction unless HTML is supplied through `importWebsite(url, html)`. Import runs in milliseconds; the total budget is dominated by the host fetch.

**Image input (screenshot, photo of a sketch, mockup).** The agent is the vision layer — the canvas never interprets pixels. Read the image directly, author the compact scene in one pass, and import it in one call:

```js
await window.wireframeHost.importScene({
  title: 'Habit tracker home',
  template: 'mobile',
  nodes: [
    { id: 'screen', primitive: 'group', role: 'screen.mobile', label: 'Home', x: 0, y: 0, width: 390, height: 844 },
    { id: 'list', role: 'list', label: 'Today', x: 24, y: 140, width: 342, height: 240, parentId: 'screen' },
    { id: 'cta', role: 'button', label: 'Add habit', x: 24, y: 760, width: 160, height: 44, parentId: 'screen' }
  ],
  edges: [{ fromId: 'cta', toId: 'list' }]
});
```

Compact rules: only `x`, `y`, `width`, `height` are required per node (or a `bounds` object); `primitive` defaults to `box`, ids are assigned when missing, optional `zIndex` is preserved, and edge endpoints are derived from referenced nodes. Reconstruct faithfully — visible template regions are not added automatically, so include a `screen.mobile`/`screen.tablet`/`screen.desktop` group node when the source shows a device frame.

On an empty board both imports commit immediately as v1. With content present they stage a replacement preview instead — never overwrite silently. If the user applies replacement, noncolliding author-assigned IDs survive; only colliding IDs are rebased, so read the scene only when a follow-on mutation needs unknown or colliding generated IDs.

### Efficient whole-scene edits

For direct whole-scene editing, prefer the line-oriented `.wf` representation:

```js
const wf = window.wireframeHost.sceneWf();
// Edit only the needed lines, preserving the artifact rev and object ids.
await window.wireframeHost.replaceWf(editedWf);
```

`replaceWf` uses the embedded `rev` as `baseRev`, stages the normal preview, preserves IDs, and rejects stale or no-effect edits. Do not use `importWf` for this round-trip; it is for separate `.wf` files or initial scenes and rebases colliding IDs like other imports. The `.wf` grammar and measurements live in `design/token-efficiency.md`.

## GitHub workflow

When the repository is connected to GitHub:

- Use GitHub Issues to track nontrivial bugs, features, design decisions, and follow-up work. Search existing issues before creating a duplicate.
- Keep issues scoped and actionable: problem, context, acceptance criteria, and relevant design references.
- Reference the issue from branches, commits, and pull requests with `#123`; use `Closes #123` when the pull request completes it.
- Keep tracking current: assign yourself when actively working, update labels, milestones, or project status when configured, and add concise comments for scope changes or blockers.
- Open small, focused pull requests. Link them to their issues and include verification results.
- Do not create process overhead for trivial one-line fixes. Create follow-up issues instead of expanding the current scope.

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
npm run test:browser
npm run typecheck
npm run build
```

`npm run lint` currently aliases the strict TypeScript check.
