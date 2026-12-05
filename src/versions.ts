import { evaluateContractQuality, type ContractFinding } from './contractquality';
import { cloneArtifact } from './scene';
import { diffArtifacts, parseArtifact, summaryMarkdown, toCompactArtifact, type CompactArtifact } from './serialization';
import { serializeWf } from './wf';
import type { Artifact } from './types';

const VERSION_HISTORY_FORMAT = 'wireframe-version-history/v1';
const LEGACY_VERSION_HISTORY_FORMAT = 'lofi-version-history/v1';

export type VersionOrigin = 'generated' | 'refinement' | 'checkpoint' | 'revert';

export interface ArtifactVersion {
  id: string;
  rev: number;
  artifact: Artifact;
  baseVersionId: string | null;
  origin: VersionOrigin;
  note: string;
}

export interface VersionHistory {
  artifactId: string;
  versions: ArtifactVersion[];
  activeVersionId: string;
  approvedVersionId: string | null;
  nextVersion: number;
}

export interface ImplementationHandoff {
  format: 'wireframe-implementation-handoff/v1';
  approvedVersion: {
    id: string;
    rev: number;
    baseVersionId: string | null;
    origin: VersionOrigin;
    note: string;
  };
  artifact: {
    id: string;
    rev: number;
    kind: Artifact['kind'];
    status: 'ready';
  };
  scene: CompactArtifact;
  summaryMarkdown: string;
  unresolvedQuestions: Array<{ id: string; question: string }>;
  findings: ContractFinding[];
  agentBriefMarkdown: string;
}

function deepFreeze<T>(value: T): T {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const child of Object.values(value)) {
    if (child && typeof child === 'object') deepFreeze(child);
  }
  return value;
}

function freezeHistory(history: VersionHistory): VersionHistory {
  Object.freeze(history.versions);
  return Object.freeze(history);
}

function makeVersion(id: string, artifact: Artifact, baseVersionId: string | null, origin: VersionOrigin, note: string): ArtifactVersion {
  return deepFreeze({
    id,
    rev: artifact.rev,
    artifact: cloneArtifact(artifact),
    baseVersionId,
    origin,
    note
  });
}

export function createVersionHistory(artifact: Artifact, origin: VersionOrigin = 'generated', note = 'Initial artifact'): VersionHistory {
  const version = makeVersion('v1', artifact, null, origin, note);
  return freezeHistory({
    artifactId: artifact.id,
    versions: [version],
    activeVersionId: version.id,
    approvedVersionId: null,
    nextVersion: 2
  });
}

export function appendVersion(
  history: VersionHistory,
  artifact: Artifact,
  options: { origin?: VersionOrigin; note?: string; baseVersionId?: string | null } = {}
): { history: VersionHistory; version: ArtifactVersion } {
  const id = `v${history.nextVersion}`;
  const version = makeVersion(
    id,
    artifact,
    options.baseVersionId === undefined ? history.activeVersionId : options.baseVersionId,
    options.origin ?? 'checkpoint',
    options.note ?? 'Artifact version'
  );
  const next = freezeHistory({
    ...history,
    versions: [...history.versions, version],
    activeVersionId: id,
    nextVersion: history.nextVersion + 1
  });
  return { history: next, version };
}

export function getVersion(history: VersionHistory, id: string): ArtifactVersion | undefined {
  return history.versions.find((version) => version.id === id);
}

export function getActiveVersion(history: VersionHistory): ArtifactVersion {
  return getVersion(history, history.activeVersionId) ?? history.versions[history.versions.length - 1];
}

export function versionIndex(history: VersionHistory, id = history.activeVersionId): number {
  return history.versions.findIndex((version) => version.id === id);
}

export function selectVersion(history: VersionHistory, id: string): VersionHistory {
  if (!getVersion(history, id) || history.activeVersionId === id) return history;
  return freezeHistory({ ...history, activeVersionId: id });
}

export function stepVersion(history: VersionHistory, direction: 'previous' | 'next'): VersionHistory {
  const index = versionIndex(history);
  const nextIndex = direction === 'previous' ? index - 1 : index + 1;
  const version = history.versions[nextIndex];
  return version ? selectVersion(history, version.id) : history;
}

export function approveVersion(history: VersionHistory, id = history.activeVersionId): VersionHistory {
  if (!getVersion(history, id)) return history;
  return freezeHistory({ ...history, approvedVersionId: id });
}

export function scenesEquivalent(a: Artifact, b: Artifact): boolean {
  const diff = diffArtifacts(a, b);
  return diff.upsertNodes.length === 0
    && diff.upsertEdges.length === 0
    && diff.deleteNodes.length === 0
    && diff.deleteEdges.length === 0
    && a.id === b.id
    && a.kind === b.kind
    && a.template === b.template
    && a.title === b.title
    && JSON.stringify(semanticMetadata(a)) === JSON.stringify(semanticMetadata(b));
}

