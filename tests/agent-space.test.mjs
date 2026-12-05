import { execFileSync, spawn } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer as createHttpServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { chromium } from 'playwright';
import { WebSocket, WebSocketServer } from 'ws';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
let port = 0;
const token = 'test-token';
let mcpUrl = '';

let server;
let browser;
let page;
let client;
let canvasKey;
let serverStartupOutput = '';
const mainServerHome = mkdtempSync(join(tmpdir(), 'wireframe-agent-space-main-home-'));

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

function waitForServer(process) {
  return new Promise((resolve, reject) => {
    let output = '';
    const timeout = setTimeout(() => reject(new Error(`agent space server did not start\n${output}`)), 10000);
    process.stdout.on('data', (chunk) => {
      output += chunk;
      if (output.includes('Keep one canvas tab open.')) {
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
  const match = serverOutput.match(/wireframe canvas: (http:\/\/\S+)/);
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
  const isolatedHome = extraEnv.HOME ?? mkdtempSync(join(tmpdir(), 'wireframe-agent-space-isolated-home-'));
  const child = spawn(process.execPath, ['scripts/wireframe-agent-space.mjs'], {
    cwd: root,
    env: { ...process.env, HOME: isolatedHome, ...extraEnv, WIREFRAME_PORT: String(targetPort) },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  child.isolatedHome = isolatedHome;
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
  if (child.isolatedHome) rmSync(child.isolatedHome, { recursive: true, force: true });
}

function canvasWsConfigFromHtml(html) {
  const match = html.match(/window\.wireframeAgentBridgeConfig=(\{[^<]+?\});<\/script>/);
  if (!match) throw new Error('canvas websocket config missing from HTML');
  const config = JSON.parse(match[1]);
  expect(config.url).toMatch(/^ws:\/\/127\.0\.0\.1:\d+\/canvas$/);
  expect(config.key).toMatch(/^[A-Za-z0-9_-]{24,128}$/);
  return config;
}

function hmacHex(key, message) {
  return createHmac('sha256', key).update(message).digest('hex');
}

function authenticateCanvasSocket(ws, key, corruptClientProof = false) {
  return new Promise((resolve, reject) => {
    let serverNonce = null;
    let clientNonce = null;
    const timer = setTimeout(() => reject(new Error('canvas mutual authentication timed out')), 3000);
    const handleMessage = (message) => {
      if (message.type === 'hello' && message.format === 'wireframe-agent-space/v2' && typeof message.nonce === 'string') {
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
      if (message.type === 'server-auth' && serverNonce && clientNonce) {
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
          proof: corruptClientProof ? '0'.repeat(64) : hmacHex(key, `wireframe-canvas-client/v2\n${serverNonce}\n${clientNonce}`)
        }));
        return;
      }
      if (message.type === 'authenticated' && message.format === 'wireframe-canvas-bridge/v2') {
        clearTimeout(timer);
        resolve();
      }
    };
    ws.on('message', (data) => {
      try {
        handleMessage(JSON.parse(String(data)));
      } catch {
        // Non-JSON frames are irrelevant to the test handshake.
      }
    });
    if (ws.capturedHello) handleMessage(ws.capturedHello);
    ws.once('close', (code, reason) => {
      clearTimeout(timer);
      reject(new Error(`canvas socket closed during mutual authentication: ${code} ${String(reason)}`));
    });
  });
}

function openWebSocket(url, options) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, options);
    ws.capturedHello = null;
    const captureHello = (data) => {
      try {
        const message = JSON.parse(String(data));
        if (message.type === 'hello' && !ws.capturedHello) ws.capturedHello = message;
      } catch {
        // Ignore non-JSON frames in this lightweight test capture.
      }
    };
    ws.on('message', captureHello);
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
  port = await getAvailablePort();
  mcpUrl = `http://127.0.0.1:${port}/mcp/${token}`;
  execFileSync('npx', ['vite', 'build', '--logLevel', 'error'], { cwd: root, stdio: 'pipe' });
  execFileSync(process.execPath, ['scripts/build-standalone.mjs'], { cwd: root, stdio: 'pipe' });
  server = spawn(process.execPath, ['scripts/wireframe-agent-space.mjs'], {
    cwd: root,
    env: { ...process.env, HOME: mainServerHome, WIREFRAME_PORT: String(port), WIREFRAME_BRIDGE_TOKEN: token },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  const output = await waitForServer(server);
  serverStartupOutput = output;
  const keyedPath = keyedCanvasPath(output, port);
  canvasKey = new URL(`http://127.0.0.1:${port}${keyedPath}`).searchParams.get('k');

  browser = await chromium.launch({ headless: true });
  page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(`http://127.0.0.1:${port}${keyedPath}`);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForFunction(() => window.wireframeHost?.format === 'wireframe-host-api/v1');
  await page.waitForSelector('.bridge-status.connected', { timeout: 5000 });

  client = new Client({ name: 'agent-space-test', version: '0.1.0' }, { capabilities: {} });
  await client.connect(new StreamableHTTPClientTransport(new URL(mcpUrl)));
}, 30000);

afterAll(async () => {
  await client?.close().catch(() => {});
  await browser?.close().catch(() => {});
  if (server && !server.killed) server.kill('SIGTERM');
  rmSync(mainServerHome, { recursive: true, force: true });
});

it('prints an executable Devin CLI setup command with the real stdio adapter path', () => {
  const adapterPath = join(root, 'scripts', 'wireframe-mcp-stdio.mjs');
  expect(serverStartupOutput).toContain(`Devin CLI: devin mcp add -s user wireframe -- node "${adapterPath}"`);
  expect(serverStartupOutput).not.toContain('/absolute/path/to/wireframe');
  expect(serverStartupOutput).not.toContain(`/mcp/${token}`);
  expect(serverStartupOutput).not.toContain(`/events/${token}`);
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
  expect(names).not.toContain('approve');

  const intentNotesResult = await client.callTool({ name: 'get_intent_notes', arguments: {} });
  expect(intentNotesResult.isError).not.toBe(true);
  expect(payload(intentNotesResult).format).toBe('wireframe-intent-notes/v1');
  const pendingNotesResult = await client.callTool({ name: 'get_pending_intent_notes', arguments: {} });
  expect(pendingNotesResult.isError).not.toBe(true);
  expect(payload(pendingNotesResult).notes).toEqual([]);

  const resources = await client.listResources();
  expect(resources.resources.some((resource) => resource.uri === 'wireframe://artifact/current/intent-notes')).toBe(true);
  const intentNotesResource = await client.readResource({ uri: 'wireframe://artifact/current/intent-notes' });
  expect(JSON.parse(intentNotesResource.contents[0].text).format).toBe('wireframe-intent-notes/v1');

  const packetResult = await client.callTool({ name: 'get_packet', arguments: {} });
  expect(packetResult.isError).not.toBe(true);
  expect(payload(packetResult).format).toBe('wireframe-agent-packet/v1');
  expect(payload(packetResult).intent).toBe('interpret');

  await page.evaluate(() => {
    window.__agentSpaceNavigationMarker = 'same-document';
  });
  const generated = await client.callTool({ name: 'generate', arguments: { prompt: 'Mobile habit tracker' } });
  expect(generated.isError).not.toBe(true);
  expect(payload(generated).ok).toBe(true);
  await page.waitForFunction(() => window.wireframeHost.summary().artifact.nodeCount > 0);
  expect(await page.evaluate(() => window.__agentSpaceNavigationMarker)).toBe('same-document');
  expect(await page.evaluate(() => window.wireframeHost.summary().artifact.nodeCount)).toBeGreaterThan(0);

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
  expect(await page.evaluate(() => window.wireframeHost.summary().artifact.rev)).toBe(baseRev);
  expect(await page.evaluate(() => window.wireframeHost.summary().preview?.patchOps)).toBe(1);
  expect(await page.locator('.preview-panel').textContent()).toContain('Habits updated by MCP');

  await page.getByRole('button', { name: 'Apply preview' }).click();
  await page.waitForFunction((rev) => window.wireframeHost.summary().artifact.rev > rev, baseRev);
  const appliedRev = await page.evaluate(() => window.wireframeHost.summary().artifact.rev);
  expect(appliedRev).toBeGreaterThan(baseRev);
  expect(await page.evaluate((id) => window.wireframeHost.scene().nodes.find((node) => node.id === id)?.label, labeled.id)).toBe('Habits updated by MCP');

  const diffResult = await client.callTool({ name: 'get_scene_diff', arguments: { sinceRev: baseRev } });
  expect(diffResult.isError).not.toBe(true);
  const diff = payload(diffResult);
  expect(diff.rev).toBe(appliedRev);
  expect(diff.upsertNodes.some((node) => node.id === labeled.id && node.label === 'Habits updated by MCP')).toBe(true);

  const stdioClient = new Client({ name: 'agent-space-stdio-test', version: '0.1.0' }, { capabilities: {} });
  await stdioClient.connect(new StdioClientTransport({
    command: process.execPath,
    args: ['scripts/wireframe-mcp-stdio.mjs'],
    cwd: root,
    env: { ...process.env, WIREFRAME_MCP_URL: mcpUrl },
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
    { path: '/wireframe.html', method: 'GET' },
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
  expect(unkeyed.body).not.toContain('window.wireframeAgentBridgeConfig={"url"');
  expect(unkeyed.body).not.toContain(token);
  expect(unkeyed.body).not.toContain(canvasKey);

  const wrongKey = await rawHttpRequest({ port, path: '/?k=wrong-key' });
  expect(wrongKey.status).toBe(200);
  expect(wrongKey.body).not.toContain('/canvas/');
  expect(wrongKey.body).not.toContain('window.wireframeAgentBridgeConfig={"url"');

  const canvas = await rawHttpRequest({ port, path: `/?k=${canvasKey}` });
  expect(canvas.status).toBe(200);
  expect(canvas.body).toContain('window.wireframeAgentBridgeConfig={"url"');
  expect(canvas.body).not.toContain(token);
  const wsConfig = canvasWsConfigFromHtml(canvas.body);
  expect(wsConfig.key).toBe(canvasKey);
  const wsPath = new URL(wsConfig.url).pathname;
  expect(wsPath).toBe('/canvas');
  expect(wsPath).not.toContain(token);
  expect(wsPath).not.toContain(canvasKey);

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
    headers: { 'content-type': 'application/json', Origin: 'vscode-webview://wireframe-canvas' },
    body: JSON.stringify({ method: 'summary', args: [] })
  });
  expect(invokeFromWebview.status).toBe(403);

  await expect(waitForWebSocketClose(`ws://127.0.0.1:${port}${wsPath}`, {
    headers: { Origin: 'http://evil.example' }
  })).rejects.toThrow('403');

  const vscodeSocket = await openWebSocket(`ws://127.0.0.1:${port}${wsPath}`, {
    headers: { Origin: 'vscode-webview://wireframe-canvas' }
  });
  const vscodeClose = closeEvent(vscodeSocket);
  vscodeSocket.close();
  await vscodeClose;

  await expect(waitForWebSocketClose(`ws://127.0.0.1:${port}/canvas/not-the-canvas-bootstrap`)).rejects.toThrow('404');
  await expect(waitForWebSocketClose(`ws://127.0.0.1:${port}/canvas?k=${canvasKey}`)).rejects.toThrow('404');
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
    expect(body.value.format).toBe('wireframe-intent-notes/v1');
    expect(Array.isArray(body.value.notes)).toBe(true);
  }

  for (const method of ['eval', 'applyPreview', 'approve']) {
    const rejected = await rawHttpRequest({
      port,
      path: `/invoke/${token}`,
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ method, args: [] })
    });
    expect(rejected.status).toBe(403);
    expect(rejected.body).toContain('not available over the agent bridge');
  }
});

it('reaps websocket connections that never complete mutual authentication', async () => {
  const targetPort = await getAvailablePort();
  const isolatedToken = 'handshake-timeout-test-token';
  const child = await startAgentSpace(targetPort, { WIREFRAME_BRIDGE_TOKEN: isolatedToken, WIREFRAME_CANVAS_READY_TIMEOUT_MS: '400' });
  const sockets = [];
  try {
    const canvas = await rawHttpRequest({ port: targetPort, path: keyedCanvasPath(child.startupOutput, targetPort) });
    const wsConfig = canvasWsConfigFromHtml(canvas.body);
    const wsUrl = wsConfig.url;

    const stalled = await openWebSocket(wsUrl);
    sockets.push(stalled);
    const stalledClose = await closeEvent(stalled);
    expect(stalledClose.code).toBe(4001);
    expect(stalledClose.reason).toContain('timed out');

    let noCanvasMessage = '';
    await waitForValue(async () => {
      const invoke = await rawHttpRequest({
        port: targetPort,
        path: `/invoke/${isolatedToken}`,
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ method: 'summary', args: [] })
      });
      noCanvasMessage = JSON.parse(invoke.body).error || '';
      return noCanvasMessage.includes('No authenticated wireframe canvas');
    });
    expect(noCanvasMessage).toContain('Surface tried: non-browser websocket client.');
    expect(noCanvasMessage).toContain('Devin browser preview is not supported');
    expect(noCanvasMessage).not.toContain(wsConfig.key);
    expect(noCanvasMessage).not.toContain('http://');
    expect(noCanvasMessage).not.toContain('ws://');
  } finally {
    for (const socket of sockets) socket.close();
    await stopAgentSpace(child);
  }
}, 10000);

