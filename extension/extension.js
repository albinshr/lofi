const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const path = require('path');

const BRIDGE_SESSION_FORMAT = 'lofi-canvas-bridge-session/v1';
const BRIDGE_SESSION_KEYS = ['format', 'pid', 'port', 'createdAt', 'canvasUrl', 'canvasWsUrl'];

let panel;

function bridgeSessionPath(home = os.homedir()) {
  return path.join(home, '.config', 'lofi', 'canvas-bridge.json');
}

function isLoopbackHostname(hostname) {
  const normalized = String(hostname).toLowerCase().replace(/^\[|\]$/g, '');
  return normalized === 'localhost' || normalized === '::1' || /^127(?:\.\d{1,3}){3}$/.test(normalized);
}

function parseLoopbackUrl(value, protocol) {
  if (typeof value !== 'string') return null;
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== protocol || url.username || url.password || !isLoopbackHostname(url.hostname)) return null;
  if (!/^\d+$/.test(url.port)) return null;
  const port = Number(url.port);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) return null;
  return { url, port };
}

function validateBridgeSession(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const keys = Object.keys(value);
  if (keys.length !== BRIDGE_SESSION_KEYS.length || !BRIDGE_SESSION_KEYS.every((key) => keys.includes(key))) return null;
  if (value.format !== BRIDGE_SESSION_FORMAT) return null;
  if (!Number.isInteger(value.pid) || value.pid <= 0) return null;
  if (!Number.isInteger(value.port) || value.port <= 0 || value.port > 65535) return null;
  if (typeof value.createdAt !== 'string' || Number.isNaN(Date.parse(value.createdAt))) return null;

  const canvas = parseLoopbackUrl(value.canvasUrl, 'http:');
  const canvasWs = parseLoopbackUrl(value.canvasWsUrl, 'ws:');
  if (!canvas || !canvasWs || canvas.port !== value.port || canvasWs.port !== value.port) return null;
  if ((canvas.url.pathname !== '/' && canvas.url.pathname !== '/lofi.html') || canvas.url.hash) return null;
  // The canvas URL carries exactly one query parameter: the per-process access
  // key written by the agent space. Extra parameters or a fragment are rejected.
  if (canvas.url.search !== '' && !/^\?k=[A-Za-z0-9_-]+$/.test(canvas.url.search)) return null;
  if (!/^\/canvas\/[A-Za-z0-9_-]+$/.test(canvasWs.url.pathname) || canvasWs.url.search || canvasWs.url.hash) return null;

  return {
    format: value.format,
    pid: value.pid,
    port: value.port,
    createdAt: value.createdAt,
    canvasUrl: value.canvasUrl,
    canvasWsUrl: value.canvasWsUrl
  };
}

function hasPrivateSessionFilePermissions(sessionPath) {
  if (process.platform === 'win32') return true;
  try {
    const stat = fs.statSync(sessionPath);
    if (!stat.isFile()) return false;
    if ((stat.mode & 0o077) !== 0) return false;
    if (typeof process.getuid === 'function' && stat.uid !== process.getuid()) return false;
    return true;
  } catch {
    return false;
  }
}

function readBridgeSession(sessionPath = bridgeSessionPath()) {
  try {
    // The session file discloses the per-process canvas access key and
    // bootstrap path, so only trust it when it is user-private on disk.
    if (!hasPrivateSessionFilePermissions(sessionPath)) return null;
    return validateBridgeSession(JSON.parse(fs.readFileSync(sessionPath, 'utf8')));
  } catch {
    return null;
  }
}

function injectBridgeConfig(html, canvasWsUrl) {
  const config = `<script>window.lofiAgentBridgeConfig=${JSON.stringify({ url: canvasWsUrl })};</script>`;
  const moduleIndex = html.indexOf('<script type="module">');
  if (moduleIndex >= 0) return `${html.slice(0, moduleIndex)}${config}\n${html.slice(moduleIndex)}`;
  return html.replace('</head>', `${config}\n</head>`);
}

function activate(context) {
  const openCanvas = () => {
    if (panel) {
      panel.reveal();
      return;
    }
    panel = vscode.window.createWebviewPanel(
      'lofi.canvas',
      'LoFi',
      vscode.ViewColumn.Beside,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: []
      }
    );
    panel.iconPath = vscode.Uri.joinPath(context.extensionUri, 'lofi-icon.png');
    panel.onDidDispose(() => {
      panel = undefined;
    });
    const htmlPath = path.join(context.extensionPath, 'lofi.html');
    const html = fs.readFileSync(htmlPath, 'utf8');
    const session = readBridgeSession();
    panel.webview.html = session ? injectBridgeConfig(html, session.canvasWsUrl) : html;
  };
  context.subscriptions.push(
    vscode.commands.registerCommand('lofi.openCanvas', openCanvas),
    vscode.commands.registerCommand('wireframe.openCanvas', openCanvas)
  );
}

function deactivate() {}

module.exports = {
  activate,
  deactivate,
  bridgeSessionPath,
  validateBridgeSession,
  readBridgeSession,
  injectBridgeConfig
};
