const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const path = require('path');

const BRIDGE_SESSION_FORMAT = 'wireframe-canvas-bridge-session/v2';
const BRIDGE_SESSION_KEYS = ['format', 'pid', 'port', 'createdAt', 'canvasUrl', 'canvasWsUrl', 'canvasAccessKey'];

let panel;

function bridgeSessionPath(home = os.homedir()) {
  return path.join(home, '.config', 'wireframe', 'canvas-bridge.json');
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
  if (typeof value.canvasAccessKey !== 'string' || !/^[A-Za-z0-9_-]{16,128}$/.test(value.canvasAccessKey)) return null;

  const canvas = parseLoopbackUrl(value.canvasUrl, 'http:');
  const canvasWs = parseLoopbackUrl(value.canvasWsUrl, 'ws:');
  if (!canvas || !canvasWs || canvas.port !== value.port || canvasWs.port !== value.port) return null;
  if ((canvas.url.pathname !== '/' && canvas.url.pathname !== '/wireframe.html') || canvas.url.hash) return null;
  // The canvas URL carries exactly one query parameter: the per-process access
  // key written by the agent space. The websocket path is fixed and nonsecret.
  if (!/^\?k=[A-Za-z0-9_-]+$/.test(canvas.url.search)) return null;
  if (canvas.url.searchParams.get('k') !== value.canvasAccessKey) return null;
  if (canvasWs.url.pathname !== '/canvas' || canvasWs.url.search || canvasWs.url.hash) return null;

  return {
    format: value.format,
    pid: value.pid,
    port: value.port,
    createdAt: value.createdAt,
    canvasUrl: value.canvasUrl,
    canvasWsUrl: value.canvasWsUrl,
    canvasAccessKey: value.canvasAccessKey
  };
}

function hasPrivateSessionFilePermissions(sessionPath) {
  if (process.platform === 'win32') {
    try {
      return fs.lstatSync(sessionPath).isFile() && fs.lstatSync(path.dirname(sessionPath)).isDirectory();
    } catch {
      return false;
    }
  }
  try {
    const stat = fs.lstatSync(sessionPath);
    const directoryStat = fs.lstatSync(path.dirname(sessionPath));
    if (!stat.isFile() || !directoryStat.isDirectory()) return false;
    if ((stat.mode & 0o077) !== 0 || (directoryStat.mode & 0o077) !== 0) return false;
    if (typeof process.getuid === 'function' && (stat.uid !== process.getuid() || directoryStat.uid !== process.getuid())) return false;
    return true;
  } catch {
    return false;
  }
}

function readBridgeSession(sessionPath = bridgeSessionPath()) {
  try {
    // The session file discloses the per-process canvas access key, so only
    // trust a regular user-private file owned by this user.
    if (!hasPrivateSessionFilePermissions(sessionPath)) return null;
    return validateBridgeSession(JSON.parse(fs.readFileSync(sessionPath, 'utf8')));
  } catch {
    return null;
  }
}

function injectBridgeConfig(html, canvasWsUrl, canvasAccessKey) {
  const config = `<script>window.wireframeAgentBridgeConfig=${JSON.stringify({ url: canvasWsUrl, key: canvasAccessKey })};</script>`;
  const moduleIndex = html.indexOf('<script type="module">');
  if (moduleIndex >= 0) return `${html.slice(0, moduleIndex)}${config}\n${html.slice(moduleIndex)}`;
  return html.replace('</head>', `${config}\n</head>`);
}

function activate(context) {
  const htmlPath = path.join(context.extensionPath, 'wireframe.html');
  const loadCanvasHtml = () => {
    // Read and validate the session on every explicit Open Canvas command. This
    // re-injects fresh mutual-auth credentials after an agent-space restart even
    // when the webview panel itself survived.
    const html = fs.readFileSync(htmlPath, 'utf8');
    const session = readBridgeSession();
    return session ? injectBridgeConfig(html, session.canvasWsUrl, session.canvasAccessKey) : html;
  };
  const openCanvas = () => {
    if (panel) {
      panel.webview.html = loadCanvasHtml();
      panel.reveal();
      return;
    }
    panel = vscode.window.createWebviewPanel(
      'wireframe.canvas',
      'wireframe',
      vscode.ViewColumn.Beside,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: []
      }
    );
    panel.iconPath = vscode.Uri.joinPath(context.extensionUri, 'wireframe-icon.png');
    panel.onDidDispose(() => {
      panel = undefined;
    });
    panel.webview.html = loadCanvasHtml();
  };
  context.subscriptions.push(
    vscode.commands.registerCommand('wireframe.openCanvas', openCanvas),
    vscode.commands.registerCommand('lofi.openCanvas', openCanvas)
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
