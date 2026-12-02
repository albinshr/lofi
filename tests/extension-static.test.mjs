import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { expect, it } from 'vitest';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const extensionPath = join(root, 'extension', 'extension.js');
const source = readFileSync(extensionPath, 'utf8');
const nodeRequire = createRequire(import.meta.url);

function loadExtension() {
  const sandbox = {
    URL,
    process,
    require(name) {
      if (name === 'vscode') return {};
      return nodeRequire(name);
    },
    module: { exports: {} },
    exports: {}
  };
  vm.runInNewContext(source, sandbox, { filename: extensionPath });
  return sandbox.module.exports;
}

function validSession(overrides = {}) {
  return {
    format: 'lofi-canvas-bridge-session/v1',
    pid: 1234,
    port: 4174,
    createdAt: new Date().toISOString(),
    canvasUrl: 'http://127.0.0.1:4174/?k=canvas-key_123',
    canvasWsUrl: 'ws://127.0.0.1:4174/canvas/bootstrap-token_123',
    ...overrides
  };
}

it('validates the exact bridge session format and loopback URLs', () => {
  const extension = loadExtension();
  const session = validSession();
  expect(extension.validateBridgeSession(session)).toEqual(session);
  expect(extension.validateBridgeSession(validSession({
    canvasUrl: 'http://localhost:4174/lofi.html?k=canvas-key_123',
    canvasWsUrl: 'ws://localhost:4174/canvas/bootstrap-token_123'
  }))).toBeTruthy();

  const invalid = [
    validSession({ format: 'lofi-canvas-bridge-session/v2' }),
    validSession({ port: 0 }),
    validSession({ port: 65536 }),
    validSession({ pid: '1234' }),
    validSession({ createdAt: 'not a date' }),
    validSession({ canvasUrl: 'http://evil.example:4174/?k=canvas-key_123' }),
    validSession({ canvasWsUrl: 'ws://evil.example:4174/canvas/bootstrap-token_123' }),
    validSession({ canvasWsUrl: 'ws://127.0.0.1:4175/canvas/bootstrap-token_123' }),
    validSession({ canvasWsUrl: 'ws://127.0.0.1:4174/other/bootstrap-token_123' }),
    validSession({ canvasUrl: 'http://127.0.0.1:4174/?k=canvas-key_123&extra=1' }),
    validSession({ canvasUrl: 'http://127.0.0.1:4174/?extra=1&k=canvas-key_123' }),
    validSession({ canvasUrl: 'http://127.0.0.1:4174/?k=canvas-key_123#fragment' }),
    validSession({ canvasUrl: 'http://127.0.0.1:4174/?k=' }),
    validSession({ token: 'stable-mcp-token' })
  ];
  for (const session of invalid) expect(extension.validateBridgeSession(session)).toBeNull();
});

it('injects only the canvas websocket config before the module script', () => {
  const extension = loadExtension();
  const session = validSession();
  const html = '<html><head></head><body><script type="module">start()</script></body></html>';
  const injected = extension.injectBridgeConfig(html, session.canvasWsUrl);
  const config = `<script>window.lofiAgentBridgeConfig={"url":"${session.canvasWsUrl}"};</script>`;
  expect(injected).toContain(config);
  expect(injected.indexOf(config)).toBeLessThan(injected.indexOf('<script type="module">'));
  expect(injected).not.toContain('stable-mcp-token');
});

it('reads valid session files and treats missing or malformed files as local-only', () => {
  const extension = loadExtension();
  const dir = mkdtempSync(join(tmpdir(), 'lofi-extension-session-'));
  const sessionPath = join(dir, 'canvas-bridge.json');
  try {
    expect(extension.readBridgeSession(sessionPath)).toBeNull();
    const session = validSession();
    writeFileSync(sessionPath, JSON.stringify(session), { mode: 0o600 });
    expect(extension.readBridgeSession(sessionPath)).toEqual(session);
    writeFileSync(sessionPath, '{bad json', { mode: 0o600 });
    expect(extension.readBridgeSession(sessionPath)).toBeNull();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('rejects session files that are not user-private on POSIX systems', () => {
  if (process.platform === 'win32') return;
  const extension = loadExtension();
  const dir = mkdtempSync(join(tmpdir(), 'lofi-extension-session-mode-'));
  const sessionPath = join(dir, 'canvas-bridge.json');
  try {
    writeFileSync(sessionPath, JSON.stringify(validSession()), { mode: 0o644 });
    expect(extension.readBridgeSession(sessionPath)).toBeNull();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('wires webview opening through validated discovery without changing static fallback behavior', () => {
  expect(source).toContain('const session = readBridgeSession();');
  expect(source).toContain('panel.webview.html = session ? injectBridgeConfig(html, session.canvasWsUrl) : html;');
  expect(source).not.toContain('agent-space.json');
  expect(source).not.toContain('mcp-config.generated.json');
});