it('caps concurrent unauthenticated canvas sockets', async () => {
  const targetPort = await getAvailablePort();
  const isolatedToken = 'unready-cap-test-token';
  const child = await startAgentSpace(targetPort, {
    WIREFRAME_BRIDGE_TOKEN: isolatedToken,
    WIREFRAME_MAX_UNREADY_CANVAS_SOCKETS: '2',
    WIREFRAME_CANVAS_READY_TIMEOUT_MS: '5000'
  });
  const sockets = [];
  try {
    const canvas = await rawHttpRequest({ port: targetPort, path: keyedCanvasPath(child.startupOutput, targetPort) });
    const wsUrl = canvasWsConfigFromHtml(canvas.body).url;
    sockets.push(await openWebSocket(wsUrl));
    sockets.push(await openWebSocket(wsUrl));
    await new Promise((resolve) => setTimeout(resolve, 100));

    const thirdClose = await waitForWebSocketClose(wsUrl);
    expect(thirdClose.code).toBe(4013);
    expect(thirdClose.reason).toContain('too many unauthenticated');
  } finally {
    for (const socket of sockets) socket.close();
    await stopAgentSpace(child);
  }
}, 10000);

it('does not leak the canvas key or execute invokes against a fake server before mutual proof', async () => {
  const fakePort = await getAvailablePort();
  const realCanvas = await rawHttpRequest({ port, path: `/?k=${canvasKey}` });
  const fakeHtml = realCanvas.body.replace(
    `ws://127.0.0.1:${port}/canvas`,
    `ws://127.0.0.1:${fakePort}/canvas`
  );
  expect(fakeHtml).toContain(`ws://127.0.0.1:${fakePort}/canvas`);

  const frames = [];
  const upgradePaths = [];
  let resolveClientHello;
  const clientHelloSeen = new Promise((resolve) => {
    resolveClientHello = resolve;
  });
  const fakeHttpServer = createHttpServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(fakeHtml);
  });
  const fakeServer = new WebSocketServer({ server: fakeHttpServer });
  fakeServer.on('connection', (socket, req) => {
    upgradePaths.push(req.url);
    socket.send(JSON.stringify({ type: 'invoke', id: 'before-hello', method: 'summary', args: [] }));
    socket.send(JSON.stringify({ type: 'hello', format: 'wireframe-agent-space/v2', nonce: randomBytes(24).toString('base64url') }));
    socket.on('message', (data) => {
      let message;
      try {
        message = JSON.parse(String(data));
      } catch {
        return;
      }
      frames.push(message);
      if (message.type === 'client-hello') {
        resolveClientHello();
        socket.send(JSON.stringify({ type: 'invoke', id: 'before-proof', method: 'summary', args: [] }));
        socket.send(JSON.stringify({ type: 'server-auth', format: 'wireframe-canvas-bridge/v2', proof: '0'.repeat(64) }));
        socket.send(JSON.stringify({ type: 'invoke', id: 'after-bad-proof', method: 'summary', args: [] }));
      }
    });
  });
  await new Promise((resolve) => fakeHttpServer.listen(fakePort, '127.0.0.1', resolve));

  const fakePage = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  try {
    await fakePage.goto(`http://127.0.0.1:${fakePort}/?k=${canvasKey}`);
    await clientHelloSeen;
    await fakePage.waitForTimeout(300);

    expect(upgradePaths.length).toBeGreaterThan(0);
    expect(upgradePaths.every((path) => path === '/canvas')).toBe(true);
    expect(frames.some((frame) => frame.type === 'client-hello')).toBe(true);
    expect(frames.some((frame) => frame.type === 'result')).toBe(false);
    expect(JSON.stringify(frames)).not.toContain(canvasKey);
    expect(upgradePaths.join(' ')).not.toContain(canvasKey);
  } finally {
    await fakePage.close().catch(() => {});
    fakeServer.close();
    await new Promise((resolve) => fakeHttpServer.close(resolve));
  }
}, 10000);

