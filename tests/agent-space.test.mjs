import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { chromium } from 'playwright';
import { WebSocket } from 'ws';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const port = 42000 + Math.floor(Math.random() * 10000);
const token = 'test-token';
const mcpUrl = `http://127.0.0.1:${port}/mcp/${token}`;

let server;
let browser;
let page;
let client;
let canvasKey;

function waitForServer(process) {
  return new Promise((resolve, reject) => {
    let output = '';
    const timeout = setTimeout(() => reject(new Error(`agent space server did not start\n${output}`)), 10000);
    process.stdout.on('data', (chunk) => {
      output += chunk;
      if (output.includes('MCP endpoint:')) {
        clearTimeout(timeout);
        resolve(output);
      }
    });
    process.stderr.on('data', (chunk) => {
      output += chunk;
    });
    process.once('exit', (code) => {
      clearTimeout(timeout);
      reject(new Error(`agent space server exited with ${code}\n${output}`));
    });
  });
}

function keyedCanvasPath(serverOutput, targetPort) {
  const match = serverOutput.match(/LoFi canvas: (http:\/\/\S+)/);
  if (!match) throw new Error(`keyed canvas URL missing from server output\n${serverOutput}`);
  const url = new URL(match[1]);
  expect(url.port).toBe(String(targetPort));
  expect(url.search).toMatch(/^\?k=[A-Za-z0-9_-]+$/);
  return `${url.pathname}${url.search}`;
}

function payload(result) {
  return JSON.parse(result.content[0].text);
}

function rawHttpRequest({ port: targetPort, path, method = 'GET', hostHeader, headers = {}, body = '' }) {
  return new Promise((resolve, reject) => {
    const req = request({
      hostname: '127.0.0.1',
      port: targetPort,
      path,
      method,
      headers: { Host: hostHeader ?? `127.0.0.1:${targetPort}`, ...headers }
    }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        text += chunk;
      });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: text }));
    });
    req.on('error', reject);
    req.end(body);
  });
}

function startAgentSpace(targetPort, extraEnv = {}) {
  const child = spawn(process.execPath, ['scripts/lofi-agent-space.mjs'], {
    cwd: root,
    env: { ...process.env, ...extraEnv, LOFI_PORT: String(targetPort) },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  return waitForServer(child).then((output) => {
    child.startupOutput = output;
    return child;
  });
}

async function stopAgentSpace(child) {
  if (!child || child.exitCode !== null) return;
  const exited = new Promise((resolve) => child.once('exit', resolve));
  child.kill('SIGTERM');
  await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 2000))]);
  if (child.exitCode === null) child.kill('SIGKILL');
}

function canvasWsPathFromHtml(html) {
  const match = html.match(/ws:\/\/127\.0\.0\.1:\d+(\/canvas\/[A-Za-z0-9_-]+)/);
  if (!match) throw new Error('canvas bootstrap websocket URL missing from HTML');
  return match[1];
}

function openWebSocket(url, options) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, options);
    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
  });
}

function closeEvent(ws) {
  return new Promise((resolve) => {
    ws.once('close', (code, reason) => resolve({ code, reason: String(reason) }));
  });
}

function waitForWebSocketClose(url, options) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, options);
    ws.on('close', (code, reason) => resolve({ code, reason: String(reason) }));
    ws.on('error', reject);
  });
}

async function waitForValue(check, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      if (await check()) return;
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw lastError ?? new Error('condition was not met before timeout');
}

