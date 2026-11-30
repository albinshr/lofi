import { expect, it } from 'vitest';
import { generateAiRdArtifact } from '../src/ai';
import { parseArtifact, serializeArtifact } from '../src/serialization';
import exampleJson from '../examples/ai-rd-feedback-loop.json';

it('keeps the canonical AI R&D compact example valid and semantic', () => {
  const json = JSON.stringify(exampleJson, null, 2);
  const artifact = parseArtifact(json);

  expect(artifact.kind).toBe('ai-rd-system');
  expect(artifact.nodes.map((node) => node.role)).toEqual(expect.arrayContaining(['ai.objective', 'ai.dataset', 'ai.training-run', 'ai.model', 'ai.evaluation', 'ai.feedback']));
  expect(artifact.edges.map((edge) => edge.role)).toEqual(expect.arrayContaining(['ai.trains', 'ai.evaluates', 'ai.feeds-back', 'ai.triggers']));
  expect(JSON.stringify(artifact)).not.toContain('#171717');
  expect(json.trim()).toBe(serializeArtifact(generateAiRdArtifact('Train a small model and use evaluation feedback to choose the next experiment')));
});