it('requires mutual canvas key proof and rejects invocations for a displaced socket', async () => {
  const targetPort = await getAvailablePort();
  const isolatedToken = 'handshake-test-token';
  const child = await startAgentSpace(targetPort, { WIREFRAME_BRIDGE_TOKEN: isolatedToken });
  const sockets = [];
  try {
    const canvas = await rawHttpRequest({ port: targetPort, path: keyedCanvasPath(child.startupOutput, targetPort) });
    const wsConfig = canvasWsConfigFromHtml(canvas.body);
    const wsUrl = wsConfig.url;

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
    expect(prematureBody.error).toContain('mutual wireframe-canvas-bridge/v2 authentication');

    const invalid = await openWebSocket(wsUrl);
    sockets.push(invalid);
    const invalidClose = closeEvent(invalid);
    invalid.send(JSON.stringify({ type: 'result', id: 'forged', ok: true, value: {} }));
    expect((await invalidClose).code).toBe(4001);

    const wrongKeySocket = await openWebSocket(wsUrl);
    sockets.push(wrongKeySocket);
    await expect(authenticateCanvasSocket(wrongKeySocket, 'wrong-canvas-key')).rejects.toThrow('server proof mismatch');
    const badProofSocket = await openWebSocket(wsUrl);
    sockets.push(badProofSocket);
    await expect(authenticateCanvasSocket(badProofSocket, wsConfig.key, true)).rejects.toThrow('4003');
    health = await rawHttpRequest({ port: targetPort, path: '/healthz' });
    expect(JSON.parse(health.body).canvasConnected).toBe(false);

    await authenticateCanvasSocket(first, wsConfig.key);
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
    await authenticateCanvasSocket(second, wsConfig.key);
    const displacedInvoke = await pendingInvoke;
    const displacedBody = JSON.parse(displacedInvoke.body);
    expect(displacedBody.ok).toBe(false);
    expect(displacedBody.error).toContain('another canvas connected');
  } finally {
    for (const socket of sockets) socket.close();
    await stopAgentSpace(child);
  }
}, 10000);