beforeAll(async () => {
  execFileSync('npx', ['vite', 'build', '--logLevel', 'error'], { cwd: root, stdio: 'pipe' });
  execFileSync(process.execPath, ['scripts/build-standalone.mjs'], { cwd: root, stdio: 'pipe' });
  server = spawn(process.execPath, ['scripts/lofi-agent-space.mjs'], {
    cwd: root,
    env: { ...process.env, LOFI_PORT: String(port), LOFI_BRIDGE_TOKEN: token },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  const output = await waitForServer(server);
  const keyedPath = keyedCanvasPath(output, port);
  canvasKey = new URL(`http://127.0.0.1:${port}${keyedPath}`).searchParams.get('k');

  browser = await chromium.launch({ headless: true });
  page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(`http://127.0.0.1:${port}${keyedPath}`);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForFunction(() => window.lofiHost?.format === 'lofi-host-api/v1');
  await page.waitForSelector('.bridge-status.connected', { timeout: 5000 });

  client = new Client({ name: 'agent-space-test', version: '0.1.0' }, { capabilities: {} });
  await client.connect(new StreamableHTTPClientTransport(new URL(mcpUrl)));
}, 30000);

afterAll(async () => {
  await client?.close().catch(() => {});
  await browser?.close().catch(() => {});
  if (server && !server.killed) server.kill('SIGTERM');
});

it('exposes MCP control with live canvas previews and a user-only apply boundary', async () => {
  const instructions = client.getInstructions();
  expect(instructions).toContain('Never claim a scene mutation is applied');
  expect(instructions).toContain('import_website');
  expect(instructions).toContain('stage_scene_patch');

  const tools = await client.listTools();
  const names = tools.tools.map((tool) => tool.name);
  expect(names).toContain('get_artifact_summary');
  expect(names).toContain('get_scene_diff');
  expect(names).toContain('stage_scene_patch');
  expect(names).toContain('discard_staged_patch');
  expect(names).toContain('get_intent_notes');
  expect(names).toContain('get_pending_intent_notes');
  expect(names.some((name) => name.includes('apply'))).toBe(false);

  const intentNotesResult = await client.callTool({ name: 'get_intent_notes', arguments: {} });
  expect(intentNotesResult.isError).not.toBe(true);
  expect(payload(intentNotesResult).format).toBe('lofi-intent-notes/v1');
  const pendingNotesResult = await client.callTool({ name: 'get_pending_intent_notes', arguments: {} });
  expect(pendingNotesResult.isError).not.toBe(true);
  expect(payload(pendingNotesResult).notes).toEqual([]);

  const resources = await client.listResources();
  expect(resources.resources.some((resource) => resource.uri === 'lofi://artifact/current/intent-notes')).toBe(true);
  const intentNotesResource = await client.readResource({ uri: 'lofi://artifact/current/intent-notes' });
  expect(JSON.parse(intentNotesResource.contents[0].text).format).toBe('lofi-intent-notes/v1');

  const packetResult = await client.callTool({ name: 'get_packet', arguments: {} });
  expect(packetResult.isError).not.toBe(true);
  expect(payload(packetResult).format).toBe('lofi-agent-packet/v1');
  expect(payload(packetResult).intent).toBe('interpret');

  await page.evaluate(() => {
    window.__agentSpaceNavigationMarker = 'same-document';
  });
  const generated = await client.callTool({ name: 'generate', arguments: { prompt: 'Mobile habit tracker' } });
  expect(generated.isError).not.toBe(true);
  expect(payload(generated).ok).toBe(true);
  await page.waitForFunction(() => window.lofiHost.summary().artifact.nodeCount > 0);
  expect(await page.evaluate(() => window.__agentSpaceNavigationMarker)).toBe('same-document');
  expect(await page.evaluate(() => window.lofiHost.summary().artifact.nodeCount)).toBeGreaterThan(0);

  const sceneResult = await client.callTool({ name: 'get_scene', arguments: {} });
  const scene = payload(sceneResult);
  const labeled = scene.nodes.find((node) => node.label);
  expect(labeled).toBeTruthy();
  const baseRev = scene.rev;
  const staged = await client.callTool({
    name: 'stage_scene_patch',
    arguments: {
      patch: { baseRev, ops: [{ op: 'set', id: labeled.id, field: 'label', value: 'Habits updated by MCP' }] },
      explanation: {
        recognizedInput: [`${labeled.id}: “${labeled.label}”`],
        inferredActions: [`rename ${labeled.id} to Habits updated by MCP`],
        affectedTargets: [labeled.id],
        confidence: 0.9
      }
    }
  });
  expect(staged.isError).not.toBe(true);
  expect(payload(staged).ok).toBe(true);
  await page.waitForSelector('.preview-panel');
  expect(await page.evaluate(() => window.lofiHost.summary().artifact.rev)).toBe(baseRev);
  expect(await page.evaluate(() => window.lofiHost.summary().preview?.patchOps)).toBe(1);
  expect(await page.locator('.preview-panel').textContent()).toContain('Habits updated by MCP');

  await page.getByRole('button', { name: 'Apply preview' }).click();
  await page.waitForFunction((rev) => window.lofiHost.summary().artifact.rev > rev, baseRev);
  const appliedRev = await page.evaluate(() => window.lofiHost.summary().artifact.rev);
  expect(appliedRev).toBeGreaterThan(baseRev);
  expect(await page.evaluate((id) => window.lofiHost.scene().nodes.find((node) => node.id === id)?.label, labeled.id)).toBe('Habits updated by MCP');

  const diffResult = await client.callTool({ name: 'get_scene_diff', arguments: { sinceRev: baseRev } });
  expect(diffResult.isError).not.toBe(true);
  const diff = payload(diffResult);
  expect(diff.rev).toBe(appliedRev);
  expect(diff.upsertNodes.some((node) => node.id === labeled.id && node.label === 'Habits updated by MCP')).toBe(true);

  const stdioClient = new Client({ name: 'agent-space-stdio-test', version: '0.1.0' }, { capabilities: {} });
  await stdioClient.connect(new StdioClientTransport({
    command: process.execPath,
    args: ['scripts/lofi-mcp-stdio.mjs', mcpUrl],
    cwd: root,
    stderr: 'pipe'
  }));
  const stdioSummary = await stdioClient.callTool({ name: 'get_artifact_summary', arguments: {} });
  expect(stdioSummary.isError).not.toBe(true);
  expect(payload(stdioSummary).artifact.rev).toBe(appliedRev);
  await stdioClient.close();
});

it('rejects DNS-rebinding-style Host headers before serving any local route', async () => {
  const routes = [
    { path: '/', method: 'GET' },
    { path: '/lofi.html', method: 'GET' },
    { path: '/healthz', method: 'GET' },
    { path: `/mcp/${token}`, method: 'POST' },
    { path: `/invoke/${token}`, method: 'POST' }
  ];
  for (const route of routes) {
    const response = await rawHttpRequest({
      port,
      path: route.path,
      method: route.method,
      hostHeader: `evil.example:${port}`,
      headers: { 'content-type': 'application/json' },
      body: route.method === 'POST' ? '{}' : ''
    });
    expect(response.status).toBe(403);
    expect(response.body).toContain('invalid Host header');
    expect(response.body).not.toContain(token);
  }

  const localhost = await rawHttpRequest({ port, path: '/healthz', hostHeader: `localhost:${port}` });
  expect(localhost.status).toBe(200);
  expect(JSON.parse(localhost.body).ok).toBe(true);
});

it('keeps the MCP token out of canvas HTML, gates bridge injection on the canvas key, and rejects hostile browser origins', async () => {
  const unkeyed = await rawHttpRequest({ port, path: '/' });
  expect(unkeyed.status).toBe(200);
  expect(unkeyed.body).not.toContain('/canvas/');
  expect(unkeyed.body).not.toContain('window.lofiAgentBridgeConfig={"url"');
  expect(unkeyed.body).not.toContain(token);
  expect(unkeyed.body).not.toContain(canvasKey);

  const wrongKey = await rawHttpRequest({ port, path: '/?k=wrong-key' });
  expect(wrongKey.status).toBe(200);
  expect(wrongKey.body).not.toContain('/canvas/');
  expect(wrongKey.body).not.toContain('window.lofiAgentBridgeConfig={"url"');

  const canvas = await rawHttpRequest({ port, path: `/?k=${canvasKey}` });
  expect(canvas.status).toBe(200);
  expect(canvas.body).toContain('window.lofiAgentBridgeConfig={"url"');
  expect(canvas.body).not.toContain(token);
  const wsPath = canvasWsPathFromHtml(canvas.body);
  expect(wsPath).not.toContain(token);

  const invoke = await rawHttpRequest({
    port,
    path: `/invoke/${token}`,
    method: 'POST',
    headers: { 'content-type': 'application/json', Origin: 'http://evil.example' },
    body: JSON.stringify({ method: 'summary', args: [] })
  });
  expect(invoke.status).toBe(403);
  expect(invoke.body).toContain('invalid Origin header');

  const invokeFromWebview = await rawHttpRequest({
    port,
    path: `/invoke/${token}`,
    method: 'POST',
    headers: { 'content-type': 'application/json', Origin: 'vscode-webview://lofi-canvas' },
    body: JSON.stringify({ method: 'summary', args: [] })
  });
  expect(invokeFromWebview.status).toBe(403);

  await expect(waitForWebSocketClose(`ws://127.0.0.1:${port}${wsPath}`, {
    headers: { Origin: 'http://evil.example' }
  })).rejects.toThrow('403');

  const vscodeSocket = await openWebSocket(`ws://127.0.0.1:${port}${wsPath}`, {
    headers: { Origin: 'vscode-webview://lofi-canvas' }
  });
  const vscodeClose = closeEvent(vscodeSocket);
  vscodeSocket.close();
  await vscodeClose;

  const invalidTokenClose = await waitForWebSocketClose(`ws://127.0.0.1:${port}/canvas/not-the-canvas-bootstrap`);
  expect(invalidTokenClose.code).toBe(4008);
});

it('allows intent note methods through the invoke channel', async () => {
  for (const method of ['intentNotes', 'pendingIntentNotes']) {
    const response = await rawHttpRequest({
      port,
      path: `/invoke/${token}`,
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ method, args: [] })
    });
    expect(response.status).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.ok).toBe(true);
    expect(body.value.format).toBe('lofi-intent-notes/v1');
    expect(Array.isArray(body.value.notes)).toBe(true);
  }

  const rejected = await rawHttpRequest({
    port,
    path: `/invoke/${token}`,
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ method: 'eval', args: [] })
  });
  expect(rejected.status).toBe(403);
});

