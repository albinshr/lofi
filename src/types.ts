export type Primitive = 'box' | 'ellipse' | 'diamond' | 'parallelogram' | 'document' | 'database' | 'text' | 'image' | 'path' | 'group';
export type EdgeKind = 'line' | 'arrow';
export type Source = 'user' | 'agent' | 'template';
export type Status = 'draft' | 'proposed' | 'refined';
export type Intent = 'artifact' | 'command' | 'parameter' | 'target' | 'context' | 'unknown';
export type TemplateKind = 'mobile' | 'tablet' | 'desktop' | 'design';
export type ArtifactKind = 'ui-wireframe' | 'architecture' | 'flow' | 'design-doc' | 'ai-rd-system' | 'mixed';

export interface Point {
  x: number;
  y: number;
}

export interface StrokePoint extends Point {
  t?: number;
}

export interface Bounds extends Point {
  width: number;
  height: number;
}

export interface NodeStyle {
  stroke: string;
  fill: string;
  strokeWidth: number;
  cornerRadius?: number;
  cornerSmoothing?: number;
}

export interface NodeLayout {
  snapped: boolean;
  snapTarget?: string;
  sizeQuantum?: number;
  constraints: string[];
}

export interface SceneNode {
  id: string;
  primitive: Primitive;
  role: string;
  label: string;
  bounds: Bounds;
  parentId: string | null;
  zIndex: number;
  source: Source;
  status: Status;
  confidence: number;
  style: NodeStyle;
  layout: NodeLayout;
  intent: Intent;
  state?: string;
  points?: Point[];
  rawStroke?: StrokePoint[];
}

export function isScreenNode(node: SceneNode): boolean {
  return node.primitive === 'group' && (node.role === 'screen.mobile' || node.role === 'screen.tablet' || node.role === 'screen.desktop');
}

export interface SceneEdge {
  id: string;
  kind: EdgeKind;
  role: string;
  label: string;
  fromId: string | null;
  toId: string | null;
  from: Point;
  to: Point;
  fromAnchor?: Point;
  toAnchor?: Point;
  direction: 'forward';
  source: Source;
  status: Status;
  confidence: number;
  intent: Intent;
  strokeWidth?: number;
}

export type IntentNoteStatus = 'open' | 'queued' | 'interpreting' | 'preview-ready' | 'applied' | 'dismissed' | 'stale';

export interface IntentNoteResolution {
  rev?: number;
  versionId?: string;
  summary?: string;
  confidence?: number;
}

export interface IntentNote {
  id: string;
  body: string;
  targetIds: string[];
  anchor?: Point;
  createdRev: number;
  status: IntentNoteStatus;
  resolution?: IntentNoteResolution;
}

export interface ArtifactMetadata {
  createdBy: Source;
  updatedBy: Source;
  nextNode: number;
  nextEdge: number;
  nextNote?: number;
  [key: string]: string | number | undefined;
}

export interface Artifact {
  id: string;
  kind: ArtifactKind;
  template: TemplateKind;
  title: string;
  status: 'draft' | 'ready';
  rev: number;
  nodes: SceneNode[];
  edges: SceneEdge[];
  intentNotes?: IntentNote[];
  metadata: ArtifactMetadata;
}

export interface TemplateSpec {
  kind: TemplateKind;
  width: number;
  height: number;
  grid: number;
  margin: number;
}

export const TEMPLATES: Record<TemplateKind, TemplateSpec> = {
  mobile: { kind: 'mobile', width: 390, height: 844, grid: 24, margin: 16 },
  tablet: { kind: 'tablet', width: 834, height: 1112, grid: 24, margin: 24 },
  desktop: { kind: 'desktop', width: 1440, height: 900, grid: 24, margin: 64 },
  design: { kind: 'design', width: 3200, height: 2400, grid: 24, margin: 48 }
};

export const DEFAULT_NODE_STYLE: NodeStyle = {
  stroke: 'ink',
  fill: 'paper',
  strokeWidth: 2
};

export const DEFAULT_NODE_LAYOUT: NodeLayout = {
  snapped: false,
  constraints: []
};
