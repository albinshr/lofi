import { describe, expect, it } from 'vitest';
import { AI_EDGE_ROLES, AI_NODE_ROLES, generateAiRdArtifact, inferAiEdgeRole, inferAiNodeRole } from '../src/ai';
import { generateProjectArtifact } from '../src/project';
import { cloneArtifact, makeNode } from '../src/scene';
import { applySceneDiff, diffArtifacts, parseArtifact, serializeArtifact } from '../src/serialization';

describe('AI R&D semantic roles', () => {
  it('exposes the documented node and edge role vocabulary', () => {
    for (const role of [
      'ai.objective',
      'ai.hypothesis',
      'ai.dataset',
      'ai.data-pipeline',
      'ai.experiment',
      'ai.training-run',
      'ai.model',
      'ai.checkpoint',
      'ai.evaluation',
      'ai.metric',
      'ai.agent',
      'ai.researcher',
      'ai.feedback',
      'ai.compute',
      'ai.storage',
      'ai.output'
    ]) {
      expect(AI_NODE_ROLES).toContain(role);
    }
    for (const role of ['ai.consumes', 'ai.produces', 'ai.trains', 'ai.evaluates', 'ai.selects', 'ai.triggers', 'ai.depends-on', 'ai.feeds-back']) {
      expect(AI_EDGE_ROLES).toContain(role);
    }
  });

  it('infers roles conservatively and leaves unknown labels unknown', () => {
    expect(inferAiNodeRole('Training run 12')?.role).toBe('ai.training-run');
    expect(inferAiNodeRole('Evaluation harness')?.role).toBe('ai.evaluation');
    expect(inferAiNodeRole('GPU cluster')?.role).toBe('ai.compute');
    expect(inferAiNodeRole('Rounded rectangle')).toBeUndefined();
    expect(inferAiEdgeRole('', 'ai.evaluation', 'ai.feedback')?.role).toBe('ai.feeds-back');
    expect(inferAiEdgeRole('', 'ai.dataset', 'ai.training-run')?.role).toBe('ai.consumes');
    expect(inferAiEdgeRole('', 'note', 'unknown')).toBeUndefined();
  });
});

describe('AI R&D artifact generation', () => {
  it('generates a compact editable model-training evaluation feedback loop', () => {
    const artifact = generateAiRdArtifact('Train a small model and use evaluation feedback to choose the next experiment');
    const roles = artifact.nodes.map((node) => node.role);
    const edgeRoles = artifact.edges.map((edge) => edge.role);

    expect(artifact.kind).toBe('ai-rd-system');
    expect(artifact.template).toBe('design');
    expect(roles).toEqual(expect.arrayContaining(['ai.objective', 'ai.dataset', 'ai.training-run', 'ai.model', 'ai.evaluation', 'ai.feedback']));
    expect(edgeRoles).toEqual(expect.arrayContaining(['ai.consumes', 'ai.trains', 'ai.evaluates', 'ai.feeds-back', 'ai.triggers']));
    for (const edge of artifact.edges) {
      expect(edge.fromId).toBeTruthy();
      expect(edge.toId).toBeTruthy();
      expect(artifact.nodes.some((node) => node.id === edge.fromId)).toBe(true);
      expect(artifact.nodes.some((node) => node.id === edge.toId)).toBe(true);
    }
  });

  it('prefers AI R&D diagrams for research prompts and UI wireframes for interface prompts', () => {
    expect(generateProjectArtifact('model training research loop').kind).toBe('ai-rd-system');
    const ui = generateProjectArtifact('mobile app for habit tracking');
    expect(ui.kind).toBe('ui-wireframe');
    expect(ui.template).toBe('mobile');
  });

  it('preserves AI roles and feedback edges through compact scene serialization', () => {
    const artifact = generateAiRdArtifact('Evaluate fine-tuned checkpoints and feed metrics back into training');
    const parsed = parseArtifact(serializeArtifact(artifact));

    expect(parsed.kind).toBe('ai-rd-system');
    expect(parsed.nodes.map((node) => node.role)).toEqual(artifact.nodes.map((node) => node.role));
    expect(parsed.edges.map((edge) => edge.role)).toEqual(artifact.edges.map((edge) => edge.role));
    expect(parsed.edges.find((edge) => edge.role === 'ai.feeds-back')).toBeTruthy();
  });

  it('preserves AI roles and edges through revision diff sync', () => {
    const base = generateAiRdArtifact('Train and evaluate a model with feedback');
    const next = cloneArtifact(base);
    next.rev = 1;
    next.nodes.push(makeNode('n99', 'box', { x: 1200, y: 240, width: 192, height: 72 }, { role: 'ai.metric', label: 'accuracy' }));

    const diff = diffArtifacts(base, next);
    expect(diff.upsertNodes.some((node) => node.id === 'n99' && node.role === 'ai.metric')).toBe(true);
    expect(JSON.stringify(diff)).not.toContain('ai.feeds-back');
    expect(JSON.stringify(diff)).not.toContain('ai.objective');

    const synced = applySceneDiff(base, diff);
    expect(synced.rev).toBe(1);
    expect(synced.nodes.find((node) => node.id === 'n99')?.role).toBe('ai.metric');
    expect(synced.edges.map((edge) => edge.role)).toEqual(next.edges.map((edge) => edge.role));
  });
});