it('republishes authenticated intent-note events over the token-scoped event stream', async () => {
  const targetPort = await getAvailablePort();
  const isolatedToken = 'event-stream-test-token';
  const child = await startAgentSpace(targetPort, { WIREFRAME_BRIDGE_TOKEN: isolatedToken });
  const sockets = [];
  let sseRequest;
  try {
    const denied = await rawHttpRequest({ port: targetPort, path: `/events/${isolatedToken}`, method: 'POST' });
    expect(denied.status).toBe(405);

    const eventReceived = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('canvas event stream did not publish intentNotesQueued')), 3000);
      sseRequest = request({
        hostname: '127.0.0.1',
        port: targetPort,
        path: `/events/${isolatedToken}`,
        method: 'GET',
        headers: { Host: `127.0.0.1:${targetPort}` }
      }, (res) => {
        expect(res.statusCode).toBe(200);
        expect(res.headers['content-type']).toContain('text/event-stream');
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          text += chunk;
          const dataLine = text.split('\n').find((line) => line.startsWith('data: '));
          if (!dataLine) return;
          clearTimeout(timer);
          resolve(JSON.parse(dataLine.slice('data: '.length)));
        });
      });
      sseRequest.on('error', reject);
      sseRequest.end();
    });

    expect(child.startupOutput).not.toContain(isolatedToken);
    const canvas = await rawHttpRequest({ port: targetPort, path: keyedCanvasPath(child.startupOutput, targetPort) });
    const wsConfig = canvasWsConfigFromHtml(canvas.body);
    const socket = await openWebSocket(wsConfig.url);
    sockets.push(socket);
    await authenticateCanvasSocket(socket, wsConfig.key);
    socket.send(JSON.stringify({
      type: 'event',
      event: 'intentNotesQueued',
      payload: { count: 2, notes: [{ id: 'c1', targetIds: ['n1'] }] }
    }));

    const published = await eventReceived;
    expect(published).toMatchObject({
      format: 'wireframe-canvas-event/v1',
      event: 'intentNotesQueued',
      payload: { count: 2, notes: [{ id: 'c1', targetIds: ['n1'] }] }
    });
    expect(typeof published.at).toBe('string');
  } finally {
    sseRequest?.destroy();
    for (const socket of sockets) socket.close();
    await stopAgentSpace(child);
  }
}, 10000);

