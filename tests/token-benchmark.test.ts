import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import ts from 'typescript';
import { toCompactArtifact } from '../src/serialization';
import { parseWf } from '../src/wf';

function estimateTokens(text: string): number {
  // Same local deterministic estimate as scripts/benchmark-wf-tokens.mjs:
  // utf8-byte-div4-estimate = ceil(UTF-8 byte count / 4).
  return Math.ceil(Buffer.byteLength(text, 'utf8') / 4);
}

const fixtures = [
  'examples/amazon-send-to-kindle.wf',
  'examples/ai-rd-feedback-loop.wf'
];

it('keeps the TypeScript compiler API available to benchmark scripts', () => {
  expect(typeof ts.transpileModule).toBe('function');
  expect(ts.ModuleKind.CommonJS).toBeDefined();
});

it.each(fixtures)('keeps %s materially smaller than equivalent minified compact JSON', (fixture) => {
  const wf = readFileSync(new URL(`../${fixture}`, import.meta.url), 'utf8');
  const compactJson = JSON.stringify(toCompactArtifact(parseWf(wf)));
  const ratio = estimateTokens(wf) / estimateTokens(compactJson);

  // Regression threshold: .wf must use less than 60% of the estimated tokens
  // of equivalent minified compact JSON (at least a 40% estimated reduction).
  // Current benchmark ratios are about 39.7% for Amazon and 45.7% for AI R&D.
  expect(ratio).toBeLessThan(0.6);
});