it('reaps websocket connections that never complete the ready handshake', async () => {
  const targetPort = 44000 + Math.floor(Math.random() * 10000);
  const isolatedToken = 'handshake-timeout-test-token';
  const child = await startAgentSpace(targetPort, { LOFI_BRIDGE_TOKEN: isolatedToken, LOFI_CANVAS_READY_TIMEOUT_MS: '400' });
  const sockets = [];
  try {
    const canvas = await rawHttpRequest({ port: targetPort, path: keyedCanvasPath(child.startupOutput, targetPort) });
    const wsUrl = `ws://127.0.0.1:${targetPort}${canvasWsPathFromHtml(canvas.body)}`;

    const stalled = await openWebSocket(wsUrl);
    sockets.push(stalled);
    const stalledClose = await closeEvent(stalled);
    expect(stalledClose.code).toBe(4001);
    expect(stalledClose.reason).toContain('timed out');

    await waitForValue(async () => {
      const invoke = await rawHttpRequest({
        port: targetPort,
        path: `/invoke/${isolatedToken}`,
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ method: 'summary', args: [] })
      });
      return JSON.parse(invoke.body).error?.includes('No authenticated LoFi canvas');
    });
  } finally {
    for (const socket of sockets) socket.close();
    await stopAgentSpace(child);
  }
}, 10000);