it('writes a private bridge session file without the MCP token and removes only its own session on shutdown', async () => {
  const home = mkdtempSync(join(tmpdir(), 'wireframe-bridge-session-home-'));
  const configDir = join(home, '.config', 'wireframe');
  const sessionPath = join(configDir, 'canvas-bridge.json');
  const targetPort = await getAvailablePort();
  const sessionToken = 'session-file-test-token';
  let child;
  try {
    child = spawn(process.execPath, ['scripts/wireframe-agent-space.mjs'], {
      cwd: root,
      env: { ...process.env, HOME: home, WIREFRAME_PORT: String(targetPort), WIREFRAME_BRIDGE_TOKEN: sessionToken },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    await waitForServer(child);

    expect(existsSync(sessionPath)).toBe(true);
    const raw = readFileSync(sessionPath, 'utf8');
    expect(raw).not.toContain(sessionToken);
    expect(raw).not.toContain(`/mcp/${sessionToken}`);
    const session = JSON.parse(raw);
    expect(session).toEqual({
      format: 'wireframe-canvas-bridge-session/v2',
      pid: child.pid,
      port: targetPort,
      createdAt: expect.any(String),
      canvasUrl: expect.stringMatching(new RegExp(`^http://127\\.0\\.0\\.1:${targetPort}/\\?k=[A-Za-z0-9_-]+$`)),
      canvasWsUrl: `ws://127.0.0.1:${targetPort}/canvas`,
      canvasAccessKey: expect.stringMatching(/^[A-Za-z0-9_-]{24,128}$/)
    });
    expect(Number.isNaN(Date.parse(session.createdAt))).toBe(false);
    expect(new URL(session.canvasUrl).searchParams.get('k')).toBe(session.canvasAccessKey);

    const keyedUrl = new URL(session.canvasUrl);
    const canvas = await rawHttpRequest({ port: targetPort, path: `${keyedUrl.pathname}${keyedUrl.search}` });
    const wsConfig = canvasWsConfigFromHtml(canvas.body);
    expect(wsConfig.url).toBe(session.canvasWsUrl);
    expect(wsConfig.key).toBe(session.canvasAccessKey);

    if (process.platform !== 'win32') {
      expect(statSync(configDir).mode & 0o777).toBe(0o700);
      expect(statSync(sessionPath).mode & 0o777).toBe(0o600);
    }

    await stopAgentSpace(child);
    child = undefined;
    expect(existsSync(sessionPath)).toBe(false);

    const replacementPort = await getAvailablePort();
    child = spawn(process.execPath, ['scripts/wireframe-agent-space.mjs'], {
      cwd: root,
      env: { ...process.env, HOME: home, WIREFRAME_PORT: String(replacementPort), WIREFRAME_BRIDGE_TOKEN: sessionToken },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    await waitForServer(child);
    writeFileSync(sessionPath, `${JSON.stringify({ format: 'wireframe-canvas-bridge-session/v1', pid: child.pid, canvasUrl: 'foreign', canvasWsUrl: 'foreign' }, null, 2)}\n`, { mode: 0o600 });
    await stopAgentSpace(child);
    child = undefined;
    expect(existsSync(sessionPath)).toBe(true);
  } finally {
    await stopAgentSpace(child);
    rmSync(home, { recursive: true, force: true });
  }
}, 15000);

it('rotates unsafe bridge token storage instead of repairing it in place on POSIX systems', async () => {
  if (process.platform === 'win32') return;
  const home = mkdtempSync(join(tmpdir(), 'wireframe-agent-space-home-'));
  const configDir = join(home, '.config', 'wireframe');
  const tokenPath = join(configDir, 'agent-space.json');
  const targetPort = await getAvailablePort();
  let child;
  try {
    mkdirSync(configDir, { recursive: true });
    chmodSync(configDir, 0o777);
    const leakedToken = 'a'.repeat(32);
    writeFileSync(tokenPath, `${JSON.stringify({ format: 'wireframe-agent-space/v1', token: leakedToken }, null, 2)}\n`);
    chmodSync(tokenPath, 0o666);
    const env = { ...process.env, HOME: home, WIREFRAME_PORT: String(targetPort) };
    delete env.WIREFRAME_BRIDGE_TOKEN;
    child = spawn(process.execPath, ['scripts/wireframe-agent-space.mjs'], {
      cwd: root,
      env,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    await waitForServer(child);

    expect(statSync(configDir).mode & 0o777).toBe(0o700);
    expect(statSync(tokenPath).mode & 0o777).toBe(0o600);
    const rotated = JSON.parse(readFileSync(tokenPath, 'utf8'));
    expect(rotated.token).toMatch(/^[A-Za-z0-9_-]{24,128}$/);
    expect(rotated.token).not.toBe(leakedToken);
  } finally {
    await stopAgentSpace(child);
    rmSync(home, { recursive: true, force: true });
  }
});

it('replaces symlinked bridge token storage without trusting or mutating the target on POSIX systems', async () => {
  if (process.platform === 'win32') return;
  const home = mkdtempSync(join(tmpdir(), 'wireframe-agent-space-symlink-home-'));
  const configDir = join(home, '.config', 'wireframe');
  const tokenPath = join(configDir, 'agent-space.json');
  const targetPath = join(home, 'foreign-target.json');
  const targetToken = 'b'.repeat(32);
  const targetPort = await getAvailablePort();
  let child;
  try {
    mkdirSync(configDir, { recursive: true, mode: 0o700 });
    writeFileSync(targetPath, `${JSON.stringify({ format: 'wireframe-agent-space/v1', token: targetToken }, null, 2)}\n`, { mode: 0o600 });
    symlinkSync(targetPath, tokenPath);
    const env = { ...process.env, HOME: home, WIREFRAME_PORT: String(targetPort) };
    delete env.WIREFRAME_BRIDGE_TOKEN;
    child = spawn(process.execPath, ['scripts/wireframe-agent-space.mjs'], {
      cwd: root,
      env,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    await waitForServer(child);

    expect(lstatSync(tokenPath).isFile()).toBe(true);
    expect(lstatSync(tokenPath).isSymbolicLink()).toBe(false);
    const rotated = JSON.parse(readFileSync(tokenPath, 'utf8'));
    expect(rotated.token).not.toBe(targetToken);
    expect(JSON.parse(readFileSync(targetPath, 'utf8')).token).toBe(targetToken);
    expect(statSync(tokenPath).mode & 0o777).toBe(0o600);
  } finally {
    await stopAgentSpace(child);
    rmSync(home, { recursive: true, force: true });
  }
}, 10000);

it('stdio adapter rejects argv token leakage, validates generated config trust, and enforces loopback URLs', async () => {
  const exitResult = (child) => new Promise((resolve) => {
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.once('exit', (code) => resolve({ code, stderr }));
  });

  const argvChild = spawn(process.execPath, ['scripts/wireframe-mcp-stdio.mjs', `http://127.0.0.1:${port}/mcp/${token}`], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  const argvResult = await exitResult(argvChild);
  expect(argvResult.code).not.toBe(0);
  expect(argvResult.stderr).toContain('rejects tokenized URLs');
  expect(argvResult.stderr).toContain('process lists');

  const home = mkdtempSync(join(tmpdir(), 'wireframe-stdio-config-home-'));
  try {
    const configDir = join(home, '.config', 'wireframe');
    const configPath = join(configDir, 'mcp-config.generated.json');
    mkdirSync(configDir, { recursive: true });
    chmodSync(configDir, 0o700);
    writeFileSync(configPath, JSON.stringify({
      mcpServers: { wireframe: { url: `http://127.0.0.1:${port}/mcp/${token}`, transport: 'http' } }
    }), { mode: 0o600 });
    const env = { ...process.env, HOME: home };
    delete env.WIREFRAME_MCP_URL;
    const fallbackChild = spawn(process.execPath, ['scripts/wireframe-mcp-stdio.mjs'], {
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
      expect(stderr).not.toContain('rejects tokenized URLs');
    } finally {
      fallbackChild.kill('SIGKILL');
    }

    if (process.platform !== 'win32') {
      chmodSync(configPath, 0o644);
      const looseChild = spawn(process.execPath, ['scripts/wireframe-mcp-stdio.mjs'], {
        cwd: root,
        env,
        stdio: ['ignore', 'pipe', 'pipe']
      });
      const looseResult = await exitResult(looseChild);
      expect(looseResult.code).not.toBe(0);
      expect(looseResult.stderr).toContain('user-private');
      expect(looseResult.stderr).not.toContain('using the user-private generated config');
      chmodSync(configPath, 0o600);

      const targetPath = join(home, 'target-config.json');
      writeFileSync(targetPath, readFileSync(configPath), { mode: 0o600 });
      rmSync(configPath);
      symlinkSync(targetPath, configPath);
      const symlinkChild = spawn(process.execPath, ['scripts/wireframe-mcp-stdio.mjs'], {
        cwd: root,
        env,
        stdio: ['ignore', 'pipe', 'pipe']
      });
      const symlinkResult = await exitResult(symlinkChild);
      expect(symlinkResult.code).not.toBe(0);
      expect(symlinkResult.stderr).not.toContain('using the user-private generated config');

      rmSync(configPath, { force: true });
      writeFileSync(configPath, JSON.stringify({
        mcpServers: { wireframe: { url: `http://127.0.0.1:${port}/mcp/${token}`, transport: 'http' } }
      }), { mode: 0o600 });
      chmodSync(configDir, 0o777);
      const looseDirectoryChild = spawn(process.execPath, ['scripts/wireframe-mcp-stdio.mjs'], {
        cwd: root,
        env,
        stdio: ['ignore', 'pipe', 'pipe']
      });
      const looseDirectoryResult = await exitResult(looseDirectoryChild);
      expect(looseDirectoryResult.code).not.toBe(0);
      expect(looseDirectoryResult.stderr).not.toContain('using the user-private generated config');
    }
  } finally {
    rmSync(home, { recursive: true, force: true });
  }

  const remoteEnv = { ...process.env, WIREFRAME_MCP_URL: 'http://evil.example:4174/mcp/whatever' };
  const remoteChild = spawn(process.execPath, ['scripts/wireframe-mcp-stdio.mjs'], {
    cwd: root,
    env: remoteEnv,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  const remoteResult = await exitResult(remoteChild);
  expect(remoteResult.code).not.toBe(0);
  expect(remoteResult.stderr).toContain('loopback');
}, 15000);
