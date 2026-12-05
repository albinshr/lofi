import { spawn } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { WebSocket } from 'ws';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const adapterPath = join(root, 'scripts', 'wireframe-mcp-stdio.mjs');

function getAvailablePort() {
  return new Promise((resolve, reject) => {
    const probe = createHttpServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      if (!address || typeof address === 'string') {
        probe.close(() => reject(new Error('could not allocate a loopback test port')));
        return;
      }
      const availablePort = address.port;
      probe.close((error) => error ? reject(error) : resolve(availablePort));
    });
  });
}

function writeExecutable(path, text) {
  writeFileSync(path, text, { mode: 0o755 });
  chmodSync(path, 0o755);
}

function makeFakeBin(discovered = false) {
  const bin = mkdtempSync(join(tmpdir(), 'wireframe-devin-space-bin-'));
  const devinLog = join(bin, 'devin-args.log');
  const openLog = join(bin, 'open-args.log');
  writeExecutable(join(bin, 'devin'), `#!/usr/bin/env node
const fs = require('fs');
const args = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(devinLog)}, args.join('\\n') + '\\n---\\n');
if (args[0] === 'mcp' && args[1] === 'get' && args[2] === 'wireframe') {
  if (${discovered ? 'true' : 'false'}) {
    console.log('Server: wireframe\\n    Command: node ${adapterPath.replace(/\\/g, '\\\\')}');
    process.exit(0);
  }
  console.error("Error: Server 'wireframe' not found");
  process.exit(1);
}
if (args[0] === 'mcp' && args[1] === 'add') process.exit(0);
process.exit(2);
`);
  const openerName = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
  writeExecutable(join(bin, openerName), `#!/usr/bin/env node
const fs = require('fs');
fs.appendFileSync(${JSON.stringify(openLog)}, process.argv.slice(2).join('\\n') + '\\n---\\n');
`);
  if (process.platform !== 'win32' && openerName !== 'open') writeExecutable(join(bin, 'open'), `#!/usr/bin/env node
const fs = require('fs');
fs.appendFileSync(${JSON.stringify(openLog)}, process.argv.slice(2).join('\\n') + '\\n---\\n');
`);
  return { bin, devinLog, openLog };
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForFile(path, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (existsSync(path)) return;
    await delay(25);
  }
  throw new Error(`missing file ${path}`);
}

async function waitForOutput(child, text, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.output.includes(text)) return;
    if (child.exitCode !== null) throw new Error(`devin-space exited with ${child.exitCode}; missing ${text}\n${child.output}`);
    await delay(25);
  }
  throw new Error(`missing ${text}\n${child.output}`);
}

async function startDevinSpace({ port, home, bin, extraEnv = {} }) {
  const child = spawn(process.execPath, ['scripts/wireframe-devin-space.mjs'], {
    cwd: root,
    env: {
      ...process.env,
      ...extraEnv,
      HOME: home,
      PATH: `${bin}:${process.env.PATH}`,
      WIREFRAME_PORT: String(port),
      WIREFRAME_BRIDGE_TOKEN: 'devin-space-test-token'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  child.output = '';
  child.stdout.on('data', (chunk) => {
    child.output += chunk;
  });
  child.stderr.on('data', (chunk) => {
    child.output += chunk;
  });
  return child;
}

async function stopDevinSpace(child) {
  if (!child || child.exitCode !== null) return;
  const exited = new Promise((resolve) => child.once('exit', resolve));
  child.kill('SIGTERM');
  await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 2000))]);
  if (child.exitCode === null) child.kill('SIGKILL');
}

function hmacHex(key, message) {
  return createHmac('sha256', key).update(message).digest('hex');
}

function authenticateCanvasSocket(url, key, origin) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { origin });
    let serverNonce = null;
    let clientNonce = null;
    const timer = setTimeout(() => reject(new Error('canvas authentication timed out')), 3000);
    ws.on('message', (data) => {
      let message;
      try {
        message = JSON.parse(String(data));
      } catch {
        return;
      }
      if (message.type === 'hello') {
        serverNonce = message.nonce;
        clientNonce = randomBytes(24).toString('base64url');
        ws.send(JSON.stringify({
          type: 'client-hello',
          format: 'wireframe-canvas-bridge/v2',
          api: 'wireframe-host-api/v1',
          nonce: clientNonce
        }));
        return;
      }
      if (message.type === 'server-auth') {
        const expected = hmacHex(key, `wireframe-canvas-server/v2\n${clientNonce}\n${serverNonce}`);
        if (message.proof !== expected) {
          clearTimeout(timer);
          reject(new Error('server proof mismatch'));
          return;
        }
        ws.send(JSON.stringify({
          type: 'ready',
          format: 'wireframe-canvas-bridge/v2',
          api: 'wireframe-host-api/v1',
          proof: hmacHex(key, `wireframe-canvas-client/v2\n${serverNonce}\n${clientNonce}`)
        }));
        return;
      }
      if (message.type === 'authenticated') {
        clearTimeout(timer);
        resolve(ws);
      }
    });
    ws.once('error', reject);
  });
}

