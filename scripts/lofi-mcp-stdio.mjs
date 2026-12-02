#!/usr/bin/env node
import { lstatSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createLofiMcpServer } from './lofi-mcp-core.mjs';

const argvUrl = process.argv[2];
const envUrl = process.env.LOFI_MCP_URL;

function generatedConfigPath() {
  return join(homedir(), '.config', 'lofi', 'mcp-config.generated.json');
}

function isTrustedGeneratedConfigFile(path) {
  try {
    const stat = lstatSync(path);
    const directoryStat = lstatSync(dirname(path));
    if (!stat.isFile() || !directoryStat.isDirectory()) return false;
    if (process.platform !== 'win32' && typeof process.getuid === 'function') {
      if (stat.uid !== process.getuid() || directoryStat.uid !== process.getuid()) return false;
      if ((stat.mode & 0o077) !== 0 || (directoryStat.mode & 0o077) !== 0) return false;
    }
    return true;
  } catch {
    return false;
  }
}

function generatedConfigUrl() {
  const path = generatedConfigPath();
  try {
    // The generated config contains the stable tokenized loopback MCP URL.
    // Never trust a symlink, foreign-owned file, or group/world-readable file.
    if (!isTrustedGeneratedConfigFile(path)) return null;
    const config = JSON.parse(readFileSync(path, 'utf8'));
    const url = config?.mcpServers?.lofi?.url;
    return typeof url === 'string' && url ? url : null;
  } catch {
    return null;
  }
}

if (argvUrl) {
  console.error('LoFi MCP stdio adapter rejects tokenized URLs passed as command-line arguments because they leak through process lists.');
  console.error('Use the generated user-private config or set LOFI_MCP_URL instead.');
  process.exit(1);
}

let mcpUrlInput = envUrl;
if (!mcpUrlInput) {
  mcpUrlInput = generatedConfigUrl();
  if (mcpUrlInput) console.error('LoFi MCP stdio adapter using the user-private generated config at ~/.config/lofi/mcp-config.generated.json');
}
if (!mcpUrlInput) {
  console.error('usage: node scripts/lofi-mcp-stdio.mjs');
  console.error('with no environment override, the adapter reads the trusted user-private ~/.config/lofi/mcp-config.generated.json written by the running agent space');
  console.error('alternatively set LOFI_MCP_URL to the tokenized loopback MCP URL; keep that local agent credential private');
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

let invokeUrl;
try {
  invokeUrl = invokeUrlFromMcpUrl(mcpUrlInput);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

async function invokeCanvas(method, args = []) {
  const response = await fetch(invokeUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ method, args })
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.ok) {
    const detail = body?.error || `LoFi agent-space invoke failed with HTTP ${response.status}`;
    throw new Error(`${detail}; check that the configured loopback MCP URL is current and private`);
  }
  return body.value;
}

const server = createLofiMcpServer(invokeCanvas);
await server.connect(new StdioServerTransport());
console.error(`LoFi MCP stdio adapter connected to ${invokeUrl.origin} (host-validated, token-protected invoke endpoint)`);
