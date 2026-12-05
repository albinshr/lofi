#!/usr/bin/env node
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { WebSocketServer } from 'ws';
import { createWireframeMcpServer } from './wireframe-mcp-core.mjs';

const port = Number(process.env.WIREFRAME_PORT || process.env.LOFI_PORT || process.env.PORT || 4174);
if (!Number.isInteger(port) || port <= 0 || port > 65535) {
  console.error(`invalid WIREFRAME_PORT: ${process.env.WIREFRAME_PORT || process.env.LOFI_PORT || process.env.PORT}`);
  process.exit(1);
}

function privateOwnershipUnavailable() {
  return process.platform === 'win32' || typeof process.getuid !== 'function';
}

function inspectPrivateFile(path) {
  try {
    const stat = lstatSync(path);
    if (!stat.isFile()) return { exists: true, trusted: false, reason: 'not a regular file' };
    if (!privateOwnershipUnavailable()) {
      if (stat.uid !== process.getuid()) return { exists: true, trusted: false, reason: 'foreign-owned' };
      if ((stat.mode & 0o077) !== 0) return { exists: true, trusted: false, reason: 'group/other permissions are set' };
    }
    return { exists: true, trusted: true, stat };
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ENOENT') return { exists: false, trusted: false };
    return { exists: true, trusted: false, reason: error instanceof Error ? error.message : String(error) };
  }
}

function inspectPrivateDirectory(path) {
  try {
    const stat = lstatSync(path);
    if (!stat.isDirectory()) return { exists: true, trusted: false, reason: 'not a regular directory' };
    if (!privateOwnershipUnavailable()) {
      if (stat.uid !== process.getuid()) return { exists: true, trusted: false, reason: 'foreign-owned' };
      if ((stat.mode & 0o077) !== 0) return { exists: true, trusted: false, reason: 'group/other permissions are set' };
    }
    return { exists: true, trusted: true, stat };
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ENOENT') return { exists: false, trusted: false };
    return { exists: true, trusted: false, reason: error instanceof Error ? error.message : String(error) };
  }
}

function ensurePrivateDirectory(path) {
  mkdirSync(path, { recursive: true, mode: 0o700 });
  if (process.platform === 'win32') return;
  const stat = lstatSync(path);
  if (!stat.isDirectory()) throw new Error(`${path} is not a regular directory`);
  if (typeof process.getuid === 'function' && stat.uid !== process.getuid()) throw new Error(`${path} is foreign-owned`);
  chmodSync(path, 0o700);
}

function writePrivateFileAtomic(path, text) {
  ensurePrivateDirectory(dirname(path));
  const temporaryPath = `${path}.${process.pid}.${randomBytes(8).toString('hex')}.tmp`;
  try {
    writeFileSync(temporaryPath, text, { mode: 0o600, flag: 'wx' });
    if (process.platform === 'win32' && existsSync(path)) {
      // Windows rename cannot replace an existing file on every filesystem. The
      // lstat check prevents following a symlink; removing the link itself is safe.
      const existing = lstatSync(path);
      if (!existing.isFile()) throw new Error(`refusing to replace non-file at ${path}`);
      rmSync(path, { force: true });
    }
    renameSync(temporaryPath, path);
  } finally {
    rmSync(temporaryPath, { force: true });
  }
}

function writePrivateJsonFile(path, value) {
  writePrivateFileAtomic(path, `${JSON.stringify(value, null, 2)}\n`);
}

function readTrustedPrivateJson(path, label) {
  const inspected = inspectPrivateFile(path);
  if (!inspected.exists) return { missing: true, value: null };
  if (!inspected.trusted) {
    console.error(`Warning: not trusting ${label} at ${path}: ${inspected.reason}`);
    return { missing: false, untrusted: true, value: null };
  }
  try {
    return { missing: false, untrusted: false, value: JSON.parse(readFileSync(path, 'utf8')) };
  } catch {
    console.error(`Warning: not trusting malformed ${label} at ${path}`);
    return { missing: false, untrusted: true, value: null };
  }
}