export function intentNotesEquivalent(a: Artifact, b: Artifact): boolean {
  return JSON.stringify(canonicalIntentNotes(a)) === JSON.stringify(canonicalIntentNotes(b));
}

export function coordinationStateEquivalent(a: Artifact, b: Artifact): boolean {
  return intentNotesEquivalent(a, b) && effectiveNextNote(a) === effectiveNextNote(b);
}

export function coordinationDigest(artifact: Artifact): string {
  return JSON.stringify({
    notes: canonicalIntentNotes(artifact),
    nextNote: effectiveNextNote(artifact)
  });
}

function canonicalIntentNotes(artifact: Artifact): Array<Record<string, unknown>> {
  return [...(artifact.intentNotes ?? [])]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((note) => {
      const canonical: Record<string, unknown> = {
        id: note.id,
        body: note.body,
        targetIds: [...note.targetIds],
        createdRev: note.createdRev,
        status: note.status
      };
      if (note.anchor) canonical.anchor = { x: note.anchor.x, y: note.anchor.y };
      if (note.resolution) {
        const resolution: Record<string, unknown> = {};
        if (note.resolution.rev !== undefined) resolution.rev = note.resolution.rev;
        if (note.resolution.versionId !== undefined) resolution.versionId = note.resolution.versionId;
        if (note.resolution.summary !== undefined) resolution.summary = note.resolution.summary;
        if (note.resolution.confidence !== undefined) resolution.confidence = note.resolution.confidence;
        if (Object.keys(resolution).length > 0) canonical.resolution = resolution;
      }
      return canonical;
    });
}

function effectiveNextNote(artifact: Artifact): number {
  const metadataNext = artifact.metadata.nextNote;
  const counter = typeof metadataNext === 'number' && Number.isInteger(metadataNext) && metadataNext >= 1 ? metadataNext : 1;
  const highest = (artifact.intentNotes ?? []).reduce((max, note) => {
    if (!/^c\d+$/.test(note.id)) return max;
    return Math.max(max, Number(note.id.slice(1)));
  }, 0);
  return Math.max(counter, highest + 1);
}

function semanticMetadata(artifact: Artifact): Record<string, string | number | undefined> {
  const ignored = new Set(['updatedBy', 'nextNode', 'nextEdge', 'nextNote', 'approvedVersionId']);
  return Object.fromEntries(
    Object.entries(artifact.metadata)
      .filter(([key]) => !ignored.has(key))
      .sort(([a], [b]) => a.localeCompare(b))
  );
}

export function checkpointWorkingCopy(history: VersionHistory, artifact: Artifact): { history: VersionHistory; checkpoint?: ArtifactVersion } {
  const active = getActiveVersion(history);
  if (scenesEquivalent(active.artifact, artifact) && coordinationStateEquivalent(active.artifact, artifact)) return { history };
  const appended = appendVersion(history, artifact, {
    origin: 'checkpoint',
    note: 'Working copy checkpoint',
    baseVersionId: history.activeVersionId
  });
  return { history: appended.history, checkpoint: appended.version };
}

export function nextRevisionNumber(history: VersionHistory, baseRev: number): number {
  const highestVersionRev = history.versions.reduce((highest, version) => Math.max(highest, version.rev), 0);
  return Math.max(baseRev + 1, highestVersionRev + 1);
}

export function artifactForVersion(history: VersionHistory, version: ArtifactVersion): Artifact {
  const artifact = cloneArtifact(version.artifact);
  artifact.status = history.approvedVersionId === version.id ? 'ready' : 'draft';
  return artifact;
}