function launcherCanvasKey(home, port) {
  const launcherPath = join(home, '.config', 'wireframe', `devin-canvas-launcher-${port}.html`);
  const html = readFileSync(launcherPath, 'utf8');
  const match = html.match(/location\.replace\(("(?:[^"\\]|\\.)*")\)/);
  if (!match) throw new Error(`launcher target missing\n${html}`);
  const canvasUrl = JSON.parse(match[1]);
  return { launcherPath, key: new URL(canvasUrl).searchParams.get('k') };
}

it('registers Devin MCP, opens an external browser without key argv, and reports canvas readiness', async () => {
  const port = await getAvailablePort();
  const home = mkdtempSync(join(tmpdir(), 'wireframe-devin-space-home-'));
  const fake = makeFakeBin(false);
  let child;
  let socket;
  try {
    child = await startDevinSpace({ port, home, bin: fake.bin });
    await waitForOutput(child, 'Canvas surface: external browser');

    const invocations = readFileSync(fake.devinLog, 'utf8').split('---\n').filter(Boolean).map((entry) => entry.trim().split('\n'));
    expect(invocations[0]).toEqual(['mcp', 'get', 'wireframe']);
    expect(invocations[1]).toEqual(['mcp', 'add', '-s', 'user', 'wireframe', '--', 'node', adapterPath]);

    await waitForFile(fake.openLog);
    const openArgv = readFileSync(fake.openLog, 'utf8').split('---\n')[0].trim().split('\n');
    expect(openArgv).toHaveLength(1);
    expect(openArgv[0]).toBe(join(home, '.config', 'wireframe', `devin-canvas-launcher-${port}.html`));
    expect(openArgv.join('\n')).not.toContain('http');
    expect(openArgv.join('\n')).not.toContain('k=');

    const { key } = launcherCanvasKey(home, port);
    expect(key).toBeTruthy();
    expect(child.output).not.toContain(key);
    socket = await authenticateCanvasSocket(`ws://127.0.0.1:${port}/canvas`, key, `http://127.0.0.1:${port}`);
    await waitForOutput(child, 'wireframe Devin canvas ready: authenticated canvas connected.');

    const health = await fetch(`http://127.0.0.1:${port}/healthz`).then((response) => response.json());
    expect(health.canvasConnected).toBe(true);
    expect(health.canvasSurface).toBe('browser canvas');
  } finally {
    socket?.close();
    await stopDevinSpace(child);
    rmSync(home, { recursive: true, force: true });
    rmSync(fake.bin, { recursive: true, force: true });
  }
}, 10000);

it('discovers an existing correct Devin MCP registration without adding a duplicate', async () => {
  const port = await getAvailablePort();
  const home = mkdtempSync(join(tmpdir(), 'wireframe-devin-space-home-'));
  const fake = makeFakeBin(true);
  let child;
  try {
    child = await startDevinSpace({ port, home, bin: fake.bin });
    await waitForOutput(child, 'Devin MCP: discovered stdio adapter');
    const invocations = readFileSync(fake.devinLog, 'utf8').split('---\n').filter(Boolean).map((entry) => entry.trim().split('\n'));
    expect(invocations).toEqual([['mcp', 'get', 'wireframe']]);
  } finally {
    await stopDevinSpace(child);
    rmSync(home, { recursive: true, force: true });
    rmSync(fake.bin, { recursive: true, force: true });
  }
}, 10000);

it('reports the external-browser surface and next action when no canvas authenticates', async () => {
  const port = await getAvailablePort();
  const home = mkdtempSync(join(tmpdir(), 'wireframe-devin-space-home-'));
  const fake = makeFakeBin(false);
  let child;
  try {
    child = await startDevinSpace({
      port,
      home,
      bin: fake.bin,
      extraEnv: { WIREFRAME_DEVIN_READY_TIMEOUT_MS: '300' }
    });
    await waitForOutput(child, 'wireframe Devin canvas not ready: surface tried: external browser');
    await waitForOutput(child, 'Next: open that launcher file in an external browser');
    expect(child.output).toContain('Next: open that launcher file in an external browser');
    expect(child.output).toContain('Devin browser preview is not supported for live MCP control');
    expect(existsSync(join(home, '.config', 'wireframe', `devin-canvas-launcher-${port}.html`))).toBe(true);
  } finally {
    await stopDevinSpace(child);
    rmSync(home, { recursive: true, force: true });
    rmSync(fake.bin, { recursive: true, force: true });
  }
}, 10000);
