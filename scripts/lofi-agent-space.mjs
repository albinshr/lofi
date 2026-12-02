#!/usr/bin/env node
import { randomBytes, randomUUID } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { WebSocketServer } from 'ws';
import { createLofiMcpServer } from './lofi-mcp-core.mjs';

const port = Number(process.env.LOFI_PORT || process.env.PORT || 4174);
if (!Number.isInteger(port) || port <= 0 || port > 65535) {
  console.error(`invalid LOFI_PORT: ${process.env.LOFI_PORT || process.env.PORT}`);
  process.exit(1);
}

function loadBridgeToken() {
  if (process.env.LOFI_BRIDGE_TOKEN) return { value: process.env.LOFI_BRIDGE_TOKEN, persisted: false };
  const path = join(homedir(), '.config', 'lofi', 'agent-space.json');
  try {
    if (existsSync(path)) {
      const stored = JSON.parse(readFileSync(path, 'utf8'));
      if (typeof stored.token === 'string' && stored.token.length >= 24) return { value: stored.token, persisted: true, path };
    }
    const value = randomBytes(24).toString('base64url');
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    writeFileSync(path, `${JSON.stringify({ format: 'lofi-agent-space/v1', token: value }, null, 2)}\n`, { mode: 0o600 });
    chmodSync(path, 0o600);
    return { value, persisted: true, path };
  } catch (error) {
    console.error(`Could not persist the LoFi bridge token at ${path}: ${error instanceof Error ? error.message : String(error)}`);
    return { value: randomBytes(24).toString('base64url'), persisted: false };
  }
}

const bridgeToken = loadBridgeToken();
const token = bridgeToken.value;
const host = '127.0.0.1';
const canvasHttpPath = '/';
const canvasWsPath = `/canvas/${encodeURIComponent(token)}`;
const mcpPath = `/mcp/${encodeURIComponent(token)}`;
const invokePath = `/invoke/${encodeURIComponent(token)}`;
const canvasUrl = `http://${host}:${port}${canvasHttpPath}`;
const canvasWsUrl = `ws://${host}:${port}${canvasWsPath}`;
const mcpUrl = `http://${host}:${port}${mcpPath}`;
const standalonePath = fileURLToPath(new URL('../dist/lofi.html', import.meta.url));

const REMOTE_METHODS = new Set([
  'summary',
  'scene',
  'sceneWf',
  'sceneDiff',
  'selection',
  'viewport',
  'packet',
  'generate',
  'importWebsite',
  'importScene',
  'importWf',
  'replaceWf',
  'refine',
  'stagePatch',
  'cancelPreview',
  'previousVersion',
  'nextVersion',
  'compare',
  'revert',
  'approve',
  'implementationHandoff'
]);

let canvasSocket = null;
const pending = new Map();

function invokeCanvas(method, args = [], timeoutMs = 45000) {
  return new Promise((resolve, reject) => {
    if (!canvasSocket || canvasSocket.readyState !== 1) {
      reject(new Error(`No LoFi canvas is connected. Open ${canvasUrl} and keep it visible, then retry.`));
      return;
    }
    const id = randomUUID();
    const timeout = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`Canvas invocation timed out: ${method}`));
    }, timeoutMs);
    pending.set(id, { resolve, reject, timeout });
    canvasSocket.send(JSON.stringify({ type: 'invoke', id, method, args }), (error) => {
      if (!error) return;
      clearTimeout(timeout);
      pending.delete(id);
      reject(error);
    });
  });
}

function handleCanvasMessage(data) {
  let message;
  try {
    message = JSON.parse(String(data));
  } catch {
    return;
  }
  if (message.type !== 'result' || typeof message.id !== 'string') return;
  const entry = pending.get(message.id);
  if (!entry) return;
  pending.delete(message.id);
  clearTimeout(entry.timeout);
  if (message.ok) entry.resolve(message.value);
  else entry.reject(new Error(typeof message.error === 'string' ? message.error : 'Canvas invocation failed'));
}

function rejectPending(error) {
  for (const entry of pending.values()) {
    clearTimeout(entry.timeout);
    entry.reject(error);
  }
  pending.clear();
}

function connectCanvas(ws) {
  if (canvasSocket && canvasSocket.readyState === 1) {
    canvasSocket.close(4009, 'another LoFi canvas is already connected');
  }
  canvasSocket = ws;
  ws.on('message', handleCanvasMessage);
  ws.on('close', () => {
    if (canvasSocket !== ws) return;
    canvasSocket = null;
    rejectPending(new Error('LoFi canvas disconnected'));
  });
  ws.on('error', () => {});
  ws.send(JSON.stringify({ type: 'hello', format: 'lofi-agent-space/v1' }));
}

