# Wireframe Canvas

Opens the Wireframe semantic sketchpad in an editor panel beside your agent chat.

## Usage

Run **Wireframe: Open Canvas** from the command palette. The canvas opens in a
panel beside the current editor and keeps its state while hidden. Scenes persist
in the panel origin's local storage.

## Building

The extension bundles `dist/wireframe-standalone.html` from the Wireframe repo.
Run `npm run extension` in the repo root to rebuild the standalone bundle and
package a fresh `.vsix`.
