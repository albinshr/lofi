import type { IntentNotePreviewGroup, ScenePatch } from './agent';
import type { CameraState, ViewportSize } from './camera';
import type { CompactArtifact, ProjectionMode, ProjectionOptions, SceneDiff } from './serialization';
import type { ImportedSceneInput } from './sceneimport';
import type { Bounds } from './types';

export interface LofiHostResult {
  ok: boolean;
  message: string;
}

export type LofiHostIntentNoteExplanation = Partial<Omit<IntentNotePreviewGroup, 'noteId'>> & {
  id?: string;
  noteId?: string;
  sourceNoteId?: string;
};

export interface LofiHostPatchExplanation {
  recognizedInput?: string[];
  inferredActions?: string[];
  affectedTargets?: string[];
  uncertainty?: string[];
  changeList?: string[];
  confidence?: number;
  note?: string;
  sourceNoteId?: string;
  sourceNoteIds?: string[];
  noteIds?: string[];
  notes?: LofiHostIntentNoteExplanation[];
  noteGroups?: LofiHostIntentNoteExplanation[];
  noteExplanations?: LofiHostIntentNoteExplanation[];
}

export interface LofiHostIntentNoteList {
  format: 'lofi-intent-notes/v1';
  artifactId: string;
  rev: number;
  notes: Array<Record<string, unknown>>;
}

export interface LofiHostViewport {
  camera: CameraState;
  size: ViewportSize;
  world: Bounds;
}

export interface LofiHostVersionSummary {
  id: string;
  rev: number;
  origin: string;
  baseVersionId: string | null;
  note: string;
}

export interface LofiHostSummary {
  format: 'lofi-host-summary/v1';
  artifact: {
    id: string;
    title: string;
    kind: string;
    template: string;
    rev: number;
    status: string;
    nodeCount: number;
    edgeCount: number;
  };
  versions: {
    count: number;
    activeVersionId: string | null;
    activeIndex: number;
    approvedVersionId: string | null;
    workingCopyMatchesApproved: boolean;
    viewingOlderVersion: boolean;
    items: LofiHostVersionSummary[];
  };
  preview: {
    id: string;
    baseRev: number;
    recognizedInput: string[];
    inferredActions: string[];
    affectedTargets: string[];
    uncertainty: string[];
    changeList: string[];
    confidence: number;
    patchOps: number;
    stale: boolean;
  } | null;
  compare: {
    mode: boolean;
    side: 'current' | 'previous';
  };
  viewport: LofiHostViewport;
  intentNotes: {
    total: number;
    open: number;
    pending: number;
  };
  status: string;
}

export interface LofiHostApi {
  format: 'lofi-host-api/v1';
  summary: () => LofiHostSummary;
  scene: () => CompactArtifact;
  sceneWf: () => string;
  sceneDiff: (sinceRev: number) => SceneDiff;
  selection: () => string[];
  viewport: () => LofiHostViewport;
  intentNotes: () => LofiHostIntentNoteList;
  pendingIntentNotes: () => LofiHostIntentNoteList;
  sendIntentNotes: () => Promise<LofiHostResult>;
  packet: (intent?: 'interpret' | 'refine' | 'implement' | 'review', projection?: ProjectionMode, options?: ProjectionOptions) => Record<string, unknown>;
  generate: (prompt: string) => Promise<LofiHostResult>;
  importWebsite: (url: string, html?: string) => Promise<LofiHostResult>;
  importScene: (scene: ImportedSceneInput) => Promise<LofiHostResult>;
  importWf: (text: string) => Promise<LofiHostResult>;
  replaceWf: (text: string) => Promise<LofiHostResult>;
  refine: (feedback: string) => Promise<LofiHostResult>;
  stagePatch: (patch: ScenePatch, explanation?: LofiHostPatchExplanation) => Promise<LofiHostResult>;
  applyPreview: () => Promise<LofiHostResult>;
  cancelPreview: () => Promise<LofiHostResult>;
  previousVersion: () => Promise<LofiHostResult>;
  nextVersion: () => Promise<LofiHostResult>;
  compare: () => Promise<LofiHostResult>;
  revert: () => Promise<LofiHostResult>;
  approve: () => Promise<LofiHostResult>;
  implementationHandoff: () => Promise<LofiHostResult & { markdown?: string }>;
}

export type WireframeHostResult = LofiHostResult;
export type WireframeHostPatchExplanation = LofiHostPatchExplanation;
export type WireframeHostViewport = LofiHostViewport;
export type WireframeHostVersionSummary = LofiHostVersionSummary;
export type WireframeHostSummary = LofiHostSummary;
export type WireframeHostApi = LofiHostApi;

declare global {
  interface Window {
    lofiHost?: LofiHostApi;
    wireframeHost?: WireframeHostApi;
  }
}
