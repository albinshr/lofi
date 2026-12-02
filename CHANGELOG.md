# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-02

### Added

- MVP canvas with a minimal toolset: Select, Shape, Arrow, Erase, Text, with conservative sketch recognition that treats ambiguous strokes as annotations.
- Semantic scene graph as the single source of truth, with nodes, edges, semantic roles, exact world-space geometry, and HTML/CSS/SVG rendering.
- Versioned artifacts: every applied change commits a new version with backward and forward navigation, and agent mutations land through a preview-and-confirm boundary.
- Line-oriented `.wf` representation for compact, token-efficient scene exchange, including `sceneWf`/`replaceWf` whole-scene edit round-trips with revision diffs.
- MCP bridge (`scripts/lofi-mcp-core.mjs`, `scripts/lofi-mcp-stdio.mjs`) and agent space server (`npm run agent-space`) so host agents can import websites and scenes, stage previewed replacements, and read compact scene state.
- VS Code extension packaging (`extension/lofi-canvas.vsix`) that embeds the standalone canvas in an editor panel.
- Intent-note foundations: structured, object-anchored correction metadata with explicit targets, status, provenance, and resolution.
- Design documentation under `design/` covering positioning, product, interaction model, scene graph, agent loop, token efficiency, visual system, host integration, and MVP scope.
