import type { IntentNotePreviewGroup, ScenePatch } from './agent';
import type { CameraState, ViewportSize } from './camera';
import type { CompactArtifact, ProjectionMode, ProjectionOptions, SceneDiff } from './serialization';
import type { ImportedSceneInput } from './sceneimport';
import type { Bounds } from './types';

export interface WireframeHostResult {
  ok: boolean;
  message: string;
}

export type WireframeHostIntentNoteExplanation = Partial<Omit<IntentNotePreviewGroup, 'noteId'>> & {
  id?: string;
  noteId?: string;
  sourceNoteId?: string;
};

export interface WireframeHostPatchExplanation {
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
  notes?: WireframeHostIntentNoteExplanation[];
  noteGroups?: WireframeHostIntentNoteExplanation[];
  noteExplanations?: WireframeHostIntentNoteExplanation[];
}

export interface WireframeHostIntentNoteList {
  format: 'wireframe-intent-notes/v1';
  artifactId: string;
  rev: number;
  notes: Array<Record<string, unknown>>;
}

export interface WireframeHostViewport {
  camera: CameraState;
  size: ViewportSize;
  world: Bounds;
}

export interface WireframeHostVersionSummary {
  id: string;
  rev: number;
  origin: string;
  baseVersionId: string | null;
  note: string;
}

export interface WireframeHostSummary {
  format: 'wireframe-host-summary/v1';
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
    items: WireframeHostVersionSummary[];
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
  viewport: WireframeHostViewport;
  intentNotes: {
    total: number;
    open: number;
    pending: number;
  };
  status: string;
}

export interface WireframeHostApi {
  format: 'wireframe-host-api/v1';
  summary: () => WireframeHostSummary;
  scene: () => CompactArtifact;
  sceneWf: () => string;
  sceneDiff: (sinceRev: number) => SceneDiff;
  selection: () => string[];
  viewport: () => WireframeHostViewport;
  intentNotes: () => WireframeHostIntentNoteList;
  pendingIntentNotes: () => WireframeHostIntentNoteList;
  sendIntentNotes: () => Promise<WireframeHostResult>;
  packet: (intent?: 'interpret' | 'refine' | 'implement' | 'review', projection?: ProjectionMode, options?: ProjectionOptions) => Record<string, unknown>;
  generate: (prompt: string) => Promise<WireframeHostResult>;
  importWebsite: (url: string, html?: string) => Promise<WireframeHostResult>;
  importScene: (scene: ImportedSceneInput) => Promise<WireframeHostResult>;
  importWf: (text: string) => Promise<WireframeHostResult>;
  replaceWf: (text: string) => Promise<WireframeHostResult>;
  refine: (feedback: string) => Promise<WireframeHostResult>;
  stagePatch: (patch: ScenePatch, explanation?: WireframeHostPatchExplanation) => Promise<WireframeHostResult>;
  cancelPreview: () => Promise<WireframeHostResult>;
  previousVersion: () => Promise<WireframeHostResult>;
  nextVersion: () => Promise<WireframeHostResult>;
  compare: () => Promise<WireframeHostResult>;
  revert: () => Promise<WireframeHostResult>;
  implementationHandoff: () => Promise<WireframeHostResult & { markdown?: string; findings?: import('./contractquality').ContractFinding[] }>;
}

export type LofiHostResult = WireframeHostResult;
export type LofiHostPatchExplanation = WireframeHostPatchExplanation;
export type LofiHostViewport = WireframeHostViewport;
export type LofiHostVersionSummary = WireframeHostVersionSummary;
export type LofiHostSummary = WireframeHostSummary;
export type LofiHostApi = WireframeHostApi;

declare global {
  interface Window {
    wireframeHost?: WireframeHostApi;
    lofiHost?: LofiHostApi;
  }
}
