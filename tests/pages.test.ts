import { describe, expect, it } from 'vitest';
import { activePage, addPage, createPagesState, removePage, replaceActiveArtifact } from '../src/pages';
import { parsePagesState, serializePagesState } from '../src/persistence';
import { allocateNodeId, cloneArtifact, makeNode } from '../src/scene';

describe('wireframe pages', () => {
  it('creates a blank first page', () => {
    const state = createPagesState();
    expect(state.pages).toHaveLength(1);
    expect(state.activePageId).toBe('p1');
    expect(state.nextPage).toBe(2);
    expect(activePage(state).artifact.title).toBe('Page 1');
    expect(activePage(state).artifact.template).toBe('design');
    expect(activePage(state).artifact.nodes).toHaveLength(0);
    expect(activePage(state).artifact.edges).toHaveLength(0);
  });

  it('adds a blank independent page and activates it', () => {
    const initial = createPagesState();
    const next = addPage(initial);

    expect(next.pages).toHaveLength(2);
    expect(next.activePageId).toBe('p2');
    expect(next.nextPage).toBe(3);
    expect(activePage(next).artifact.nodes).toHaveLength(0);
    expect(activePage(next).artifact.id).not.toBe(initial.pages[0].artifact.id);
    expect(initial.pages).toHaveLength(1);
  });

  it('updates only the active page artifact', () => {
    const state = addPage(createPagesState());
    const draft = cloneArtifact(activePage(state).artifact);
    const nodeId = allocateNodeId(draft);
    draft.nodes.push(makeNode(nodeId, 'box', { x: 24, y: 24, width: 96, height: 96 }));

    const replaced = replaceActiveArtifact(state, draft);
    expect(activePage(replaced).artifact.nodes).toHaveLength(1);
    expect(replaced.pages[0].artifact.nodes).toHaveLength(0);
  });


  it('preserves zoom-scaled stroke widths through page serialization', () => {
    const state = createPagesState();
    const draft = cloneArtifact(activePage(state).artifact);
    const nodeId = allocateNodeId(draft);
    draft.nodes.push(makeNode(nodeId, 'box', { x: 0.125, y: 0.25, width: 12.5, height: 12.5 }, { style: { strokeWidth: 0.25 } }));
    const replaced = replaceActiveArtifact(state, draft);
    const parsed = parsePagesState(serializePagesState(replaced));

    expect(parsed?.pages[0].artifact.nodes[0].style.strokeWidth).toBe(0.25);
    expect(parsed?.pages[0].artifact.nodes[0].bounds.x).toBe(0.125);
  });

  it('round-trips active page, page order, and next page counter', () => {
    const state = addPage(addPage(createPagesState()));
    const parsed = parsePagesState(serializePagesState(state));

    expect(parsed).not.toBeNull();
    expect(parsed?.pages.map((page) => page.id)).toEqual(['p1', 'p2', 'p3']);
    expect(parsed?.activePageId).toBe('p3');
    expect(parsed?.nextPage).toBe(4);
    expect(parsed?.pages.map((page) => page.artifact.title)).toEqual(['Page 1', 'Page 2', 'Page 3']);
  });

  it('removes the active page and activates a neighbor', () => {
    let state = createPagesState();
    state = addPage(state);
    state = addPage(state);
    const removedId = state.activePageId;
    state = removePage(state, removedId);
    expect(state.pages).toHaveLength(2);
    expect(state.pages.some((page) => page.id === removedId)).toBe(false);
    expect(state.pages.some((page) => page.id === state.activePageId)).toBe(true);
  });

  it('does not remove the final page', () => {
    const state = createPagesState();
    expect(removePage(state, state.activePageId)).toBe(state);
  });

});
