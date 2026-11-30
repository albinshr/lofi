import { describe, expect, it } from 'vitest';
import { makeEdge, makeNode, createArtifact } from '../src/scene';
import { buildProjection, createAgentPacket, parseArtifact, serializeArtifact, toCompactArtifact } from '../src/serialization';

describe('compact scene serialization', () => {
  it('omits default values and raw strokes', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [
      makeNode('n1', 'path', { x: 10, y: 10, width: 50, height: 40 }, {
        role: 'annotation',
        points: [
          { x: 10, y: 10 },
          { x: 60, y: 50 }
        ],
        rawStroke: [
          { x: 10.2, y: 10.1, t: 1 },
          { x: 60, y: 50, t: 2 }
        ]
      })
    ];
    artifact.edges = [makeEdge('e1', 'arrow', { x: 10, y: 10 }, { x: 90, y: 90 })];
    const compact = JSON.stringify(toCompactArtifact(artifact));
    expect(compact).not.toContain('rawStroke');
    expect(compact).not.toContain('"source":"user"');
    expect(compact).not.toContain('"status":"draft"');
    expect(compact).not.toContain('"intent":"artifact"');
    expect(compact).not.toContain('"parentId":null');
    expect(compact).not.toContain('"direction":"forward"');
    expect(compact).not.toContain('"zIndex":10');
  });

  it('round-trips compact scene JSON with stable ids and exact world geometry', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [makeNode('n1', 'box', { x: 24.4, y: 48.4, width: 96.2, height: 72.4 }, { role: 'service', label: 'Billing API' })];
    artifact.edges = [makeEdge('e1', 'arrow', { x: 1, y: 2 }, { x: 3, y: 4 }, { fromId: 'n1', toId: null })];
    const parsed = parseArtifact(serializeArtifact(artifact));
    expect(parsed.nodes[0].id).toBe('n1');
    expect(parsed.nodes[0].bounds).toEqual({ x: 24.4, y: 48.4, width: 96.2, height: 72.4 });
    expect(parsed.edges[0].fromId).toBe('n1');
    expect(parsed.metadata.nextNode).toBe(2);
  });


  it('round-trips exact edge endpoints and zoom-scaled stroke widths', () => {
    const artifact = createArtifact('design');
    artifact.edges = [makeEdge('e1', 'arrow', { x: 0.125, y: -4.5 }, { x: 900.75, y: 40.25 }, { strokeWidth: 0.5 })];
    const parsed = parseArtifact(serializeArtifact(artifact));
    expect(parsed.edges[0].from).toEqual({ x: 0.125, y: -4.5 });
    expect(parsed.edges[0].to).toEqual({ x: 900.75, y: 40.25 });
    expect(parsed.edges[0].strokeWidth).toBe(0.5);
  });

  it('stores token names rather than raw colors', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [makeNode('n1', 'box', { x: 0, y: 0, width: 24, height: 24 }, { style: { stroke: 'ink', fill: 'paper' } })];
    const serialized = serializeArtifact(artifact);
    expect(serialized).not.toContain('#171717');
    expect(serialized).not.toContain('#FFFFFF');
  });

  it('builds summary, selection, diff, and full projections', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [makeNode('n1', 'box', { x: 0, y: 0, width: 24, height: 24 }, { role: 'service', label: 'API' })];
    expect(buildProjection(artifact, 'summary').mode).toBe('summary');
    expect(buildProjection(artifact, 'selection', { selection: ['n1'] }).nodes).toHaveLength(1);
    expect(buildProjection(artifact, 'diff', { base: artifact }).upsertNodes).toHaveLength(0);
    expect(buildProjection(artifact, 'full').scene).toBeTruthy();
    const packet = createAgentPacket(artifact);
    expect(packet.format).toBe('wireframe-agent-packet/v1');
    expect((JSON.stringify(packet).match(/API/g) ?? []).length).toBe(1);
  });
});
