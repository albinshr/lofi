import { describe, expect, it } from 'vitest';
import { boundaryPoint, edgeEndpoints } from '../src/geometry';
import { findEdgeConnections, moveEdgeEndpoint, moveSelection, resizeNode } from '../src/interaction';
import { allocateEdgeId, allocateNodeId, createArtifact, makeEdge, makeNode, removeIds } from '../src/scene';

function twoShapeArtifact() {
  const artifact = createArtifact('design');
  artifact.nodes.push(makeNode('n1', 'box', { x: 100.5, y: 100.5, width: 100, height: 80 }));
  artifact.nodes.push(makeNode('n2', 'ellipse', { x: 340.25, y: 100.25, width: 100, height: 100 }));
  return artifact;
}

describe('edge shape connections', () => {
  it('connects one edge to two different shapes without connecting both ends to the same shape', () => {
    const artifact = twoShapeArtifact();
    const { fromNode, toNode } = findEdgeConnections(artifact, { x: 150, y: 140 }, { x: 390, y: 150 }, 12);
    expect(fromNode?.id).toBe('n1');
    expect(toNode?.id).toBe('n2');
  });

  it('connects path shapes as well as recognized primitives', () => {
    const artifact = createArtifact('design');
    artifact.nodes.push(makeNode('n-path', 'path', { x: 0, y: 0, width: 80, height: 60 }, {
      points: [{ x: 0, y: 0 }, { x: 80, y: 60 }]
    }));
    expect(findEdgeConnections(artifact, { x: 20, y: 20 }, { x: 300, y: 20 }, 12).fromNode?.id).toBe('n-path');
  });

  it('snaps rectangle and ellipse endpoints exactly to visible shape boundaries', () => {
    const box = makeNode('n-box', 'box', { x: 100.5, y: 100.5, width: 100, height: 80 });
    const ellipse = makeNode('n-ellipse', 'ellipse', { x: 340.25, y: 100.25, width: 100, height: 100 });
    expect(boundaryPoint(box, { x: 400, y: 140.5 })).toEqual({ x: 200.5, y: 140.5 });
    const ellipsePoint = boundaryPoint(ellipse, { x: 590.25, y: 150.25 });
    expect(ellipsePoint.x).toBeCloseTo(440.25, 10);
    expect(ellipsePoint.y).toBeCloseTo(150.25, 10);
  });

  it('keeps a connected arrow attached when either shape moves or resizes', () => {
    const artifact = twoShapeArtifact();
    artifact.edges.push(makeEdge('e1', 'arrow', { x: 150, y: 140 }, { x: 390, y: 150 }, { fromId: 'n1', toId: 'n2' }));

    const moved = moveSelection(artifact, ['n1'], 40, 20);
    const movedEnds = edgeEndpoints(moved, moved.edges[0]);
    expect(movedEnds.from.x).toBeCloseTo(240.5, 10);
    expect(movedEnds.from.y).toBeCloseTo(157.93429286608261, 10);

    const beforeResize = edgeEndpoints(artifact, artifact.edges[0]);
    const resized = resizeNode(artifact, 'n2', 'sw', -50, 0, false);
    const resizedEnds = edgeEndpoints(resized, resized.edges[0]);
    expect(resized.edges[0].fromId).toBe('n1');
    expect(resized.edges[0].toId).toBe('n2');
    expect(resizedEnds.to.x).toBeLessThan(beforeResize.to.x);
  });

  it('supports reconnecting endpoints to two different shapes and disconnecting on empty canvas', () => {
    const artifact = twoShapeArtifact();
    artifact.edges.push(makeEdge('e1', 'arrow', { x: 0, y: 0 }, { x: 20, y: 0 }));
    let next = moveEdgeEndpoint(artifact, 'e1', 'from', { x: 150, y: 140 }, 12);
    next = moveEdgeEndpoint(next, 'e1', 'to', { x: 390, y: 150 }, 12);
    expect(next.edges[0].fromId).toBe('n1');
    expect(next.edges[0].toId).toBe('n2');

    next = moveEdgeEndpoint(next, 'e1', 'to', { x: 700, y: 500 }, 12);
    expect(next.edges[0].fromId).toBe('n1');
    expect(next.edges[0].toId).toBeNull();
    expect(next.edges[0].to).toEqual({ x: 700, y: 500 });
  });

  it('preserves the visible attachment point when a connected shape is deleted', () => {
    const artifact = twoShapeArtifact();
    artifact.edges.push(makeEdge('e1', 'arrow', { x: 150, y: 140 }, { x: 390, y: 150 }, { fromId: 'n1', toId: 'n2' }));
    const before = edgeEndpoints(artifact, artifact.edges[0]);
    const next = removeIds(artifact, ['n1']);
    expect(next.edges[0].fromId).toBeNull();
    expect(next.edges[0].from.x).toBeCloseTo(before.from.x, 10);
    expect(next.edges[0].from.y).toBeCloseTo(before.from.y, 10);
  });
});
