import { createRequire } from 'node:module';
import { chmodSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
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
    format: 'wireframe-canvas-bridge-session/v2',
    pid: 1234,
    port: 4174,
    createdAt: new Date().toISOString(),
    canvasUrl: 'http://127.0.0.1:4174/?k=canvas-key_12345',
    canvasWsUrl: 'ws://127.0.0.1:4174/canvas',
    canvasAccessKey: 'canvas-key_12345',
    ...overrides
  };
}

it('validates the exact bridge session format and loopback URLs', () => {
  const extension = loadExtension();
  const session = validSession();
  expect(extension.validateBridgeSession(session)).toEqual(session);
  expect(extension.validateBridgeSession(validSession({
    canvasUrl: 'http://localhost:4174/wireframe.html?k=canvas-key_12345',
    canvasWsUrl: 'ws://localhost:4174/canvas'
  }))).toBeTruthy();

  const invalid = [
    validSession({ format: 'wireframe-canvas-bridge-session/v1' }),
    validSession({ port: 0 }),
    validSession({ port: 65536 }),
    validSession({ pid: '1234' }),
    validSession({ createdAt: 'not a date' }),
    validSession({ canvasUrl: 'http://evil.example:4174/?k=canvas-key_12345' }),
    validSession({ canvasWsUrl: 'ws://evil.example:4174/canvas/bootstrap-token_123' }),
    validSession({ canvasWsUrl: 'ws://127.0.0.1:4175/canvas/bootstrap-token_123' }),
    validSession({ canvasWsUrl: 'ws://127.0.0.1:4174/other' }),
    validSession({ canvasWsUrl: 'ws://127.0.0.1:4174/canvas/bootstrap-token_123' }),
    validSession({ canvasAccessKey: 'other-key_123456' }),
    validSession({ canvasUrl: 'http://127.0.0.1:4174/?k=canvas-key_12345&extra=1' }),
    validSession({ canvasUrl: 'http://127.0.0.1:4174/?extra=1&k=canvas-key_12345' }),
    validSession({ canvasUrl: 'http://127.0.0.1:4174/?k=canvas-key_12345#fragment' }),
    validSession({ canvasUrl: 'http://127.0.0.1:4174/?k=' }),
    validSession({ token: 'stable-mcp-token' })
  ];
  for (const session of invalid) expect(extension.validateBridgeSession(session)).toBeNull();
});

it('injects only the canvas websocket config before the module script', () => {
  const extension = loadExtension();
  const session = validSession();
  const html = '<html><head></head><body><script type="module">start()</script></body></html>';
  const injected = extension.injectBridgeConfig(html, session.canvasWsUrl, session.canvasAccessKey);
  const config = `<script>window.wireframeAgentBridgeConfig={"url":"${session.canvasWsUrl}","key":"${session.canvasAccessKey}"};</script>`;
  expect(injected).toContain(config);
  expect(injected.indexOf(config)).toBeLessThan(injected.indexOf('<script type="module">'));
  expect(injected).not.toContain('stable-mcp-token');
});

it('reads valid session files and treats missing or malformed files as local-only', () => {
  const extension = loadExtension();
  const dir = mkdtempSync(join(tmpdir(), 'wireframe-extension-session-'));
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
  const dir = mkdtempSync(join(tmpdir(), 'wireframe-extension-session-mode-'));
  const sessionPath = join(dir, 'canvas-bridge.json');
  try {
    writeFileSync(sessionPath, JSON.stringify(validSession()), { mode: 0o644 });
    expect(extension.readBridgeSession(sessionPath)).toBeNull();
    writeFileSync(sessionPath, JSON.stringify(validSession()), { mode: 0o600 });
    chmodSync(sessionPath, 0o600);
    chmodSync(dir, 0o777);
    expect(extension.readBridgeSession(sessionPath)).toBeNull();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('rejects symlinked session files on POSIX systems', () => {
  if (process.platform === 'win32') return;
  const extension = loadExtension();
  const dir = mkdtempSync(join(tmpdir(), 'wireframe-extension-session-link-'));
  const sessionPath = join(dir, 'canvas-bridge.json');
  const targetPath = join(dir, 'target.json');
  try {
    writeFileSync(targetPath, JSON.stringify(validSession()), { mode: 0o600 });
    symlinkSync(targetPath, sessionPath);
    expect(extension.readBridgeSession(sessionPath)).toBeNull();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('re-reads and re-injects validated discovery on every open while preserving static fallback behavior', () => {
  expect(source).toContain('const session = readBridgeSession();');
  expect(source).toContain('panel.webview.html = loadCanvasHtml();');
  expect(source).toContain('if (panel) {');
  expect(source).not.toContain('agent-space.json');
  expect(source).not.toContain('mcp-config.generated.json');
});
