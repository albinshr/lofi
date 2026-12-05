#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { chmodSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const agentSpacePath = join(root, 'scripts', 'wireframe-agent-space.mjs');
const stdioAdapterPath = join(root, 'scripts', 'wireframe-mcp-stdio.mjs');
const host = '127.0.0.1';
const port = Number(process.env.WIREFRAME_PORT || process.env.LOFI_PORT || process.env.PORT || 4174);
if (!Number.isInteger(port) || port <= 0 || port > 65535) {
  console.error(`invalid WIREFRAME_PORT: ${process.env.WIREFRAME_PORT || process.env.LOFI_PORT || process.env.PORT}`);
  process.exit(1);
}

const configuredReadyTimeoutMs = Number(process.env.WIREFRAME_DEVIN_READY_TIMEOUT_MS || 12000);
const readyTimeoutMs = Number.isFinite(configuredReadyTimeoutMs) && configuredReadyTimeoutMs > 0
  ? configuredReadyTimeoutMs
  : 12000;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function runCommand(command, args, timeoutMs = 8000) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      finish({ code: null, signal: null, stdout, stderr, error: new Error(`${command} timed out`) });
    }, timeoutMs);
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.once('error', (error) => finish({ code: null, signal: null, stdout, stderr, error }));
    child.once('close', (code, signal) => finish({ code, signal, stdout, stderr }));
  });
}

function commandDetail(result) {
  const detail = `${result.stderr}\n${result.stdout}`.trim();
  return detail ? ` ${detail.split('\n')[0]}` : '';
}

async function ensureDevinAdapter() {
  const getResult = await runCommand('devin', ['mcp', 'get', 'wireframe']);
  if (getResult.error?.code === 'ENOENT') {
    throw new Error('Devin CLI is not on PATH. Install or open Devin CLI first, then rerun npm run devin-space.');
  }
  if (getResult.code === 0) {
    if (getResult.stdout.includes(stdioAdapterPath)) return 'discovered';
    throw new Error(`Devin MCP server 'wireframe' already exists but does not use ${stdioAdapterPath}. Inspect it with 'devin mcp get wireframe'; to replace it, run 'devin mcp remove -s user wireframe', then rerun npm run devin-space.`);
  }
  const getOutput = `${getResult.stdout}\n${getResult.stderr}`;
  if (!/not found/i.test(getOutput)) {
    throw new Error(`Could not inspect the Devin wireframe MCP registration.${commandDetail(getResult)}`);
  }

  const addResult = await runCommand('devin', ['mcp', 'add', '-s', 'user', 'wireframe', '--', 'node', stdioAdapterPath]);
  if (addResult.error || addResult.code !== 0) {
    throw new Error(`Could not register the Devin wireframe MCP adapter.${commandDetail(addResult)}`);
  }
  return 'registered';
}

function redactCanvasKey(text) {
  return text.replace(/\?k=[A-Za-z0-9_-]+/g, '?k=<hidden>');
}