export function createImplementationHandoff(history: VersionHistory): ImplementationHandoff {
  if (!history.approvedVersionId) throw new Error('implementation handoff requires an approved version');
  const version = getVersion(history, history.approvedVersionId);
  if (!version) throw new Error(`approved version ${history.approvedVersionId} is missing`);
  const artifact = artifactForVersion(history, version);
  artifact.status = 'ready';
  artifact.metadata.approvedVersionId = version.id;
  const blockingNotes = (artifact.intentNotes ?? []).filter((note) => (
    note.status === 'open'
    || note.status === 'queued'
    || note.status === 'interpreting'
    || note.status === 'preview-ready'
    || note.status === 'stale'
  ));
  if (blockingNotes.length > 0) {
    throw new Error(`implementation handoff is blocked by unresolved intent notes: ${blockingNotes.map((note) => note.id).join(', ')}`);
  }
  const scene = toCompactArtifact(artifact);
  const summary = summaryMarkdown(artifact);
  const findings = evaluateContractQuality(artifact);
  const unresolvedQuestions = artifact.nodes
    .filter((node) => node.role === 'doc.question' && node.label.trim())
    .map((node) => ({ id: node.id, question: node.label.trim() }));
  const brief = [
    `# Implementation handoff: ${artifact.title}`,
    '',
    'Use the approved wireframe scene as the source of truth. Do not ask the user to restate the design unless a requirement is missing. Preserve labels, names, layout intent, semantic roles, and manual edits.',
    '',
    `Approved version: ${version.id} · rev ${version.rev}`,
    version.note ? `Version note: ${version.note}` : '',
    '',
    '## Summary',
    summary,
    '',
    '## Unresolved questions',
    ...(unresolvedQuestions.length ? unresolvedQuestions.map((entry) => `- ${entry.id}: ${entry.question}`) : ['- None recorded.']),
    '',
    '## Contract findings (advisory)',
    ...(findings.length
      ? findings.map((finding) => `- [${finding.severity}] ${finding.rule}${finding.targetIds.length ? ` (${finding.targetIds.join(', ')})` : ''}: ${finding.message} Suggested correction: ${finding.suggestion}`)
      : ['- None.']),
    '',
    'Contract findings are advisory. They inform implementation but do not replace canvas approval.',
    '',
    '## Wireframe scene (.wf)',
    '```wf',
    serializeWf(artifact).trimEnd(),
    '```'
  ].join('\n');
  return {
    format: 'wireframe-implementation-handoff/v1',
    approvedVersion: {
      id: version.id,
      rev: version.rev,
      baseVersionId: version.baseVersionId,
      origin: version.origin,
      note: version.note
    },
    artifact: {
      id: artifact.id,
      rev: artifact.rev,
      kind: artifact.kind,
      status: 'ready'
    },
    scene,
    summaryMarkdown: summary,
    unresolvedQuestions,
    findings,
    agentBriefMarkdown: brief
  };
}

export function serializeVersionHistory(history: VersionHistory): string {
  return JSON.stringify({
    format: VERSION_HISTORY_FORMAT,
    artifactId: history.artifactId,
    activeVersionId: history.activeVersionId,
    approvedVersionId: history.approvedVersionId,
    nextVersion: history.nextVersion,
    versions: history.versions.map((version) => ({
      id: version.id,
      rev: version.rev,
      baseVersionId: version.baseVersionId,
      origin: version.origin,
      note: version.note,
      artifact: toCompactArtifact(version.artifact)
    }))
  });
}

export function parseVersionHistory(json: string): VersionHistory | null {
  try {
    const input = JSON.parse(json) as {
      format?: unknown;
      artifactId?: unknown;
      activeVersionId?: unknown;
      approvedVersionId?: unknown;
      nextVersion?: unknown;
      versions?: unknown;
    };
    if ((input.format !== VERSION_HISTORY_FORMAT && input.format !== LEGACY_VERSION_HISTORY_FORMAT) || typeof input.artifactId !== 'string' || !Array.isArray(input.versions) || input.versions.length === 0) return null;
    const versions: ArtifactVersion[] = [];
    for (const entry of input.versions) {
      if (!entry || typeof entry !== 'object') return null;
      const candidate = entry as { id?: unknown; rev?: unknown; baseVersionId?: unknown; origin?: unknown; note?: unknown; artifact?: unknown };
      if (typeof candidate.id !== 'string' || !candidate.artifact) return null;
      const artifact = parseArtifact(JSON.stringify(candidate.artifact));
      versions.push(makeVersion(
        candidate.id,
        artifact,
        typeof candidate.baseVersionId === 'string' ? candidate.baseVersionId : null,
        isVersionOrigin(candidate.origin) ? candidate.origin : 'checkpoint',
        typeof candidate.note === 'string' ? candidate.note : 'Artifact version'
      ));
    }
    const highestVersionNumber = versions.reduce((highest, version) => {
      const match = /^v(\d+)$/.exec(version.id);
      return match ? Math.max(highest, Number(match[1])) : highest;
    }, 0);
    const activeVersionId = typeof input.activeVersionId === 'string' && versions.some((version) => version.id === input.activeVersionId)
      ? input.activeVersionId
      : versions[versions.length - 1].id;
    const approvedVersionId = typeof input.approvedVersionId === 'string' && versions.some((version) => version.id === input.approvedVersionId)
      ? input.approvedVersionId
      : null;
    return freezeHistory({
      artifactId: input.artifactId,
      versions,
      activeVersionId,
      approvedVersionId,
      nextVersion: Math.max(Number(input.nextVersion) || 1, highestVersionNumber + 1)
    });
  } catch {
    return null;
  }
}

function isVersionOrigin(value: unknown): value is VersionOrigin {
  return value === 'generated' || value === 'refinement' || value === 'checkpoint' || value === 'revert';
}