it('requires the canvas ready handshake and rejects invocations for a displaced socket', async () => {
  const targetPort = 43000 + Math.floor(Math.random() * 10000);
  const isolatedToken = 'handshake-test-token';
  const child = await startAgentSpace(targetPort, { LOFI_BRIDGE_TOKEN: isolatedToken });
  const sockets = [];
  try {
    const canvas = await rawHttpRequest({ port: targetPort, path: keyedCanvasPath(child.startupOutput, targetPort) });
    const wsUrl = `ws://127.0.0.1:${targetPort}${canvasWsPathFromHtml(canvas.body)}`;

    const first = await openWebSocket(wsUrl);
    sockets.push(first);
    let health = await rawHttpRequest({ port: targetPort, path: '/healthz' });
    expect(JSON.parse(health.body).canvasConnected).toBe(false);

    const prematureInvoke = await rawHttpRequest({
      port: targetPort,
      path: `/invoke/${isolatedToken}`,
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ method: 'summary', args: [] })
    });
    const prematureBody = JSON.parse(prematureInvoke.body);
    expect(prematureBody.ok).toBe(false);
    expect(prematureBody.error).toContain('lofi-canvas-bridge/v1 ready handshake');

    const invalid = await openWebSocket(wsUrl);
    sockets.push(invalid);
    const invalidClose = closeEvent(invalid);
    invalid.send(JSON.stringify({ type: 'result', id: 'forged', ok: true, value: {} }));
    expect((await invalidClose).code).toBe(4001);

    first.send(JSON.stringify({ type: 'ready', format: 'lofi-canvas-bridge/v1', api: 'lofi-host-api/v1' }));
    await waitForValue(async () => {
      health = await rawHttpRequest({ port: targetPort, path: '/healthz' });
      return JSON.parse(health.body).canvasConnected === true;
    });

    const sawInvocation = new Promise((resolve) => {
      first.on('message', (data) => {
        const message = JSON.parse(String(data));
        if (message.type === 'invoke') resolve();
      });
    });
    const pendingInvoke = rawHttpRequest({
      port: targetPort,
      path: `/invoke/${isolatedToken}`,
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ method: 'summary', args: [] })
    });
    await sawInvocation;

    const second = await openWebSocket(wsUrl);
    sockets.push(second);
    second.send(JSON.stringify({ type: 'ready', format: 'lofi-canvas-bridge/v1', api: 'lofi-host-api/v1' }));
    const displacedInvoke = await pendingInvoke;
    const displacedBody = JSON.parse(displacedInvoke.body);
    expect(displacedBody.ok).toBe(false);
    expect(displacedBody.error).toContain('another canvas connected');
  } finally {
    for (const socket of sockets) socket.close();
    await stopAgentSpace(child);
  }
}, 10000);

