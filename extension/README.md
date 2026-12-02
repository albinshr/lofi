# LoFi Canvas

Opens LoFi, a simple design workspace for technical non-designers, in an editor panel beside your agent chat.

## Usage

Run **LoFi: Open Canvas** from the command palette. The canvas opens in a
panel beside the current editor and keeps its state while hidden. Scenes persist
in the panel origin's local storage. The legacy `wireframe.openCanvas` command
remains registered as an alias for existing keybindings and host integrations.

## Agent (MCP) connectivity

The panel is static-only: it loads the standalone `lofi.html` bundle in a
webview and has no MCP connection to your host agent. Drawing, editing, and
version history work fully offline, but agent-driven generation, import, and
previewed mutations are not available inside the panel.

For MCP control, use the browser canvas served by `npm run agent-space` in the
LoFi repo, which exposes the scene to MCP-capable hosts through
`scripts/lofi-mcp-core.mjs`.

## Building

The extension bundles `dist/lofi.html` from the LoFi repo.
Run `npm run extension` in the repo root to rebuild the standalone bundle and
package a fresh `.vsix`.