function escapeHtml(value) {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

function writeCanvasLauncher(canvasUrl) {
  const configDir = join(homedir(), '.config', 'wireframe');
  mkdirSync(configDir, { recursive: true, mode: 0o700 });
  if (process.platform !== 'win32') chmodSync(configDir, 0o700);
  const launcherPath = join(configDir, `devin-canvas-launcher-${port}.html`);
  const target = canvasUrl.toString();
  const escapedTarget = escapeHtml(target);
  const html = `<!doctype html>
<html><head><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${escapedTarget}"><title>Open wireframe canvas</title></head>
<body><script>location.replace(${JSON.stringify(target)});</script><p><a href="${escapedTarget}">Open the wireframe canvas</a></p></body></html>
`;
  writeFileSync(launcherPath, html, { mode: 0o600 });
  if (process.platform !== 'win32') chmodSync(launcherPath, 0o600);
  return launcherPath;
}

function openExternalBrowser(launcherPath) {
  const opener = process.platform === 'darwin'
    ? { command: 'open', args: [launcherPath] }
    : process.platform === 'win32'
      ? { command: 'cmd', args: ['/c', 'start', '', launcherPath] }
      : { command: 'xdg-open', args: [launcherPath] };
  return new Promise((resolve) => {
    const child = spawn(opener.command, opener.args, { detached: true, stdio: 'ignore' });
    child.once('error', (error) => resolve({ ok: false, error }));
    child.once('spawn', () => {
      child.unref();
      resolve({ ok: true });
    });
  });
}

async function canvasHealth() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1000);
  try {
    const response = await fetch(`http://${host}:${port}/healthz`, { signal: controller.signal });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function monitorCanvasReadiness(child, launcherPath) {
  const started = Date.now();
  let warned = false;
  while (child.exitCode === null) {
    const health = await canvasHealth();
    if (health?.canvasConnected) {
      console.log('wireframe Devin canvas ready: authenticated canvas connected.');
      return;
    }
    if (!warned && Date.now() - started >= readyTimeoutMs) {
      warned = true;
      console.log(`wireframe Devin canvas not ready: surface tried: external browser through the user-private launcher at ${launcherPath}.`);
      console.log('Next: open that launcher file in an external browser if no tab appeared, then keep the canvas tab open. Devin browser preview is not supported for live MCP control. Readiness will keep waiting.');
    }
    await delay(250);
  }
}

async function waitForCanvasUrl(child, output) {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    const match = output().match(/wireframe canvas: (http:\/\/\S+)/);
    if (match) return new URL(match[1]);
    if (child.exitCode !== null) throw new Error(`wireframe agent space exited with ${child.exitCode} before reporting the canvas URL`);
    await delay(25);
  }
  throw new Error('wireframe agent space did not report the canvas URL before the timeout');
}

async function main() {
  console.log('wireframe Devin flow: external browser is the supported live canvas surface. Devin browser preview is not supported for live MCP control.');
  let registration;
  try {
    registration = await ensureDevinAdapter();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
  console.log(registration === 'registered'
    ? `Devin MCP: registered user-scope stdio adapter at ${stdioAdapterPath}`
    : `Devin MCP: discovered stdio adapter at ${stdioAdapterPath}`);
  console.log('If wireframe tools do not appear in an already-running Devin session, restart that session after registration.');

  const child = spawn(process.execPath, [agentSpacePath], {
    cwd: root,
    env: process.env,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let launcherPath = null;
  let shuttingDown = false;
  const cleanupLauncher = () => {
    if (launcherPath) rmSync(launcherPath, { force: true });
  };
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    cleanupLauncher();
    if (child.exitCode === null) child.kill('SIGTERM');
    else process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  let capturedOutput = '';
  let stdoutLineBuffer = '';
  child.stdout.on('data', (chunk) => {
    const text = String(chunk);
    capturedOutput += text;
    stdoutLineBuffer += text;
    let newlineIndex = stdoutLineBuffer.indexOf('\n');
    while (newlineIndex >= 0) {
      const line = stdoutLineBuffer.slice(0, newlineIndex + 1);
      stdoutLineBuffer = stdoutLineBuffer.slice(newlineIndex + 1);
      process.stdout.write(redactCanvasKey(line));
      newlineIndex = stdoutLineBuffer.indexOf('\n');
    }
  });
  child.stderr.on('data', (chunk) => {
    process.stderr.write(chunk);
  });
  child.once('exit', (code) => {
    cleanupLauncher();
    if (!shuttingDown) console.error(`wireframe agent space exited with ${code ?? 0}`);
    process.exit(typeof code === 'number' ? code : 0);
  });

  try {
    const canvasUrl = await waitForCanvasUrl(child, () => capturedOutput);
    launcherPath = writeCanvasLauncher(canvasUrl);
    const opened = await openExternalBrowser(launcherPath);
    if (!opened.ok) {
      console.log(`wireframe Devin canvas not ready: surface tried: external browser, but the opener failed: ${opened.error.message}`);
      console.log(`Next: open the user-private launcher file at ${launcherPath} in an external browser. Devin browser preview is not supported for live MCP control.`);
    } else {
      console.log(`Canvas surface: external browser opened through the user-private launcher at ${launcherPath}; the canvas key was not placed in opener argv.`);
    }
    console.log('Keep this process and the canvas tab open. Press Ctrl+C to stop the agent space.');
    void monitorCanvasReadiness(child, launcherPath);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    shutdown();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
