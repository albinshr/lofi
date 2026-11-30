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
- Treat MCP writes as staged proposals; apply them only after user confirmation in the wireframe surface.
- Without MCP, use the smallest portable send packet the host can transport.
- Use the best available host mechanism for sending context to the active agent.
