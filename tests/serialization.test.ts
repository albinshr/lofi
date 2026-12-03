import { describe, expect, it } from 'vitest';
import { makeEdge, makeIntentNote, makeNode, createArtifact } from '../src/scene';
import { applySceneDiff, buildProjection, createAgentPacket, diffArtifacts, parseArtifact, serializeArtifact, toCompactArtifact, type SceneDiff } from '../src/serialization';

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
    artifact.nodes = [makeNode('n1', 'box', { x: 24.4, y: 48.4, width: 96.2, height: 72.4 }, { role: 'checkbox', label: 'Billing API', state: 'checked' })];
    artifact.edges = [makeEdge('e1', 'arrow', { x: 1, y: 2 }, { x: 3, y: 4 }, { fromId: 'n1', toId: null })];
    const parsed = parseArtifact(serializeArtifact(artifact));
    expect(parsed.nodes[0].id).toBe('n1');
    expect(parsed.nodes[0].bounds).toEqual({ x: 24.4, y: 48.4, width: 96.2, height: 72.4 });
    expect(parsed.nodes[0].state).toBe('checked');
    expect(parsed.nodes[0].style.cornerRadius).toBeUndefined();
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

  it('round-trips normalized endpoint anchors for connected edges', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [
      makeNode('n1', 'box', { x: 0, y: 0, width: 100, height: 100 }),
      makeNode('n2', 'box', { x: 200, y: 0, width: 100, height: 100 })
    ];
    artifact.edges = [makeEdge('e1', 'arrow', { x: 98, y: 20 }, { x: 202, y: 20 }, {
      fromId: 'n1',
      toId: 'n2',
      fromAnchor: { x: 0.98, y: 0.2 },
      toAnchor: { x: 0.02, y: 0.2 }
    })];
    const parsed = parseArtifact(serializeArtifact(artifact));
    expect(parsed.edges[0].fromAnchor).toEqual({ x: 0.98, y: 0.2 });
    expect(parsed.edges[0].toAnchor).toEqual({ x: 0.02, y: 0.2 });
  });

  it('round-trips arrow-to-arrow endpoint references and parametric anchors', () => {
    const artifact = createArtifact('design');
    artifact.edges = [
      makeEdge('target', 'arrow', { x: 100, y: 100 }, { x: 300, y: 100 }),
      makeEdge('branch', 'arrow', { x: 180, y: 180 }, { x: 190, y: 105 }, {
        toId: 'target',
        toAnchor: { x: 0.45, y: 0 }
      })
    ];

    const parsed = parseArtifact(serializeArtifact(artifact));
    expect(parsed.edges[1].toId).toBe('target');
    expect(parsed.edges[1].toAnchor).toEqual({ x: 0.45, y: 0 });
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

  it('scopes viewport packets to visible geometry plus required edge context', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [
      makeNode('n-visible', 'box', { x: 10, y: 10, width: 40, height: 40 }, { role: 'service', label: 'Visible API' }),
      makeNode('n-question', 'text', { x: 10, y: 60, width: 80, height: 20 }, { role: 'doc.question', label: 'Visible question' }),
      makeNode('n-context', 'box', { x: -200, y: 10, width: 40, height: 40 }, { role: 'database', label: 'Context DB' }),
      makeNode('n-far', 'box', { x: 1000, y: 1000, width: 40, height: 40 }, { role: 'doc.question', label: 'Far question' })
    ];
    artifact.edges = [
      makeEdge('e-visible', 'arrow', { x: 0, y: 0 }, { x: 0, y: 0 }, { fromId: 'n-context', toId: 'n-visible', role: 'depends-on' }),
      makeEdge('e-far', 'arrow', { x: 1000, y: 1000 }, { x: 1100, y: 1100 })
    ];

    const packet = createAgentPacket(artifact, 'interpret', 'viewport', { viewport: { x: 0, y: 0, width: 100, height: 100 } });
    const projection = packet.projection as {
      viewport: { x: number; y: number; width: number; height: number };
      nodes: Array<{ id: string }>;
      edges: Array<{ id: string }>;
      stats: Record<string, number>;
    };

    expect(projection.viewport).toEqual({ x: 0, y: 0, width: 100, height: 100 });
    expect(projection.nodes.map((node) => node.id)).toEqual(['n-visible', 'n-question', 'n-context']);
    expect(projection.edges.map((edge) => edge.id)).toEqual(['e-visible']);
    expect(projection.stats).toMatchObject({
      nodes: 3,
      edges: 1,
      visibleNodes: 2,
      contextNodes: 1,
      totalNodes: 4,
      totalEdges: 2,
      omittedNodes: 1,
      omittedEdges: 1
    });
    expect(packet.openQuestions).toEqual([{ id: 'n-question', question: 'Visible question' }]);
    expect(JSON.stringify(packet)).not.toContain('Far question');
    expect((JSON.stringify(packet).match(/Visible API/g) ?? []).length).toBe(1);
  });

  it('keeps parent and edge endpoint context in selection projections', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [
      makeNode('n-child', 'box', { x: 10, y: 10, width: 40, height: 40 }, { parentId: 'n-parent' }),
      makeNode('n-parent', 'group', { x: 500, y: 500, width: 100, height: 100 }),
      makeNode('n-other', 'box', { x: 900, y: 900, width: 40, height: 40 })
    ];
    artifact.edges = [makeEdge('e-linked', 'arrow', { x: 0, y: 0 }, { x: 0, y: 0 }, { fromId: 'n-other', toId: 'n-child' })];

    const projection = buildProjection(artifact, 'selection', { selection: ['n-child'] });
    expect((projection.nodes as Array<{ id: string }>).map((node) => node.id)).toEqual(['n-child', 'n-parent', 'n-other']);
    expect((projection.edges as Array<{ id: string }>).map((edge) => edge.id)).toEqual(['e-linked']);
    expect((projection.stats as Record<string, number>).contextNodes).toBe(2);
  });

  it('scopes default summary detail to a supplied viewport', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [
      makeNode('n-visible', 'box', { x: 10, y: 10, width: 40, height: 40 }, { role: 'service', label: 'Visible API' }),
      makeNode('n-far', 'box', { x: 1000, y: 1000, width: 40, height: 40 }, { role: 'doc.question', label: 'Far question' })
    ];

    const packet = createAgentPacket(artifact, 'interpret', 'summary', { viewport: { x: 0, y: 0, width: 100, height: 100 } });

    expect(packet.summaryMarkdown).toContain('Visible API');
    expect(packet.summaryMarkdown).toContain('omitted 1 nodes, 0 edges');
    expect((packet.projection as { stats?: Record<string, number> }).stats).toMatchObject({
      nodes: 1,
      totalNodes: 2,
      omittedNodes: 1,
      visibleNodes: 1,
      contextNodes: 0
    });
    expect(JSON.stringify(packet)).not.toContain('Far question');
    expect(packet.openQuestions).toEqual([]);
  });

  it('round-trips explicit squircle corner tokens without emitting defaults', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [makeNode('n1', 'box', { x: 0, y: 0, width: 120, height: 80 }, { style: { cornerRadius: 18, cornerSmoothing: 84 } })];
    const compact = toCompactArtifact(artifact);
    expect(JSON.stringify(compact)).toContain('"cornerRadius":18');
    expect(JSON.stringify(compact)).toContain('"cornerSmoothing":84');
    const parsed = parseArtifact(serializeArtifact(artifact));
    expect(parsed.nodes[0].style.cornerRadius).toBe(18);
    expect(parsed.nodes[0].style.cornerSmoothing).toBe(84);
  });

  it('round-trips title-only artifact changes through scene diffs', () => {
    const base = createArtifact('design', 'Original title', false);
    const current = structuredClone(base);
    current.title = 'Renamed artifact';

    const diff = diffArtifacts(base, current);
    expect(diff.artifact).toEqual({ title: 'Renamed artifact' });
    expect(diff.metadata).toBeUndefined();
    expect(diff.upsertNodes).toHaveLength(0);
    expect(diff.upsertEdges).toHaveLength(0);
    expect(diff.deleteNodes).toHaveLength(0);
    expect(diff.deleteEdges).toHaveLength(0);
    expect(diff.replaceIntentNotes).toEqual([]);
    expect(diff.nextNote).toBe(1);

    const synced = applySceneDiff(base, JSON.parse(JSON.stringify(diff)) as SceneDiff);
    expect(synced.title).toBe('Renamed artifact');
    expect(synced.kind).toBe(base.kind);
    expect(synced.template).toBe(base.template);
    expect(synced.status).toBe(base.status);
    expect(synced.rev).toBe(base.rev);
  });

  it('round-trips semantic metadata, template, kind, and status through scene diffs', () => {
    const base = createArtifact('mobile', 'Artifact', false);
    base.metadata.prompt = 'old intent';
    base.metadata.sourceUrl = 'https://old.example.com/';
    const current = structuredClone(base);
    current.kind = 'architecture';
    current.template = 'desktop';
    current.status = 'ready';
    current.metadata.prompt = 'new intent';
    current.metadata.importedFrom = 'website-html';
    delete current.metadata.sourceUrl;

    const diff = diffArtifacts(base, current);
    expect(diff.artifact).toEqual({ kind: 'architecture', template: 'desktop', status: 'ready' });
    expect(diff.metadata).toEqual({ prompt: 'new intent', importedFrom: 'website-html', sourceUrl: null });
    expect(diff.upsertNodes).toHaveLength(0);
    expect(diff.upsertEdges).toHaveLength(0);

    const synced = applySceneDiff(base, JSON.parse(JSON.stringify(diff)) as SceneDiff);
    expect(synced.kind).toBe('architecture');
    expect(synced.template).toBe('desktop');
    expect(synced.status).toBe('ready');
    expect(synced.metadata.prompt).toBe('new intent');
    expect(synced.metadata.importedFrom).toBe('website-html');
    expect(synced.metadata.sourceUrl).toBeUndefined();
    expect(synced.metadata.nextNode).toBe(base.metadata.nextNode);
    expect(synced.rev).toBe(base.rev);
  });

  it('omits artifact and metadata diff payloads when artifact-level state is unchanged', () => {
    const base = createArtifact('design', 'Stable artifact', false);
    base.metadata.prompt = 'same intent';
    const current = structuredClone(base);
    current.metadata.nextNode = 99;
    current.metadata.nextEdge = 99;
    current.metadata.updatedBy = 'agent';

    const diff = diffArtifacts(base, current);
    expect(diff.artifact).toBeUndefined();
    expect(diff.metadata).toBeUndefined();
    expect(JSON.stringify(diff)).not.toContain('"artifact"');
    expect(JSON.stringify(diff)).not.toContain('"metadata"');
  });

  it('rejects malformed artifact-level diff payloads', () => {
    const base = createArtifact('design', 'Artifact', false);
    const emptyDiff = diffArtifacts(base, base);
    expect(() => applySceneDiff(base, { ...emptyDiff, artifact: { title: 42 } } as unknown as SceneDiff)).toThrow(/title must be a string/);
    expect(() => applySceneDiff(base, { ...emptyDiff, artifact: { template: 'watch' } } as unknown as SceneDiff)).toThrow(/template is invalid/);
    expect(() => applySceneDiff(base, { ...emptyDiff, artifact: { id: 'a2' } } as unknown as SceneDiff)).toThrow(/unsupported/);
    expect(() => applySceneDiff(base, { ...emptyDiff, metadata: { prompt: { nested: true } } } as unknown as SceneDiff)).toThrow(/metadata prompt/);
    expect(() => applySceneDiff(base, { ...emptyDiff, metadata: { nextNode: 3 } } as unknown as SceneDiff)).toThrow(/operational/);
  });

  it('packages active intent notes with compact target context while full scenes keep audit notes', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [
      makeNode('n1', 'box', { x: 24, y: 24, width: 120, height: 48 }, { role: 'button', label: 'Save' }),
      makeNode('n2', 'box', { x: 220, y: 24, width: 120, height: 48 }, { role: 'panel', label: 'Details' })
    ];
    artifact.edges = [makeEdge('e1', 'arrow', { x: 144, y: 48 }, { x: 220, y: 48 }, { fromId: 'n1', toId: 'n2', role: 'opens' })];
    artifact.intentNotes = [
      makeIntentNote('c1', 'open note', 2, { targetIds: ['n1'], status: 'open' }),
      makeIntentNote('c2', 'queued note', 2, { targetIds: ['e1'], status: 'queued' }),
      makeIntentNote('c3', 'interpreting note', 2, { status: 'interpreting' }),
      makeIntentNote('c4', 'preview note', 2, { targetIds: ['n2'], status: 'preview-ready' }),
      makeIntentNote('c5', 'stale note', 2, { targetIds: ['missing'], anchor: { x: 40, y: 60 }, status: 'stale' }),
      makeIntentNote('c6', 'applied note', 2, { targetIds: ['n1'], status: 'applied', resolution: { rev: 3 } }),
      makeIntentNote('c7', 'dismissed note', 2, { targetIds: ['n1'], status: 'dismissed' })
    ];

    const packet = createAgentPacket(artifact);
    const notes = packet.intentNotes as Array<Record<string, unknown>>;
    expect(notes.map((note) => note.id)).toEqual(['c1', 'c2', 'c3', 'c4', 'c5']);
    expect(notes[0]).toMatchObject({ body: 'open note', targetIds: ['n1'], createdRev: 2, status: 'open' });
    expect(notes[0].targetContext).toEqual([{ id: 'n1', type: 'node', primitive: 'box', bounds: { x: 24, y: 24, width: 120, height: 48 }, role: 'button', label: 'Save' }]);
    expect(notes[1].targetContext).toEqual([{ id: 'e1', type: 'edge', kind: 'arrow', role: 'opens', fromId: 'n1', toId: 'n2' }]);
    expect(notes[2].targetContext).toBeUndefined();
    expect(notes[4]).toMatchObject({ status: 'stale', anchor: { x: 40, y: 60 } });
    expect(notes[4].targetContext).toBeUndefined();

    const fullPacket = createAgentPacket(artifact, 'implement', 'full');
    const scene = (fullPacket.projection as { scene: { intentNotes?: unknown[] } }).scene;
    expect(scene.intentNotes).toHaveLength(7);
  });

});
