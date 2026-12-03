import { describe, expect, it } from 'vitest';
import { hitTest, nearestNodeWithin } from '../src/geometry';
import { moveSelection } from '../src/interaction';
import { allocateEdgeId, allocateNodeId, createArtifact, makeEdge, makeNode } from '../src/scene';
import { addScreen, duplicateScreen, expandScreenSelection, isScreenNode } from '../src/screens';

function artifactWithScreen(kind: 'mobile' | 'desktop' = 'mobile') {
  const created = addScreen(createArtifact('design'), kind);
  return { artifact: created.artifact, screenId: created.id };
}

describe('screen frames for flow wireframes', () => {
  it('adds canonical mobile and desktop frames without overlap', () => {
    let artifact = createArtifact('design');
    const first = addScreen(artifact, 'mobile');
    artifact = first.artifact;
    const second = addScreen(artifact, 'desktop');
    artifact = second.artifact;

    const mobile = artifact.nodes.find((node) => node.id === first.id);
    const desktop = artifact.nodes.find((node) => node.id === second.id);
    expect(mobile?.bounds).toEqual({ x: 96, y: 96, width: 390, height: 844 });
    expect(desktop?.bounds.width).toBe(1440);
    expect(desktop?.bounds.height).toBe(900);
    expect(desktop?.bounds.x).toBeGreaterThanOrEqual(mobile!.bounds.x + mobile!.bounds.width + 96);
    expect(isScreenNode(mobile!)).toBe(true);
    expect(isScreenNode(desktop!)).toBe(true);
  });

  it('moving a screen moves contained nodes and floating edge endpoints', () => {
    const { artifact: base, screenId } = artifactWithScreen();
    const nodeId = allocateNodeId(base);
    base.nodes.push(makeNode(nodeId, 'box', { x: 150, y: 150, width: 96, height: 96 }));
    const edgeId = allocateEdgeId(base);
    base.edges.push(makeEdge(edgeId, 'arrow', { x: 180, y: 280 }, { x: 300, y: 280 }));

    const moved = moveSelection(base, [screenId], 120, 48);
    const screen = moved.nodes.find((node) => node.id === screenId)!;
    const node = moved.nodes.find((nodeEntry) => nodeEntry.id === nodeId)!;
    const edge = moved.edges.find((edgeEntry) => edgeEntry.id === edgeId)!;
    expect(screen.bounds.x).toBe(216);
    expect(node.bounds.x).toBe(270);
    expect(node.bounds.y).toBe(198);
    expect(node.parentId).toBe(screenId);
    expect(edge.from).toEqual({ x: 300, y: 328 });
    expect(edge.to).toEqual({ x: 420, y: 328 });
  });

  it('expands screen selection only to contained content', () => {
    const { artifact, screenId } = artifactWithScreen();
    const insideId = allocateNodeId(artifact);
    const outsideId = allocateNodeId(artifact);
    artifact.nodes.push(makeNode(insideId, 'box', { x: 150, y: 150, width: 96, height: 96 }));
    artifact.nodes.push(makeNode(outsideId, 'box', { x: 1200, y: 150, width: 96, height: 96 }));

    const expanded = expandScreenSelection(artifact, [screenId]);
    expect(expanded).toContain(screenId);
    expect(expanded).toContain(insideId);
    expect(expanded).not.toContain(outsideId);
  });

  it('prefers inner elements over the containing screen for arrow connections', () => {
    const { artifact } = artifactWithScreen();
    const nodeId = allocateNodeId(artifact);
    artifact.nodes.push(makeNode(nodeId, 'box', { x: 150, y: 150, width: 120, height: 90 }));
    expect(nearestNodeWithin(artifact, { x: 200, y: 200 }, 12)?.id).toBe(nodeId);
  });

  it('lets erase hit tests skip screen frames and reach contained edges', () => {
    const { artifact, screenId } = artifactWithScreen();
    const edgeId = allocateEdgeId(artifact);
    artifact.edges.push(makeEdge(edgeId, 'line', { x: 150, y: 180 }, { x: 260, y: 180 }));
    const point = { x: 200, y: 180 };

    expect(hitTest(artifact, point, 6).node?.id).toBe(screenId);
    const hit = hitTest(artifact, point, 6, (node) => !isScreenNode(node));
    expect(hit.node).toBeUndefined();
    expect(hit.edge?.id).toBe(edgeId);
  });

  it('adds and duplicates canonical tablet frames', () => {
    const created = addScreen(createArtifact('design'), 'tablet');
    const screen = created.artifact.nodes.find((node) => node.id === created.id);
    expect(screen).toMatchObject({
      primitive: 'group',
      role: 'screen.tablet',
      label: 'Tablet 1',
      bounds: { x: 96, y: 96, width: 834, height: 1112 }
    });

    const duplicated = duplicateScreen(created.artifact, created.id);
    expect(duplicated).not.toBeNull();
    expect(duplicated?.artifact.nodes.find((node) => node.id === duplicated.id)).toMatchObject({
      role: 'screen.tablet',
      bounds: { width: 834, height: 1112 }
    });
  });

  it('duplicates a screen with contained nodes and remapped internal edges', () => {
    const { artifact, screenId } = artifactWithScreen('desktop');
    const firstId = allocateNodeId(artifact);
    const secondId = allocateNodeId(artifact);
    artifact.nodes.push(makeNode(firstId, 'box', { x: 180, y: 180, width: 120, height: 80 }));
    artifact.nodes.push(makeNode(secondId, 'ellipse', { x: 400, y: 180, width: 96, height: 96 }));
    const edgeId = allocateEdgeId(artifact);
    artifact.edges.push(makeEdge(edgeId, 'arrow', { x: 300, y: 220 }, { x: 400, y: 220 }, { fromId: firstId, toId: secondId }));

    const result = duplicateScreen(artifact, screenId);
    expect(result).not.toBeNull();
    const next = result!.artifact;
    const copiedScreen = next.nodes.find((node) => node.id === result!.id)!;
    expect(copiedScreen.id).not.toBe(screenId);
    expect(copiedScreen.bounds.width).toBe(1440);
    expect(copiedScreen.bounds.x).toBeGreaterThan(96);

    const dx = copiedScreen.bounds.x - 96;
    const copiedNodes = next.nodes.filter((node) => node.id !== copiedScreen.id && node.id !== screenId && node.id !== firstId && node.id !== secondId && !isScreenNode(node));
    expect(copiedNodes).toHaveLength(2);
    expect(copiedNodes.map((node) => node.bounds.x).sort((a, b) => a - b)).toEqual([180 + dx, 400 + dx].sort((a, b) => a - b));

    expect(next.edges).toHaveLength(2);
    const copiedEdge = next.edges.find((edge) => edge.id !== edgeId)!;
    expect(copiedEdge.fromId).not.toBe(firstId);
    expect(copiedEdge.toId).not.toBe(secondId);
    expect(next.nodes.some((node) => node.id === copiedEdge.fromId)).toBe(true);
    expect(next.nodes.some((node) => node.id === copiedEdge.toId)).toBe(true);
  });
  it('duplicates contained edge-to-edge connections with remapped target ids', () => {
    const { artifact, screenId } = artifactWithScreen('desktop');
    artifact.edges.push(makeEdge('target', 'arrow', { x: 200, y: 300 }, { x: 400, y: 300 }, { label: 'target' }));
    artifact.edges.push(makeEdge('branch', 'arrow', { x: 250, y: 400 }, { x: 300, y: 305 }, {
      label: 'branch',
      toId: 'target',
      toAnchor: { x: 0.5, y: 0 }
    }));

    const result = duplicateScreen(artifact, screenId);
    expect(result).not.toBeNull();
    const targetCopy = result!.artifact.edges.find((edge) => edge.label === 'target' && edge.id !== 'target');
    const branchCopy = result!.artifact.edges.find((edge) => edge.label === 'branch' && edge.id !== 'branch');

    expect(targetCopy).toBeDefined();
    expect(branchCopy?.toId).toBe(targetCopy?.id);
  });

});
