import { describe, expect, it } from 'vitest';
import { allocateIntentNoteId, createArtifact, makeIntentNote, makeNode, translateArtifact } from '../src/scene';
import { applySceneDiff, diffArtifacts, hydrateCompactArtifact, parseArtifact, serializeArtifact, toCompactArtifact } from '../src/serialization';
import { parseWf, serializeWf } from '../src/wf';
import { approveVersion, coordinationStateEquivalent, createImplementationHandoff, createVersionHistory, scenesEquivalent } from '../src/versions';

function artifactWithNote() {
  const artifact = createArtifact('design');
  artifact.nodes = [makeNode('n1', 'box', { x: 0, y: 0, width: 100, height: 60 }, { role: 'button', label: 'Save' })];
  artifact.intentNotes = [makeIntentNote('c1', 'make it light blue', 3, {
    targetIds: ['n1'],
    anchor: { x: 320, y: 240 },
    status: 'queued',
    resolution: { rev: 4, versionId: 'v2', summary: 'changed the fill token', confidence: 0.86 }
  })];
  artifact.metadata.nextNote = 2;
  return artifact;
}

describe('intent notes', () => {
  it('allocates compact cN note ids without colliding', () => {
    const artifact = createArtifact('design');
    artifact.intentNotes = [makeIntentNote('c1', 'first', 0)];
    const id = allocateIntentNoteId(artifact);
    expect(id).toBe('c2');
    artifact.intentNotes.push(makeIntentNote(id, 'second', 0));
    expect(allocateIntentNoteId(artifact)).toBe('c3');
    // Existing artifacts without nextNote metadata still allocate safely.
    const legacy = createArtifact('design');
    delete legacy.metadata.nextNote;
    expect(allocateIntentNoteId(legacy)).toBe('c1');
    const malformed = createArtifact('design');
    malformed.metadata.nextNote = Number.NaN;
    expect(allocateIntentNoteId(malformed)).toBe('c1');
    expect(malformed.metadata.nextNote).toBe(2);
  });

  it('omits intentNotes from compact JSON when empty', () => {
    const artifact = createArtifact('design');
    expect(JSON.stringify(toCompactArtifact(artifact))).not.toContain('intentNotes');
    artifact.intentNotes = [];
    expect(JSON.stringify(toCompactArtifact(artifact))).not.toContain('intentNotes');
  });

  it('round-trips notes through compact JSON', () => {
    const artifact = artifactWithNote();
    const parsed = parseArtifact(serializeArtifact(artifact));
    expect(parsed.intentNotes).toHaveLength(1);
    const note = parsed.intentNotes![0];
    expect(note.id).toBe('c1');
    expect(note.body).toBe('make it light blue');
    expect(note.targetIds).toEqual(['n1']);
    expect(note.anchor).toEqual({ x: 320, y: 240 });
    expect(note.createdRev).toBe(3);
    expect(note.status).toBe('queued');
    expect(note.resolution).toEqual({ rev: 4, versionId: 'v2', summary: 'changed the fill token', confidence: 0.86 });
    expect(parsed.metadata.nextNote).toBe(2);
  });

  it('round-trips notes through .wf including escaping and resolution keys', () => {
    const artifact = artifactWithNote();
    artifact.intentNotes![0].body = 'make it "light blue" | really\nyes';
    const wf = serializeWf(artifact);
    expect(wf).toContain('c|c1|queued|3|n1|320,240|');
    expect(wf).toContain('nextNote=2');
    const parsed = parseWf(wf);
    const note = parsed.intentNotes![0];
    expect(note.body).toBe('make it "light blue" | really\nyes');
    expect(note.status).toBe('queued');
    expect(note.anchor).toEqual({ x: 320, y: 240 });
    expect(note.resolution).toEqual({ rev: 4, versionId: 'v2', summary: 'changed the fill token', confidence: 0.86 });
    expect(parsed.metadata.nextNote).toBe(2);
  });

  it('round-trips comma and percent signs in .wf target ids unambiguously', () => {
    const artifact = artifactWithNote();
    artifact.intentNotes![0].targetIds = ['n1', 'target,with comma', 'percent%2C id', 'ordinary'];
    const wf = serializeWf(artifact);
    expect(wf).toContain('n1,target%2Cwith%20comma,percent%252C%20id,ordinary');
    const parsed = parseWf(wf);
    expect(parsed.intentNotes![0].targetIds).toEqual(['n1', 'target,with comma', 'percent%2C id', 'ordinary']);
    expect(() => parseWf(wf.replace('percent%252C%20id', 'percent%id'))).toThrow(/percent-encoded/);
  });

  it('keeps backwards compatibility for .wf files without c records', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [makeNode('n1', 'box', { x: 0, y: 0, width: 24, height: 24 })];
    const parsed = parseWf(serializeWf(artifact));
    expect(parsed.intentNotes ?? []).toHaveLength(0);
    expect(parsed.nodes).toHaveLength(artifact.nodes.length);
  });

  it('omits c records from .wf when there are no notes', () => {
    const artifact = createArtifact('design');
    expect(serializeWf(artifact)).not.toContain('\nc|');
  });

  it('keeps note-only changes out of visual equivalence while exposing a coordination diff', () => {
    const a = artifactWithNote();
    const b = structuredClone(a);
    b.intentNotes = [makeIntentNote('c9', 'different note', 5, { targetIds: ['n1'] })];
    b.metadata.nextNote = 10;
    expect(scenesEquivalent(a, b)).toBe(true);
    expect(coordinationStateEquivalent(a, b)).toBe(false);
    const diff = diffArtifacts(a, b);
    expect(diff.upsertNodes).toHaveLength(0);
    expect(diff.upsertEdges).toHaveLength(0);
    expect(diff.deleteNodes).toHaveLength(0);
    expect(diff.deleteEdges).toHaveLength(0);
    expect(diff.upsertIntentNotes).toBeUndefined();
    expect(diff.deleteIntentNotes).toBeUndefined();
    expect(diff.replaceIntentNotes?.map((note) => note.id)).toEqual(['c9']);
    expect(diff.nextNote).toBe(10);
    expect(diff.rev).toBe(a.rev);
    const synced = applySceneDiff(a, diff);
    expect(synced.intentNotes?.map((note) => note.id)).toEqual(['c9']);
    expect(synced.metadata.nextNote).toBe(10);
    const c = structuredClone(a);
    delete c.intentNotes;
    expect(scenesEquivalent(a, c)).toBe(true);
    expect(coordinationStateEquivalent(a, c)).toBe(false);
  });

  it('round-trips same-revision note edits, additions, and deletions through authoritative replacement diffs', () => {
    const base = artifactWithNote();
    const current = structuredClone(base);
    current.intentNotes = [
      makeIntentNote('c1', 'updated note', 3, { targetIds: ['n1'], status: 'interpreting' }),
      makeIntentNote('c2', 'new note', 3, { targetIds: ['n1'], status: 'queued' })
    ];
    current.metadata.nextNote = 3;
    const diff = diffArtifacts(base, current);
    expect(diff.rev).toBe(base.rev);
    expect(diff.upsertIntentNotes).toBeUndefined();
    expect(diff.deleteIntentNotes).toBeUndefined();
    expect(diff.replaceIntentNotes?.map((note) => note.id)).toEqual(['c1', 'c2']);
    expect(diff.nextNote).toBe(3);
    const synced = applySceneDiff(base, JSON.parse(JSON.stringify(diff)));
    expect(synced.rev).toBe(base.rev);
    expect(synced.intentNotes?.map((note) => note.id)).toEqual(['c1', 'c2']);
    expect(synced.intentNotes?.[0]).toMatchObject({ body: 'updated note', status: 'interpreting' });
    expect(synced.metadata.nextNote).toBe(3);

    const removed = structuredClone(base);
    removed.intentNotes = undefined;
    const deletion = diffArtifacts(base, removed);
    expect(deletion.replaceIntentNotes).toEqual([]);
    expect(deletion.nextNote).toBe(base.metadata.nextNote);
    const cleared = applySceneDiff(base, JSON.parse(JSON.stringify(deletion)));
    expect(cleared.intentNotes ?? []).toHaveLength(0);
    expect(cleared.metadata.nextNote).toBe(base.metadata.nextNote);

    const emptyBase = createArtifact('design');
    const unchangedEmpty = diffArtifacts(emptyBase, structuredClone(emptyBase));
    expect(unchangedEmpty.replaceIntentNotes).toEqual([]);
    expect(unchangedEmpty.nextNote).toBe(1);
    const counterOnly = structuredClone(emptyBase);
    counterOnly.metadata.nextNote = 4;
    const counterDiff = diffArtifacts(emptyBase, counterOnly);
    expect(counterDiff.replaceIntentNotes).toEqual([]);
    expect(counterDiff.nextNote).toBe(4);
    const counterSynced = applySceneDiff(emptyBase, counterDiff);
    expect(counterSynced.rev).toBe(emptyBase.rev);
    expect(counterSynced.metadata.nextNote).toBe(4);
  });

  it('applies an authoritative empty replacement to receiver-stale notes at the same visual revision', () => {
    const authoritative = createArtifact('design');
    authoritative.rev = 7;
    const authoritativeCurrent = structuredClone(authoritative);
    const diff = diffArtifacts(authoritative, authoritativeCurrent);
    expect(diff.replaceIntentNotes).toEqual([]);

    const staleReceiver = structuredClone(authoritative);
    staleReceiver.intentNotes = [
      makeIntentNote('c8', 'stale local note', 7),
      makeIntentNote('c9', 'another stale note', 7)
    ];
    staleReceiver.metadata.nextNote = 10;

    const synced = applySceneDiff(staleReceiver, JSON.parse(JSON.stringify(diff)));
    expect(synced.rev).toBe(7);
    expect(synced.intentNotes ?? []).toHaveLength(0);
    expect(synced.metadata.nextNote).toBe(10);
  });

  it('keeps backward compatibility for legacy upsert/delete-only note diffs', () => {
    const base = artifactWithNote();
    const legacyDiff = {
      sinceRev: base.rev,
      rev: base.rev,
      upsertNodes: [],
      upsertEdges: [],
      deleteNodes: [],
      deleteEdges: [],
      upsertIntentNotes: [{ id: 'c2', body: 'legacy inserted note', createdRev: base.rev, status: 'queued' }],
      deleteIntentNotes: ['c1'],
      nextNote: 3
    };

    const synced = applySceneDiff(base, legacyDiff);
    expect(synced.intentNotes?.map((note) => note.id)).toEqual(['c2']);
    expect(synced.intentNotes?.[0]).toMatchObject({ body: 'legacy inserted note', status: 'queued' });
    expect(synced.metadata.nextNote).toBe(3);
  });

  it('rejects ambiguous or malformed replacement note diffs', () => {
    const base = artifactWithNote();
    const generated = diffArtifacts(base, structuredClone(base));
    expect(() => applySceneDiff(base, { ...generated, upsertIntentNotes: [] })).toThrow(/cannot be combined/);
    expect(() => applySceneDiff(base, { ...generated, deleteIntentNotes: [] })).toThrow(/cannot be combined/);
    expect(() => applySceneDiff(base, { ...generated, replaceIntentNotes: null } as unknown as Parameters<typeof applySceneDiff>[1])).toThrow(/replaceIntentNotes must be an array/);
    expect(() => applySceneDiff(base, { ...generated, replaceIntentNotes: [null] } as unknown as Parameters<typeof applySceneDiff>[1])).toThrow(/intent note must be an object/);
    expect(() => applySceneDiff(base, { ...generated, replaceIntentNotes: [{ id: 'c2', body: 'duplicate', createdRev: 3 }, { id: 'c2', body: 'duplicate again', createdRev: 3 }] })).toThrow(/duplicate intent note ids/);
    expect(() => applySceneDiff(base, { ...generated, replaceIntentNotes: [{ id: 'c2', body: '   ', createdRev: 3 }] })).toThrow(/body must be a nonempty string/);
  });

  it('translates note anchors with artifact geometry', () => {
    const artifact = artifactWithNote();
    const moved = translateArtifact(artifact, 12, -20);
    expect(moved.nodes[0].bounds.x).toBe(12);
    expect(moved.intentNotes![0].anchor).toEqual({ x: 332, y: 220 });
    expect(artifact.intentNotes![0].anchor).toEqual({ x: 320, y: 240 });
  });

  it('rejects malformed notes in compact JSON', () => {
    const artifact = artifactWithNote();
    const compact = toCompactArtifact(artifact) as Record<string, unknown>;
    const notes = compact.intentNotes as Array<Record<string, unknown>>;
    const badStatus = JSON.parse(JSON.stringify(compact));
    badStatus.intentNotes = [{ ...notes[0], status: 'bogus' }];
    expect(() => parseArtifact(JSON.stringify(badStatus))).toThrow(/status is invalid/);
    const badAnchor = JSON.parse(JSON.stringify(compact));
    badAnchor.intentNotes = [{ ...notes[0], anchor: { x: 'nope', y: 1 } }];
    expect(() => parseArtifact(JSON.stringify(badAnchor))).toThrow(/anchor is malformed/);
    const badTargets = JSON.parse(JSON.stringify(compact));
    badTargets.intentNotes = [{ ...notes[0], targetIds: 'n1' }];
    expect(() => parseArtifact(JSON.stringify(badTargets))).toThrow(/targetIds/);
    const duplicate = JSON.parse(JSON.stringify(compact));
    duplicate.intentNotes = [notes[0], notes[0]];
    expect(() => parseArtifact(JSON.stringify(duplicate))).toThrow(/duplicate intent note id/);
    const emptyBody = JSON.parse(JSON.stringify(compact));
    emptyBody.intentNotes = [{ ...notes[0], body: '   ' }];
    expect(() => parseArtifact(JSON.stringify(emptyBody))).toThrow(/body must be a nonempty string/);
    const fractionalRev = JSON.parse(JSON.stringify(compact));
    fractionalRev.intentNotes = [{ ...notes[0], createdRev: 1.5 }];
    expect(() => parseArtifact(JSON.stringify(fractionalRev))).toThrow(/createdRev must be a nonnegative integer/);
    const negativeResolutionRev = JSON.parse(JSON.stringify(compact));
    negativeResolutionRev.intentNotes = [{ ...notes[0], resolution: { rev: -1 } }];
    expect(() => parseArtifact(JSON.stringify(negativeResolutionRev))).toThrow(/resolution rev must be a nonnegative integer/);
    const confidenceOutOfRange = JSON.parse(JSON.stringify(compact));
    confidenceOutOfRange.intentNotes = [{ ...notes[0], resolution: { confidence: 1.2 } }];
    expect(() => parseArtifact(JSON.stringify(confidenceOutOfRange))).toThrow(/confidence must be between 0 and 1/);
    const duplicateTargets = JSON.parse(JSON.stringify(compact));
    duplicateTargets.intentNotes = [{ ...notes[0], targetIds: ['n1', 'n1'] }];
    expect(() => parseArtifact(JSON.stringify(duplicateTargets))).toThrow(/targetIds contains duplicates/);
    const nonArray = JSON.parse(JSON.stringify(compact));
    nonArray.intentNotes = {};
    expect(() => parseArtifact(JSON.stringify(nonArray))).toThrow(/intentNotes must be an array/);
    const badNextNote = JSON.parse(JSON.stringify(compact));
    badNextNote.metadata = { ...badNextNote.metadata, nextNote: 0 };
    expect(() => parseArtifact(JSON.stringify(badNextNote))).toThrow(/metadata\.nextNote must be a positive integer/);
    const nanNextNote = structuredClone(compact);
    (nanNextNote.metadata as Record<string, unknown>).nextNote = Number.NaN;
    expect(() => hydrateCompactArtifact(nanNextNote)).toThrow(/metadata\.nextNote must be a positive integer/);
  });

  it('rejects malformed notes in .wf', () => {
    const artifact = artifactWithNote();
    const wf = serializeWf(artifact);
    const noteLine = wf.split('\n').find((line) => line.startsWith('c|'))!;
    expect(() => parseWf(wf.replace(noteLine, noteLine.replace('|queued|', '|bogus|')))).toThrow(/invalid intent note status/);
    expect(() => parseWf(wf.replace(noteLine, noteLine.replace('320,240|', '320|')))).toThrow(/anchor/);
    expect(() => parseWf(`${wf}${noteLine}\n`)).toThrow(/duplicate/);
    expect(() => parseWf(wf.replace(noteLine, noteLine.replace('resolvedRev=4', 'resolvedRev=abc')))).toThrow(/resolvedRev/);
    expect(() => parseWf(wf.replace(noteLine, `${noteLine}|bogus=1`))).toThrow(/unknown option/);
    expect(() => parseWf(wf.replace(noteLine, noteLine.replace('|n1|', '|n1,n1|')))).toThrow(/targetIds contains duplicates/);
    expect(() => parseWf(wf.replace('nextNote=2', 'nextNote=0'))).toThrow(/metadata\.nextNote/);
  });

  it('blocks handoff while unresolved notes exist and keeps resolved notes as audit metadata', () => {
    const artifact = artifactWithNote();
    for (const status of ['open', 'queued', 'interpreting', 'preview-ready', 'stale'] as const) {
      const blocked = structuredClone(artifact);
      blocked.intentNotes = [
        makeIntentNote('c1', 'make it light blue', 3, { targetIds: ['n1'], status }),
        makeIntentNote('c2', 'done note', 3, { status: 'applied', resolution: { rev: 4 } })
      ];
      const history = approveVersion(createVersionHistory(blocked));
      expect(() => createImplementationHandoff(history)).toThrow(/blocked by unresolved intent notes: c1/);
    }

    artifact.intentNotes = [
      makeIntentNote('c2', 'done note', 3, { status: 'applied', resolution: { rev: 4 } }),
      makeIntentNote('c3', 'dismissed note', 3, { status: 'dismissed' })
    ];
    artifact.metadata.nextNote = 4;
    const history = approveVersion(createVersionHistory(artifact));
    const handoff = createImplementationHandoff(history);
    expect(handoff.unresolvedQuestions.some((entry) => entry.id === 'c2' || entry.id === 'c3')).toBe(false);
    expect((handoff.scene.intentNotes as unknown[]).length).toBe(2);
  });
});
