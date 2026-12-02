# Host integration

Host capability tiers, adaptation rules, storage, keyboard routing, and agent transport.

[Design index](README.md) · [Previous: Visual system](visual-system.md) · [Next: MVP boundaries and acceptance criteria](mvp.md)

---

## Host adaptation

Wireframe renders inside a host-provided tab, panel, webview, or companion window. It does not clone one host’s proprietary chrome.

### Capability tiers

1. **Native tab or editor surface** when the host exposes tabs or editor panes.
2. **Embedded panel or webview** when tabs are unavailable.
3. **Companion desktop/browser window** for terminal-first tools without UI extension points.

### Host rules

- Use host theme variables where available.
- Keep the artboard white in every host.
- Respect host keyboard routing.
- Capture drawing shortcuts only while the wireframe surface is focused.
- Store the artifact scene graph in host-appropriate workspace storage.
- Prefer direct MCP sync when the host supports MCP.
- Treat MCP writes as staged proposals; apply them only after explicit user confirmation in the host conversation or wireframe surface.
- Without MCP, use the smallest portable send packet the host can transport.
- Use the best available host mechanism for sending context to the active agent.

### IDE webview extension

For VS Code-compatible hosts (Devin, Windsurf, Cursor), `extension/` builds a minimal extension that opens Wireframe in a webview panel beside the agent conversation. The extension injects the self-contained `dist/wireframe.html` build, so the canvas needs no dev server inside the IDE. `npm run extension` rebuilds the bundle and packages `extension/wireframe-canvas.vsix`; install it once with the IDE's `--install-extension` CLI and open it with the **Wireframe: Open Canvas** command. The panel reuses one instance, keeps state while hidden, and persists scenes in the webview origin's local storage. This is the tier-1 host surface; the companion browser bridge below remains the fallback for hosts without extension points.

### Companion browser bridge

When the host can evaluate JavaScript inside the Wireframe browser surface but does not have MCP scene sync, Wireframe exposes `window.wireframeHost` as `wireframe-host-api/v1`. The host agent conversation uses this bridge; Wireframe does not embed a parallel prompt or feedback panel.

Read methods:

- `summary()` returns artifact metadata, version state, whether the working copy still matches the approved version, active preview, compare state, live viewport bounds, and the latest bridge status without embedding full scenes.
- `viewport()` returns camera state, screen size, and the current world-space viewport rectangle.
- `scene()` returns the compact full scene when the agent needs exact offscreen geometry.
- `sceneWf()` returns the full scene in the line-oriented `.wf` format when the agent will read or edit the whole scene as text.
- `packet(intent, projection, options?)` returns the standard `wireframe-agent-packet/v1` payload. `summary` and `viewport` packets default to the live viewport unless `options.viewport` supplies another world-space rectangle.

Mutation and review methods return promises. Await them before reading dependent state:

- `generate(prompt)` creates the first artifact on an empty board. If content already exists, it stages a replacement preview instead of overwriting the working copy. A standalone URL prompt imports the website instead.
- `importScene(scene)` imports a tolerant compact scene for image or sketch reconstruction: nodes need only `x`, `y`, `width`, `height`; ids, primitives, edge endpoints, z-order, and style defaults are filled in. The agent is the vision layer; the canvas never interprets pixels.
- `importWf(text)` imports a `.wf` scene. On an empty board it commits as v1; with content present it stages a replacement preview instead of overwriting the working copy.
- `replaceWf(text)` stages edited `.wf` text as a whole-scene replacement patch. The artifact `rev` embedded in the text becomes `baseRev`, so stale edits are rejected before preview; object IDs survive instead of being rebased as newly imported content.
- `importWebsite(url, html?)` converts website HTML into a semantic desktop wireframe. Host agents should fetch the HTML outside the browser and pass it, because browser-side fetch usually fails on cross-origin reads. Without `html`, Wireframe attempts a direct browser fetch first.
- `refine(feedback)` builds a deterministic interpretation preview from conversation feedback.
- `stagePatch(patch, explanation)` stages an agent-authored scene patch with recognized input, inferred action, affected targets, uncertainty, and confidence. Missing-target, duplicate-ID, dangling-endpoint, and no-effect patches are rejected before preview instead of creating phantom versions.
- `applyPreview()` commits the active preview only after the user confirms in the host conversation or clicks Apply in the canvas.
- `cancelPreview()` discards the active preview without changing the revision.
- `previousVersion()`, `nextVersion()`, `compare()`, and `revert()` control version review.
- `approve()` marks the active version ready for implementation.
- `implementationHandoff()` returns the approved no-reprompt implementation brief as Markdown, including unresolved `doc.question` nodes. It fails while the working copy has unapproved node, edge, title, kind, template, or provenance changes; approve the current version again or restore the approved version first.

Bridge rules:

- Staging must never mutate the working scene. Only preview application mutates it.
- Wholesale replacement preserves noncolliding agent-authored node and edge IDs plus their parent and endpoint references; only colliding IDs are rebased. Applying replacement uses the replacement's provenance metadata rather than leaking stale source metadata, and fits the camera to the replacement content.
- `replaceArtifact` accepts the compact shape returned by `scene()` directly. Patch validation hydrates omitted object defaults before comparing or applying the replacement, and carries forward `rawStroke` on matching node IDs because compact reads omit that local provenance.
- Agents pass the current `baseRev` when staging patches. Stale patches are rejected before preview.
- Agents use `summary()` for orientation, `packet(intent, 'viewport')` for the visible work area, and `scene()` or a full packet only when exact offscreen geometry is necessary. Use `sceneWf()` plus `replaceWf()` when the next step is direct whole-scene text editing or `.wf` file handoff; do not use them for every incremental read.
- Website import produces editable semantic blocks from HTML structure. It does not execute page JavaScript, capture screenshots, bypass authentication or paywalls, copy brand styling, or promise pixel-perfect layout fidelity.
- Remote website fetching is host-mediated. Wireframe must not require a permissive proxy or broad network permission just to render an import.
- The host must treat `applyPreview()` as a user-confirmed operation. Untrusted or autonomous sessions must not stage and apply their own patches in one hidden step.
- The bridge is a companion-window transport, not a replacement for MCP. MCP remains the preferred transport when the host supports it.
