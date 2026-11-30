import { describe, expect, it } from 'vitest';
import { activePage, createPage, createPagesState, replaceActiveArtifact } from '../src/pages';
import { parsePagesState, serializePagesState } from '../src/persistence';
import { allocateEdgeId, allocateNodeId, cloneArtifact, makeEdge, makeNode } from '../src/scene';

describe('single-board persistence', () => {
  it('creates one blank board', () => {
    const state = createPagesState();
    expect(state.pages).toHaveLength(1);
    expect(state.activePageId).toBe('p1');
    expect(activePage(state).artifact.title).toBe('Page 1');
    expect(activePage(state).artifact.nodes).toHaveLength(0);
    expect(activePage(state).artifact.edges).toHaveLength(0);
  });

  it('updates the board artifact', () => {
    const state = createPagesState();
    const draft = cloneArtifact(activePage(state).artifact);
    const nodeId = allocateNodeId(draft);
    draft.nodes.push(makeNode(nodeId, 'box', { x: 24, y: 24, width: 96, height: 96 }));

    const replaced = replaceActiveArtifact(state, draft);
    expect(activePage(replaced).artifact.nodes).toHaveLength(1);
  });

  it('preserves zoom-scaled stroke widths through board serialization', () => {
    const state = createPagesState();
    const draft = cloneArtifact(activePage(state).artifact);
    const nodeId = allocateNodeId(draft);
    draft.nodes.push(makeNode(nodeId, 'box', { x: 0.125, y: 0.25, width: 12.5, height: 12.5 }, { style: { strokeWidth: 0.25 } }));
    const replaced = replaceActiveArtifact(state, draft);
    const parsed = parsePagesState(serializePagesState(replaced));

    expect(parsed?.pages).toHaveLength(1);
    expect(parsed?.pages[0].artifact.nodes[0].style.strokeWidth).toBe(0.25);
    expect(parsed?.pages[0].artifact.nodes[0].bounds.x).toBe(0.125);
  });

  it('flattens legacy multi-page data into one board without losing content', () => {
    const first = createPage(1);
    const firstNode = allocateNodeId(first.artifact);
    first.artifact.nodes.push(makeNode(firstNode, 'box', { x: 0, y: 0, width: 100, height: 100 }));

    const second = createPage(2);
    const secondNode = allocateNodeId(second.artifact);
    second.artifact.nodes.push(makeNode(secondNode, 'ellipse', { x: 20, y: 30, width: 80, height: 80 }));
    const secondEdge = allocateEdgeId(second.artifact);
    second.artifact.edges.push(makeEdge(secondEdge, 'arrow', { x: 20, y: 30 }, { x: 100, y: 110 }, { fromId: secondNode }));

    const legacy = serializePagesState({ pages: [first, second], activePageId: second.id, nextPage: 3 });
    const parsed = parsePagesState(legacy);

    expect(parsed?.pages).toHaveLength(1);
    expect(parsed?.activePageId).toBe('p1');
    const artifact = parsed?.pages[0].artifact;
    expect(artifact?.nodes).toHaveLength(2);
    expect(artifact?.edges).toHaveLength(1);
    expect(new Set(artifact?.nodes.map((node) => node.id)).size).toBe(2);
    const ellipse = artifact?.nodes.find((node) => node.primitive === 'ellipse');
    const arrow = artifact?.edges[0];
    expect(ellipse && ellipse.bounds.x > 100).toBe(true);
    expect(arrow?.fromId).toBe(ellipse?.id);
  });
});
