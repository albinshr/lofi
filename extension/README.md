# LoFi Canvas

Opens LoFi, a simple design workspace for technical non-designers, in an editor panel beside your agent chat.

## Usage

Run **LoFi: Open Canvas** from the command palette. The canvas opens in a
panel beside the current editor and keeps its state while hidden. Scenes persist
in the panel origin's local storage. The legacy `wireframe.openCanvas` command
remains registered as an alias for existing keybindings and host integrations.

## Building

The extension bundles `dist/lofi.html` from the LoFi repo.
Run `npm run extension` in the repo root to rebuild the standalone bundle and
package a fresh `.vsix`.
