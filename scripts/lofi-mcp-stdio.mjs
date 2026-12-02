#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createLofiMcpServer } from './lofi-mcp-core.mjs';

const mcpUrlInput = process.argv[2] || process.env.LOFI_MCP_URL;
if (!mcpUrlInput) {
  console.error('usage: node scripts/lofi-mcp-stdio.mjs <tokenized-lofi-mcp-url>');
  console.error('example: node scripts/lofi-mcp-stdio.mjs http://127.0.0.1:4174/mcp/<token>');
  process.exit(1);
}

function invokeUrlFromMcpUrl(input) {
  const url = new URL(input);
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
    throw new Error(body?.error || `LoFi agent-space invoke failed with HTTP ${response.status}`);
  }
  return body.value;
}

const server = createLofiMcpServer(invokeCanvas);
await server.connect(new StdioServerTransport());
console.error(`LoFi MCP stdio adapter connected to ${invokeUrl.origin}`);
