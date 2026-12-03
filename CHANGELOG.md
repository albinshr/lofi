# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Arrow endpoints can attach to the nearest point on another edge, keep that normalized attachment as target geometry changes, and avoid cyclic edge endpoint references. Patch, `.wf`, clipboard, screen duplication, and replacement validation preserve edge targets while rejecting dependency cycles.
- The Shape tool now has a compact variant menu for direct square, rectangle, start/end, ellipse, decision, input/output, document, and database construction; clicks use fixed scene-unit defaults and mostly straight drags use the drag bounds.
- Added an explicit Line tool (`L`) for nondirectional straight edges.
- Screen insertion is now a compact split button: the main action repeats the remembered screen type, and its menu chooses mobile, tablet, or desktop.
- Selection correction, scene import, compact JSON, and `.wf` now support the diamond, parallelogram, document, and database primitives alongside box and ellipse.

### Changed

- Renamed the project, package, IDE extension, public MCP surface, generated artifacts, documentation, and operator skill from LoFi to wireframe. The canonical positioning line is “wireframe — an agent-native wireframe canvas for AI coding tools.”
- Canonical integration names now use `wireframe`: `wireframe.openCanvas`, `window.wireframeHost`, `wireframe-agent-packet/v1`, `wireframe-implementation-handoff/v1`, `wireframe://` MCP resources, `WIREFRAME_*` environment variables, and user-private configuration under `~/.config/wireframe/`.
- Internal CSS custom properties now use the canonical `--wf-*` prefix; they are implementation hooks rather than a stable host-integration API.
- Legacy LoFi extension commands, host aliases, clipboard payload types, storage keys, environment variables, and stable-token/generated-MCP config locations remain compatibility inputs; new integrations and configuration should use wireframe names.

### Fixed

- Dragging an object that is already part of a multi-selection now preserves and moves the whole selection as documented.
- Toolbar buttons show their shortcut badges directly instead of hiding them in the keyboard shortcut guide.
- Dark mode now adapts artifact paper, ink, grid, placeholder, and accent tokens, keeping open-canvas drawing and editing legible while preserving separate chrome elevation.
- Same-profile, same-origin browser tabs now live-sync pages and version history through `localStorage`; separate browsers, incognito windows, and different origins remain isolated local boards.

## [0.1.1] - 2026-12-02

### Added

- Cardinal perimeter snap points for connected shape endpoints. Box and ellipse connections now attach at top, right, bottom, or left edge midpoints, with visible snap guides, snapped draft endpoints, and direct midpoint connector drags while connecting or editing arrows.
- Browser regression coverage for chrome overlap, first-run static copy, narrow-viewport controls, zoom-compensated close controls, connector targeting, midpoint connector drags, typography, and cardinal connector snapping.

### Fixed

- Chrome visual hierarchy now uses a system UI font, concentric squircle radii, tonal elevation, calmer approval actions, and a clearer first-run primary action while canvas artifact text keeps the hand-print style.
- Agent status no longer overlaps preview actions or version controls; bottom canvas chrome is positioned from measured control height.
- Text-tool pointer activation no longer fires through overlay chrome or non-primary mouse buttons.
- Screen close controls, edge hit targets, connector endpoint targeting, and resize handles remain usable at zoomed-out and small-object sizes.
- Toolbar, compare controls, and version controls remain inside narrow viewports without overlap; selection editing controls stack above version controls.
- Static GitHub Pages empty-state copy no longer implies live agent control and now explains `.wf` import/export.

## [0.1.0] - 2026-12-02

### Added

- MVP canvas with a minimal toolset: Select, Shape, Arrow, Erase, and Text, with conservative sketch recognition that treats ambiguous strokes as annotations.
- Semantic scene graph as the source of truth, with nodes, edges, semantic roles, exact scene-space geometry, stable sizing across camera zoom, and HTML/CSS/SVG rendering.
- Versioned artifacts with backward/forward navigation, compare mode, visible dirty working-copy state, recovery after deletion, and explicit canvas approval.
- Agent correction membrane: agents can stage patches, but every mutation shows recognized input, inferred action, affected targets, uncertainty, rationale, and post-patch ghost geometry before the user applies it in the canvas.
- Canvas-only approval and preview application. MCP and the remote bridge intentionally expose no `approve` or `applyPreview` capability, and implementation handoff is read-only.
- Implementation handoff packets that fail closed for unapproved visual or coordination changes and embed the approved scene as compact `.wf` text.
- Structured intent notes: object/edge-targeted `C` composer, explicit target IDs, queue/send batching, status/provenance/resolution lifecycle, compact serialization, `.wf` persistence, authoritative diff synchronization, and handoff blocking for unresolved notes.
- Canonical correction proofs for an internal support console and intent-note batch correction, including browser regression coverage.
- MCP server and agent-space loopback server with compact scene summaries, viewport projections, scene diffs, `.wf` reads, imports, replacement staging, patch staging, intent-note reads, version navigation, compare/revert review operations, and implementation handoff.
- Token-scoped loopback Server-Sent Events stream for `intentNotesQueued` wake signals, with MCP polling and manual host prompts documented as fallbacks.
- VS Code-compatible extension packaging that opens the canvas in an editor panel and discovers the current loopback bridge session.
- Keyboard object access: previous/next semantic object navigation including offscreen objects, visible focus halo, accessible names, Enter/Space selection, Shift+Enter multi-selection, 1px/8px nudging, tool arming, live announcements, focus restoration, and trusted Playwright coverage.
- Website, scene, image-reconstruction, and `.wf` import paths that create editable semantic artifacts rather than screenshots. Website HTML must be fetched by the host agent outside the canvas.
- Line-oriented `.wf` interchange for token-efficient scene exchange, exact IDs, note records, provenance, and whole-scene edit round-trips.
- Operator skill at `skills/lofi/SKILL.md` for coding agents using the canvas and MCP surface.
- Token benchmark comparing `.wf` with equivalent compact JSON in `evaluation/token-benchmark.md`.
- Design documentation covering positioning, product, interaction model, scene graph, agent loop, token efficiency, visual system, host integration, and MVP scope.

### Security

- Agent space binds to loopback, validates Host and browser Origin headers, separates the stable MCP token from the per-process canvas key, and stores local credentials in user-private files.
- Canvas WebSocket access uses a fixed nonsecret `/canvas` path plus mutual HMAC-SHA256 challenge/response proof. Invoke traffic is refused before authentication, unauthenticated sockets expire and are capped, and one authenticated canvas is active per agent-space process.
- Keyed canvas bootstrap injection is exact-match only; unkeyed and wrong-key pages receive no bridge configuration or credentials.
- The stdio MCP adapter rejects tokenized argv URLs and trusts only user-private generated configuration or explicit environment configuration.
- Website HTML fetching is outside the canvas trust boundary; the canvas does not make network requests for remote sites.
- Standalone builds include restrictive CSP metadata for the portable single-file canvas.

### Verification

- 255 unit/integration tests across 36 files.
- 22 browser regression files, including trusted keyboard accessibility, correction membrane, note safety, malformed-patch validation, website import, and canonical proof coverage.
- TypeScript strict check, production build, standalone `dist/lofi.html` build, and token benchmark are part of the repeatable verification flow.
