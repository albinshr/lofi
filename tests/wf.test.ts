import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseWf, serializeWf } from '../src/wf';
import { createArtifact, makeEdge, makeNode } from '../src/scene';
import { toCompactArtifact } from '../src/serialization';

function demoArtifact() {
  const artifact = createArtifact('desktop', 'Pipe demo', false);
  artifact.kind = 'ui-wireframe';
  artifact.rev = 7;
  artifact.metadata.createdBy = 'agent';
  artifact.metadata.updatedBy = 'agent';
  artifact.metadata.sourceUrl = 'https://example.com/demo';
  artifact.nodes = [
    makeNode('screen', 'group', { x: 0, y: 0, width: 1440, height: 900 }, { role: 'screen.desktop', label: 'Home', zIndex: 1, source: 'template' }),
    makeNode('cta', 'box', { x: 24, y: 760, width: 160, height: 44 }, {
      role: 'button',
      label: 'Save | now\nGo \\ there',
      parentId: 'screen',
      zIndex: 3,
      source: 'agent',
      confidence: 0.82,
      status: 'refined',
      style: { stroke: 'accent', fill: 'none', strokeWidth: 3, cornerRadius: 14, cornerSmoothing: 66 },
      snapped: true,
      sizeQuantum: 8,
      state: 'checked'
    }),
    makeNode('scribble', 'path', { x: 40, y: 40, width: 100, height: 60 }, {
      role: 'annotation',
      label: 'path note',
      points: [{ x: 40, y: 40 }, { x: 90.5, y: 80.25 }, { x: 140, y: 100 }],
      intent: 'context'
    })
  ];
  artifact.nodes[1].layout.constraints = ['snap-x', 'snap-y'];
  artifact.edges = [
    makeEdge('flow', 'arrow', { x: 184, y: 782 }, { x: 720, y: 450 }, { fromId: 'cta', toId: 'screen', role: 'opens', label: 'opens screen', source: 'agent', confidence: 0.82 }),
    makeEdge('floating', 'line', { x: 10.5, y: 20.25 }, { x: 140, y: 100 }, { role: 'annotation', strokeWidth: 4 })
  ];
  return artifact;
}

