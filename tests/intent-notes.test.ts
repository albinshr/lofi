import { describe, expect, it } from 'vitest';
import { allocateIntentNoteId, createArtifact, makeIntentNote, makeNode } from '../src/scene';
import { diffArtifacts, parseArtifact, serializeArtifact, toCompactArtifact } from '../src/serialization';
import { parseWf, serializeWf } from '../src/wf';
import { approveVersion, createImplementationHandoff, createVersionHistory, scenesEquivalent } from '../src/versions';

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
    const parsed = parseWf(wf);
    const note = parsed.intentNotes![0];
    expect(note.body).toBe('make it "light blue" | really\nyes');
    expect(note.status).toBe('queued');
    expect(note.anchor).toEqual({ x: 320, y: 240 });
    expect(note.resolution).toEqual({ rev: 4, versionId: 'v2', summary: 'changed the fill token', confidence: 0.86 });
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

  it('treats note-only changes as equivalent and emits no diff entries', () => {
    const a = artifactWithNote();
    const b = structuredClone(a);
    b.intentNotes = [makeIntentNote('c9', 'different note', 5, { targetIds: ['n1'] })];
    b.metadata.nextNote = 10;
    expect(scenesEquivalent(a, b)).toBe(true);
    const diff = diffArtifacts(a, b);
    expect(diff.upsertNodes).toHaveLength(0);
    expect(diff.upsertEdges).toHaveLength(0);
    expect(diff.deleteNodes).toHaveLength(0);
    expect(diff.deleteEdges).toHaveLength(0);
    const c = structuredClone(a);
    delete c.intentNotes;
    expect(scenesEquivalent(a, c)).toBe(true);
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
  });

  it('carries unresolved notes into handoff unresolved questions', () => {
    const artifact = artifactWithNote();
    artifact.intentNotes = [
      makeIntentNote('c1', 'make it light blue', 3, { targetIds: ['n1'], status: 'open' }),
      makeIntentNote('c2', 'done note', 3, { status: 'applied', resolution: { rev: 4 } }),
      makeIntentNote('c3', 'dismissed note', 3, { status: 'dismissed' })
    ];
    let history = createVersionHistory(artifact);
    history = approveVersion(history);
    const handoff = createImplementationHandoff(history);
    expect(handoff.unresolvedQuestions.some((entry) => entry.id === 'c1' && entry.question.includes('make it light blue'))).toBe(true);
    expect(handoff.unresolvedQuestions.some((entry) => entry.id === 'c2')).toBe(false);
    expect(handoff.unresolvedQuestions.some((entry) => entry.id === 'c3')).toBe(false);
    // The full compact scene still carries all notes for audit.
    expect((handoff.scene.intentNotes as unknown[]).length).toBe(3);
  });
});
