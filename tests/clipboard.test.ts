import { describe, expect, it } from 'vitest';
import {
  clipboardFragmentBounds,
  createClipboardFragment,
  parseClipboardFragment,
  pasteClipboardFragment,
  serializeClipboardFragment
} from '../src/clipboard';
import { createArtifact, makeEdge, makeNode } from '../src/scene';

function artifactWithLinkedNodes() {
  const artifact = createArtifact('design', 'test', false);
  artifact.nodes = [
    makeNode('n1', 'box', { x: 100, y: 100, width: 100, height: 80 }, { label: 'API', rawStroke: [{ x: 100, y: 100, t: 1 }, { x: 200, y: 180, t: 2 }] }),
    makeNode('n2', 'ellipse', { x: 300, y: 100, width: 90, height: 90 }, { label: 'Worker' }),
    makeNode('n3', 'box', { x: 700, y: 100, width: 100, height: 80 }, { label: 'Outside' })
  ];
  artifact.edges = [
    makeEdge('e1', 'arrow', { x: 200, y: 140 }, { x: 300, y: 145 }, { fromId: 'n1', toId: 'n2', label: 'calls' }),
    makeEdge('e2', 'arrow', { x: 390, y: 145 }, { x: 700, y: 145 }, { fromId: 'n2', toId: 'n3' })
  ];
  artifact.metadata.nextNode = 4;
  artifact.metadata.nextEdge = 3;
  return artifact;
}

describe('scene clipboard fragments', () => {
  it('copies selected nodes with internal edges and serializes losslessly', () => {
    const artifact = artifactWithLinkedNodes();
    const fragment = createClipboardFragment(artifact, ['n1', 'n2']);
    expect(fragment?.nodes.map((node) => node.id)).toEqual(['n1', 'n2']);
    expect(fragment?.edges.map((edge) => edge.id)).toEqual(['e1']);
    expect(fragment?.nodes[0].rawStroke).toHaveLength(2);

    const parsed = parseClipboardFragment(serializeClipboardFragment(fragment!));
    expect(parsed?.nodes[0].label).toBe('API');
    expect(parsed?.nodes[0].rawStroke).toHaveLength(2);
    expect(parsed?.edges[0].label).toBe('calls');
  });

  it('pastes with fresh IDs, translated geometry, remapped links, and a useful selection', () => {
    const artifact = artifactWithLinkedNodes();
    const fragment = createClipboardFragment(artifact, ['n1', 'n2'])!;
    const pasted = pasteClipboardFragment(artifact, fragment, { x: 500, y: 500 });
    const pastedNodes = pasted.artifact.nodes.slice(-2);
    const pastedEdge = pasted.artifact.edges.at(-1)!;

    expect(pastedNodes).toHaveLength(2);
    expect(pastedNodes.map((node) => node.id)).toEqual(['n4', 'n5']);
    expect(pastedEdge.id).toBe('e3');
    expect(pastedEdge.fromId).toBe('n4');
    expect(pastedEdge.toId).toBe('n5');
    expect(pastedNodes.map((node) => Math.round(node.bounds.y))).toEqual([455, 455]);
    expect(pasted.selection).toEqual(['n4', 'n5', 'e3']);
    expect(pasted.artifact.nodes.slice(0, 3).map((node) => node.id)).toEqual(['n1', 'n2', 'n3']);
  });

  it('drops external parent and edge endpoint references instead of dangling', () => {
    const artifact = artifactWithLinkedNodes();
    artifact.nodes.push(makeNode('n4', 'group', { x: 0, y: 0, width: 40, height: 40 }));
    artifact.nodes[0].parentId = 'n4';
    const fragment = createClipboardFragment(artifact, ['n1', 'e2'])!;
    expect(fragment.edges.map((edge) => edge.id)).toEqual(['e2']);

    const pasted = pasteClipboardFragment(artifact, fragment, { x: 200, y: 200 });
    const pastedNode = pasted.artifact.nodes.find((node) => node.id === pasted.selection[0])!;
    const pastedEdge = pasted.artifact.edges.at(-1)!;
    expect(pastedNode.parentId).toBeNull();
    expect(pastedEdge.toId).toBeNull();
  });


  it('copies and pastes an edge-only selection', () => {
    const artifact = artifactWithLinkedNodes();
    const fragment = createClipboardFragment(artifact, ['e2']);
    expect(fragment?.nodes).toHaveLength(0);
    expect(fragment?.edges.map((edge) => edge.id)).toEqual(['e2']);

    const pasted = pasteClipboardFragment(artifact, fragment!, { x: 300, y: 300 });
    const pastedEdge = pasted.artifact.edges.at(-1)!;
    expect(pastedEdge.id).toBe('e3');
    expect(pastedEdge.fromId).toBeNull();
    expect(pastedEdge.toId).toBeNull();
    expect(pasted.selection).toEqual(['e3']);
  });

  it('computes fragment bounds and rejects foreign clipboard text', () => {
    const artifact = artifactWithLinkedNodes();
    const fragment = createClipboardFragment(artifact, ['n1', 'n2'])!;
    expect(clipboardFragmentBounds(fragment)).toMatchObject({ x: 100, y: 100 });
    expect(parseClipboardFragment('plain text')).toBeNull();
    expect(parseClipboardFragment('{"format":"other","nodes":[],"edges":[]}')).toBeNull();
  });

  it('accepts legacy lofi clipboard fragments and normalizes them to wireframe format', () => {
    const artifact = artifactWithLinkedNodes();
    const fragment = createClipboardFragment(artifact, ['n1', 'n2'])!;
    const legacyText = serializeClipboardFragment(fragment).replace('wireframe-clipboard/v1', 'lofi-clipboard/v1');

    const parsed = parseClipboardFragment(legacyText);
    expect(parsed?.format).toBe('wireframe-clipboard/v1');
    expect(parsed?.nodes.map((node) => node.label)).toEqual(['API', 'Worker']);
  });
  it('preserves internal edge-to-edge endpoint references when pasting', () => {
    const artifact = createArtifact('design', 'edge clipboard', false);
    artifact.edges = [
      makeEdge('target', 'arrow', { x: 100, y: 100 }, { x: 300, y: 100 }),
      makeEdge('branch', 'arrow', { x: 180, y: 180 }, { x: 190, y: 105 }, {
        toId: 'target',
        toAnchor: { x: 0.45, y: 0 }
      })
    ];

    const fragment = createClipboardFragment(artifact, ['target', 'branch'])!;
    const pasted = pasteClipboardFragment(artifact, fragment, { x: 500, y: 500 });
    const targetCopy = pasted.artifact.edges.find((edge) => edge.id !== 'target' && edge.id !== 'branch' && edge.toId === null)!;
    const branchCopy = pasted.artifact.edges.find((edge) => edge.id !== targetCopy.id && edge.id !== 'target' && edge.id !== 'branch')!;

    expect(branchCopy.toId).toBe(targetCopy.id);
    expect(branchCopy.toAnchor).toEqual({ x: 0.45, y: 0 });
  });

});
