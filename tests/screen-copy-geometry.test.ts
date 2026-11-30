import { expect, it } from 'vitest';
import { allocateEdgeId, allocateNodeId, createArtifact, makeEdge, makeNode } from '../src/scene';
import { addScreen, duplicateScreen } from '../src/screens';

it('translates fractional child, path, raw stroke and floating edge geometry without rounding on screen duplication', () => {
  const { artifact, id } = addScreen(createArtifact('design'), 'mobile');
  const from = { x: 100.25, y: 110.5 };
  const to = { x: 111.75, y: 130.125 };
  const child = makeNode(allocateNodeId(artifact), 'path', { ...from, width: 11.5, height: 19.625 }, {
    parentId: id,
    points: [from, to],
    rawStroke: [{ ...from, t: 1 }, { ...to, t: 2 }]
  });
  artifact.nodes.push(child);
  artifact.edges.push(makeEdge(allocateEdgeId(artifact), 'line', from, to));

  const copy = duplicateScreen(artifact, id)!;
  const frame = copy.artifact.nodes.find(node => node.id === copy.id)!;
  const dx = frame.bounds.x - artifact.nodes[0].bounds.x;
  const dy = frame.bounds.y - artifact.nodes[0].bounds.y;
  const start = { x: from.x + dx, y: from.y + dy };
  const end = { x: to.x + dx, y: to.y + dy };
  const path = copy.artifact.nodes.find(node => node.parentId === copy.id)!;
  expect(path).toMatchObject({
    bounds: { ...child.bounds, ...start },
    points: [start, end],
    rawStroke: [{ ...start, t: 1 }, { ...end, t: 2 }]
  });
  expect(copy.artifact.edges[1]).toMatchObject({ from: start, to: end });
});