describe('.wf serialization', () => {
  it('round-trips editable scene semantics in a line-oriented format', () => {
    const artifact = demoArtifact();
    const wf = serializeWf(artifact);

    expect(wf.startsWith('!wf 1\n')).toBe(true);
    expect(wf).toContain('a|a1|ui-wireframe|desktop|draft|7|Pipe demo');
    expect(wf).toContain('Save \\| now\\nGo \\\\ there');
    expect(wf).not.toContain('rawStroke');
    expect(wf).not.toContain('nextNode');
    expect(wf).not.toContain('nextEdge');

    const parsed = parseWf(wf);
    expect(parsed.title).toBe('Pipe demo');
    expect(parsed.kind).toBe('ui-wireframe');
    expect(parsed.template).toBe('desktop');
    expect(parsed.rev).toBe(7);
    expect(parsed.metadata.createdBy).toBe('agent');
    expect(parsed.metadata.updatedBy).toBe('agent');
    expect(parsed.metadata.sourceUrl).toBe('https://example.com/demo');

    const cta = parsed.nodes.find((node) => node.id === 'cta');
    expect(cta).toMatchObject({
      primitive: 'box',
      role: 'button',
      label: 'Save | now\nGo \\ there',
      parentId: 'screen',
      zIndex: 3,
      source: 'agent',
      status: 'refined',
      confidence: 0.82,
      state: 'checked'
    });
    expect(cta?.bounds).toEqual({ x: 24, y: 760, width: 160, height: 44 });
    expect(cta?.style).toEqual({ stroke: 'accent', fill: 'none', strokeWidth: 3, cornerRadius: 14, cornerSmoothing: 66 });
    expect(cta?.layout.snapped).toBe(true);
    expect(cta?.layout.sizeQuantum).toBe(8);
    expect(cta?.layout.constraints).toEqual(['snap-x', 'snap-y']);

    const path = parsed.nodes.find((node) => node.id === 'scribble');
    expect(path?.points).toEqual([{ x: 40, y: 40 }, { x: 90.5, y: 80.25 }, { x: 140, y: 100 }]);
    expect(path?.intent).toBe('context');

    const flow = parsed.edges.find((edge) => edge.id === 'flow');
    expect(flow).toMatchObject({ kind: 'arrow', fromId: 'cta', toId: 'screen', role: 'opens', label: 'opens screen', source: 'agent', confidence: 0.82 });
    const floating = parsed.edges.find((edge) => edge.id === 'floating');
    expect(floating).toMatchObject({ kind: 'line', fromId: null, toId: null, strokeWidth: 4 });
    expect(floating?.from).toEqual({ x: 10.5, y: 20.25 });
    expect(floating?.to).toEqual({ x: 140, y: 100 });
  });

  it('uses one shared default for repeated object provenance and stays much cheaper than compact JSON', () => {
    const artifact = createArtifact('desktop', 'Compressed agent scene', false);
    artifact.nodes = Array.from({ length: 20 }, (_, index) => makeNode(`n${index + 1}`, 'box', { x: index * 40, y: 20, width: 120, height: 48 }, {
      role: 'button',
      label: `Action ${index + 1}`,
      zIndex: 2,
      source: 'agent',
      confidence: 0.8
    }));
    artifact.edges = [];

    const wf = serializeWf(artifact);
    const json = JSON.stringify(toCompactArtifact(artifact));
    expect(wf).toContain('d|source=agent|confidence=.8');
    expect(wf.match(/source=agent/g)).toHaveLength(1);
    expect(wf.match(/confidence=\.8/g)).toHaveLength(1);
    expect(wf.length).toBeLessThan(json.length * 0.65);
  });

  it('round-trips normalized endpoint anchors for connected edges', () => {
    const artifact = createArtifact('desktop', 'Anchored edge', false);
    artifact.nodes = [
      makeNode('from', 'box', { x: 0, y: 0, width: 100, height: 100 }),
      makeNode('to', 'box', { x: 200, y: 0, width: 100, height: 100 })
    ];
    artifact.edges = [makeEdge('flow', 'arrow', { x: 98, y: 20 }, { x: 202, y: 20 }, {
      fromId: 'from',
      toId: 'to',
      fromAnchor: { x: 0.98, y: 0.2 },
      toAnchor: { x: 0.02, y: 0.2 }
    })];

    const parsed = parseWf(serializeWf(artifact));
    expect(parsed.edges[0].fromAnchor).toEqual({ x: 0.98, y: 0.2 });
    expect(parsed.edges[0].toAnchor).toEqual({ x: 0.02, y: 0.2 });
  });


  it('round-trips arrow-to-arrow endpoint references and parametric anchors', () => {
    const artifact = createArtifact('design', 'Branching arrows', false);
    artifact.edges = [
      makeEdge('target', 'arrow', { x: 100, y: 100 }, { x: 300, y: 100 }),
      makeEdge('branch', 'arrow', { x: 180, y: 180 }, { x: 190, y: 105 }, {
        toId: 'target',
        toAnchor: { x: 0.45, y: 0 }
      })
    ];

    const parsed = parseWf(serializeWf(artifact));
    expect(parsed.edges[1].toId).toBe('target');
    expect(parsed.edges[1].toAnchor).toEqual({ x: 0.45, y: 0 });
  });

  it('rejects cyclic arrow-to-arrow endpoint references', () => {
    const artifact = createArtifact('design', 'Cyclic arrows', false);
    artifact.edges = [
      makeEdge('e1', 'arrow', { x: 0, y: 0 }, { x: 100, y: 0 }, { toId: 'e2', toAnchor: { x: 0.5, y: 0 } }),
      makeEdge('e2', 'arrow', { x: 100, y: 0 }, { x: 100, y: 100 }, { toId: 'e1', toAnchor: { x: 0.5, y: 0 } })
    ];

    expect(() => parseWf(serializeWf(artifact))).toThrow('cyclic edge endpoint');
  });

  it('round-trips flowchart and database primitives', () => {
    const artifact = createArtifact('design', 'Flow primitives', false);
    artifact.nodes = [
      makeNode('decision', 'diamond', { x: 0, y: 0, width: 120, height: 80 }),
      makeNode('io', 'parallelogram', { x: 140, y: 0, width: 140, height: 80 }),
      makeNode('doc', 'document', { x: 300, y: 0, width: 140, height: 90 }),
      makeNode('db', 'database', { x: 460, y: 0, width: 120, height: 100 })
    ];

    const parsed = parseWf(serializeWf(artifact));
    expect(parsed.nodes.map((node) => node.primitive)).toEqual(['diamond', 'parallelogram', 'document', 'database']);
  });

  it('round-trips tablet artifacts and control state', () => {
    const artifact = createArtifact('tablet', 'Tablet demo', false);
    artifact.nodes = [makeNode('switch', 'box', { x: 24, y: 80, width: 64, height: 32 }, { role: 'toggle', state: 'on' })];
    artifact.edges = [];

    const parsed = parseWf(serializeWf(artifact));
    expect(parsed.template).toBe('tablet');
    expect(parsed.nodes[0]).toMatchObject({ role: 'toggle', state: 'on' });
  });

  it('keeps the canonical .wf example stable', () => {
    const text = readFileSync(new URL('../examples/ai-rd-feedback-loop.wf', import.meta.url), 'utf8');
    const artifact = parseWf(text);
    expect(artifact.kind).toBe('ai-rd-system');
    expect(artifact.nodes.length).toBeGreaterThan(0);
    expect(artifact.edges.length).toBeGreaterThan(0);
    expect(serializeWf(artifact)).toBe(text);
  });

  it('rejects malformed headers, duplicate ids, dangling parents, and dangling endpoints', () => {
    expect(() => parseWf('a|a1|mixed|design|draft|0|Bad\n')).toThrow('!wf 1');

    const duplicate = [
      '!wf 1',
      'a|a1|ui-wireframe|desktop|draft|0|Duplicate',
      'n|same|box|0|0|100|50|button|One||10',
      'n|same|box|0|60|100|50|button|Two||10'
    ].join('\n');
    expect(() => parseWf(duplicate)).toThrow('duplicate object id same');

    const parent = [
      '!wf 1',
      'a|a1|ui-wireframe|desktop|draft|0|Parent',
      'n|child|box|0|0|100|50|button|Child|missing|10'
    ].join('\n');
    expect(() => parseWf(parent)).toThrow('dangling parent missing');

    const endpoint = [
      '!wf 1',
      'a|a1|ui-wireframe|desktop|draft|0|Endpoint',
      'n|cta|box|0|0|100|50|button|Go||10',
      'e|flow|arrow|cta|missing|opens|'
    ].join('\n');
    expect(() => parseWf(endpoint)).toThrow('dangling endpoint');
  });
});