function rotateUntrustedBridgeTokenFile(path) {
  if (!existsSync(path)) return;
  const inspected = inspectPrivateFile(path);
  const directory = inspectPrivateDirectory(dirname(path));
  if (inspected.trusted && directory.trusted) return;
  try {
    const replacement = randomBytes(24).toString('base64url');
    writePrivateJsonFile(path, { format: 'wireframe-agent-space/v1', token: replacement });
    const reason = inspected.trusted
      ? `containing directory ${directory.reason ?? 'untrusted'}`
      : (inspected.reason ?? 'untrusted file');
    console.error(`Warning: rotated the persisted wireframe bridge token because its previous storage was unsafe (${reason})`);
  } catch (error) {
    console.error(`Warning: could not rotate unsafe wireframe bridge token storage: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function loadBridgeToken() {
  const path = join(homedir(), '.config', 'wireframe', 'agent-space.json');
  const bridgeTokenOverride = process.env.WIREFRAME_BRIDGE_TOKEN ?? process.env.LOFI_BRIDGE_TOKEN;
  if (bridgeTokenOverride) {
    // An environment override does not make unsafe persisted token storage
    // harmless. Rotate unsafe storage rather than reusing or repairing it in place.
    rotateUntrustedBridgeTokenFile(path);
    return { value: bridgeTokenOverride, persisted: false };
  }
  try {
    const directory = inspectPrivateDirectory(dirname(path));
    const fileInspection = inspectPrivateFile(path);
    const stored = directory.trusted
      ? readTrustedPrivateJson(path, 'wireframe bridge token')
      : {
          missing: !fileInspection.exists,
          untrusted: fileInspection.exists,
          value: null
        };
    if (!directory.trusted && fileInspection.exists) {
      console.error(`Warning: not trusting wireframe bridge token at ${path}: containing directory is ${directory.reason ?? 'untrusted'}`);
    }
    if (!stored.missing && !stored.untrusted && typeof stored.value?.token === 'string' && stored.value.token.length >= 24) {
      return { value: stored.value.token, persisted: true, path };
    }
    if (stored.missing) {
      const legacyPath = join(homedir(), '.config', 'lofi', 'agent-space.json');
      const legacyDirectory = inspectPrivateDirectory(dirname(legacyPath));
      const legacyStored = legacyDirectory.trusted
        ? readTrustedPrivateJson(legacyPath, 'legacy lofi bridge token')
        : { missing: true, untrusted: false, value: null };
      if (!legacyStored.missing && !legacyStored.untrusted && typeof legacyStored.value?.token === 'string' && legacyStored.value.token.length >= 24) {
        return { value: legacyStored.value.token, persisted: true, path: legacyPath };
      }
    }
    const value = randomBytes(24).toString('base64url');
    writePrivateJsonFile(path, { format: 'wireframe-agent-space/v1', token: value });
    if (!stored.missing) console.error('Warning: rotated the persisted wireframe bridge token because the existing file was unsafe or malformed');
    return { value, persisted: true, path };
  } catch (error) {
    console.error(`Could not persist the wireframe bridge token at ${path}: ${error instanceof Error ? error.message : String(error)}`);
    return { value: randomBytes(24).toString('base64url'), persisted: false };
  }
}

const bridgeToken = loadBridgeToken();
const token = bridgeToken.value;
const host = '127.0.0.1';
const canvasHttpPath = '/';
// The websocket path is fixed and nonsecret. The random per-process canvas key
// is carried separately in bridge config and proven with mutual HMAC challenge
// responses; it is never used as a bearer token in the websocket path.
const canvasWsPath = '/canvas';
const canvasAccessKey = randomBytes(24).toString('base64url');
const mcpPath = `/mcp/${encodeURIComponent(token)}`;
const invokePath = `/invoke/${encodeURIComponent(token)}`;
const canvasEventsPath = `/events/${encodeURIComponent(token)}`;
const canvasUrl = `http://${host}:${port}${canvasHttpPath}?k=${encodeURIComponent(canvasAccessKey)}`;
const canvasWsUrl = `ws://${host}:${port}${canvasWsPath}`;
const mcpUrl = `http://${host}:${port}${mcpPath}`;
const allowedHostHeaders = new Set([`${host}:${port}`, `localhost:${port}`]);
const allowedBrowserOrigins = new Set([`http://${host}:${port}`, `http://localhost:${port}`]);
const standalonePath = fileURLToPath(new URL('../dist/wireframe.html', import.meta.url));
const stdioAdapterPath = fileURLToPath(new URL('./wireframe-mcp-stdio.mjs', import.meta.url));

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
  // loopback canvas origin. Mutual HMAC proof remains mandatory for them too.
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
  const path = join(homedir(), '.config', 'wireframe', 'mcp-config.generated.json');
  try {
    writePrivateJsonFile(path, {
      mcpServers: {
        wireframe: {
          url: mcpUrl,
          transport: 'http'
        }
      }
    });
    return path;
  } catch (error) {
    console.error(`Could not write the wireframe MCP config snippet at ${path}: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

const bridgeSessionPath = join(homedir(), '.config', 'wireframe', 'canvas-bridge.json');
const bridgeSessionFormat = 'wireframe-canvas-bridge-session/v2';

function bridgeSession() {
  return {
    format: bridgeSessionFormat,
    pid: process.pid,
    port,
    createdAt: new Date().toISOString(),
    canvasUrl,
    canvasWsUrl,
    canvasAccessKey
  };
}

function writeBridgeSessionFile() {
  try {
    writePrivateJsonFile(bridgeSessionPath, bridgeSession());
    return bridgeSessionPath;
  } catch (error) {
    console.error(`Could not write the wireframe canvas bridge session at ${bridgeSessionPath}: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

function removeBridgeSessionFile() {
  try {
    const stat = lstatSync(bridgeSessionPath);
    if (!stat.isFile()) return;
    const stored = JSON.parse(readFileSync(bridgeSessionPath, 'utf8'));
    const expected = bridgeSession();
    if (stored?.format === bridgeSessionFormat
      && stored?.pid === process.pid
      && stored?.canvasUrl === expected.canvasUrl
      && stored?.canvasWsUrl === expected.canvasWsUrl
      && stored?.canvasAccessKey === expected.canvasAccessKey) {
      rmSync(bridgeSessionPath, { force: true });
    }
  } catch {
    // Shutdown must remain best-effort and fast. A missing or malformed session
    // file is already safe because the random access key dies with this process.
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
  'implementationHandoff',
  'intentNotes',
  'pendingIntentNotes'
]);

let canvasSocket = null;
let lastCanvasAttemptSurface = null;
let authenticatedCanvasSurface = null;
const canvasEventSubscribers = new Set();
const connectingCanvasSockets = new Set();
const pending = new Map();
const configuredMaxUnreadyCanvasSockets = Number(process.env.WIREFRAME_MAX_UNREADY_CANVAS_SOCKETS || process.env.LOFI_MAX_UNREADY_CANVAS_SOCKETS || 16);
const maxUnreadyCanvasSockets = Number.isInteger(configuredMaxUnreadyCanvasSockets) && configuredMaxUnreadyCanvasSockets > 0
  ? configuredMaxUnreadyCanvasSockets
  : 16;

function publishCanvasEvent(event, payload) {
  if (typeof event !== 'string' || !/^[A-Za-z][A-Za-z0-9_-]{0,79}$/.test(event)) return;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return;
  const body = JSON.stringify({
    format: 'wireframe-canvas-event/v1',
    event,
    payload,
    at: new Date().toISOString()
  });
  if (body.length > 64 * 1024) return;
  for (const res of canvasEventSubscribers) {
    res.write(`data: ${body}\n\n`);
  }
}

function canvasSurfaceName(req) {
  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin) {
    try {
      if (new URL(origin).protocol === 'vscode-webview:') return 'IDE webview';
    } catch {
      return 'unsupported browser origin';
    }
    if (isAllowedBrowserOrigin(origin)) return 'browser canvas';
    return 'unsupported browser origin';
  }
  return 'non-browser websocket client';
}

function noCanvasError() {
  const surface = lastCanvasAttemptSurface ? ` Surface tried: ${lastCanvasAttemptSurface}.` : ' No canvas surface has connected yet.';
  const guidance = ' Supported live surfaces: an external browser or a validated IDE webview. For Devin, use npm run devin-space; Devin browser preview is not supported for live MCP control. Keep the canvas visible, then retry.';
  if (connectingCanvasSockets.size > 0) {
    return new Error(`A wireframe canvas socket is connected but has not completed mutual wireframe-canvas-bridge/v2 authentication; invocation refused.${surface}${guidance}`);
  }
  return new Error(`No authenticated wireframe canvas is connected.${surface}${guidance}`);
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
  if (message.type === 'event') {
    publishCanvasEvent(message.event, message.payload);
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
    rejectPendingForSocket(displaced, new Error('wireframe canvas disconnected: another canvas connected'));
    displaced.close(4009, 'another wireframe canvas is already connected');
  }
  canvasSocket = ws;
}

function hmacSha256Hex(secret, message) {
  return createHmac('sha256', secret).update(message).digest('hex');
}

function equalHex(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string' || !/^[0-9a-f]{64}$/.test(left) || !/^[0-9a-f]{64}$/.test(right)) return false;
  return timingSafeEqual(Buffer.from(left, 'hex'), Buffer.from(right, 'hex'));
}

function validNonce(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{24,128}$/.test(value);
}

function serverProof(clientNonce, serverNonce) {
  return hmacSha256Hex(canvasAccessKey, `wireframe-canvas-server/v2\n${clientNonce}\n${serverNonce}`);
}

function clientProof(serverNonce, clientNonce) {
  return hmacSha256Hex(canvasAccessKey, `wireframe-canvas-client/v2\n${serverNonce}\n${clientNonce}`);
}

// A socket that never completes mutual authentication is reaped so a stalled
// or hostile loopback client cannot hold the connecting slots open forever.
const configuredCanvasReadyTimeoutMs = Number(process.env.WIREFRAME_CANVAS_READY_TIMEOUT_MS || process.env.LOFI_CANVAS_READY_TIMEOUT_MS || 7500);
const canvasReadyTimeoutMs = Number.isFinite(configuredCanvasReadyTimeoutMs) && configuredCanvasReadyTimeoutMs > 0
  ? configuredCanvasReadyTimeoutMs
  : 7500;

function closeAndTerminateUnready(ws, code, reason) {
  try {
    ws.close(code, reason);
  } catch {
    // The terminate timer below is the hard stop even if close cannot be sent.
  }
  const terminateTimer = setTimeout(() => {
    if (ws.readyState !== 3) ws.terminate();
  }, 100);
  terminateTimer.unref?.();
}

function connectCanvas(ws, surface) {
  ws.on('error', () => {});
  if (connectingCanvasSockets.size >= maxUnreadyCanvasSockets) {
    closeAndTerminateUnready(ws, 4013, 'too many unauthenticated wireframe canvas sockets');
    return;
  }

  let authorized = false;
  let clientNonce = null;
  const serverNonce = randomBytes(24).toString('base64url');
  connectingCanvasSockets.add(ws);

  const failHandshake = (code, reason) => {
    clearTimeout(readyTimer);
    closeAndTerminateUnready(ws, code, reason);
  };
  const readyTimer = setTimeout(() => {
    if (!authorized) {
      closeAndTerminateUnready(ws, 4001, 'wireframe-canvas-bridge/v2 mutual authentication timed out');
    }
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
      failHandshake(4001, 'expected wireframe-canvas-bridge/v2 mutual authentication');
      return;
    }

    if (!clientNonce) {
      if (message?.type !== 'client-hello'
        || message?.format !== 'wireframe-canvas-bridge/v2'
        || message?.api !== 'wireframe-host-api/v1'
        || !validNonce(message?.nonce)) {
        failHandshake(4001, 'expected wireframe-canvas-bridge/v2 client hello');
        return;
      }
      clientNonce = message.nonce;
      ws.send(JSON.stringify({
        type: 'server-auth',
        format: 'wireframe-canvas-bridge/v2',
        proof: serverProof(clientNonce, serverNonce)
      }));
      return;
    }

    if (message?.type !== 'ready'
      || message?.format !== 'wireframe-canvas-bridge/v2'
      || message?.api !== 'wireframe-host-api/v1'
      || !equalHex(message?.proof, clientProof(serverNonce, clientNonce))) {
      failHandshake(4003, 'invalid wireframe-canvas-bridge/v2 key proof');
      return;
    }

    authorized = true;
    authenticatedCanvasSurface = surface;
    clearTimeout(readyTimer);
    connectingCanvasSockets.delete(ws);
    activateCanvas(ws);
    ws.send(JSON.stringify({ type: 'authenticated', format: 'wireframe-canvas-bridge/v2' }));
  });
  ws.on('close', () => {
    clearTimeout(readyTimer);
    connectingCanvasSockets.delete(ws);
    if (canvasSocket !== ws) return;
    canvasSocket = null;
    rejectPendingForSocket(ws, new Error('wireframe canvas disconnected'));
  });
  ws.send(JSON.stringify({ type: 'hello', format: 'wireframe-agent-space/v2', nonce: serverNonce }));
}

const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 * 1024 });

function staticCanvasHtml() {
  if (!existsSync(standalonePath)) return null;
  return readFileSync(standalonePath, 'utf8');
}

function injectCanvasHtml(html) {
  const config = `<script>window.wireframeAgentBridgeConfig=${JSON.stringify({ url: canvasWsUrl, key: canvasAccessKey })};</script>`;
  const moduleIndex = html.indexOf('<script type="module">');
  if (moduleIndex >= 0) return `${html.slice(0, moduleIndex)}${config}\n${html.slice(moduleIndex)}`;
  return html.replace('</head>', `${config}\n</head>`);
}

async function handleMcp(req, res) {
  const mcpServer = createWireframeMcpServer(invokeCanvas);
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
    if (url.pathname === '/' || url.pathname === '/wireframe.html') {
      const staticHtml = staticCanvasHtml();
      if (!staticHtml) {
        res.writeHead(503, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('dist/wireframe.html is missing. Run npm run build, then start the agent space again.');
        return;
      }
      // Only an exact key match receives the bridge-injected HTML. Unkeyed or
      // wrong-key requests get the uninjected static build, which carries no
      // websocket config and no credentials.
      const html = url.searchParams.get('k') === canvasAccessKey ? injectCanvasHtml(staticHtml) : staticHtml;
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(html);
      return;
    }

    if (url.pathname === '/healthz') {
      writeJson(res, 200, {
        ok: true,
        canvasConnected: Boolean(canvasSocket && canvasSocket.readyState === 1),
        canvasSurface: canvasSocket && canvasSocket.readyState === 1 ? authenticatedCanvasSurface : null,
        lastCanvasSurface: lastCanvasAttemptSurface
      });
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

    if (url.pathname === canvasEventsPath) {
      if (!isAllowedBrowserOrigin(req.headers.origin)) {
        writeJson(res, 403, { error: `invalid Origin header; use http://${host}:${port} or http://localhost:${port}` });
        return;
      }
      if (req.method !== 'GET') {
        writeJson(res, 405, { error: 'method not allowed' });
        return;
      }
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-store',
        connection: 'keep-alive',
        'x-accel-buffering': 'no'
      });
      res.write(': wireframe canvas event stream\n\n');
      canvasEventSubscribers.add(res);
      req.on('close', () => canvasEventSubscribers.delete(res));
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

function rejectUpgrade(socket, message, status = '403 Forbidden') {
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${message}`);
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
  if (url.pathname !== canvasWsPath || url.search || url.hash) {
    rejectUpgrade(socket, 'invalid wireframe canvas websocket path', '404 Not Found');
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    const surface = canvasSurfaceName(req);
    lastCanvasAttemptSurface = surface;
    connectCanvas(ws, surface);
  });
});

const heartbeat = setInterval(() => {
  if (canvasSocket?.readyState === 1) canvasSocket.ping();
  for (const res of canvasEventSubscribers) res.write(': heartbeat\n\n');
}, 30000);
heartbeat.unref();

server.on('error', (error) => {
  if (error && typeof error === 'object' && error.code === 'EADDRINUSE') {
    const alternatePort = port === 4174 ? 4175 : 4174;
    console.error(`Port ${port} is already in use on ${host}. Another wireframe agent space may already be running; open the canvas URL printed by that process or stop it. To start a separate instance: WIREFRAME_PORT=${alternatePort} npm run agent-space`);
  } else {
    console.error(error instanceof Error ? error.message : String(error));
  }
  process.exit(1);
});

server.listen(port, host, () => {
  const mcpConfigPath = writeMcpConfigSnippet();
  const sessionPath = writeBridgeSessionFile();
  console.log(`wireframe canvas: ${canvasUrl}`);
  console.log('MCP endpoint: ready (tokenized URL is in the user-private generated config, not printed here)');
  console.log('Canvas events: ready (derive /events/<token> from the private configured /mcp/<token> URL)');
  console.log(`Devin CLI: devin mcp add -s user wireframe -- node "${stdioAdapterPath}"`);
  console.log('Stdio adapter: node scripts/wireframe-mcp-stdio.mjs (reads the generated user-private MCP config or WIREFRAME_MCP_URL; tokenized argv URLs are rejected)');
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
  for (const res of canvasEventSubscribers) res.end();
  canvasEventSubscribers.clear();
  setTimeout(() => process.exit(0), 500).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
