import { execFileSync, spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { chromium } from 'playwright';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const port = 42000 + Math.floor(Math.random() * 10000);
const token = 'test-token';
const canvasUrl = `http://127.0.0.1:${port}/`;
const mcpUrl = `http://127.0.0.1:${port}/mcp/${token}`;

let server;
let browser;
let page;
let client;

function waitForServer(process) {
  return new Promise((resolve, reject) => {
    let output = '';
    const timeout = setTimeout(() => reject(new Error(`agent space server did not start\n${output}`)), 10000);
    process.stdout.on('data', (chunk) => {
      output += chunk;
      if (output.includes('MCP endpoint:')) {
        clearTimeout(timeout);
        resolve();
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

function payload(result) {
  return JSON.parse(result.content[0].text);
}

beforeAll(async () => {
  execFileSync('npx', ['vite', 'build', '--logLevel', 'error'], { cwd: root, stdio: 'pipe' });
  execFileSync(process.execPath, ['scripts/build-standalone.mjs'], { cwd: root, stdio: 'pipe' });
  server = spawn(process.execPath, ['scripts/lofi-agent-space.mjs'], {
    cwd: root,
    env: { ...process.env, LOFI_PORT: String(port), LOFI_BRIDGE_TOKEN: token },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  await waitForServer(server);

  browser = await chromium.launch({ headless: true });
  page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(canvasUrl);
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
  const tools = await client.listTools();
  const names = tools.tools.map((tool) => tool.name);
  expect(names).toContain('get_artifact_summary');
  expect(names).toContain('get_scene_diff');
  expect(names).toContain('stage_scene_patch');
  expect(names).toContain('discard_staged_patch');
  expect(names.some((name) => name.includes('apply'))).toBe(false);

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