it('writes a private bridge session file without the MCP token and removes only its own session on shutdown', async () => {
  const home = mkdtempSync(join(tmpdir(), 'lofi-bridge-session-home-'));
  const configDir = join(home, '.config', 'lofi');
  const sessionPath = join(configDir, 'canvas-bridge.json');
  const targetPort = 54000 + Math.floor(Math.random() * 3000);
  const sessionToken = 'session-file-test-token';
  let child;
  try {
    child = spawn(process.execPath, ['scripts/lofi-agent-space.mjs'], {
      cwd: root,
      env: { ...process.env, HOME: home, LOFI_PORT: String(targetPort), LOFI_BRIDGE_TOKEN: sessionToken },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    await waitForServer(child);

    expect(existsSync(sessionPath)).toBe(true);
    const raw = readFileSync(sessionPath, 'utf8');
    expect(raw).not.toContain(sessionToken);
    expect(raw).not.toContain(`/mcp/${sessionToken}`);
    const session = JSON.parse(raw);
    expect(session).toEqual({
      format: 'lofi-canvas-bridge-session/v1',
      pid: child.pid,
      port: targetPort,
      createdAt: expect.any(String),
      canvasUrl: expect.stringMatching(new RegExp(`^http://127\\.0\\.0\\.1:${targetPort}/\\?k=[A-Za-z0-9_-]+$`)),
      canvasWsUrl: expect.stringMatching(new RegExp(`^ws://127\\.0\\.0\\.1:${targetPort}/canvas/[A-Za-z0-9_-]+$`))
    });
    expect(Number.isNaN(Date.parse(session.createdAt))).toBe(false);

    const keyedUrl = new URL(session.canvasUrl);
    const canvas = await rawHttpRequest({ port: targetPort, path: `${keyedUrl.pathname}${keyedUrl.search}` });
    expect(session.canvasWsUrl.endsWith(canvasWsPathFromHtml(canvas.body))).toBe(true);

    if (process.platform !== 'win32') {
      expect(statSync(configDir).mode & 0o777).toBe(0o700);
      expect(statSync(sessionPath).mode & 0o777).toBe(0o600);
    }

    await stopAgentSpace(child);
    child = undefined;
    expect(existsSync(sessionPath)).toBe(false);

    const replacementPort = 54000 + Math.floor(Math.random() * 3000);
    child = spawn(process.execPath, ['scripts/lofi-agent-space.mjs'], {
      cwd: root,
      env: { ...process.env, HOME: home, LOFI_PORT: String(replacementPort), LOFI_BRIDGE_TOKEN: sessionToken },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    await waitForServer(child);
    writeFileSync(sessionPath, `${JSON.stringify({ format: 'lofi-canvas-bridge-session/v1', pid: child.pid, canvasUrl: 'foreign', canvasWsUrl: 'foreign' }, null, 2)}\n`, { mode: 0o600 });
    await stopAgentSpace(child);
    child = undefined;
    expect(existsSync(sessionPath)).toBe(true);
  } finally {
    await stopAgentSpace(child);
    rmSync(home, { recursive: true, force: true });
  }
}, 15000);

it('repairs bridge token directory and file permissions on POSIX systems', async () => {
  if (process.platform === 'win32') return;
  const home = mkdtempSync(join(tmpdir(), 'lofi-agent-space-home-'));
  const configDir = join(home, '.config', 'lofi');
  const tokenPath = join(configDir, 'agent-space.json');
  const targetPort = 43000 + Math.floor(Math.random() * 10000);
  let child;
  try {
    mkdirSync(configDir, { recursive: true });
    chmodSync(configDir, 0o777);
    writeFileSync(tokenPath, `${JSON.stringify({ format: 'lofi-agent-space/v1', token: 'a'.repeat(32) }, null, 2)}\n`);
    chmodSync(tokenPath, 0o666);
    const env = { ...process.env, HOME: home, LOFI_PORT: String(targetPort) };
    delete env.LOFI_BRIDGE_TOKEN;
    child = spawn(process.execPath, ['scripts/lofi-agent-space.mjs'], {
      cwd: root,
      env,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    await waitForServer(child);

    expect(statSync(configDir).mode & 0o777).toBe(0o700);
    expect(statSync(tokenPath).mode & 0o777).toBe(0o600);
  } finally {
    await stopAgentSpace(child);
    rmSync(home, { recursive: true, force: true });
  }
});

it('stdio adapter warns about argv token leakage, falls back to the generated config, and enforces loopback URLs', async () => {
  const argvChild = spawn(process.execPath, ['scripts/lofi-mcp-stdio.mjs', `http://127.0.0.1:${port}/mcp/${token}`], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  try {
    let stderr = '';
    await new Promise((resolve) => {
      argvChild.stderr.on('data', (chunk) => {
        stderr += chunk;
        if (stderr.includes('process lists')) resolve();
      });
      setTimeout(resolve, 5000);
    });
    expect(stderr).toContain('Warning');
    expect(stderr).toContain('process lists');
  } finally {
    argvChild.kill('SIGKILL');
  }

  const home = mkdtempSync(join(tmpdir(), 'lofi-stdio-config-home-'));
  try {
    const configDir = join(home, '.config', 'lofi');
    mkdirSync(configDir, { recursive: true });
    writeFileSync(join(configDir, 'mcp-config.generated.json'), JSON.stringify({
      mcpServers: { lofi: { url: `http://127.0.0.1:${port}/mcp/${token}`, transport: 'http' } }
    }), { mode: 0o600 });
    const env = { ...process.env, HOME: home };
    delete env.LOFI_MCP_URL;
    const fallbackChild = spawn(process.execPath, ['scripts/lofi-mcp-stdio.mjs'], {
      cwd: root,
      env,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    try {
      let stderr = '';
      await new Promise((resolve) => {
        fallbackChild.stderr.on('data', (chunk) => {
          stderr += chunk;
          if (stderr.includes('mcp-config.generated.json')) resolve();
        });
        setTimeout(resolve, 5000);
      });
      expect(stderr).toContain('user-private generated config');
      expect(stderr).not.toContain('Warning');
    } finally {
      fallbackChild.kill('SIGKILL');
    }
  } finally {
    rmSync(home, { recursive: true, force: true });
  }

  const remoteChild = spawn(process.execPath, ['scripts/lofi-mcp-stdio.mjs', 'http://evil.example:4174/mcp/whatever'], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  const remoteResult = await new Promise((resolve) => {
    let stderr = '';
    remoteChild.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    remoteChild.once('exit', (code) => resolve({ code, stderr }));
  });
  expect(remoteResult.code).not.toBe(0);
  expect(remoteResult.stderr).toContain('loopback');
}, 15000);