const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 * 1024 });

function injectedCanvasHtml() {
  if (!existsSync(standalonePath)) return null;
  const html = readFileSync(standalonePath, 'utf8');
  const config = `<script>window.lofiAgentBridgeConfig=${JSON.stringify({ url: canvasWsUrl })};</script>`;
  const moduleIndex = html.indexOf('<script type="module">');
  if (moduleIndex >= 0) return `${html.slice(0, moduleIndex)}${config}\n${html.slice(moduleIndex)}`;
  return html.replace('</head>', `${config}\n</head>`);
}

async function handleMcp(req, res) {
  const mcpServer = createLofiMcpServer(invokeCanvas);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
    enableDnsRebindingProtection: true,
    allowedHosts: [`${host}:${port}`, `localhost:${port}`],
    allowedOrigins: [`http://${host}:${port}`, `http://localhost:${port}`]
  });
  await mcpServer.connect(transport);
  res.on('close', () => {
    void transport.close().catch(() => {});
    void mcpServer.close().catch(() => {});
  });
  await transport.handleRequest(req, res);
}

function writeJson(res, status, value) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(value));
}

function readRequestBody(req, maxBytes = 16 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let text = '';
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('request body too large'));
        req.destroy();
        return;
      }
      text += chunk;
    });
    req.on('end', () => resolve(text));
    req.on('error', reject);
  });
}

async function handleInvoke(req, res) {
  try {
    const body = JSON.parse(await readRequestBody(req));
    const method = typeof body.method === 'string' ? body.method : '';
    const args = Array.isArray(body.args) ? body.args : [];
    if (!REMOTE_METHODS.has(method)) {
      writeJson(res, 403, { ok: false, error: `method ${method || '(missing)'} is not available over the agent bridge` });
      return;
    }
    const value = await invokeCanvas(method, args);
    writeJson(res, 200, { ok: true, value });
  } catch (error) {
    writeJson(res, 200, { ok: false, error: error instanceof Error ? error.message : String(error) });
  }
}

const server = createServer((req, res) => {
  void (async () => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? `${host}:${port}`}`);
    if (url.pathname === '/' || url.pathname === '/lofi.html') {
      const html = injectedCanvasHtml();
      if (!html) {
        res.writeHead(503, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('dist/lofi.html is missing. Run npm run build, then start the agent space again.');
        return;
      }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(html);
      return;
    }

    if (url.pathname === '/healthz') {
      writeJson(res, 200, { ok: true, canvasConnected: Boolean(canvasSocket && canvasSocket.readyState === 1) });
      return;
    }

    if (url.pathname === mcpPath) {
      if (req.method !== 'POST') {
        writeJson(res, 405, { jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed' }, id: null });
        return;
      }
      await handleMcp(req, res);
      return;
    }

    if (url.pathname === invokePath) {
      if (req.method !== 'POST') {
        writeJson(res, 405, { error: 'method not allowed' });
        return;
      }
      await handleInvoke(req, res);
      return;
    }

    writeJson(res, 404, { error: 'not found' });
  })().catch((error) => {
    if (!res.headersSent) writeJson(res, 500, { error: error instanceof Error ? error.message : String(error) });
    else res.end();
  });
});

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? `${host}:${port}`}`);
  if (!url.pathname.startsWith('/canvas/')) {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    if (url.pathname !== canvasWsPath) {
      ws.close(4008, 'invalid or expired LoFi bridge token');
      return;
    }
    connectCanvas(ws);
  });
});

const heartbeat = setInterval(() => {
  if (canvasSocket?.readyState === 1) canvasSocket.ping();
}, 30000);
heartbeat.unref();

server.on('error', (error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});

server.listen(port, host, () => {
  console.log(`LoFi canvas: ${canvasUrl}`);
  console.log(`MCP endpoint: ${mcpUrl}`);
  console.log(`Devin CLI: devin mcp add -s user lofi '${mcpUrl}'`);
  console.log(`Stdio adapter: node scripts/lofi-mcp-stdio.mjs '${mcpUrl}'`);
  if (bridgeToken.persisted && bridgeToken.path) console.log(`Bridge token: ${bridgeToken.path} (user-only, stable across restarts)`);
  console.log('Keep one canvas tab open. MCP agents can stage previews live; only the canvas Apply button applies them.');
  if (!existsSync(standalonePath)) console.log('Build missing: run npm run build and restart for the canvas UI.');
});

function shutdown() {
  server.close(() => process.exit(0));
  wss.close();
  if (canvasSocket) canvasSocket.close();
  setTimeout(() => process.exit(0), 500).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
