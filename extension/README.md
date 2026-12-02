# wireframe Canvas

Opens the agent-native wireframe canvas for AI coding tools in an editor panel beside your agent chat.

## Usage

Run **wireframe: Open Canvas** from the command palette. The canvas opens in a
panel beside the current editor and keeps its state while hidden. Scenes persist
in the panel origin's local storage. The legacy `lofi.openCanvas` command
remains registered as an alias for existing keybindings and host integrations.

## Agent (MCP) connectivity

The panel loads the standalone `wireframe.html` bundle in a webview. Drawing,
editing, and version history work offline without any agent connection.

For live MCP control, start `npm run agent-space` in the wireframe repo before or
after opening the panel. When a valid user-private
`~/.config/wireframe/canvas-bridge.json` session exists, the extension injects only
its per-process canvas WebSocket URL and canvas access key into the webview.
The canvas and agent-space server then mutually authenticate before any invoke
traffic is accepted. The extension never reads or injects `agent-space.json`,
the generated MCP config, or the stable MCP token.

If no valid session exists, the same panel opens as a static local-only canvas.
Discovery is reread each time **wireframe: Open Canvas** runs; if the panel opened
before the agent space started, run the command again after starting the server.

## Building

The extension bundles `dist/wireframe.html` from the wireframe repo.
Run `npm run extension` in the repo root to rebuild the standalone bundle and
package a fresh `.vsix`.
