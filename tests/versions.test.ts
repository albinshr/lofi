import { describe, expect, it } from 'vitest';
import { cloneArtifact, createArtifact, makeEdge, makeIntentNote, makeNode } from '../src/scene';
import {
  appendVersion,
  approveVersion,
  artifactForVersion,
  checkpointWorkingCopy,
  coordinationDigest,
  createImplementationHandoff,
  createVersionHistory,
  getActiveVersion,
  nextRevisionNumber,
  parseVersionHistory,
  scenesEquivalent,
  serializeVersionHistory,
  stepVersion
} from '../src/versions';

function artifactWithObjective() {
  const artifact = createArtifact('design', 'Research loop', false);
  artifact.kind = 'ai-rd-system';
  artifact.nodes = [makeNode('n1', 'box', { x: 0, y: 0, width: 192, height: 72 }, { role: 'ai.objective', label: 'Improve eval reliability' })];
  artifact.edges = [makeEdge('e1', 'arrow', { x: 96, y: 36 }, { x: 240, y: 36 }, { role: 'ai.selects', fromId: 'n1', toId: 'n1' })];
  artifact.metadata.nextNode = 2;
  artifact.metadata.nextEdge = 2;
  return artifact;
}

describe('immutable version history', () => {
  it('snapshots the first generated artifact without mutating it', () => {
    const artifact = artifactWithObjective();
    const before = structuredClone(artifact);
    const history = createVersionHistory(artifact, 'generated', 'Agent-generated first artifact');

    expect(artifact).toEqual(before);
    expect(history.versions).toHaveLength(1);
    expect(history.activeVersionId).toBe('v1');
    expect(getActiveVersion(history).artifact).toEqual(artifact);
    expect(Object.isFrozen(getActiveVersion(history).artifact)).toBe(true);
  });

  it('checkpoints working-copy edits, navigates backward and forward, and keeps every snapshot', () => {
    const artifact = artifactWithObjective();
    const initial = createVersionHistory(artifact, 'generated', 'Initial');
    const edited = cloneArtifact(artifact);
    edited.rev = 1;
    edited.nodes[0].bounds.x = 24;

    const checkpointed = checkpointWorkingCopy(initial, edited);
    expect(checkpointed.checkpoint?.origin).toBe('checkpoint');
    expect(checkpointed.history.versions).toHaveLength(2);

    const back = stepVersion(checkpointed.history, 'previous');
    expect(back.activeVersionId).toBe('v1');
    const forward = stepVersion(back, 'next');
    expect(forward.activeVersionId).toBe('v2');
    expect(forward.versions).toHaveLength(2);
  });

  it('checkpoints note-only coordination changes even when the visual scene is equivalent', () => {
    const artifact = artifactWithObjective();
    const initial = createVersionHistory(artifact, 'generated', 'Initial');
    const edited = cloneArtifact(artifact);
    edited.intentNotes = [makeIntentNote('c1', 'close the feedback loop', artifact.rev, { targetIds: ['n1'], status: 'open' })];
    edited.metadata.nextNote = 2;

    const checkpointed = checkpointWorkingCopy(initial, edited);
    expect(checkpointed.checkpoint?.rev).toBe(artifact.rev);
    expect(checkpointed.history.versions).toHaveLength(2);
    expect(checkpointed.history.activeVersionId).toBe('v2');

    const unchanged = checkpointWorkingCopy(checkpointed.history, cloneArtifact(edited));
    expect(unchanged.checkpoint).toBeUndefined();
    expect(unchanged.history.versions).toHaveLength(2);
  });

  it('produces a deterministic coordination digest independent of note storage order', () => {
    const artifact = artifactWithObjective();
    artifact.intentNotes = [
      makeIntentNote('c2', 'second', 0, { targetIds: ['n1'], status: 'queued' }),
      makeIntentNote('c1', 'first', 0, { targetIds: ['n1'], status: 'open' })
    ];
    artifact.metadata.nextNote = 3;
    const reordered = cloneArtifact(artifact);
    reordered.intentNotes = [...reordered.intentNotes!].reverse();
    expect(coordinationDigest(artifact)).toBe(coordinationDigest(reordered));

    const mutated = cloneArtifact(artifact);
    mutated.intentNotes![0].body = 'changed';
    expect(coordinationDigest(artifact)).not.toBe(coordinationDigest(mutated));
  });

  it('can reapprove a same-revision coordination checkpoint after a note is dismissed', () => {
    const artifact = artifactWithObjective();
    const approved = approveVersion(createVersionHistory(artifact, 'generated', 'Initial'));

    const withNote = cloneArtifact(artifact);
    withNote.intentNotes = [makeIntentNote('c1', 'close the feedback loop', artifact.rev, { targetIds: ['n1'], status: 'open' })];
    withNote.metadata.nextNote = 2;
    const noteCheckpoint = checkpointWorkingCopy(approved, withNote).history;
    expect(noteCheckpoint.activeVersionId).toBe('v2');
    expect(getActiveVersion(noteCheckpoint).rev).toBe(artifact.rev);

    const dismissed = cloneArtifact(withNote);
    dismissed.intentNotes![0].status = 'dismissed';
    dismissed.intentNotes![0].resolution = { rev: artifact.rev, summary: 'dismissed by user' };
    const dismissedCheckpoint = checkpointWorkingCopy(noteCheckpoint, dismissed).history;
    expect(dismissedCheckpoint.activeVersionId).toBe('v3');
    expect(getActiveVersion(dismissedCheckpoint).rev).toBe(artifact.rev);

    const reapproved = approveVersion(dismissedCheckpoint);
    const handoff = createImplementationHandoff(reapproved);
    expect(reapproved.approvedVersionId).toBe('v3');
    expect(handoff.approvedVersion.rev).toBe(artifact.rev);
    expect((handoff.scene.intentNotes as Array<{ status?: string }>)[0].status).toBe('dismissed');
  });

  it('branches feedback from an older viewed version without deleting later versions', () => {
    const artifact = artifactWithObjective();
    const initial = createVersionHistory(artifact, 'generated', 'Initial');
    const edited = cloneArtifact(artifact);
    edited.rev = 1;
    edited.nodes[0].bounds.x = 24;
    const checkpointed = checkpointWorkingCopy(initial, edited).history;
    const viewingOlder = stepVersion(checkpointed, 'previous');

    const refined = cloneArtifact(artifact);
    refined.nodes[0].role = 'ai.hypothesis';
    refined.rev = nextRevisionNumber(viewingOlder, artifact.rev);
    const appended = appendVersion(viewingOlder, refined, {
      origin: 'refinement',
      baseVersionId: viewingOlder.activeVersionId,
      note: 'feedback on v1'
    });

    expect(appended.version.baseVersionId).toBe('v1');
    expect(appended.history.versions).toHaveLength(3);
    expect(appended.history.versions.map((version) => version.id)).toEqual(['v1', 'v2', 'v3']);
    expect(appended.history.activeVersionId).toBe('v3');
  });

  it('uses monotonically increasing workspace revisions across branches', () => {
    const artifact = artifactWithObjective();
    const initial = createVersionHistory(artifact, 'generated', 'Initial');
    const edited = cloneArtifact(artifact);
    edited.rev = 1;
    edited.nodes[0].bounds.x = 24;
    const checkpointed = checkpointWorkingCopy(initial, edited).history;
    const viewingOlder = stepVersion(checkpointed, 'previous');

    expect(nextRevisionNumber(viewingOlder, artifact.rev)).toBe(2);
  });

  it('approves an immutable version and builds handoff from that approved scene', () => {
    const artifact = artifactWithObjective();
    artifact.nodes.push(makeNode('n2', 'text', { x: 0, y: 100, width: 192, height: 24 }, { role: 'doc.question', label: 'Which metrics matter?' }));
    const initial = createVersionHistory(artifact, 'generated', 'Initial');
    const approved = approveVersion(initial, 'v1');
    const handoff = createImplementationHandoff(approved);

    expect(approved.approvedVersionId).toBe('v1');
    expect(handoff.format).toBe('wireframe-implementation-handoff/v1');
    expect(handoff.approvedVersion.id).toBe('v1');
    expect(handoff.scene.status).toBe('ready');
    expect(handoff.scene.nodes[0]).toMatchObject({ role: 'ai.objective', label: 'Improve eval reliability' });
    expect(handoff.scene.edges[0]).toMatchObject({ role: 'ai.selects', fromId: 'n1', toId: 'n1' });
    expect(handoff.unresolvedQuestions).toEqual([{ id: 'n2', question: 'Which metrics matter?' }]);
    expect(handoff.agentBriefMarkdown).toContain('## Unresolved questions');
    expect(handoff.agentBriefMarkdown).toContain('n2: Which metrics matter?');
    expect(handoff.agentBriefMarkdown).toContain('Use the approved wireframe scene as the source of truth');
    expect(handoff.agentBriefMarkdown).toContain('Do not ask the user to restate the design');
    expect(handoff.agentBriefMarkdown).toContain('```wf');
    expect(handoff.agentBriefMarkdown).toContain('ai.objective|Improve eval reliability');
    expect(handoff.agentBriefMarkdown).toContain('Approved version: v1');
    expect(artifactForVersion(approved, getActiveVersion(approved)).status).toBe('ready');
  });

  it('does not treat artifact-level changes as equivalent scene content', () => {
    const artifact = artifactWithObjective();
    const renamed = cloneArtifact(artifact);
    renamed.title = 'Changed without approval';
    const retargeted = cloneArtifact(artifact);
    retargeted.metadata.prompt = 'different source intent';
    const countersOnly = cloneArtifact(artifact);
    countersOnly.metadata.nextNode = 99;
    countersOnly.metadata.nextEdge = 99;
    countersOnly.metadata.updatedBy = 'agent';

    expect(scenesEquivalent(artifact, renamed)).toBe(false);
    expect(scenesEquivalent(artifact, retargeted)).toBe(false);
    expect(scenesEquivalent(artifact, countersOnly)).toBe(true);
  });

  it('survives compact JSON serialization with versions, approval, roles, and parent links intact', () => {
    const artifact = artifactWithObjective();
    const initial = createVersionHistory(artifact, 'generated', 'Initial');
    const edited = cloneArtifact(artifact);
    edited.rev = 1;
    edited.nodes[0].bounds.x = 24;
    const checkpointed = checkpointWorkingCopy(initial, edited).history;
    const approved = approveVersion(checkpointed, 'v1');

    const parsed = parseVersionHistory(serializeVersionHistory(approved));
    expect(parsed).not.toBeNull();
    expect(parsed?.versions).toHaveLength(2);
    expect(parsed?.approvedVersionId).toBe('v1');
    expect(parsed?.versions[0].artifact.nodes[0].role).toBe('ai.objective');
    expect(parsed?.versions[1].baseVersionId).toBe('v1');
    expect(Object.isFrozen(parsed?.versions[0].artifact)).toBe(true);
  });
});
