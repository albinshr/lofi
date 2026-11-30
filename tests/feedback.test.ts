import { describe, expect, it } from 'vitest';
import { buildFeedbackRefinement } from '../src/feedback';
import { createArtifact, makeNode } from '../src/scene';

function trainingAndEvaluationArtifact() {
  const artifact = createArtifact('design', 'Research loop', false);
  artifact.kind = 'ai-rd-system';
  artifact.nodes = [
    makeNode('n1', 'box', { x: 0, y: 0, width: 192, height: 72 }, { role: 'ai.training-run', label: 'Training run' }),
    makeNode('n2', 'box', { x: 280, y: 0, width: 192, height: 72 }, { role: 'ai.evaluation', label: 'Evaluation' })
  ];
  artifact.metadata.nextNode = 3;
  artifact.metadata.nextEdge = 1;
  return artifact;
}

describe('conservative feedback interpretation', () => {
  it('does not mutate the base scene while staging feedback', () => {
    const artifact = trainingAndEvaluationArtifact();
    const before = structuredClone(artifact);
    const preview = buildFeedbackRefinement(artifact, 'add a checkpoint');

    expect(artifact).toEqual(before);
    expect(preview.patch.ops.some((op) => op.op === 'addNode' && op.node.role === 'ai.checkpoint')).toBe(true);
    expect(preview.recognizedInput.join('\n')).toContain('add a checkpoint');
  });

  it('stages a semantic evaluation feedback loop with connected edges', () => {
    const artifact = trainingAndEvaluationArtifact();
    const preview = buildFeedbackRefinement(artifact, 'close the feedback loop');
    const feedbackNode = preview.patch.ops.find((op) => op.op === 'addNode' && op.node.role === 'ai.feedback');
    const edgeRoles = preview.patch.ops.filter((op) => op.op === 'addEdge').map((op) => op.edge.role);

    expect(feedbackNode).toBeTruthy();
    expect(edgeRoles).toEqual(expect.arrayContaining(['ai.feeds-back', 'ai.triggers']));
    expect(preview.inferredActions.join(' ')).toContain('feedback');
    expect(preview.affectedTargets.length).toBeGreaterThan(0);
  });

  it('renames only when the user explicitly asks and preserves requested casing', () => {
    const artifact = trainingAndEvaluationArtifact();
    const preview = buildFeedbackRefinement(artifact, 'rename “Training run” to “SFT Run A”');

    expect(preview.patch.ops).toContainEqual({ op: 'set', id: 'n1', field: 'label', value: 'SFT Run A' });
  });

  it('leaves unsupported feedback as uncertainty instead of inventing changes', () => {
    const artifact = trainingAndEvaluationArtifact();
    const preview = buildFeedbackRefinement(artifact, 'make it more agentic somehow');

    expect(preview.patch.ops).toHaveLength(0);
    expect(preview.uncertainty.join(' ')).toContain('no safe deterministic interpretation');
  });
});
