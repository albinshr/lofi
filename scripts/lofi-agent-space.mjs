#!/usr/bin/env node
import { randomBytes, randomUUID } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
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

function repairPrivateFilePermissions(path, label) {
  if (process.platform === 'win32') return;
  try {
    chmodSync(dirname(path), 0o700);
    if (existsSync(path)) chmodSync(path, 0o600);
    const directoryMode = statSync(dirname(path)).mode & 0o777;
    const fileMode = existsSync(path) ? statSync(path).mode & 0o777 : 0o600;
    if (directoryMode !== 0o700 || fileMode !== 0o600) {
      console.error(`Warning: ${label} permissions remain loose (directory ${directoryMode.toString(8)}, file ${fileMode.toString(8)}); expected 700/600`);
    }
  } catch (error) {
    console.error(`Warning: could not repair ${label} permissions: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function loadBridgeToken() {
  const path = join(homedir(), '.config', 'lofi', 'agent-space.json');
  if (process.env.LOFI_BRIDGE_TOKEN) {
    // An environment override does not make an existing persisted token harmless;
    // still repair its storage permissions when present.
    if (existsSync(path)) repairPrivateFilePermissions(path, 'LoFi bridge token');
    return { value: process.env.LOFI_BRIDGE_TOKEN, persisted: false };
  }
  try {
    if (existsSync(path)) {
      repairPrivateFilePermissions(path, 'LoFi bridge token');
      const stored = JSON.parse(readFileSync(path, 'utf8'));
      if (typeof stored.token === 'string' && stored.token.length >= 24) return { value: stored.token, persisted: true, path };
    }
    const value = randomBytes(24).toString('base64url');
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    writeFileSync(path, `${JSON.stringify({ format: 'lofi-agent-space/v1', token: value }, null, 2)}\n`, { mode: 0o600 });
    repairPrivateFilePermissions(path, 'LoFi bridge token');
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
// The canvas uses a random per-process bootstrap path. The long-lived MCP/agent
// bearer token is never embedded in canvas HTML or exposed to the browser bridge.
const canvasBootstrapToken = randomBytes(24).toString('base64url');
const canvasWsPath = `/canvas/${encodeURIComponent(canvasBootstrapToken)}`;
// The canvas access key gates the bridge-injected HTML. It is a random
// per-process secret printed only on this user's console and stored in the
// user-private session file; unkeyed requests never learn the /canvas/ path.
const canvasAccessKey = randomBytes(24).toString('base64url');
const mcpPath = `/mcp/${encodeURIComponent(token)}`;
const invokePath = `/invoke/${encodeURIComponent(token)}`;
const canvasUrl = `http://${host}:${port}${canvasHttpPath}?k=${encodeURIComponent(canvasAccessKey)}`;
const canvasWsUrl = `ws://${host}:${port}${canvasWsPath}`;
const mcpUrl = `http://${host}:${port}${mcpPath}`;
const allowedHostHeaders = new Set([`${host}:${port}`, `localhost:${port}`]);
const allowedBrowserOrigins = new Set([`http://${host}:${port}`, `http://localhost:${port}`]);
const standalonePath = fileURLToPath(new URL('../dist/lofi.html', import.meta.url));

function isAllowedHostHeader(value) {
  return typeof value === 'string' && allowedHostHeaders.has(value.toLowerCase());
}

function isAllowedBrowserOrigin(value) {
  return value === undefined || (typeof value === 'string' && allowedBrowserOrigins.has(value.toLowerCase()));
}

function isAllowedCanvasOrigin(value) {
  if (isAllowedBrowserOrigin(value)) return true;
  if (typeof value !== 'string') return false;
  // Desktop VS Code webviews use a vscode-webview origin rather than the
  // loopback canvas origin. The per-process bootstrap path remains the
  // browser secret; the session file that discloses it is user-private.
  try {
    return new URL(value).protocol === 'vscode-webview:';
  } catch {
    return false;
  }
}

function requestUrl(req) {
  // Host is validated separately before this is called. Use a fixed loopback base
  // so attacker-controlled Host syntax is never parsed into request routing.
  return new URL(req.url ?? '/', `http://${host}:${port}`);
}

function writeMcpConfigSnippet() {
  const path = join(homedir(), '.config', 'lofi', 'mcp-config.generated.json');
  try {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    const config = {
      mcpServers: {
        lofi: {
          url: mcpUrl,
          transport: 'http'
        }
      }
    };
    writeFileSync(path, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
    repairPrivateFilePermissions(path, 'LoFi MCP config snippet');
    return path;
  } catch (error) {
    console.error(`Could not write the LoFi MCP config snippet at ${path}: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

const bridgeSessionPath = join(homedir(), '.config', 'lofi', 'canvas-bridge.json');

function writeBridgeSessionFile() {
  try {
    mkdirSync(dirname(bridgeSessionPath), { recursive: true, mode: 0o700 });
    const session = {
      format: 'lofi-canvas-bridge-session/v1',
      pid: process.pid,
      port,
      createdAt: new Date().toISOString(),
      canvasUrl,
      canvasWsUrl
    };
    writeFileSync(bridgeSessionPath, `${JSON.stringify(session, null, 2)}\n`, { mode: 0o600 });
    repairPrivateFilePermissions(bridgeSessionPath, 'LoFi canvas bridge session');
    return bridgeSessionPath;
  } catch (error) {
    console.error(`Could not write the LoFi canvas bridge session at ${bridgeSessionPath}: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

function removeBridgeSessionFile() {
  try {
    if (!existsSync(bridgeSessionPath)) return;
    const stored = JSON.parse(readFileSync(bridgeSessionPath, 'utf8'));
    if (stored?.format === 'lofi-canvas-bridge-session/v1'
      && stored?.pid === process.pid
      && stored?.canvasUrl === canvasUrl
      && stored?.canvasWsUrl === canvasWsUrl) {
      rmSync(bridgeSessionPath, { force: true });
    }
  } catch {
    // Shutdown must remain best-effort and fast. A missing or malformed session
    // file is already safe because the random bootstrap URL dies with this process.
  }
}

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
  'implementationHandoff',
  'intentNotes',
  'pendingIntentNotes'
]);

let canvasSocket = null;
const connectingCanvasSockets = new Set();
const pending = new Map();

function noCanvasError() {
  if (connectingCanvasSockets.size > 0) {
    return new Error('A LoFi canvas socket is connected but has not completed the lofi-canvas-bridge/v1 ready handshake; invocation refused');
  }
  return new Error(`No authenticated LoFi canvas is connected. Open ${canvasUrl} and keep it visible, then retry.`);
}

function invokeCanvas(method, args = [], timeoutMs = 45000) {
  return new Promise((resolve, reject) => {
    if (!canvasSocket || canvasSocket.readyState !== 1) {
      reject(noCanvasError());
      return;
    }
    const socket = canvasSocket;
    const id = randomUUID();
    const timeout = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`Canvas invocation timed out: ${method}`));
    }, timeoutMs);
    pending.set(id, { resolve, reject, timeout, socket });
    socket.send(JSON.stringify({ type: 'invoke', id, method, args }), (error) => {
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

function rejectPendingForSocket(socket, error) {
  for (const [id, entry] of pending) {
    if (entry.socket !== socket) continue;
    pending.delete(id);
    clearTimeout(entry.timeout);
    entry.reject(error);
  }
}

function activateCanvas(ws) {
  const displaced = canvasSocket;
  if (displaced && displaced !== ws) {
    canvasSocket = null;
    rejectPendingForSocket(displaced, new Error('LoFi canvas disconnected: another canvas connected'));
    displaced.close(4009, 'another LoFi canvas is already connected');
  }
  canvasSocket = ws;
}

function isCanvasReadyMessage(message) {
  return message?.type === 'ready' && message?.format === 'lofi-canvas-bridge/v1';
}

// A socket that never completes the ready handshake is reaped so a stalled
// or hostile loopback client cannot hold the connecting slot open forever.
const canvasReadyTimeoutMs = Number(process.env.LOFI_CANVAS_READY_TIMEOUT_MS || 7500);

function connectCanvas(ws) {
  let authorized = false;
  connectingCanvasSockets.add(ws);
  const readyTimer = setTimeout(() => {
    if (!authorized) ws.close(4001, 'lofi-canvas-bridge/v1 ready handshake timed out');
  }, canvasReadyTimeoutMs);
  ws.on('message', (data) => {
    if (authorized) {
      handleCanvasMessage(data);
      return;
    }
    let message;
    try {
      message = JSON.parse(String(data));
    } catch {
      clearTimeout(readyTimer);
      ws.close(4001, 'expected lofi-canvas-bridge/v1 ready handshake');
      return;
    }
    if (!isCanvasReadyMessage(message)) {
      clearTimeout(readyTimer);
      ws.close(4001, 'expected lofi-canvas-bridge/v1 ready handshake');
      return;
    }
    authorized = true;
    clearTimeout(readyTimer);
    connectingCanvasSockets.delete(ws);
    activateCanvas(ws);
  });
  ws.on('close', () => {
    clearTimeout(readyTimer);
    connectingCanvasSockets.delete(ws);
    if (canvasSocket !== ws) return;
    canvasSocket = null;
    rejectPendingForSocket(ws, new Error('LoFi canvas disconnected'));
  });
  ws.on('error', () => {});
  ws.send(JSON.stringify({ type: 'hello', format: 'lofi-agent-space/v1' }));
}

const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 * 1024 });

function staticCanvasHtml() {
  if (!existsSync(standalonePath)) return null;
  return readFileSync(standalonePath, 'utf8');
}

function injectCanvasHtml(html) {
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
    if (!isAllowedHostHeader(req.headers.host)) {
      writeJson(res, 403, { error: `invalid Host header; use ${host}:${port} or localhost:${port}` });
      return;
    }
    const url = requestUrl(req);
    if (url.pathname === '/' || url.pathname === '/lofi.html') {
      const staticHtml = staticCanvasHtml();
      if (!staticHtml) {
        res.writeHead(503, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('dist/lofi.html is missing. Run npm run build, then start the agent space again.');
        return;
      }
      // Only an exact key match receives the bridge-injected HTML. Unkeyed or
      // wrong-key requests get the uninjected static build, which carries no
      // /canvas/ bootstrap path and no credentials.
      const html = url.searchParams.get('k') === canvasAccessKey ? injectCanvasHtml(staticHtml) : staticHtml;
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
      // /invoke is the trusted-local stdio adapter control channel. It is protected
      // by the same loopback Host validation as every route plus the stable agent
      // token embedded in this path; browser callers must also use a loopback Origin.
      if (!isAllowedBrowserOrigin(req.headers.origin)) {
        writeJson(res, 403, { error: `invalid Origin header; use http://${host}:${port} or http://localhost:${port}` });
        return;
      }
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

function rejectUpgrade(socket, message) {
  socket.end(`HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${message}`);
}

server.on('upgrade', (req, socket, head) => {
  if (!isAllowedHostHeader(req.headers.host)) {
    rejectUpgrade(socket, `invalid Host header; use ${host}:${port} or localhost:${port}`);
    return;
  }
  if (!isAllowedCanvasOrigin(req.headers.origin)) {
    rejectUpgrade(socket, `invalid Origin header; use the loopback canvas or a VS Code webview`);
    return;
  }
  const url = requestUrl(req);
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
  if (error && typeof error === 'object' && error.code === 'EADDRINUSE') {
    const alternatePort = port === 4174 ? 4175 : 4174;
    console.error(`Port ${port} is already in use on ${host}. Another LoFi agent space may already be running; open ${canvasUrl} or stop the existing process. To start a separate instance: LOFI_PORT=${alternatePort} npm run agent-space`);
  } else {
    console.error(error instanceof Error ? error.message : String(error));
  }
  process.exit(1);
});

server.listen(port, host, () => {
  const mcpConfigPath = writeMcpConfigSnippet();
  const sessionPath = writeBridgeSessionFile();
  console.log(`LoFi canvas: ${canvasUrl}`);
  console.log(`MCP endpoint: ${mcpUrl}`);
  console.log(`Devin CLI: devin mcp add -s user lofi '${mcpUrl}'`);
  console.log('Stdio adapter: node scripts/lofi-mcp-stdio.mjs (reads the generated user-private MCP config; avoid passing the tokenized URL as an argument)');
  if (mcpConfigPath) console.log(`MCP config snippet: ${mcpConfigPath}`);
  if (sessionPath) console.log(`Canvas bridge session: ${sessionPath}`);
  if (bridgeToken.persisted && bridgeToken.path) console.log(`Bridge token: ${bridgeToken.path} (user-only, stable across restarts)`);
  console.log('Keep one canvas tab open. MCP agents can stage previews live; only the canvas Apply button applies them.');
  if (!existsSync(standalonePath)) console.log('Build missing: run npm run build and restart for the canvas UI.');
});

function shutdown() {
  removeBridgeSessionFile();
  server.close(() => process.exit(0));
  wss.close();
  if (canvasSocket) canvasSocket.close();
  setTimeout(() => process.exit(0), 500).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
