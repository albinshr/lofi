#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createLofiMcpServer } from './lofi-mcp-core.mjs';

const argvUrl = process.argv[2];
const envUrl = process.env.LOFI_MCP_URL;

function generatedConfigUrl() {
  const path = join(homedir(), '.config', 'lofi', 'mcp-config.generated.json');
  try {
    if (!existsSync(path)) return null;
    const config = JSON.parse(readFileSync(path, 'utf8'));
    const url = config?.mcpServers?.lofi?.url;
    return typeof url === 'string' && url ? url : null;
  } catch {
    return null;
  }
}

let mcpUrlInput = argvUrl || envUrl;
if (argvUrl) {
  console.error('Warning: a tokenized LoFi URL passed as a command-line argument can leak through process lists; prefer the user-private generated config or LOFI_MCP_URL.');
}
if (!mcpUrlInput) {
  mcpUrlInput = generatedConfigUrl();
  if (mcpUrlInput) console.error('LoFi MCP stdio adapter using the user-private generated config at ~/.config/lofi/mcp-config.generated.json');
}
if (!mcpUrlInput) {
  console.error('usage: node scripts/lofi-mcp-stdio.mjs <tokenized-lofi-mcp-url>');
  console.error('example: node scripts/lofi-mcp-stdio.mjs http://127.0.0.1:4174/mcp/<token>');
  console.error('with no argument, the adapter reads ~/.config/lofi/mcp-config.generated.json written by the running agent space');
  console.error('the tokenized loopback URL is a local agent credential; keep it private');
  process.exit(1);
}

function isLoopbackHostname(hostname) {
  const normalized = String(hostname).toLowerCase().replace(/^\[|\]$/g, '');
  return normalized === 'localhost' || normalized === '::1' || /^127(?:\.\d{1,3}){3}$/.test(normalized);
}

function invokeUrlFromMcpUrl(input) {
  let url;
  try {
    url = new URL(input);
  } catch {
    throw new Error('LoFi MCP URL is not a valid URL');
  }
  if (url.protocol !== 'http:' || !isLoopbackHostname(url.hostname) || url.username || url.password) {
    throw new Error('LoFi MCP URL must be a plain http loopback URL (127.0.0.1, localhost, or ::1) without embedded credentials');
  }
  if (!url.pathname.startsWith('/mcp/')) throw new Error('LoFi MCP URL path must start with /mcp/');
  url.pathname = url.pathname.replace('/mcp/', '/invoke/');
  return url;
}

const invokeUrl = invokeUrlFromMcpUrl(mcpUrlInput);

async function invokeCanvas(method, args = []) {
  const response = await fetch(invokeUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ method, args })
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.ok) {
    const detail = body?.error || `LoFi agent-space invoke failed with HTTP ${response.status}`;
    throw new Error(`${detail}; check that the tokenized URL is current and uses the 127.0.0.1 or localhost loopback host`);
  }
  return body.value;
}

const server = createLofiMcpServer(invokeCanvas);
await server.connect(new StdioServerTransport());
console.error(`LoFi MCP stdio adapter connected to ${invokeUrl.origin} (host-validated, token-protected invoke endpoint)`);
