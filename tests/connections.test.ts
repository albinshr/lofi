import { describe, expect, it } from 'vitest';
import { anchoredBoundaryPoint, boundaryConnectionAnchor, boundaryPoint, connectionAnchor, connectionSnapPoints, distanceToSegment, edgeEndpoints, nearestNodeWithin } from '../src/geometry';
import { connectionPreviewForStroke, edgeKindForConnection, findEdgeConnections, moveEdgeEndpoint, moveSelection, resizeNode } from '../src/interaction';
import { allocateEdgeId, allocateNodeId, createArtifact, makeEdge, makeNode, removeIds } from '../src/scene';
import { addScreen } from '../src/screens';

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

  it('keeps path endpoint anchors on the visible path ink', () => {
    const node = makeNode('n-path', 'path', { x: 0, y: 0, width: 80, height: 60 }, {
      points: [{ x: 0, y: 0 }, { x: 80, y: 60 }]
    });
    const anchor = boundaryConnectionAnchor(node, { x: 22, y: 15 }, 12);
    expect(anchor).toBeDefined();
    const attached = anchoredBoundaryPoint(node, anchor!);
    expect(distanceToSegment(attached, { x: 0, y: 0 }, { x: 80, y: 60 })).toBeCloseTo(0, 10);
    expect(attached.x).toBeGreaterThan(0);
    expect(attached.x).toBeLessThan(80);
    expect(attached.y).toBeGreaterThan(0);
    expect(attached.y).toBeLessThan(60);
  });

  it('snaps rectangle and ellipse endpoints exactly to visible shape boundaries', () => {
    const box = makeNode('n-box', 'box', { x: 100.5, y: 100.5, width: 100, height: 80 });
    const ellipse = makeNode('n-ellipse', 'ellipse', { x: 340.25, y: 100.25, width: 100, height: 100 });
    expect(boundaryPoint(box, { x: 400, y: 140.5 })).toEqual({ x: 200.5, y: 140.5 });
    const ellipsePoint = boundaryPoint(ellipse, { x: 590.25, y: 150.25 });
    expect(ellipsePoint.x).toBeCloseTo(440.25, 10);
    expect(ellipsePoint.y).toBeCloseTo(150.25, 10);
  });

  it('snaps stored rectangle anchors to cardinal points through movement and resizing', () => {
    const artifact = createArtifact('design');
    artifact.nodes.push(makeNode('n1', 'box', { x: 100, y: 100, width: 100, height: 400 }));
    artifact.nodes.push(makeNode('n2', 'box', { x: 400, y: 100, width: 100, height: 400 }));
    const fromDrawn = { x: 198, y: 160 };
    const toDrawn = { x: 402, y: 160 };
    artifact.edges.push(makeEdge('e1', 'arrow', fromDrawn, toDrawn, {
      fromId: 'n1',
      toId: 'n2',
      fromAnchor: connectionAnchor(artifact.nodes[0], fromDrawn),
      toAnchor: connectionAnchor(artifact.nodes[1], toDrawn)
    }));

    const ends = edgeEndpoints(artifact, artifact.edges[0]);
    expect(ends.from).toEqual({ x: 200, y: 300 });
    expect(ends.to).toEqual({ x: 400, y: 300 });

    const moved = moveSelection(artifact, ['n1'], 40, 20);
    const movedEnds = edgeEndpoints(moved, moved.edges[0]);
    expect(movedEnds.from).toEqual({ x: 240, y: 320 });

    const resized = resizeNode(artifact, 'n1', 'se', 100, 200, false);
    const resizedEnds = edgeEndpoints(resized, resized.edges[0]);
    expect(resizedEnds.from).toEqual({ x: 300, y: 400 });
  });

  it('keeps a connected arrow attached when either shape moves or resizes', () => {
    const artifact = twoShapeArtifact();
    artifact.edges.push(makeEdge('e1', 'arrow', { x: 150, y: 140 }, { x: 390, y: 150 }, { fromId: 'n1', toId: 'n2' }));

    const moved = moveSelection(artifact, ['n1'], 40, 20);
    const movedEnds = edgeEndpoints(moved, moved.edges[0]);
    expect(movedEnds.from.x).toBeCloseTo(240.5, 10);
    expect(movedEnds.from.y).toBeCloseTo(160.5, 10);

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
    let next = moveEdgeEndpoint(artifact, 'e1', 'from', { x: 198, y: 160 }, 12);
    next = moveEdgeEndpoint(next, 'e1', 'to', { x: 390, y: 150 }, 12);
    expect(next.edges[0].fromId).toBe('n1');
    expect(next.edges[0].toId).toBe('n2');
    expect(next.edges[0].fromAnchor).toEqual({ x: 1, y: 0.5 });
    expect(next.edges[0].toAnchor).toEqual({ x: 0, y: 0.5 });

    next = moveEdgeEndpoint(next, 'e1', 'to', { x: 700, y: 500 }, 12);
    expect(next.edges[0].fromId).toBe('n1');
    expect(next.edges[0].toId).toBeNull();
    expect(next.edges[0].toAnchor).toBeUndefined();
    expect(next.edges[0].to).toEqual({ x: 700, y: 500 });
  });

  it('preserves the visible attachment point when a connected shape is deleted', () => {
    const artifact = twoShapeArtifact();
    artifact.edges.push(makeEdge('e1', 'arrow', { x: 150, y: 140 }, { x: 390, y: 150 }, {
      fromId: 'n1',
      toId: 'n2',
      fromAnchor: { x: 0.5, y: 0.5 }
    }));
    const before = edgeEndpoints(artifact, artifact.edges[0]);
    const next = removeIds(artifact, ['n1']);
    expect(next.edges[0].fromId).toBeNull();
    expect(next.edges[0].fromAnchor).toBeUndefined();
    expect(next.edges[0].from.x).toBeCloseTo(before.from.x, 10);
    expect(next.edges[0].from.y).toBeCloseTo(before.from.y, 10);
  });

  it('prefers a screen frame when the endpoint is closer to the frame boundary than nearby content', () => {
    const created = addScreen(createArtifact('design'), 'mobile');
    const artifact = created.artifact;
    const screen = artifact.nodes.find((node) => node.id === created.id)!;
    artifact.nodes.push(makeNode('inner', 'box', { x: screen.bounds.x + 8, y: 200, width: 140, height: 80 }));

    expect(nearestNodeWithin(artifact, { x: screen.bounds.x + 2, y: 220 }, 12)?.id).toBe(created.id);
  });

  it('chooses the innermost containing element instead of whichever overlapping element was created first', () => {
    const artifact = createArtifact('design');
    artifact.nodes.push(makeNode('card', 'box', { x: 100, y: 100, width: 220, height: 180 }));
    artifact.nodes.push(makeNode('button', 'box', { x: 150, y: 150, width: 90, height: 48 }));

    expect(nearestNodeWithin(artifact, { x: 195, y: 174 }, 12)?.id).toBe('button');
  });

  it('promotes a straight line connecting separate screens into a directional flow arrow', () => {
    let artifact = createArtifact('design');
    const first = addScreen(artifact, 'mobile');
    artifact = first.artifact;
    const second = addScreen(artifact, 'mobile');
    artifact = second.artifact;
    const fromNode = artifact.nodes.find((node) => node.id === first.id)!;
    const toNode = artifact.nodes.find((node) => node.id === second.id)!;

    expect(edgeKindForConnection(artifact, 'line', fromNode, toNode)).toBe('arrow');
  });

  it('keeps a straight line between elements inside one screen as a line', () => {
    const created = addScreen(createArtifact('design'), 'mobile');
    const artifact = created.artifact;
    artifact.nodes.push(makeNode('a', 'box', { x: 130, y: 160, width: 80, height: 48 }));
    artifact.nodes.push(makeNode('b', 'box', { x: 280, y: 160, width: 80, height: 48 }));
    const fromNode = artifact.nodes.find((node) => node.id === 'a')!;
    const toNode = artifact.nodes.find((node) => node.id === 'b')!;

    expect(edgeKindForConnection(artifact, 'line', fromNode, toNode)).toBe('line');
  });

  it('previews boundary attachment points while a connector stroke is being drawn', () => {
    const artifact = twoShapeArtifact();
    const preview = connectionPreviewForStroke(artifact, [
      { x: 150, y: 140 },
      { x: 260, y: 142 },
      { x: 390, y: 150 }
    ], 12);

    expect(preview?.fromNode?.id).toBe('n1');
    expect(preview?.toNode?.id).toBe('n2');
    expect(preview?.from.x).toBeCloseTo(200.5, 10);
    expect(preview?.to.x).toBeGreaterThanOrEqual(340.25);
    expect(preview?.to.x).toBeLessThan(341);
  });

  it('previews near-boundary attachments at cardinal snap points', () => {
    const artifact = createArtifact('design');
    artifact.nodes.push(makeNode('n1', 'box', { x: 100, y: 100, width: 100, height: 400 }));
    artifact.nodes.push(makeNode('n2', 'box', { x: 400, y: 100, width: 100, height: 400 }));
    const preview = connectionPreviewForStroke(artifact, [
      { x: 198, y: 160 },
      { x: 300, y: 160 },
      { x: 402, y: 160 }
    ], 12);

    expect(preview?.from).toEqual({ x: 200, y: 300 });
    expect(preview?.to).toEqual({ x: 400, y: 300 });
  });

  it('connects an arrow endpoint to the nearest point on another arrow', () => {
    const artifact = createArtifact('design');
    artifact.edges.push(makeEdge('target', 'arrow', { x: 100, y: 100 }, { x: 300, y: 100 }));
    artifact.edges.push(makeEdge('branch', 'arrow', { x: 180, y: 180 }, { x: 190, y: 105 }));

    const next = moveEdgeEndpoint(artifact, 'branch', 'to', { x: 190, y: 105 }, 12);
    const branch = next.edges.find((edge) => edge.id === 'branch')!;
    expect(branch.toId).toBe('target');
    expect(branch.toAnchor?.x).toBeCloseTo(0.45, 10);
    expect(branch.toAnchor?.y).toBe(0);
    expect(edgeEndpoints(next, branch).to).toEqual({ x: 190, y: 100 });
  });

  it('keeps an arrow-to-arrow attachment on the target arrow when the target moves', () => {
    const artifact = createArtifact('design');
    artifact.edges.push(makeEdge('target', 'arrow', { x: 100, y: 100 }, { x: 300, y: 100 }));
    artifact.edges.push(makeEdge('branch', 'arrow', { x: 180, y: 180 }, { x: 190, y: 105 }, {
      toId: 'target',
      toAnchor: { x: 0.45, y: 0 }
    }));

    const moved = moveSelection(artifact, ['target'], 40, 30);
    const branch = moved.edges.find((edge) => edge.id === 'branch')!;
    expect(edgeEndpoints(moved, branch).to).toEqual({ x: 230, y: 130 });
  });

  it('keeps an arrow-to-arrow attachment when the branching arrow moves', () => {
    const artifact = createArtifact('design');
    artifact.edges.push(makeEdge('target', 'arrow', { x: 100, y: 100 }, { x: 300, y: 100 }));
    artifact.edges.push(makeEdge('branch', 'arrow', { x: 180, y: 180 }, { x: 190, y: 105 }, {
      toId: 'target',
      toAnchor: { x: 0.45, y: 0 }
    }));

    const moved = moveSelection(artifact, ['branch'], 40, 30);
    const branch = moved.edges.find((edge) => edge.id === 'branch')!;
    expect(branch.toId).toBe('target');
    expect(branch.toAnchor).toEqual({ x: 0.45, y: 0 });
    expect(branch.from).toEqual({ x: 220, y: 210 });
    expect(edgeEndpoints(moved, branch).to).toEqual({ x: 190, y: 100 });
  });

  it('prevents cyclic arrow-to-arrow endpoint attachments', () => {
    const artifact = createArtifact('design');
    artifact.edges.push(makeEdge('target', 'arrow', { x: 100, y: 100 }, { x: 300, y: 100 }));
    artifact.edges.push(makeEdge('branch', 'arrow', { x: 180, y: 180 }, { x: 190, y: 105 }, {
      toId: 'target',
      toAnchor: { x: 0.45, y: 0 }
    }));

    const next = moveEdgeEndpoint(artifact, 'target', 'to', { x: 180, y: 180 }, 12);
    expect(next.edges.find((edge) => edge.id === 'target')?.toId).toBeNull();
  });

  it('previews snapping to the nearest point on another arrow while drawing', () => {
    const artifact = createArtifact('design');
    artifact.edges.push(makeEdge('target', 'arrow', { x: 100, y: 100 }, { x: 300, y: 100 }));
    const preview = connectionPreviewForStroke(artifact, [
      { x: 180, y: 180 },
      { x: 186, y: 140 },
      { x: 190, y: 105 }
    ], 12);

    expect(preview?.toTarget?.id).toBe('target');
    expect(preview?.to).toEqual({ x: 190, y: 100 });
  });

  it('places parallelogram cardinal connector points on the slanted visible perimeter', () => {
    const node = makeNode('io', 'parallelogram', { x: 100, y: 50, width: 100, height: 50 });
    expect(connectionSnapPoints(node)).toEqual([
      { x: 161, y: 50 },
      { x: 189, y: 75 },
      { x: 139, y: 100 },
      { x: 111, y: 75 }
    ]);
  });

});
