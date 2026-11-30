import { expect, it } from 'vitest';
import { createArtifact, makeEdge, makeNode } from '../src/scene';
import { buildProjection } from '../src/serialization';

it('projects crossing edges even when neither endpoint is inside the viewport', () => {
  const scene = createArtifact('design');
  scene.nodes = [makeNode('n1', 'box', { x: -30, y: 0, width: 10, height: 10 })];
  scene.edges = [
    makeEdge('e1', 'arrow', { x: 0, y: 90 }, { x: 20, y: 5 }, { fromId: 'n1' }),
    makeEdge('e2', 'line', { x: 5, y: 20 }, { x: 5, y: -10 }),
    makeEdge('e3', 'line', { x: 9, y: 20 }, { x: 20, y: 9 })
  ];
  const viewport = { x: 0, y: 0, width: 10, height: 10 };
  const { edges } = buildProjection(scene, 'viewport', { viewport });
  expect((edges as { id: string }[]).map(edge => edge.id)).toEqual(['e1', 'e2']);
});
