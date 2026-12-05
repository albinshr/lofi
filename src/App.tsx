import { useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_CAMERA,
  clampZoom,
  panCameraByScreenDelta,
  screenToWorld,
  viewportWorldBounds,
  worldToScreen,
  worldRebaseOffset,
  zoomCameraAt,
  zoomFactorFromWheel,
  type CameraState,
  type ViewportSize
} from './camera';
import { clipboardFragmentBounds, createClipboardFragment, parseClipboardFragment, pasteClipboardFragment, serializeClipboardFragment, type SceneClipboardFragment } from './clipboard';
import { composeMenuIcon, consumeControlMark, isStatefulControl, toggleControlState } from './controlComposition';
import { SceneSvg } from './SceneSvg';
import { BrandMark } from './BrandMark';
import { SelectionContextBar } from './selectionContext';
import { boundsIntersect, connectionSnapPoints, distance, edgeEndpoints, hitTest, simplifyPoints } from './geometry';
import {
  containsBounds,
  adaptiveSmoothStrokePoint,
  isTextInput,
  moveEdgeEndpoint,
  moveSelection,
  findEdgeConnections,
  edgeKindForConnection,
  normalizeBounds,
  nudgeObjects,
  pointInBox,
  resizeNode,
  correctNodePrimitive,
  connectionTargetAnchor,
  type CorrectablePrimitive,
  type DragState,
  type EdgeEnd,
  type ResizeCorner,
  type Tool
} from './interaction';
import { activePage, createPagesState, replaceActiveArtifact, type PagesState } from './pages';
import { exportSceneWf, flushPendingWrites, loadAutosnapPreference, loadEmptyStateDismissedPreference, loadLocalPages, loadLocalVersionHistory, loadScreenKindPreference, PAGES_STORAGE_KEY, parsePagesState, saveAutosnapPreference, saveEmptyStateDismissedPreference, saveLocalPages, saveLocalVersionHistory, saveScreenKindPreference, serializePagesState, VERSIONS_STORAGE_KEY } from './persistence';
import { quantizeQuantum, recognizeStrokeAtZoom, type RecognitionResult } from './recognition';
import { roughSquirclePath } from './rough';
import { cloneArtifact, allocateEdgeId, allocateIntentNoteId, allocateNodeId, makeEdge, makeIntentNote, makeNode, removeIds, translateArtifact } from './scene';
import { addScreen, containingScreenId, duplicateScreen, expandScreenSelection, isScreenNode, type ScreenKind } from './screens';
import { textFontSize, textLayout } from './text';
import { applyPatchWithResult, type IntentNotePreviewGroup, type PatchOp, type RefinementPreview, type ReplacementNoteChanges, type ScenePatch } from './agent';
import { buildFeedbackRefinement } from './feedback';
import { buildGeneratedReplacementPreview, generateProjectArtifact } from './project';
import { generateWebsiteWireframeArtifact, normalizeWebsiteUrl, standaloneWebsiteUrl } from './website';
import { normalizeImportedScene } from './sceneimport';
import { createAgentPacket, diffArtifacts, hydrateCompactArtifact, toCompactArtifact, type CompactArtifact, type ProjectionMode, type ProjectionOptions, type SceneDiff } from './serialization';
import type { ContractFinding } from './contractquality';
import { parseWf, serializeWf } from './wf';
import supportConsoleExampleWf from '../examples/support-console/approved-support-console.wf?raw';
import { connectAgentBridge, type AgentBridgeEventSender, type AgentBridgeStatus } from './agentBridge';
import type { WireframeHostApi, WireframeHostPatchExplanation, WireframeHostResult, WireframeHostSummary, WireframeHostViewport } from './host';

type WireframeHostInternalApi = WireframeHostApi & {
  applyPreview: () => Promise<WireframeHostResult>;
  approve: () => Promise<WireframeHostResult>;
};
import {
  appendVersion,
  approveVersion,
  artifactForVersion,
  checkpointWorkingCopy,
  coordinationDigest,
  coordinationStateEquivalent,
  createImplementationHandoff,
  createVersionHistory,
  getActiveVersion,
  getVersion,
  nextRevisionNumber,
  parseVersionHistory,
  scenesEquivalent,
  serializeVersionHistory,
  selectVersion,
  stepVersion,
  versionIndex,
  type ArtifactVersion,
  type VersionHistory
} from './versions';
import type { Artifact, Bounds, IntentNote, Point, Primitive, SceneNode, StrokePoint } from './types';

type ShapeVariantId = 'square' | 'rectangle' | 'terminator' | 'diamond' | 'parallelogram' | 'document' | 'database';

interface ShapeVariant {
  id: ShapeVariantId;
  label: string;
  primitive: Primitive;
  role?: string;
  width: number;
  height: number;
}

const shapeVariants: ShapeVariant[] = [
  { id: 'square', label: 'Square', primitive: 'box', width: 96, height: 96 },
  { id: 'rectangle', label: 'Process', primitive: 'box', width: 160, height: 96 },
  { id: 'terminator', label: 'Start/End', primitive: 'box', role: 'flow.terminal', width: 160, height: 72 },
  { id: 'diamond', label: 'Decision', primitive: 'diamond', width: 144, height: 96 },
  { id: 'parallelogram', label: 'Input/Output', primitive: 'parallelogram', width: 160, height: 88 },
  { id: 'document', label: 'Document', primitive: 'document', width: 160, height: 104 },
  { id: 'database', label: 'Database', primitive: 'database', width: 136, height: 104 }
];

const screenKinds: ScreenKind[] = ['mobile', 'tablet', 'desktop'];
const screenKindLabels: Record<ScreenKind, string> = {
  mobile: 'Mobile',
  tablet: 'Tablet',
  desktop: 'Desktop'
};

function shapeVariantById(id: ShapeVariantId): ShapeVariant {
  return shapeVariants.find((variant) => variant.id === id) ?? shapeVariants[0];
}

function strokeLength(points: Point[]): number {
  let length = 0;
  for (let index = 1; index < points.length; index += 1) length += distance(points[index - 1], points[index]);
  return length;
}

function directShapeDrag(stroke: StrokePoint[], zoom: number): boolean {
  if (stroke.length < 2) return false;
  const first = stroke[0];
  const last = stroke[stroke.length - 1];
  const xs = stroke.map((point) => point.x);
  const ys = stroke.map((point) => point.y);
  const width = Math.max(...xs) - Math.min(...xs);
  const height = Math.max(...ys) - Math.min(...ys);
  const length = strokeLength(stroke);
  const clickSize = 8 / Math.max(0.01, zoom);
  if (length <= clickSize && width <= clickSize && height <= clickSize) return true;
  if (width < 24 || height < 24 || length === 0) return false;
  return distance(first, last) / length >= 0.72;
}

function directShapeBounds(stroke: StrokePoint[], variant: ShapeVariant, zoom: number): Bounds {
  const first = stroke[0];
  const last = stroke[stroke.length - 1];
  const length = strokeLength(stroke);
  const clickSize = 8 / Math.max(0.01, zoom);
  if (length <= clickSize) {
    return { x: first.x - variant.width / 2, y: first.y - variant.height / 2, width: variant.width, height: variant.height };
  }

  const drawnWidth = Math.abs(last.x - first.x);
  const drawnHeight = Math.abs(last.y - first.y);
  let width = Math.max(24, drawnWidth);
  let height = Math.max(24, drawnHeight);
  if (variant.id === 'square') {
    const side = quantizeQuantum(Math.max(width, height), 24, 24);
    width = side;
    height = side;
  } else {
    width = quantizeQuantum(width, 8, 8);
    height = quantizeQuantum(height, 8, 8);
  }
  let x = last.x >= first.x ? first.x : first.x - width;
  let y = last.y >= first.y ? first.y : first.y - height;
  const xGrid = Math.round(x / 24) * 24;
  const yGrid = Math.round(y / 24) * 24;
  if (Math.abs(xGrid - x) <= 12) x = xGrid;
  if (Math.abs(yGrid - y) <= 12) y = yGrid;
  return { x, y, width, height };
}

const tools: Array<{ id: Tool; label: string; shortcut: string }> = [
  { id: 'select', label: 'Select', shortcut: 'V' },
  { id: 'arrow', label: 'Arrow', shortcut: 'A' },
  { id: 'shape', label: 'Shape', shortcut: 'D' },
  { id: 'erase', label: 'Erase', shortcut: 'E' },
  { id: 'text', label: 'Text', shortcut: 'T' },
  { id: 'line', label: 'Line', shortcut: 'L' }
];

interface TextEditing {
  id: string | null;
  x: number;
  y: number;
  value: string;
  role: string;
}

interface IntentNoteComposer {
  noteId: string | null;
  targetId: string;
  targetLabel: string;
  x: number;
  y: number;
  value: string;
}

interface IntentTarget {
  label: string;
  point: Point;
}

const TEXT_MAX_WIDTH = 480;
const SCENE_CLIPBOARD_MIME = 'application/x-wireframe-scene';
const LEGACY_SCENE_CLIPBOARD_MIME = 'application/x-lofi-scene';
const CHROME_TARGET_SELECTOR = 'button, input, textarea, select, summary, .preview-panel, .selection-context, .version-controls, .intent-batch, .intent-composer, .compare-chrome, .object-navigator, .empty-state, .agent-status, .bridge-status, .text-editor-shell';

function AgentStatus({
  message,
  error,
  embedded = false,
  style,
  elementRef,
  onDismiss
}: {
  message: string;
  error: boolean;
  embedded?: boolean;
  style?: React.CSSProperties;
  elementRef?: React.Ref<HTMLDivElement>;
  onDismiss: () => void;
}) {
  return (
    <div
      ref={elementRef}
      className={`agent-status ${error ? 'error' : 'ok'}${embedded ? ' embedded' : ''}`}
      role={error ? 'alert' : 'status'}
      aria-live={error ? 'assertive' : 'polite'}
      data-agent-status="true"
      data-status-kind={error ? 'error' : 'ok'}
      style={style}
      onPointerDown={(event) => event.stopPropagation()}
      onPointerUp={(event) => event.stopPropagation()}
    >
      <span className="agent-status-label">{error ? 'Error' : 'Agent'}</span>
      <span className="agent-status-message">{message}</span>
      <button type="button" aria-label="Dismiss agent status" onClick={onDismiss}>×</button>
    </div>
  );
}

export default function App() {
  const [pagesState, setPagesState] = useState<PagesState>(() => loadLocalPages() ?? createPagesState());
  const artifact = activePage(pagesState).artifact;
  const [tool, setTool] = useState<Tool>('shape');
  const [shapeVariant, setShapeVariant] = useState<ShapeVariantId>('square');
  const [showShapeMenu, setShowShapeMenu] = useState(false);
  const [screenKind, setScreenKind] = useState<ScreenKind>(() => loadScreenKindPreference());
  const [showScreenMenu, setShowScreenMenu] = useState(false);
  const [autosnap, setAutosnap] = useState(() => loadAutosnapPreference());
  const [selection, setSelection] = useState<string[]>([]);
  const [camera, setCamera] = useState<CameraState>(DEFAULT_CAMERA);
  const [viewportSize, setViewportSize] = useState<ViewportSize>({ width: 1280, height: 720 });
  const [activeStroke, setActiveStroke] = useState<StrokePoint[]>([]);
  const [arrowDraft, setArrowDraft] = useState<{ from: Point; to: Point; kind: 'arrow' | 'line' } | null>(null);
  const [marquee, setMarquee] = useState<{ start: Point; current: Point } | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);
  const [editingText, setEditingText] = useState<TextEditing | null>(null);
  const [intentComposer, setIntentComposerState] = useState<IntentNoteComposer | null>(null);
  const [versionHistory, setVersionHistoryState] = useState<VersionHistory | null>(() => loadLocalVersionHistory(activePage(pagesState).artifact.id));
  const [feedback, setFeedbackState] = useState('');
  const [preview, setPreviewState] = useState<RefinementPreview | null>(null);
  const [compareMode, setCompareModeState] = useState(false);
  const [compareSide, setCompareSideState] = useState<'current' | 'previous'>('current');
  const [agentStatus, setAgentStatusState] = useState('');
  const [agentStatusError, setAgentStatusErrorState] = useState(false);
  const [bridgeStatus, setBridgeStatusState] = useState<AgentBridgeStatus>({ state: 'off', message: 'Agent bridge off' });
  const [bridgeActivity, setBridgeActivityState] = useState('');
  const [intentBatchMessage, setIntentBatchMessage] = useState('');
  const [intentHostPrompt, setIntentHostPrompt] = useState('');
  const [showHotkeys, setShowHotkeys] = useState(false);
  const [emptyStateDismissed, setEmptyStateDismissed] = useState(() => loadEmptyStateDismissedPreference());
  const [focusedObjectId, setFocusedObjectIdState] = useState<string | null>(null);
  const [creationArm, setCreationArmState] = useState<Tool | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState<{ seq: number; text: string } | null>(null);
  const [versionControlsHeight, setVersionControlsHeight] = useState(0);
  const [agentStatusHeight, setAgentStatusHeight] = useState(0);
  const [topChromeOffsets, setTopChromeOffsets] = useState<{ bridge?: number; compare?: number; intent?: number }>({});

  const viewportRef = useRef<HTMLDivElement>(null);
  const previewPanelRef = useRef<HTMLElement>(null);
  const versionControlsRef = useRef<HTMLDivElement>(null);
  const agentStatusElementRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLElement>(null);
  const bridgeStatusRef = useRef<HTMLDivElement>(null);
  const compareChromeRef = useRef<HTMLDivElement>(null);
  const intentBatchRef = useRef<HTMLDivElement>(null);
  const previewRestoreFocusRef = useRef<HTMLElement | null>(null);
  const composerRestoreFocusRef = useRef<HTMLElement | null>(null);
  const textRestoreFocusRef = useRef<HTMLElement | null>(null);
  const focusedObjectIdRef = useRef<string | null>(null);
  const creationArmRef = useRef<Tool | null>(null);
  const spacePanUsedRef = useRef(false);
  const liveSequenceRef = useRef(0);
  const pagesStateRef = useRef(pagesState);
  const dragRef = useRef<DragState | null>(null);
  const strokeRef = useRef<StrokePoint[]>([]);
  const rawStrokeRef = useRef<StrokePoint[]>([]);
  const undoStack = useRef<Artifact[]>([]);
  const redoStack = useRef<Artifact[]>([]);
  const artifactRef = useRef(artifact);
  const shapeVariantRef = useRef<ShapeVariantId>(shapeVariant);
  const cameraRef = useRef(camera);
  const viewportSizeRef = useRef(viewportSize);
  const activePageIdRef = useRef(pagesState.activePageId);
  const cameraByPage = useRef(new Map<string, CameraState>());
  const strokeZoomRef = useRef(1);
  const editingTextRef = useRef<TextEditing | null>(null);
  const intentComposerRef = useRef<IntentNoteComposer | null>(null);
  const versionHistoryRef = useRef<VersionHistory | null>(versionHistory);
  const feedbackRef = useRef(feedback);
  const previewRef = useRef<RefinementPreview | null>(preview);
  const compareModeRef = useRef(compareMode);
  const compareSideRef = useRef<'current' | 'previous'>(compareSide);
  const agentStatusRef = useRef(agentStatus);
  const hostActionsRef = useRef<WireframeHostInternalApi | null>(null);
  const bridgeEventRef = useRef<AgentBridgeEventSender | null>(null);
  const clipboardRef = useRef<SceneClipboardFragment | null>(null);
  const pasteCountRef = useRef(0);

  function setFocusedObjectId(next: string | null): void {
    focusedObjectIdRef.current = next;
    setFocusedObjectIdState(next);
  }

  function setCreationArm(next: Tool | null): void {
    creationArmRef.current = next;
    setCreationArmState(next);
  }

  function announce(message: string): void {
    liveSequenceRef.current += 1;
    setLiveAnnouncement({ seq: liveSequenceRef.current, text: message });
  }

  function captureRestoreFocus(ref: React.MutableRefObject<HTMLElement | null>): void {
    const active = document.activeElement;
    ref.current = active instanceof HTMLElement && active !== document.body ? active : viewportRef.current;
  }

  function restoreFocusWhenOrphaned(ref: React.MutableRefObject<HTMLElement | null>): void {
    const target = ref.current;
    ref.current = null;
    if (!target) return;
    window.requestAnimationFrame(() => {
      if (document.activeElement === document.body && target.isConnected) target.focus({ preventScroll: true });
    });
  }

  function setFeedback(next: string): void {
    feedbackRef.current = next;
    setFeedbackState(next);
  }

  function setPreview(next: RefinementPreview | null): void {
    const previous = previewRef.current;
    previewRef.current = next;
    setPreviewState(next);
    if (previous && previous !== next) reopenPreviewIntentNotes(previous);
    if (previous && !next) restoreFocusWhenOrphaned(previewRestoreFocusRef);
  }

  function setCompareMode(next: boolean): void {
    compareModeRef.current = next;
    setCompareModeState(next);
  }

  function setCompareSide(next: 'current' | 'previous'): void {
    compareSideRef.current = next;
    setCompareSideState(next);
  }

  function setAgentStatus(next: string, isError = false): void {
    agentStatusRef.current = next;
    setAgentStatusState(next);
    setAgentStatusErrorState(isError);
  }

  function updateVersionHistory(next: VersionHistory | null): void {
    versionHistoryRef.current = next;
    setVersionHistoryState(next);
  }

  function agentResult(ok: boolean, message: string): WireframeHostResult {
    setAgentStatus(message, !ok);
    return { ok, message };
  }

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const update = () => {
      const next = { width: Math.max(1, viewport.clientWidth), height: Math.max(1, viewport.clientHeight) };
      viewportSizeRef.current = next;
      setViewportSize(next);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    artifactRef.current = artifact;
  }, [artifact]);

  useEffect(() => {
    shapeVariantRef.current = shapeVariant;
  }, [shapeVariant]);

  useEffect(() => {
    const focused = focusedObjectIdRef.current;
    if (focused && !objectIdsForArtifact(artifact).includes(focused)) setFocusedObjectId(null);
  }, [artifact]);

  useEffect(() => {
    if (!preview) return;
    const frame = window.requestAnimationFrame(() => {
      previewPanelRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [preview]);

  useEffect(() => {
    const clearSpacePan = () => {
      setSpaceDown(false);
      if (dragRef.current?.type === 'pan') dragRef.current = null;
    };
    window.addEventListener('blur', clearSpacePan);
    return () => window.removeEventListener('blur', clearSpacePan);
  }, []);

  useEffect(() => {
    if (emptyStateDismissed || (artifact.nodes.length === 0 && artifact.edges.length === 0)) return;
    saveEmptyStateDismissedPreference();
    setEmptyStateDismissed(true);
  }, [artifact.nodes.length, artifact.edges.length, emptyStateDismissed]);

  useEffect(() => {
    cameraRef.current = camera;
  }, [camera]);

  useEffect(() => {
    activePageIdRef.current = pagesState.activePageId;
  }, [pagesState.activePageId]);

  useEffect(() => {
    pagesStateRef.current = pagesState;
    saveLocalPages(pagesState);
  }, [pagesState]);

  useEffect(() => {
    if (versionHistory) saveLocalVersionHistory(versionHistory);
  }, [versionHistory]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.storageArea !== window.localStorage) return;
      if (event.key === PAGES_STORAGE_KEY) {
        if (!event.newValue || event.newValue === serializePagesState(pagesStateRef.current)) return;
        const nextPages = parsePagesState(event.newValue);
        if (!nextPages) return;
        const nextArtifact = activePage(nextPages).artifact;
        artifactRef.current = nextArtifact;
        updatePagesState(nextPages);
        const objectIds = objectIdsForArtifact(nextArtifact);
        setSelection((current) => current.filter((id) => objectIds.includes(id)));
        return;
      }
      if (event.key !== VERSIONS_STORAGE_KEY || !event.newValue) return;
      const nextHistory = parseVersionHistory(event.newValue);
      if (!nextHistory || nextHistory.artifactId !== artifactRef.current.id) return;
      if (versionHistoryRef.current && event.newValue === serializeVersionHistory(versionHistoryRef.current)) return;
      updateVersionHistory(nextHistory);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    if (previewRef.current) return;
    const currentArtifact = artifactRef.current;
    if (!(currentArtifact.intentNotes ?? []).some((note) => note.status === 'preview-ready')) return;
    const next = cloneArtifact(currentArtifact);
    for (const note of next.intentNotes ?? []) {
      if (note.status === 'preview-ready') {
        note.status = 'open';
        delete note.resolution;
      }
    }
    setActiveArtifact(next);
  }, [artifact, preview]);

  useEffect(() => {
    if (!versionHistoryRef.current && (artifactRef.current.nodes.length > 0 || artifactRef.current.edges.length > 0)) {
      updateVersionHistory(createVersionHistory(artifactRef.current, 'checkpoint', 'Existing working artifact'));
    }
  }, []);

  useEffect(() => {
    if (tool !== 'shape') {
      cancelActiveStroke();
      setShowShapeMenu(false);
    }
    if (tool !== 'arrow' && tool !== 'line') setArrowDraft(null);
  }, [tool]);

  useEffect(() => {
    cancelActiveStroke();
    setSelection([]);
    undoStack.current = [];
    redoStack.current = [];
    const frame = window.requestAnimationFrame(() => {
      const pageId = pagesState.activePageId;
      const stored = cameraByPage.current.get(pageId);
      const nextCamera = stored ?? fitCameraToArtifact(artifact, viewportSizeRef.current);
      applyCamera(nextCamera, pageId);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [pagesState.activePageId]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    let previousDistance = 0;
    const touchDistance = (touches: TouchList): number => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
    const touchCenter = (touches: TouchList, rect: DOMRect): Point => ({
      x: (touches[0].clientX + touches[1].clientX) / 2 - rect.left,
      y: (touches[0].clientY + touches[1].clientY) / 2 - rect.top
    });
    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 2) return;
      event.preventDefault();
      dragRef.current = null;
      strokeRef.current = [];
      setActiveStroke([]);
      setMarquee(null);
      const rect = viewport.getBoundingClientRect();
      const size = { width: rect.width, height: rect.height };
      previousDistance = touchDistance(event.touches);
    };
    const onTouchMove = (event: TouchEvent) => {
      if (event.touches.length !== 2 || previousDistance === 0) return;
      event.preventDefault();
      const rect = viewport.getBoundingClientRect();
      const size = { width: rect.width, height: rect.height };
      const center = touchCenter(event.touches, rect);
      const nextDistance = touchDistance(event.touches);
      const factor = nextDistance / previousDistance;
      previousDistance = nextDistance;
      const targetZoom = clampZoom(cameraRef.current.zoom * factor);
      const prepared = prepareCameraForZoom(targetZoom);
      applyCamera(zoomCameraAt(prepared, center, factor, size), activePageIdRef.current, targetZoom);
    };
    const onTouchEnd = (event: TouchEvent) => {
      if (event.touches.length < 2) previousDistance = 0;
    };
    viewport.addEventListener('touchstart', onTouchStart, { passive: false });
    viewport.addEventListener('touchmove', onTouchMove, { passive: false });
    viewport.addEventListener('touchend', onTouchEnd);
    viewport.addEventListener('touchcancel', onTouchEnd);
    return () => {
      viewport.removeEventListener('touchstart', onTouchStart);
      viewport.removeEventListener('touchmove', onTouchMove);
      viewport.removeEventListener('touchend', onTouchEnd);
      viewport.removeEventListener('touchcancel', onTouchEnd);
    };
  }, []);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    let gestureActive = false;
    let previousGestureScale = 1;

    const zoomAtClientPoint = (factor: number, clientX: number, clientY: number): void => {
      const rect = viewport.getBoundingClientRect();
      const size = { width: rect.width, height: rect.height };
      const pointer = { x: clientX - rect.left, y: clientY - rect.top };
      const targetZoom = clampZoom(cameraRef.current.zoom * factor);
      const prepared = prepareCameraForZoom(targetZoom);
      applyCamera(zoomCameraAt(prepared, pointer, factor, size), activePageIdRef.current, targetZoom);
    };
    const gestureScale = (event: Event): number | null => {
      const scale = (event as Event & { scale?: unknown }).scale;
      return typeof scale === 'number' && Number.isFinite(scale) && scale > 0 ? scale : null;
    };
    const gestureClientPoint = (event: Event): Point => {
      const rect = viewport.getBoundingClientRect();
      const gesture = event as Event & { clientX?: unknown; clientY?: unknown };
      return {
        x: typeof gesture.clientX === 'number' ? gesture.clientX : rect.left + rect.width / 2,
        y: typeof gesture.clientY === 'number' ? gesture.clientY : rect.top + rect.height / 2
      };
    };
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (gestureActive) return;
      if (event.metaKey || event.ctrlKey) {
        zoomAtClientPoint(zoomFactorFromWheel(event.deltaY, event.deltaMode), event.clientX, event.clientY);
        return;
      }
      applyCamera(panCameraByScreenDelta(cameraRef.current, event.deltaX, event.deltaY));
    };
    const onGestureStart = (event: Event) => {
      const scale = gestureScale(event);
      if (scale === null) return;
      event.preventDefault();
      gestureActive = true;
      previousGestureScale = scale;
    };
    const onGestureChange = (event: Event) => {
      const scale = gestureScale(event);
      if (scale === null) return;
      event.preventDefault();
      if (!gestureActive) {
        gestureActive = true;
        previousGestureScale = scale;
      }
      const factor = scale / previousGestureScale;
      previousGestureScale = scale;
      if (factor !== 1) {
        const point = gestureClientPoint(event);
        zoomAtClientPoint(factor, point.x, point.y);
      }
    };
    const onGestureEnd = () => {
      gestureActive = false;
      previousGestureScale = 1;
    };

    viewport.addEventListener('wheel', onWheel, { passive: false });
    viewport.addEventListener('gesturestart', onGestureStart, { passive: false });
    viewport.addEventListener('gesturechange', onGestureChange, { passive: false });
    viewport.addEventListener('gestureend', onGestureEnd);
    viewport.addEventListener('gesturecancel', onGestureEnd);
    return () => {
      viewport.removeEventListener('wheel', onWheel);
      viewport.removeEventListener('gesturestart', onGestureStart);
      viewport.removeEventListener('gesturechange', onGestureChange);
      viewport.removeEventListener('gestureend', onGestureEnd);
      viewport.removeEventListener('gesturecancel', onGestureEnd);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const activationTarget = isKeyboardActivationTarget(event.target);
      if (event.key === ' ') {
        if (!activationTarget) {
          if (!event.repeat) spacePanUsedRef.current = false;
          setSpaceDown(true);
          event.preventDefault();
        }
        return;
      }
      if (isTextInput(event.target)) return;
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      if (!mod && !event.altKey && !event.isComposing && (key === '[' || key === ']')) {
        event.preventDefault();
        navigateFocusedObject(key === '[' ? 'previous' : 'next');
        return;
      }
      if (!mod && key === 'enter' && creationArmRef.current && isCanvasKeyboardContext(event.target)) {
        event.preventDefault();
        performArmedCreation();
        return;
      }
      if (!mod && key === 'enter' && !previewRef.current && focusedObjectIdRef.current && isCanvasKeyboardContext(event.target) && (!activationTarget || (event.target instanceof Element && event.target.closest('[data-object-navigator]')))) {
        event.preventDefault();
        activateFocusedObject(event.shiftKey);
        return;
      }
      if (mod && key === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && key === '0') {
        event.preventDefault();
        fitContent();
        return;
      }
      if (mod && (key === '=' || key === '+')) {
        event.preventDefault();
        zoomBy(1.2);
        return;
      }
      if (mod && key === '-') {
        event.preventDefault();
        zoomBy(1 / 1.2);
        return;
      }
      if (mod && key === 's') {
        event.preventDefault();
        exportSceneWf(artifactRef.current);
        return;
      }
      if (mod && key === 'd') {
        if (selection.length !== 1) return;
        const copy = duplicateScreen(artifactRef.current, selection[0]);
        if (!copy) return;
        event.preventDefault();
        commitScene(copy.artifact);
        setSelection([copy.id]);
        applyCamera(fitCameraToArtifact(copy.artifact, viewportSizeRef.current));
        return;
      }
      if (!mod && key === 'enter' && previewRef.current) {
        if (activationTarget) return;
        event.preventDefault();
        applyActivePreview();
        return;
      }
      if (!mod && !event.altKey && !event.isComposing) {
        if (key === 'c') {
          if (!event.repeat && openSelectionIntentComposer()) event.preventDefault();
          return;
        }
        const entry = tools.find(({ shortcut }) => shortcut.toLowerCase() === key);
        if (entry) {
          setTool(entry.id);
          const creates = entry.id === 'shape' || entry.id === 'arrow' || entry.id === 'line' || entry.id === 'text';
          if (!event.repeat && creates && isCanvasKeyboardContext(event.target)) {
            setCreationArm(entry.id);
            announce(`${entry.label} creation armed. Press Enter to insert at the viewport center, or Escape to cancel.`);
          } else {
            setCreationArm(null);
          }
        }
        else if (key === 's' && !event.repeat) toggleAutosnap();
      }
      if (key === 'delete' || key === 'backspace') deleteSelection();
      if (key === 'escape') handleEscape();
      if (event.key.startsWith('Arrow')) nudgeSelection(event.key, event.shiftKey ? 8 : 1, event);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === ' ') {
        setSpaceDown(false);
        const activationTarget = isKeyboardActivationTarget(event.target);
        if (!activationTarget && !spacePanUsedRef.current && focusedObjectIdRef.current && isCanvasKeyboardContext(event.target)) {
          activateFocusedObject(false);
        }
        spacePanUsedRef.current = false;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  });

  useEffect(() => {
    const onCopy = (event: ClipboardEvent) => {
      if (isTextInput(event.target)) return;
      captureSelectionClipboard(event);
    };
    const onCut = (event: ClipboardEvent) => {
      if (isTextInput(event.target)) return;
      const fragment = captureSelectionClipboard(event);
      if (!fragment) return;
      const removeIdSet = new Set(expandScreenSelection(artifactRef.current, selection));
      for (const edge of fragment.edges) removeIdSet.add(edge.id);
      commitScene(removeIds(artifactRef.current, [...removeIdSet]));
      setSelection([]);
    };
    const onPaste = (event: ClipboardEvent) => {
      if (isTextInput(event.target) || editingLocked()) return;
      const customText = event.clipboardData?.getData(SCENE_CLIPBOARD_MIME) || event.clipboardData?.getData(LEGACY_SCENE_CLIPBOARD_MIME) || '';
      const plainText = event.clipboardData?.getData('text/plain') ?? '';
      const clipboardText = customText || plainText;
      const fragment = clipboardText ? parseClipboardFragment(clipboardText) : clipboardRef.current;
      if (!fragment) return;
      event.preventDefault();
      pasteSceneFragment(fragment);
    };
    window.addEventListener('copy', onCopy);
    window.addEventListener('cut', onCut);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('copy', onCopy);
      window.removeEventListener('cut', onCut);
      window.removeEventListener('paste', onPaste);
    };
  });

  function captureSelectionClipboard(event: ClipboardEvent): SceneClipboardFragment | null {
    if (editingLocked() || selection.length === 0) return null;
    const fragment = createClipboardFragment(artifactRef.current, selection);
    if (!fragment) return null;
    clipboardRef.current = fragment;
    pasteCountRef.current = 0;
    const serialized = serializeClipboardFragment(fragment);
    event.clipboardData?.setData(SCENE_CLIPBOARD_MIME, serialized);
    event.clipboardData?.setData(LEGACY_SCENE_CLIPBOARD_MIME, serialized);
    event.clipboardData?.setData('text/plain', serialized);
    event.preventDefault();
    return fragment;
  }

  function pasteSceneFragment(fragment: SceneClipboardFragment): void {
    const size = viewportSizeRef.current;
    const cameraState = cameraRef.current;
    const viewportCenter = screenToWorld({ x: size.width / 2, y: size.height / 2 }, cameraState, size);
    const bounds = clipboardFragmentBounds(fragment);
    const pasteIndex = pasteCountRef.current + 1;
    pasteCountRef.current = pasteIndex;
    let target = viewportCenter;
    if (bounds) {
      const fragmentCenter = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
      const visibleBounds = viewportWorldBounds(cameraState, size);
      const visible = fragmentCenter.x >= visibleBounds.minX && fragmentCenter.x <= visibleBounds.maxX && fragmentCenter.y >= visibleBounds.minY && fragmentCenter.y <= visibleBounds.maxY;
      const step = 24 / cameraState.zoom;
      target = visible
        ? { x: fragmentCenter.x + step * pasteIndex, y: fragmentCenter.y + step * pasteIndex }
        : { x: viewportCenter.x + step * (pasteIndex - 1), y: viewportCenter.y + step * (pasteIndex - 1) };
    }
    const pasted = pasteClipboardFragment(artifactRef.current, fragment, target);
    commitScene(pasted.artifact);
    setSelection(pasted.selection);
  }

  function navigateFocusedObject(direction: 'previous' | 'next'): void {
    const ids = objectIdsForArtifact(artifactRef.current);
    if (ids.length === 0) {
      announce('No scene objects are available.');
      return;
    }
    const currentId = focusedObjectIdRef.current;
    const currentIndex = currentId ? ids.indexOf(currentId) : -1;
    const nextIndex = currentIndex < 0
      ? (direction === 'next' ? 0 : ids.length - 1)
      : (currentIndex + (direction === 'next' ? 1 : -1) + ids.length) % ids.length;
    const id = ids[nextIndex];
    setFocusedObjectId(id);
    ensureObjectVisible(id);
    announce(`${accessibleObjectName(artifactRef.current, id, nextIndex, ids.length)} focused. Press Enter or Space to select it.`);
  }

  function activateFocusedObject(additive: boolean): void {
    const ids = objectIdsForArtifact(artifactRef.current);
    if (ids.length === 0) {
      announce('No scene objects are available to select.');
      return;
    }
    let id = focusedObjectIdRef.current;
    if (!id || !ids.includes(id)) {
      id = ids[0];
      setFocusedObjectId(id);
      ensureObjectVisible(id);
    }
    const index = ids.indexOf(id);
    const name = accessibleObjectName(artifactRef.current, id, index, ids.length);
    const alreadySelected = selection.includes(id);
    const nextSelection = additive
      ? (alreadySelected ? selection.filter((entry) => entry !== id) : [...selection, id])
      : [id];
    setSelection(nextSelection);
    announce(additive
      ? `${name} ${alreadySelected ? 'removed from' : 'added to'} selection, ${nextSelection.length} selected.`
      : `${name} selected.`);
  }

  function onObjectNavigatorKeyDown(event: React.KeyboardEvent<HTMLElement>): void {
    const key = event.key.toLowerCase();
    if (key === '[' || key === ']') {
      event.preventDefault();
      event.stopPropagation();
      navigateFocusedObject(key === '[' ? 'previous' : 'next');
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Enter' && creationArmRef.current) performArmedCreation();
      else activateFocusedObject(event.shiftKey && event.key === 'Enter');
    }
  }

  function ensureObjectVisible(id: string): void {
    const bounds = objectWorldBounds(artifactRef.current, id);
    if (!bounds) return;
    const size = viewportSizeRef.current;
    const current = cameraRef.current;
    const visible = viewportWorldBounds(current, size);
    const pad = Math.min(48 / current.zoom, Math.max(0, (visible.maxX - visible.minX) / 4));
    const padY = Math.min(48 / current.zoom, Math.max(0, (visible.maxY - visible.minY) / 4));
    const objectWidth = bounds.maxX - bounds.minX;
    const objectHeight = bounds.maxY - bounds.minY;
    const visibleWidth = visible.maxX - visible.minX;
    const visibleHeight = visible.maxY - visible.minY;
    let x = current.x;
    let y = current.y;
    if (objectWidth >= visibleWidth - pad * 2) x = (bounds.minX + bounds.maxX) / 2;
    else if (bounds.minX < visible.minX + pad) x -= visible.minX + pad - bounds.minX;
    else if (bounds.maxX > visible.maxX - pad) x += bounds.maxX - (visible.maxX - pad);
    if (objectHeight >= visibleHeight - padY * 2) y = (bounds.minY + bounds.maxY) / 2;
    else if (bounds.minY < visible.minY + padY) y -= visible.minY + padY - bounds.minY;
    else if (bounds.maxY > visible.maxY - padY) y += bounds.maxY - (visible.maxY - padY);
    if (x !== current.x || y !== current.y) applyCamera({ ...current, x, y });
  }

  function viewportCenterWorld(): Point {
    const size = viewportSizeRef.current;
    return screenToWorld({ x: size.width / 2, y: size.height / 2 }, cameraRef.current, size);
  }

  function performArmedCreation(): boolean {
    const armed = creationArmRef.current;
    if (!armed || editingLocked()) return false;
    setCreationArm(null);
    const center = viewportCenterWorld();
    if (armed === 'text') {
      startTextEditing(center);
      announce('Text editing opened at the viewport center. Type text, then press Control or Command Enter to save.');
      return true;
    }
    if (armed === 'shape') {
      const variant = shapeVariantById(shapeVariantRef.current);
      const width = variant.width / cameraRef.current.zoom;
      const height = variant.height / cameraRef.current.zoom;
      const next = cloneArtifact(artifactRef.current);
      const id = allocateNodeId(next);
      next.nodes.push(makeNode(id, variant.primitive, { x: center.x - width / 2, y: center.y - height / 2, width, height }, {
        role: variant.role ?? 'unknown',
        confidence: 1,
        snapped: true,
        sizeQuantum: 24,
        zIndex: 10 + next.nodes.length,
        style: { strokeWidth: 2 }
      }));
      const created = next.nodes.find((node) => node.id === id);
      if (created) created.parentId = containingScreenId(next, created.bounds);
      commitScene(next);
      setSelection([id]);
      setFocusedObjectId(id);
      setTool('select');
      announce(`${variant.label} ${id} inserted at the viewport center and selected.`);
      return true;
    }
    if (armed === 'arrow' || armed === 'line') {
      const kind = armed === 'line' ? 'line' : 'arrow';
      const next = cloneArtifact(artifactRef.current);
      const id = allocateEdgeId(next);
      const halfLength = 64 / cameraRef.current.zoom;
      next.edges.push(makeEdge(id, kind, { x: center.x - halfLength, y: center.y }, { x: center.x + halfLength, y: center.y }, {
        confidence: 1,
        role: 'unknown',
        strokeWidth: 2
      }));
      commitScene(next);
      setSelection([id]);
      setFocusedObjectId(id);
      setTool('select');
      announce(`${kind === 'line' ? 'Line' : 'Arrow'} ${id} inserted at the viewport center and selected.`);
      return true;
    }
    return false;
  }

  function isCanvasKeyboardContext(target: EventTarget | null): boolean {
    if (!(target instanceof Element)) return false;
    return target === viewportRef.current || Boolean(target.closest('[data-wireframe-scene], [data-object-navigator]'));
  }


  function zoomBy(factor: number): void {
    const size = viewportSizeRef.current;
    const center = { x: size.width / 2, y: size.height / 2 };
    const targetZoom = clampZoom(cameraRef.current.zoom * factor);
    const prepared = prepareCameraForZoom(targetZoom);
    applyCamera(zoomCameraAt(prepared, center, factor, size), activePageIdRef.current, targetZoom);
  }

  function fitContent(): void {
    const compareBase = compareModeRef.current && compareSideRef.current === 'previous'
      ? compareBaseVersion(versionHistoryRef.current)
      : null;
    applyCamera(fitCameraToArtifact(compareBase?.artifact ?? artifactRef.current, viewportSizeRef.current));
  }

  function prepareCameraForZoom(targetZoom: number): CameraState {
    const current = cameraRef.current;
    const offset = worldRebaseOffset({ ...current, zoom: targetZoom });
    if (offset.x !== 0 || offset.y !== 0) applyCamera(current, activePageIdRef.current, targetZoom);
    return cameraRef.current;
  }

  function applyCamera(nextCamera: CameraState, pageId = activePageIdRef.current, precisionZoom = nextCamera.zoom): void {
    let next = { ...nextCamera, zoom: clampZoom(nextCamera.zoom) };
    const offset = worldRebaseOffset({ ...next, zoom: precisionZoom });
    if (offset.x !== 0 || offset.y !== 0) {
      const shifted = translateArtifact(artifactRef.current, -offset.x, -offset.y);
      artifactRef.current = shifted;
      undoStack.current = undoStack.current.map((entry) => translateArtifact(entry, -offset.x, -offset.y));
      redoStack.current = redoStack.current.map((entry) => translateArtifact(entry, -offset.x, -offset.y));
      strokeRef.current = strokeRef.current.map((point) => ({ ...point, x: point.x - offset.x, y: point.y - offset.y }));
      rawStrokeRef.current = rawStrokeRef.current.map((point) => ({ ...point, x: point.x - offset.x, y: point.y - offset.y }));
      setActiveStroke((points) => points.map((point) => ({ ...point, x: point.x - offset.x, y: point.y - offset.y })));
      setMarquee((current) => current ? {
        start: { x: current.start.x - offset.x, y: current.start.y - offset.y },
        current: { x: current.current.x - offset.x, y: current.current.y - offset.y }
      } : null);
      updatePagesState(replaceActiveArtifact(pagesStateRef.current, shifted));
      next = { ...next, x: next.x - offset.x, y: next.y - offset.y };
    }
    cameraRef.current = next;
    cameraByPage.current.set(pageId, next);
    setCamera(next);
  }

  function updatePagesState(next: PagesState): void {
    pagesStateRef.current = next;
    setPagesState(next);
  }

  function setActiveArtifact(next: Artifact): void {
    artifactRef.current = next;
    updatePagesState(replaceActiveArtifact(pagesStateRef.current, next));
  }

  function nextWorkspaceRev(baseRev: number): number {
    const history = versionHistoryRef.current;
    return history ? nextRevisionNumber(history, baseRev) : baseRev + 1;
  }

  function endReviewState(): void {
    setPreview(null);
    setCompareMode(false);
    setCompareSide('current');
  }

  function editingLocked(): boolean {
    return compareModeRef.current;
  }

  function commitScene(next: Artifact): void {
    const currentArtifact = artifactRef.current;
    undoStack.current.push(cloneArtifact(currentArtifact));
    redoStack.current = [];
    const committed = cloneArtifact(next);
    committed.rev = nextWorkspaceRev(currentArtifact.rev);
    committed.status = 'draft';
    committed.metadata.updatedBy = 'user';
    endReviewState();
    setActiveArtifact(committed);
  }

  function finishTransient(original: Artifact): void {
    undoStack.current.push(cloneArtifact(original));
    redoStack.current = [];
    const committed = cloneArtifact(artifactRef.current);
    committed.rev = nextWorkspaceRev(original.rev);
    committed.status = 'draft';
    committed.metadata.updatedBy = 'user';
    endReviewState();
    setActiveArtifact(committed);
  }

  function undo(): void {
    const previous = undoStack.current.pop();
    if (!previous) return;
    redoStack.current.push(cloneArtifact(artifactRef.current));
    endReviewState();
    setActiveArtifact(preserveIdCounters(previous, artifactRef.current, nextWorkspaceRev(artifactRef.current.rev)));
    setSelection([]);
  }

  function redo(): void {
    const next = redoStack.current.pop();
    if (!next) return;
    undoStack.current.push(cloneArtifact(artifactRef.current));
    endReviewState();
    setActiveArtifact(preserveIdCounters(next, artifactRef.current, nextWorkspaceRev(artifactRef.current.rev)));
    setSelection([]);
  }

  function toWorld(event: { clientX: number; clientY: number }): Point {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return screenToWorld(
      { x: event.clientX - rect.left, y: event.clientY - rect.top },
      cameraRef.current,
      { width: rect.width, height: rect.height }
    );
  }

  function appendStrokePoint(point: Point, pointerType: string, force = false): void {
    const unit = 1 / strokeZoomRef.current;
    const raw = { ...point, t: performance.now() };
    const lastRaw = rawStrokeRef.current[rawStrokeRef.current.length - 1];
    if (!lastRaw || distance(lastRaw, raw) >= unit) rawStrokeRef.current = [...rawStrokeRef.current, raw];

    const last = strokeRef.current[strokeRef.current.length - 1];
    if (!last) {
      strokeRef.current = [raw];
      setActiveStroke(strokeRef.current);
      return;
    }
    const smoothed = pointerType === 'mouse' && !force ? adaptiveSmoothStrokePoint(raw, last, unit) : raw;
    const next = { x: smoothed.x, y: smoothed.y, t: raw.t };
    if (distance(last, next) >= 1.5 * unit || (force && distance(last, next) >= 0.5 * unit)) {
      strokeRef.current = [...strokeRef.current, next];
      setActiveStroke(strokeRef.current);
    }
  }

  function startStroke(point: Point, pointerType: string): void {
    strokeZoomRef.current = cameraRef.current.zoom;
    strokeRef.current = [];
    rawStrokeRef.current = [];
    appendStrokePoint(point, pointerType, true);
  }

  function completeStroke(point: Point, pointerType: string): void {
    appendStrokePoint(point, pointerType, true);
    const stroke = strokeRef.current;
    const rawStroke = rawStrokeRef.current;
    strokeRef.current = [];
    rawStrokeRef.current = [];
    dragRef.current = null;
    setActiveStroke([]);
    finishStroke(stroke, rawStroke);
  }

  function cancelActiveStroke(): void {
    if (dragRef.current?.type === 'draw' || dragRef.current?.type === 'arrow') dragRef.current = null;
    strokeRef.current = [];
    rawStrokeRef.current = [];
    setActiveStroke([]);
    setArrowDraft(null);
  }

  function onBackgroundPointerDown(event: React.PointerEvent<SVGSVGElement>): void {
    if (event.button !== 0 || editingLocked()) return;
    const point = toWorld(event);
    if (spaceDown) {
      spacePanUsedRef.current = true;
      dragRef.current = { type: 'pan', startClient: { x: event.clientX, y: event.clientY }, startCamera: cameraRef.current };
    } else if (tool === 'shape') {
      dragRef.current = { type: 'draw' };
      startStroke(point, event.pointerType);
    } else if (tool === 'arrow' || tool === 'line') {
      dragRef.current = { type: 'arrow', start: point, moved: false, kind: tool === 'line' ? 'line' : 'arrow' };
      setArrowDraft({ from: point, to: point, kind: tool === 'line' ? 'line' : 'arrow' });
    } else if (tool === 'erase') {
      dragRef.current = { type: 'erase' };
      eraseAt(point);
    } else if (tool === 'text') {
    } else {
      dragRef.current = { type: 'marquee', start: point };
      setMarquee({ start: point, current: point });
      setSelection([]);
    }
    if (tool !== 'text') event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>): void {
    const drag = dragRef.current;
    if (!drag) return;
    const point = toWorld(event);
    if (drag.type === 'pan') {
      applyCamera({
        ...drag.startCamera,
        x: drag.startCamera.x - (event.clientX - drag.startClient.x) / drag.startCamera.zoom,
        y: drag.startCamera.y - (event.clientY - drag.startClient.y) / drag.startCamera.zoom
      });
      return;
    }
    if (drag.type === 'draw') {
      appendStrokePoint(point, event.pointerType);
      const first = strokeRef.current[0];
      if (!drag.moved && first && distance(first, point) > 6 / cameraRef.current.zoom) dragRef.current = { ...drag, moved: true };
      return;
    }
    if (drag.type === 'arrow') {
      const moved = drag.moved || distance(drag.start, point) > 4 / cameraRef.current.zoom;
      dragRef.current = { ...drag, moved };
      setArrowDraft({ from: drag.start, to: point, kind: drag.kind });
      return;
    }
    if (drag.type === 'marquee') {
      setMarquee({ start: drag.start, current: point });
      return;
    }
    if (drag.type === 'erase') {
      eraseAt(point);
      return;
    }
    if (drag.type === 'move') {
      const dx = point.x - drag.start.x;
      const dy = point.y - drag.start.y;
      if (!drag.moved && Math.hypot(dx, dy) < 2 / cameraRef.current.zoom) return;
      const next = moveSelection(drag.original, drag.selection, dx, dy);
      dragRef.current = { ...drag, moved: true };
      setActiveArtifact(next);
      return;
    }
    if (drag.type === 'resize') {
      const dx = point.x - drag.start.x;
      const dy = point.y - drag.start.y;
      const next = resizeNode(drag.original, drag.id, drag.corner, dx, dy, !event.altKey);
      dragRef.current = { ...drag, moved: true };
      setActiveArtifact(next);
      return;
    }
    if (drag.type === 'endpoint') {
      const next = moveEdgeEndpoint(drag.original, drag.id, drag.end, point, 12 / cameraRef.current.zoom);
      dragRef.current = { ...drag, moved: true };
      setActiveArtifact(next);
    }
  }

  function onPointerUp(event: React.PointerEvent<HTMLDivElement>): void {
    const point = toWorld(event);
    const targetElement = event.target instanceof Element ? event.target : null;
    const targetNode = targetElement?.closest('[data-node-id]') ?? null;
    const targetIsText = targetNode?.getAttribute('data-primitive') === 'text';
    const targetIsChrome = Boolean(targetElement?.closest(CHROME_TARGET_SELECTOR));
    if (event.button === 0 && tool === 'text' && !dragRef.current && !targetIsText && !targetIsChrome && !editingLocked()) {
      startTextEditing(point);
      return;
    }
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    if (drag.type === 'move' && !drag.moved && tool === 'select') {
      const control = artifactRef.current.nodes.find((node) => node.id === drag.id);
      if (control && isStatefulControl(control)) {
        commitScene(toggleControlState(artifactRef.current, control.id));
        setSelection([control.id]);
        return;
      }
    }
    if (drag.type === 'draw') {
      completeStroke(point, event.pointerType);
      return;
    }
    if (drag.type === 'arrow') {
      finishConnector(drag.start, point, drag.kind);
      setArrowDraft(null);
      return;
    }
    if (drag.type === 'marquee') {
      const box = normalizeBounds(drag.start, point);
      const currentArtifact = artifactRef.current;
      const nodeIds = currentArtifact.nodes
        .filter((node) => (node.source === 'template' ? containsBounds(box, node.bounds) : boundsIntersect(node.bounds, box)))
        .map((node) => node.id);
      const edgeIds = currentArtifact.edges
        .filter((edge) => pointInBox(edge.from, box) || pointInBox(edge.to, box))
        .map((edge) => edge.id);
      setSelection([...nodeIds, ...edgeIds]);
      setMarquee(null);
      return;
    }
    if ((drag.type === 'move' || drag.type === 'resize' || drag.type === 'endpoint') && drag.moved) {
      finishTransient(drag.original);
    }
  }

  function onPointerCancel(): void {
    cancelActiveStroke();
    dragRef.current = null;
    setMarquee(null);
  }

  function finishConnector(start: Point, end: Point, kind: 'arrow' | 'line'): void {
    if (distance(start, end) < 8 / cameraRef.current.zoom || editingLocked()) return;
    const next = cloneArtifact(artifactRef.current);
    const id = allocateEdgeId(next);
    const radius = 12 / cameraRef.current.zoom;
    const { fromTarget, toTarget } = findEdgeConnections(next, start, end, radius);
    next.edges.push(makeEdge(id, kind, start, end, {
      fromId: fromTarget?.id ?? null,
      toId: toTarget?.id ?? null,
      fromAnchor: fromTarget ? connectionTargetAnchor(fromTarget, start, radius, end) : undefined,
      toAnchor: toTarget ? connectionTargetAnchor(toTarget, end, radius, start) : undefined,
      confidence: 1,
      role: 'unknown',
      strokeWidth: 2
    }));
    commitScene(next);
    setSelection([id]);
    setTool('select');
  }

  function finishStroke(stroke: StrokePoint[], rawStroke: StrokePoint[] = stroke): void {
    if (stroke.length < 2 || editingLocked()) return;
    if (autosnap && directShapeDrag(stroke, strokeZoomRef.current)) {
      const variant = shapeVariantById(shapeVariantRef.current);
      const next = cloneArtifact(artifactRef.current);
      const id = allocateNodeId(next);
      next.nodes.push(makeNode(id, variant.primitive, directShapeBounds(stroke, variant, strokeZoomRef.current), {
        role: variant.role ?? 'unknown',
        confidence: 1,
        rawStroke,
        snapped: true,
        sizeQuantum: 24,
        zIndex: 10 + next.nodes.length,
        style: { strokeWidth: 2 }
      }));
      const created = next.nodes.find((node) => node.id === id);
      if (created) created.parentId = containingScreenId(next, created.bounds);
      commitScene(next);
      setSelection([id]);
      setFocusedObjectId(id);
      setTool('select');
      return;
    }
    const [result] = recognizeStrokeAtZoom(stroke, 1, { snap: autosnap });
    if (!result) return;
    const currentArtifact = artifactRef.current;
    const next = cloneArtifact(currentArtifact);
    const strokeWidth = 2;
    const consumed = consumeControlMark(next, result);
    if (consumed) {
      commitScene(next);
      setSelection([consumed.targetId]);
      setTool('select');
      return;
    }
    if (result.kind === 'line' || result.kind === 'arrow') {
      const id = allocateEdgeId(next);
      const from = result.from ?? stroke[0];
      const to = result.to ?? stroke[stroke.length - 1];
      const connectionRadius = 12 / cameraRef.current.zoom;
      const { fromNode, toNode, fromTarget, toTarget } = findEdgeConnections(next, from, to, connectionRadius);
      const kind = edgeKindForConnection(next, result.kind, fromNode, toNode);
      next.edges.push(makeEdge(id, kind, from, to, {
        fromId: fromTarget?.id ?? null,
        toId: toTarget?.id ?? null,
        fromAnchor: fromTarget ? connectionTargetAnchor(fromTarget, from, connectionRadius, to) : undefined,
        toAnchor: toTarget ? connectionTargetAnchor(toTarget, to, connectionRadius, from) : undefined,
        confidence: result.confidence,
        role: kind === 'arrow' ? 'unknown' : 'divider',
        strokeWidth
      }));
      const menuId = kind === 'line' ? composeMenuIcon(next, id) : null;
      commitScene(next);
      setSelection([menuId ?? id]);
      setTool('select');
      return;
    }

    const id = allocateNodeId(next);
    const primitive = result.primitive ?? (result.kind === 'path' ? 'path' : result.kind);
    const bounds = snapToSimilarSize(result, currentArtifact.nodes, 12);
    const points = result.points.length ? simplifyPoints(result.points, 2) : undefined;
    next.nodes.push(makeNode(id, primitive, bounds, {
      role: result.role ?? (primitive === 'image' ? 'image' : primitive === 'path' ? 'annotation' : 'unknown'),
      label: primitive === 'group' && result.role?.startsWith('screen.') ? `${result.role.slice(7)} screen` : '',
      confidence: result.confidence,
      state: result.state,
      points,
      rawStroke,
      snapped: primitive !== 'path',
      sizeQuantum: primitive !== 'path' ? 24 : undefined,
      zIndex: primitive === 'group' ? 1 : 10 + next.nodes.length,
      style: { strokeWidth }
    }));
    const created = next.nodes.find((node) => node.id === id);
    if (created && primitive !== 'group') created.parentId = containingScreenId(next, created.bounds);
    commitScene(next);
    setSelection([id]);
    setTool('select');
  }

  function snapToSimilarSize(result: RecognitionResult, nodes: SceneNode[], tolerance: number): Bounds {
    if (result.kind !== 'box' && result.kind !== 'ellipse' && result.kind !== 'image') return result.bounds;
    const similar = nodes.find((node) => {
      if (node.primitive !== result.kind) return false;
      return Math.abs(node.bounds.width - result.bounds.width) <= tolerance && Math.abs(node.bounds.height - result.bounds.height) <= tolerance;
    });
    return similar ? { ...result.bounds, width: similar.bounds.width, height: similar.bounds.height } : result.bounds;
  }

  function correctSelectedPrimitive(primitive: CorrectablePrimitive): void {
    if (selection.length !== 1 || editingLocked()) return;
    const id = selection[0];
    const current = artifactRef.current.nodes.find((node) => node.id === id);
    if (!current || current.primitive === primitive) return;
    commitScene(correctNodePrimitive(artifactRef.current, id, primitive));
    setSelection([id]);
  }

  function commitSelectedNodeField(field: 'label' | 'role', value: string): void {
    if (selection.length !== 1 || editingLocked()) return;
    const id = selection[0];
    const current = artifactRef.current.nodes.find((node) => node.id === id);
    if (!current) return;
    const clean = field === 'role' ? value.trim() || 'unknown' : value.trim();
    if (current[field] === clean) return;
    const next = cloneArtifact(artifactRef.current);
    const node = next.nodes.find((entry) => entry.id === id);
    if (!node) return;
    node[field] = clean;
    commitScene(next);
    setSelection([id]);
  }

  function setIntentComposer(next: IntentNoteComposer | null): void {
    intentComposerRef.current = next;
    setIntentComposerState(next);
  }

  function openSelectionIntentComposer(): boolean {
    if (editingTextRef.current || intentComposerRef.current || editingLocked() || selection.length !== 1) return false;
    const targetId = selection[0];
    const target = intentTargetForId(artifactRef.current, targetId);
    if (!target) return false;
    captureRestoreFocus(composerRestoreFocusRef);
    setIntentComposer({
      noteId: null,
      targetId,
      targetLabel: target.label,
      x: target.point.x,
      y: target.point.y,
      value: ''
    });
    return true;
  }

  function openIntentNoteComposer(noteId: string): void {
    if (editingTextRef.current || editingLocked()) return;
    const currentArtifact = artifactRef.current;
    const note = currentArtifact.intentNotes?.find((entry) => entry.id === noteId);
    if (!note || note.status !== 'open' || note.resolution) return;
    const targetId = note.targetIds.find((id) => intentTargetForId(currentArtifact, id)) ?? note.targetIds[0];
    if (!targetId) return;
    const target = intentTargetForId(currentArtifact, targetId);
    const point = target?.point ?? note.anchor;
    if (!point) return;
    captureRestoreFocus(composerRestoreFocusRef);
    setIntentComposer({
      noteId: note.id,
      targetId,
      targetLabel: target?.label ?? targetId,
      x: point.x,
      y: point.y,
      value: note.body
    });
  }

  function saveIntentComposer(): void {
    const composer = intentComposerRef.current;
    if (!composer) return;
    const body = composer.value.trim();
    if (!body) return;
    const currentArtifact = artifactRef.current;
    const next = cloneArtifact(currentArtifact);
    const anchor = {
      x: composer.x + 12 / cameraRef.current.zoom,
      y: composer.y - 12 / cameraRef.current.zoom
    };
    if (composer.noteId) {
      const note = next.intentNotes?.find((entry) => entry.id === composer.noteId);
      if (!note || note.status !== 'open' || note.resolution) return;
      note.body = body;
      note.anchor = anchor;
    } else {
      const id = allocateIntentNoteId(next);
      next.intentNotes = [
        ...(next.intentNotes ?? []),
        makeIntentNote(id, body, currentArtifact.rev, {
          targetIds: [composer.targetId],
          anchor,
          status: 'open'
        })
      ];
    }
    setActiveArtifact(next);
    setIntentComposer(null);
    restoreFocusWhenOrphaned(composerRestoreFocusRef);
  }

  function deleteIntentComposerNote(): void {
    const composer = intentComposerRef.current;
    if (!composer?.noteId) return;
    const next = cloneArtifact(artifactRef.current);
    const remaining = (next.intentNotes ?? []).filter((note) => note.id !== composer.noteId || note.status !== 'open' || Boolean(note.resolution));
    next.intentNotes = remaining.length > 0 ? remaining : undefined;
    setActiveArtifact(next);
    setIntentComposer(null);
    restoreFocusWhenOrphaned(composerRestoreFocusRef);
  }

  function cancelIntentComposer(): void {
    setIntentComposer(null);
    restoreFocusWhenOrphaned(composerRestoreFocusRef);
  }

  function sendOpenIntentNotes(): WireframeHostResult {
    if (editingLocked()) return agentResult(false, 'Cannot send intent notes while compare mode locks editing.');
    const currentArtifact = artifactRef.current;
    const openNotes = (currentArtifact.intentNotes ?? []).filter((note) => note.status === 'open');
    if (openNotes.length === 0) return agentResult(false, 'No open intent notes are available to send.');
    const noteIds = openNotes.map((note) => note.id);
    const next = cloneArtifact(currentArtifact);
    for (const note of next.intentNotes ?? []) {
      if (note.status === 'open') note.status = 'queued';
    }
    setActiveArtifact(next);

    const eventPayload = {
      artifactId: currentArtifact.id,
      rev: currentArtifact.rev,
      noteIds,
      count: noteIds.length
    };
    const bridgeEventSent = bridgeEventRef.current?.('intentNotesQueued', eventPayload) ?? false;
    window.dispatchEvent(new CustomEvent('wireframe:intent-notes-queued', { detail: eventPayload }));
    const prompt = manualIntentNotePrompt(noteIds);
    setIntentHostPrompt(prompt);
    const transportDetail = bridgeEventSent
      ? 'A bridge event was emitted to event-stream subscribers, but the agent may still need to poll or receive the manual prompt.'
      : 'No agent was triggered; use MCP polling or copy the manual host prompt.';
    setIntentBatchMessage(`Queued ${noteIds.length} intent ${noteIds.length === 1 ? 'note' : 'notes'}. ${transportDetail}`);
    void copyTextToClipboard(prompt).then((copied) => {
      setIntentBatchMessage(`Queued ${noteIds.length} intent ${noteIds.length === 1 ? 'note' : 'notes'}. ${copied ? 'Manual host prompt copied.' : 'Copy the manual host prompt below.'} ${transportDetail}`);
    });
    return agentResult(true, `Queued intent notes ${noteIds.join(', ')} for host processing. The event stream was notified when connected; the agent has not been triggered automatically.`);
  }

  function copyIntentHostPrompt(): void {
    if (!intentHostPrompt) return;
    void copyTextToClipboard(intentHostPrompt).then((copied) => {
      setIntentBatchMessage(copied ? 'Manual host prompt copied. Notes remain queued until a preview is applied or canceled.' : 'Could not access the clipboard; copy the manual host prompt text below.');
    });
  }

  function reopenPendingIntentNotes(): void {
    if (editingLocked()) return;
    const currentArtifact = artifactRef.current;
    const pending = recoverableIntentNotes(currentArtifact);
    if (pending.length === 0) return;
    const next = cloneArtifact(currentArtifact);
    for (const note of next.intentNotes ?? []) {
      if (!isRecoverableIntentNote(note)) continue;
      note.status = 'open';
      delete note.resolution;
    }
    setActiveArtifact(next);
    setIntentBatchMessage(`Reopened ${pending.length} intent ${pending.length === 1 ? 'note' : 'notes'}${previewRef.current ? '; the active preview is now stale' : ''}.`);
  }

  function dismissPendingIntentNotes(): void {
    if (editingLocked()) return;
    const currentArtifact = artifactRef.current;
    const pending = recoverableIntentNotes(currentArtifact);
    if (pending.length === 0) return;
    const next = cloneArtifact(currentArtifact);
    for (const note of next.intentNotes ?? []) {
      if (!isRecoverableIntentNote(note)) continue;
      note.status = 'dismissed';
      note.resolution = {
        ...note.resolution,
        rev: note.resolution?.rev ?? currentArtifact.rev,
        summary: note.resolution?.summary ?? 'dismissed by user'
      };
    }
    setActiveArtifact(next);
    setIntentBatchMessage(`Dismissed ${pending.length} intent ${pending.length === 1 ? 'note' : 'notes'}${previewRef.current ? '; the active preview is now stale' : ''}.`);
  }

  function hostIntentNoteList(pendingOnly: boolean) {
    const currentArtifact = artifactRef.current;
    const compact = toCompactArtifact(currentArtifact) as CompactArtifact & { intentNotes?: Array<Record<string, unknown>> };
    const notes = (compact.intentNotes ?? [])
      .map((note) => ({ targetIds: [], ...note, status: note.status ?? 'open' }))
      .filter((note) => {
        if (!pendingOnly) return true;
        return note.status === 'queued' || note.status === 'interpreting' || note.status === 'preview-ready' || note.status === 'stale';
      });
    return {
      format: 'wireframe-intent-notes/v1' as const,
      artifactId: currentArtifact.id,
      rev: currentArtifact.rev,
      notes
    };
  }

  function setTextEditingState(next: TextEditing | null): void {
    editingTextRef.current = next;
    setEditingText(next);
  }

  function startTextEditing(point: Point, node?: SceneNode): void {
    captureRestoreFocus(textRestoreFocusRef);
    setTextEditingState({
      id: node?.id ?? null,
      x: node?.bounds.x ?? point.x,
      y: node?.bounds.y ?? point.y,
      value: node?.label ?? '',
      role: node?.role ?? 'doc.paragraph'
    });
  }

  function cancelTextEditing(): void {
    setTextEditingState(null);
    restoreFocusWhenOrphaned(textRestoreFocusRef);
  }

  function finishTextEditing(): void {
    const edit = editingTextRef.current;
    if (!edit || editingLocked()) return;
    setTextEditingState(null);
    restoreFocusWhenOrphaned(textRestoreFocusRef);
    const label = edit.value.replace(/\s+$/,'');
    const currentArtifact = artifactRef.current;
    if (!label) {
      if (edit.id) {
        commitScene(removeIds(currentArtifact, [edit.id]));
        setSelection([]);
      }
      return;
    }

    const next = cloneArtifact(currentArtifact);
    const layout = textLayout(label, TEXT_MAX_WIDTH, textFontSize(edit.role));
    if (edit.id) {
      const node = next.nodes.find((entry) => entry.id === edit.id);
      if (!node) return;
      node.label = label;
      if (node.primitive === 'text') {
        node.bounds.width = layout.width;
        node.bounds.height = layout.height;
      }
      node.parentId = containingScreenId(next, node.bounds);
    } else {
      const id = allocateNodeId(next);
      next.nodes.push(makeNode(id, 'text', { x: edit.x, y: edit.y, width: layout.width, height: layout.height }, {
        role: edit.role,
        label,
        zIndex: 10 + next.nodes.length
      }));
      const created = next.nodes.find((node) => node.id === id);
      if (created) created.parentId = containingScreenId(next, created.bounds);
      setSelection([id]);
    }
    commitScene(next);
  }

  function onNodeDoubleClick(event: React.MouseEvent<SVGElement>, id: string): void {
    const node = artifactRef.current.nodes.find((entry) => entry.id === id);
    const editableControl = node?.role === 'button' || node?.role === 'input' || node?.role === 'dropdown';
    if (!node || (node.primitive !== 'text' && !editableControl)) return;
    event.stopPropagation();
    setSelection([id]);
    startTextEditing({ x: node.bounds.x, y: node.bounds.y }, node);
  }

  function eraseAt(point: Point): void {
    if (editingLocked()) return;
    const currentArtifact = artifactRef.current;
    const hit = hitTest(currentArtifact, point, 6 / cameraRef.current.zoom, (node) => !isScreenNode(node));
    const id = hit.node?.id ?? hit.edge?.id;
    if (!id) return;
    commitScene(removeIds(currentArtifact, expandScreenSelection(currentArtifact, [id])));
    setSelection((ids) => ids.filter((entry) => entry !== id));
  }

  function onNodePointerDown(event: React.PointerEvent<SVGElement>, id: string): void {
    if (spaceDown || editingLocked()) return;
    const node = artifactRef.current.nodes.find((entry) => entry.id === id);
    if (tool === 'text' && node?.primitive === 'text') {
      event.stopPropagation();
      startTextEditing({ x: node.bounds.x, y: node.bounds.y }, node);
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    if (tool === 'erase') {
      if (!node || isScreenNode(node)) return;
      event.stopPropagation();
      commitScene(removeIds(artifactRef.current, expandScreenSelection(artifactRef.current, [id])));
      setSelection([]);
      return;
    }
    if (tool !== 'select') return;
    event.stopPropagation();
    const nextSelection = event.shiftKey ? (selection.includes(id) ? selection.filter((entry) => entry !== id) : [...selection, id]) : selection.includes(id) ? selection : [id];
    setSelection(nextSelection);
    dragRef.current = { type: 'move', start: toWorld(event), original: cloneArtifact(artifactRef.current), id, selection: nextSelection, moved: false };
  }

  function onEdgePointerDown(event: React.PointerEvent<SVGElement>, id: string): void {
    if (spaceDown || editingLocked()) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    if (tool === 'erase') {
      event.stopPropagation();
      commitScene(removeIds(artifactRef.current, expandScreenSelection(artifactRef.current, [id])));
      setSelection([]);
      return;
    }
    if (tool !== 'select') return;
    event.stopPropagation();
    const nextSelection = event.shiftKey ? (selection.includes(id) ? selection.filter((entry) => entry !== id) : [...selection, id]) : selection.includes(id) ? selection : [id];
    setSelection(nextSelection);
    dragRef.current = { type: 'move', start: toWorld(event), original: cloneArtifact(artifactRef.current), id, selection: nextSelection, moved: false };
  }

  function onResizeHandlePointerDown(event: React.PointerEvent<SVGElement>, id: string, corner: ResizeCorner): void {
    if (spaceDown || tool !== 'select' || editingLocked()) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { type: 'resize', start: toWorld(event), original: cloneArtifact(artifactRef.current), id, corner, moved: false };
  }

  function onConnectionPointPointerDown(event: React.PointerEvent<SVGElement>, id: string, pointIndex: number): void {
    if (spaceDown || editingLocked() || (tool !== 'select' && tool !== 'arrow')) return;
    const node = artifactRef.current.nodes.find((entry) => entry.id === id);
    const point = node ? connectionSnapPoints(node)[pointIndex] : undefined;
    if (!point) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { type: 'arrow', start: { x: point.x, y: point.y }, moved: false, kind: 'arrow' };
    setArrowDraft({ from: { x: point.x, y: point.y }, to: { x: point.x, y: point.y }, kind: 'arrow' });
  }

  function onEndpointPointerDown(event: React.PointerEvent<SVGElement>, id: string, end: EdgeEnd): void {
    if (spaceDown || tool !== 'select' || editingLocked()) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { type: 'endpoint', original: cloneArtifact(artifactRef.current), id, end, moved: false };
  }

  function closeScreen(id: string): void {
    if (editingLocked()) return;
    const screen = artifactRef.current.nodes.find((entry) => entry.id === id);
    if (!screen || !isScreenNode(screen)) return;
    commitScene(removeIds(artifactRef.current, expandScreenSelection(artifactRef.current, [id])));
    setSelection([]);
  }

  function deleteSelection(): void {
    if (selection.length === 0 || editingLocked()) return;
    commitScene(removeIds(artifactRef.current, expandScreenSelection(artifactRef.current, selection)));
    setSelection([]);
  }

  function nudgeSelection(key: string, amount: number, event: KeyboardEvent): void {
    if (selection.length === 0 || editingLocked()) return;
    event.preventDefault();
    const dx = key === 'ArrowLeft' ? -amount : key === 'ArrowRight' ? amount : 0;
    const dy = key === 'ArrowUp' ? -amount : key === 'ArrowDown' ? amount : 0;
    commitScene(nudgeObjects(artifactRef.current, selection, dx, dy));
  }

  function handleEscape(): void {
    if (creationArmRef.current) {
      setCreationArm(null);
      announce('Keyboard creation canceled.');
      return;
    }
    if (intentComposerRef.current) {
      cancelIntentComposer();
      return;
    }
    if (showShapeMenu) {
      setShowShapeMenu(false);
      return;
    }
    if (showScreenMenu) {
      setShowScreenMenu(false);
      return;
    }
    if (showHotkeys) {
      setShowHotkeys(false);
      return;
    }
    if (activeStroke.length > 0 || strokeRef.current.length > 0 || arrowDraft) {
      cancelActiveStroke();
      return;
    }
    if (previewRef.current) {
      setPreview(null);
      return;
    }
    if (compareModeRef.current) {
      setCompareMode(false);
      setCompareSide('current');
      return;
    }
    setSelection([]);
  }

  function toggleAutosnap(): void {
    const next = !autosnap;
    setAutosnap(next);
    saveAutosnapPreference(next);
  }

  function insertScreen(kind: ScreenKind): void {
    if (editingLocked()) return;
    const camera = cameraRef.current;
    const result = addScreen(artifactRef.current, kind, { x: camera.x, y: camera.y });
    commitScene(result.artifact);
    setSelection([result.id]);
    applyCamera(fitCameraToArtifact(result.artifact, viewportSizeRef.current));
  }

  function chooseScreenKind(kind: ScreenKind): void {
    setScreenKind(kind);
    saveScreenKindPreference(kind);
    setShowScreenMenu(false);
    insertScreen(kind);
  }

  function generateInitialArtifact(prompt: string): WireframeHostResult | Promise<WireframeHostResult> {
    const trimmed = prompt.trim();
    if (!trimmed) return agentResult(false, 'A project prompt is required before generation.');
    const websiteUrl = standaloneWebsiteUrl(trimmed);
    if (websiteUrl) return importWebsiteArtifact(websiteUrl);
    return commitGeneratedArtifact(generateProjectArtifact(trimmed), 'Agent-generated artifact');
  }

  async function importWebsiteArtifact(url: string, suppliedHtml?: string): Promise<WireframeHostResult> {
    let normalizedUrl: string;
    try {
      normalizedUrl = normalizeWebsiteUrl(url, window.location.href);
    } catch (error) {
      return agentResult(false, error instanceof Error ? error.message : 'The website URL is invalid.');
    }

    if (suppliedHtml === undefined) {
      return agentResult(false, `Website HTML is required. Fetch ${normalizedUrl} with the host agent's approved web capability, then call importWebsite(url, html); the canvas does not make network requests.`);
    }
    const html = suppliedHtml;
    const finalUrl = normalizedUrl;

    try {
      const generated = generateWebsiteWireframeArtifact(html, finalUrl);
      return commitGeneratedArtifact(generated, 'Agent-generated website wireframe');
    } catch (error) {
      return agentResult(false, error instanceof Error ? error.message : 'Could not convert the website HTML into a wireframe.');
    }
  }

  function importSceneArtifact(scene: Parameters<typeof normalizeImportedScene>[0]): WireframeHostResult {
    try {
      const generated = normalizeImportedScene(scene);
      return commitGeneratedArtifact(generated, `Agent-imported scene: ${generated.title}`);
    } catch (error) {
      return agentResult(false, error instanceof Error ? error.message : 'Could not import the scene.');
    }
  }

  function importWfArtifact(text: string): WireframeHostResult {
    try {
      const generated = parseWf(text);
      generated.metadata.importedVia = 'wf-file';
      return commitGeneratedArtifact(generated, `Imported .wf scene: ${generated.title}`);
    } catch (error) {
      return agentResult(false, error instanceof Error ? error.message : 'Could not import the .wf scene.');
    }
  }

  function loadSupportConsoleExample(): void {
    try {
      const generated = parseWf(supportConsoleExampleWf);
      generated.status = 'draft';
      generated.metadata.importedVia = 'example';
      const result = commitGeneratedArtifact(generated, `Loaded example: ${generated.title}`);
      if (!result.ok) setAgentStatus(result.message, true);
    } catch (error) {
      setAgentStatus(error instanceof Error ? error.message : 'Could not load the example.', true);
    }
  }

  function replaceWfArtifact(text: string): WireframeHostResult {
    try {
      const replacement = parseWf(text);
      const affectedTargets = [...artifactRef.current.nodes.map((node) => node.id), ...artifactRef.current.edges.map((edge) => edge.id)].sort();
      return stagePatch({ baseRev: replacement.rev, ops: [{ op: 'replaceArtifact', artifact: replacement }] }, {
        recognizedInput: [`edited .wf scene: ${replacement.title}`, `${replacement.nodes.length} nodes`, `${replacement.edges.length} edges`],
        inferredActions: [`replace the current artifact with edited .wf scene: ${replacement.title}`],
        affectedTargets,
        confidence: 0.9,
        note: `replace with edited .wf scene: ${replacement.title}`
      });
    } catch (error) {
      return agentResult(false, error instanceof Error ? error.message : 'Could not read the .wf scene.');
    }
  }

  function importWfFile(file: File): void {
    if (!file.name.toLowerCase().endsWith('.wf')) return;
    file.text().then((text) => {
      importWfArtifact(text);
    }, () => setAgentStatus(`Could not read ${file.name}.`, true));
  }

  function onCanvasDrop(event: React.DragEvent<HTMLElement>): void {
    const file = Array.from(event.dataTransfer.files).find((entry) => entry.name.toLowerCase().endsWith('.wf'));
    if (!file) return;
    event.preventDefault();
    importWfFile(file);
  }

  function commitGeneratedArtifact(generated: Artifact, note: string): WireframeHostResult {
    if (artifactRef.current.nodes.length > 0 || artifactRef.current.edges.length > 0) {
      const reservedIds = new Set<string>();
      for (const version of versionHistoryRef.current?.versions ?? []) {
        for (const node of version.artifact.nodes) reservedIds.add(node.id);
        for (const edge of version.artifact.edges) reservedIds.add(edge.id);
      }
      try {
        const baseArtifact = artifactRef.current;
        const computed = withComputedPreviewArtifact(baseArtifact, buildGeneratedReplacementPreview(baseArtifact, generated, { reservedIds }));
        const replacementPreview: RefinementPreview = {
          ...computed,
          ...(computed.resultArtifact ? { noteChanges: replacementIntentNoteChanges(baseArtifact, computed.resultArtifact) } : {})
        };
        activatePreview(replacementPreview);
        return agentResult(true, 'Replacement preview ready. Apply it only if the current artifact should be replaced.');
      } catch (error) {
        return agentResult(false, `Replacement invalid: ${error instanceof Error ? error.message : 'unknown patch error'}`);
      }
    }

    let history = versionHistoryRef.current;
    let versionId = 'v1';
    if (history) {
      const checkpointed = checkpointWorkingCopy(history, artifactRef.current).history;
      generated.rev = nextRevisionNumber(checkpointed, artifactRef.current.rev);
      const appended = appendVersion(checkpointed, generated, {
        origin: 'generated',
        baseVersionId: checkpointed.activeVersionId,
        note
      });
      history = appended.history;
      versionId = appended.version.id;
    } else {
      generated.rev = 0;
      history = createVersionHistory(generated, 'generated', note);
    }
    undoStack.current = [];
    redoStack.current = [];
    endReviewState();
    updateVersionHistory(history);
    setActiveArtifact(cloneArtifact(generated));
    applyCamera(fitCameraToArtifact(generated, viewportSizeRef.current));
    const artifactLabel = generated.metadata.sourceUrl ? 'website wireframe' : generated.kind === 'ai-rd-system' ? 'AI R&D system diagram' : 'UI wireframe';
    return agentResult(true, `Generated ${artifactLabel} as ${versionId}.`);
  }

  function currentViewportState(): WireframeHostViewport {
    const cameraState = { ...cameraRef.current };
    const size = { ...viewportSizeRef.current };
    const worldBounds = viewportWorldBounds(cameraState, size);
    return {
      camera: cameraState,
      size,
      world: {
        x: worldBounds.minX,
        y: worldBounds.minY,
        width: worldBounds.maxX - worldBounds.minX,
        height: worldBounds.maxY - worldBounds.minY
      }
    };
  }

  function currentAgentPacket(
    intent: 'interpret' | 'refine' | 'implement' | 'review' = 'interpret',
    projectionMode: ProjectionMode = 'summary',
    options: ProjectionOptions = {}
  ): Record<string, unknown> {
    const projectionOptions = (projectionMode === 'viewport' || projectionMode === 'summary') && !options.viewport
      ? { ...options, viewport: currentViewportState().world }
      : options;
    const packet = createAgentPacket(artifactRef.current, intent, projectionMode, projectionOptions);
    const history = versionHistoryRef.current;
    const active = history ? getActiveVersion(history) : null;
    const context: Record<string, string> = {};
    const prompt = artifactRef.current.metadata.prompt;
    if (typeof prompt === 'string' && prompt.trim()) context.projectPrompt = prompt.trim();
    if (active) context.activeVersionId = active.id;
    if (history?.approvedVersionId) context.approvedVersionId = history.approvedVersionId;
    if (feedbackRef.current.trim()) context.pendingFeedback = feedbackRef.current.trim();
    if (Object.keys(context).length > 0) packet.context = context;
    return packet;
  }

  function requestRefinement(feedbackText = feedbackRef.current): WireframeHostResult {
    if (artifactRef.current.nodes.length === 0 && artifactRef.current.edges.length === 0) {
      return agentResult(false, 'Generate or draw an artifact before requesting refinement.');
    }
    setFeedback(feedbackText);
    let nextPreview: RefinementPreview;
    try {
      nextPreview = withComputedPreviewArtifact(artifactRef.current, buildFeedbackRefinement(artifactRef.current, feedbackText));
    } catch (error) {
      return agentResult(false, `Patch invalid: ${error instanceof Error ? error.message : 'unknown patch error'}`);
    }
    activatePreview(nextPreview);
    return agentResult(true, nextPreview.patch.ops.length === 0 ? 'Preview ready with no safe changes.' : 'Preview ready. Apply it only if the interpretation is correct.');
  }

  function reopenPreviewIntentNotes(currentPreview: RefinementPreview): void {
    const noteIds = currentPreview.sourceNoteIds ?? [];
    if (noteIds.length === 0) return;
    const idSet = new Set(noteIds);
    const currentArtifact = artifactRef.current;
    if (!(currentArtifact.intentNotes ?? []).some((note) => idSet.has(note.id))) return;
    const next = cloneArtifact(currentArtifact);
    let changed = false;
    for (const note of next.intentNotes ?? []) {
      if (!idSet.has(note.id)) continue;
      if (note.status !== 'queued' && note.status !== 'interpreting' && note.status !== 'preview-ready' && note.status !== 'stale') continue;
      note.status = 'open';
      delete note.resolution;
      changed = true;
    }
    if (changed) setActiveArtifact(next);
  }

  function markIntentNotesPreviewReady(noteIds: string[]): void {
    if (noteIds.length === 0) return;
    const idSet = new Set(noteIds);
    const currentArtifact = artifactRef.current;
    if (!(currentArtifact.intentNotes ?? []).some((note) => idSet.has(note.id))) return;
    const next = cloneArtifact(currentArtifact);
    let changed = false;
    for (const note of next.intentNotes ?? []) {
      if (!idSet.has(note.id) || note.status === 'applied' || note.status === 'dismissed') continue;
      if (note.status !== 'preview-ready') {
        note.status = 'preview-ready';
        changed = true;
      }
    }
    if (changed) setActiveArtifact(next);
  }

  function resolveIntentNotesApplied(artifactValue: Artifact, noteIds: string[], resolution: { rev: number; versionId: string; summary: string; confidence: number }): void {
    if (noteIds.length === 0) return;
    const idSet = new Set(noteIds);
    for (const note of artifactValue.intentNotes ?? []) {
      if (!idSet.has(note.id) || note.status === 'dismissed') continue;
      note.status = 'applied';
      note.resolution = { ...resolution };
    }
  }

  function withComputedPreviewArtifact(base: Artifact, previewValue: RefinementPreview): RefinementPreview {
    if (previewValue.patch.ops.length === 0) return previewValue;
    return {
      ...previewValue,
      resultArtifact: applyPatchWithResult(base, previewValue.patch).artifact
    };
  }

  function activatePreview(nextPreview: RefinementPreview, sourceNoteIds: string[] = []): void {
    if (!previewRef.current) captureRestoreFocus(previewRestoreFocusRef);
    setCompareMode(false);
    setCompareSide('current');
    setPreview(nextPreview);
    announce('Agent preview ready. Review the recognized input, inferred action, and affected targets; press Enter to apply or Escape to cancel.');
    markIntentNotesPreviewReady(sourceNoteIds);
    nextPreview.coordinationDigest = coordinationDigest(artifactRef.current);
    if (sourceNoteIds.length > 0) {
      nextPreview.sourceNoteSnapshots = sourceNoteIds.flatMap((id) => {
        const note = artifactRef.current.intentNotes?.find((entry) => entry.id === id);
        return note ? [{ id, body: note.body, targetIds: [...note.targetIds], status: note.status }] : [];
      });
    }
  }

  function stagePatch(patch: ScenePatch, explanation: WireframeHostPatchExplanation = {}): WireframeHostResult {
    if (!patch || !Array.isArray(patch.ops)) return agentResult(false, 'A staged patch must include an ops array.');
    const baseArtifact = artifactRef.current;
    if (hasBlankSourceNoteReference(patch, explanation)) {
      return agentResult(false, 'Patch invalid: sourceNoteId must be a nonempty string.');
    }
    const stagedPatch = structuredClone(patch);
    const sourceNoteIds = collectSourceNoteIds(stagedPatch, explanation);
    const provenanceError = validateActiveSourceNotes(baseArtifact, sourceNoteIds);
    if (provenanceError) return agentResult(false, `Patch invalid: ${provenanceError}`);
    let stagedResultArtifact: Artifact;
    try {
      stagedResultArtifact = applyPatchWithResult(baseArtifact, patch, { allowNoteProvenanceEffect: sourceNoteIds.length > 0 }).artifact;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown patch error';
      if (message.startsWith('stale patch:')) {
        return agentResult(false, `Patch is stale: baseRev ${patch.baseRev}, scene rev ${baseArtifact.rev}. Read the current scene again.`);
      }
      return agentResult(false, `Patch invalid: ${message}`);
    }
    const noteGroups = buildIntentNoteGroups(baseArtifact, stagedPatch, explanation, sourceNoteIds);
    const replacement = stagedPatch.ops.some((op) => op.op === 'replaceArtifact');
    const nextPreview: RefinementPreview = {
      id: `host-preview-${baseArtifact.rev}`,
      baseRev: baseArtifact.rev,
      recognizedInput: explanation.recognizedInput ?? [`${baseArtifact.nodes.length} nodes`, `${baseArtifact.edges.length} edges`],
      inferredActions: explanation.inferredActions ?? ['apply the staged scene patch'],
      affectedTargets: explanation.affectedTargets ?? patchTargets(stagedPatch, baseArtifact),
      uncertainty: explanation.uncertainty ?? [],
      changeList: explanation.changeList ?? [],
      patch: stagedPatch,
      resultArtifact: stagedResultArtifact,
      confidence: explanation.confidence ?? 0.8,
      note: explanation.note,
      ...(sourceNoteIds.length > 0 ? { sourceNoteIds } : {}),
      ...(noteGroups.length > 0 ? { noteGroups } : {}),
      ...(replacement ? { noteChanges: replacementIntentNoteChanges(baseArtifact, stagedResultArtifact, sourceNoteIds) } : {})
    };
    activatePreview(nextPreview, sourceNoteIds);
    return agentResult(true, 'Patch preview ready. Apply it only if the interpretation is correct.');
  }

  function applyActivePreview(): WireframeHostResult {
    const currentPreview = previewRef.current;
    if (!currentPreview) return agentResult(false, 'No preview is active.');
    const sourceNoteIds = currentPreview.sourceNoteIds ?? [];
    if (currentPreview.patch.ops.length === 0 && sourceNoteIds.length === 0) return agentResult(false, 'The active preview has no changes to apply.');
    const base = artifactRef.current;
    if (currentPreview.baseRev !== base.rev) {
      return agentResult(false, `Preview is stale: baseRev ${currentPreview.baseRev}, scene rev ${base.rev}. Request refinement again.`);
    }
    const coordinationError = validatePreviewCoordination(currentPreview, base);
    if (coordinationError) return agentResult(false, coordinationError);
    try {
      const appliedPatch = applyPatchWithResult(base, currentPreview.patch, { allowNoteProvenanceEffect: sourceNoteIds.length > 0 });
      const refined = appliedPatch.artifact;
      let history = versionHistoryRef.current ?? createVersionHistory(base, 'checkpoint', 'Initial working artifact');
      history = checkpointWorkingCopy(history, base).history;
      if (appliedPatch.visualChanged) refined.rev = nextRevisionNumber(history, base.rev);
      const versionId = `v${history.nextVersion}`;
      resolveIntentNotesApplied(refined, sourceNoteIds, {
        rev: refined.rev,
        versionId,
        summary: currentPreview.changeList[0] || currentPreview.inferredActions[0] || 'applied the intent-note preview',
        confidence: currentPreview.confidence
      });
      const replacement = currentPreview.patch.ops.some((op) => op.op === 'replaceArtifact');
      const appended = appendVersion(history, refined, {
        origin: replacement ? 'generated' : 'refinement',
        baseVersionId: history.activeVersionId,
        note: currentPreview.note?.trim() || feedbackRef.current.trim() || currentPreview.changeList[0] || 'Agent refinement'
      });
      undoStack.current.push(cloneArtifact(base));
      redoStack.current = [];
      updateVersionHistory(appended.history);
      setActiveArtifact(cloneArtifact(refined));
      if (replacement) applyCamera(fitCameraToArtifact(refined, viewportSizeRef.current));
      setPreview(null);
      setCompareMode(false);
      setCompareSide('current');
      setFeedback('');
      setSelection([]);
      return agentResult(true, `Applied preview as ${appended.version.id} (rev ${refined.rev}).`);
    } catch (error) {
      return agentResult(false, error instanceof Error ? error.message : 'Could not apply preview.');
    }
  }

  function cancelActivePreview(): WireframeHostResult {
    if (!previewRef.current) return agentResult(false, 'No preview is active.');
    setPreview(null);
    return agentResult(true, 'Preview canceled without changing the artifact.');
  }

  function navigateVersions(direction: 'previous' | 'next'): WireframeHostResult {
    const existing = versionHistoryRef.current;
    if (!existing) return agentResult(false, 'No version history is available.');
    const checkpointed = checkpointWorkingCopy(existing, artifactRef.current).history;
    if (checkpointed !== existing) updateVersionHistory(checkpointed);
    const stepped = stepVersion(checkpointed, direction);
    if (stepped === checkpointed) return agentResult(false, `No ${direction} version is available.`);
    const version = getActiveVersion(stepped);
    undoStack.current = [];
    redoStack.current = [];
    endReviewState();
    updateVersionHistory(stepped);
    setActiveArtifact(artifactForVersion(stepped, version));
    setSelection([]);
    return agentResult(true, `Viewing ${version.id} from ${version.baseVersionId ? `base ${version.baseVersionId}` : 'the initial artifact'}.`);
  }

  function cycleCompare(): WireframeHostResult {
    const base = compareBaseVersion(versionHistoryRef.current);
    if (!base) return agentResult(false, 'No previous version is available to compare.');
    setPreview(null);
    if (!compareModeRef.current) {
      setCompareMode(true);
      setCompareSide('previous');
      return agentResult(true, `Comparing previous ${base.id}.`);
    }
    if (compareSideRef.current === 'previous') {
      setCompareSide('current');
      return agentResult(true, 'Comparing the current version.');
    }
    setCompareMode(false);
    setCompareSide('current');
    return agentResult(true, 'Compare mode closed.');
  }

  function revertToCompareBase(): WireframeHostResult {
    const base = compareBaseVersion(versionHistoryRef.current);
    const existing = versionHistoryRef.current;
    if (!compareModeRef.current) return agentResult(false, 'Open compare mode before reverting; reverting is destructive-adjacent and requires visible review context.');
    if (!base || !existing) return agentResult(false, 'No compare base is available to revert to.');
    const checkpointed = checkpointWorkingCopy(existing, artifactRef.current).history;
    const selected = selectVersion(checkpointed, base.id);
    undoStack.current = [];
    redoStack.current = [];
    endReviewState();
    updateVersionHistory(selected);
    setActiveArtifact(artifactForVersion(selected, base));
    setSelection([]);
    return agentResult(true, `Reverted the working copy to ${base.id}. Newer versions remain available.`);
  }

  function approveCurrentVersion(): WireframeHostResult {
    if (compareModeRef.current && compareSideRef.current === 'previous') {
      return agentResult(false, 'Exit the previous-version compare view before approving the current artifact.');
    }
    if (artifactRef.current.nodes.length === 0 && artifactRef.current.edges.length === 0) {
      return agentResult(false, 'Generate or draw an artifact before approval.');
    }
    let history = versionHistoryRef.current ?? createVersionHistory(artifactRef.current, 'checkpoint', 'Initial working artifact');
    history = checkpointWorkingCopy(history, artifactRef.current).history;
    const approved = approveVersion(history);
    const active = getActiveVersion(approved);
    updateVersionHistory(approved);
    setActiveArtifact(artifactForVersion(approved, active));
    return agentResult(true, `Approved ${active.id} for implementation.`);
  }

  function implementationHandoff(): WireframeHostResult & { markdown?: string; findings?: ContractFinding[] } {
    const history = versionHistoryRef.current;
    if (!history) return agentResult(false, 'No version history is available.');
    const blockingWorkingNotes = unresolvedInstructionNotes(artifactRef.current);
    if (blockingWorkingNotes.length > 0) {
      return agentResult(false, `Implementation handoff is blocked by unresolved intent notes: ${blockingWorkingNotes.map((note) => note.id).join(', ')}`);
    }
    const approved = history.approvedVersionId ? getVersion(history, history.approvedVersionId) : null;
    if (approved && !artifactContentEquivalent(approved.artifact, artifactRef.current)) {
      return agentResult(false, `Working copy has unapproved changes. Approve the current version again or restore ${approved.id} before implementation handoff.`);
    }
    try {
      const handoff = createImplementationHandoff(history);
      const brief = handoff.agentBriefMarkdown;
      return {
        ...agentResult(true, `Implementation brief ready for approved ${handoff.approvedVersion.id} (~${estimateTokens(brief)} tokens).`),
        markdown: brief,
        findings: handoff.findings
      };
    } catch (error) {
      return agentResult(false, error instanceof Error ? error.message : 'Implementation handoff requires approval.');
    }
  }

  function sceneDiffSince(sinceRev: number): SceneDiff {
    if (!Number.isInteger(sinceRev) || sinceRev < 0) throw new Error('sceneDiff needs a nonnegative integer sinceRev.');
    const current = artifactRef.current;
    if (sinceRev === current.rev) return diffArtifacts(current, current);
    const base = versionHistoryRef.current?.versions.find((version) => version.rev === sinceRev);
    if (!base) throw new Error(`No immutable scene snapshot is available for rev ${sinceRev}. Read the full scene or use a known version revision.`);
    return diffArtifacts(base.artifact, current);
  }

  function hostSummary(): WireframeHostSummary {
    const currentArtifact = artifactRef.current;
    const history = versionHistoryRef.current;
    const activeIndex = history ? versionIndex(history) : -1;
    const approved = history?.approvedVersionId ? getVersion(history, history.approvedVersionId) : null;
    const workingCopyMatchesApproved = Boolean(approved && artifactContentEquivalent(approved.artifact, currentArtifact));
    return {
      format: 'wireframe-host-summary/v1',
      artifact: {
        id: currentArtifact.id,
        title: currentArtifact.title,
        kind: currentArtifact.kind,
        template: currentArtifact.template,
        rev: currentArtifact.rev,
        status: currentArtifact.status,
        nodeCount: currentArtifact.nodes.length,
        edgeCount: currentArtifact.edges.length
      },
      versions: {
        count: history?.versions.length ?? 0,
        activeVersionId: history?.activeVersionId ?? null,
        activeIndex,
        approvedVersionId: history?.approvedVersionId ?? null,
        workingCopyMatchesApproved,
        viewingOlderVersion: Boolean(history && activeIndex >= 0 && activeIndex < history.versions.length - 1),
        items: history?.versions.map((version) => ({
          id: version.id,
          rev: version.rev,
          origin: version.origin,
          baseVersionId: version.baseVersionId,
          note: version.note
        })) ?? []
      },
      preview: previewRef.current ? {
        id: previewRef.current.id,
        baseRev: previewRef.current.baseRev,
        recognizedInput: previewRef.current.recognizedInput,
        inferredActions: previewRef.current.inferredActions,
        affectedTargets: previewRef.current.affectedTargets,
        uncertainty: previewRef.current.uncertainty,
        changeList: previewRef.current.changeList,
        confidence: previewRef.current.confidence,
        patchOps: previewRef.current.patch.ops.length,
        stale: Boolean(validatePreviewCoordination(previewRef.current, currentArtifact))
      } : null,
      compare: { mode: compareModeRef.current, side: compareSideRef.current },
      viewport: currentViewportState(),
      intentNotes: {
        total: currentArtifact.intentNotes?.length ?? 0,
        open: (currentArtifact.intentNotes ?? []).filter((note) => note.status === 'open').length,
        pending: (currentArtifact.intentNotes ?? []).filter((note) => note.status === 'queued' || note.status === 'interpreting' || note.status === 'preview-ready' || note.status === 'stale').length
      },
      status: agentStatusRef.current
    };
  }

  function requireHostActions(): WireframeHostInternalApi {
    if (!hostActionsRef.current) throw new Error('wireframe host bridge is not ready.');
    return hostActionsRef.current;
  }

  function hostAction<T extends WireframeHostResult>(action: () => T | Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      let result: T | Promise<T>;
      try {
        result = action();
      } catch (error) {
        reject(error);
        return;
      }
      Promise.resolve(result).then((value) => {
        saveLocalPages(pagesStateRef.current);
        if (versionHistoryRef.current) saveLocalVersionHistory(versionHistoryRef.current);
        flushPendingWrites();
        setTimeout(() => resolve(value), 0);
      }, reject);
    });
  }

  useEffect(() => {
    hostActionsRef.current = {
      format: 'wireframe-host-api/v1',
      summary: hostSummary,
      scene: () => toCompactArtifact(artifactRef.current),
      sceneWf: () => serializeWf(artifactRef.current),
      sceneDiff: sceneDiffSince,
      selection: () => [...selection],
      viewport: currentViewportState,
      intentNotes: () => hostIntentNoteList(false),
      pendingIntentNotes: () => hostIntentNoteList(true),
      sendIntentNotes: () => hostAction(() => sendOpenIntentNotes()),
      packet: (intent, projection, options) => currentAgentPacket(intent, projection, options),
      generate: (prompt) => hostAction(() => generateInitialArtifact(prompt)),
      importWebsite: (url, html) => hostAction(() => importWebsiteArtifact(url, html)),
      importScene: (scene) => hostAction(() => importSceneArtifact(scene)),
      importWf: (text) => hostAction(() => importWfArtifact(text)),
      replaceWf: (text) => hostAction(() => replaceWfArtifact(text)),
      refine: (feedbackText) => hostAction(() => requestRefinement(feedbackText)),
      stagePatch: (patch, explanation) => hostAction(() => stagePatch(patch, explanation)),
      applyPreview: () => hostAction(applyActivePreview),
      cancelPreview: () => hostAction(cancelActivePreview),
      previousVersion: () => hostAction(() => navigateVersions('previous')),
      nextVersion: () => hostAction(() => navigateVersions('next')),
      compare: () => hostAction(cycleCompare),
      revert: () => hostAction(revertToCompareBase),
      approve: () => hostAction(approveCurrentVersion),
      implementationHandoff: () => hostAction(implementationHandoff)
    };
  });

  useEffect(() => {
    const api: WireframeHostApi = {
      format: 'wireframe-host-api/v1',
      summary: () => requireHostActions().summary(),
      scene: () => requireHostActions().scene(),
      sceneWf: () => requireHostActions().sceneWf(),
      sceneDiff: (sinceRev) => requireHostActions().sceneDiff(sinceRev),
      selection: () => requireHostActions().selection(),
      viewport: () => requireHostActions().viewport(),
      intentNotes: () => requireHostActions().intentNotes(),
      pendingIntentNotes: () => requireHostActions().pendingIntentNotes(),
      sendIntentNotes: () => requireHostActions().sendIntentNotes(),
      packet: (intent, projection, options) => requireHostActions().packet(intent, projection, options),
      generate: (prompt) => requireHostActions().generate(prompt),
      importWebsite: (url, html) => requireHostActions().importWebsite(url, html),
      importScene: (scene) => requireHostActions().importScene(scene),
      importWf: (text) => requireHostActions().importWf(text),
      replaceWf: (text) => requireHostActions().replaceWf(text),
      refine: (feedbackText) => requireHostActions().refine(feedbackText),
      stagePatch: (patch, explanation) => requireHostActions().stagePatch(patch, explanation),
      cancelPreview: () => requireHostActions().cancelPreview(),
      previousVersion: () => requireHostActions().previousVersion(),
      nextVersion: () => requireHostActions().nextVersion(),
      compare: () => requireHostActions().compare(),
      revert: () => requireHostActions().revert(),
      implementationHandoff: () => requireHostActions().implementationHandoff()
    };
    window.wireframeHost = api;
    window.lofiHost = api;
    return () => {
      if (window.wireframeHost === api) delete window.wireframeHost;
      if (window.lofiHost === api) delete window.lofiHost;
    };
  }, []);

  useEffect(() => connectAgentBridge({
    getApi: requireHostActions,
    onStatus: setBridgeStatusState,
    onActivity: setBridgeActivityState,
    onEventChannel: (sender) => {
      bridgeEventRef.current = sender;
    }
  }), []);

  const activeVersion = versionHistory ? getActiveVersion(versionHistory) : null;
  const activeVersionIndex = versionHistory ? versionIndex(versionHistory) : -1;
  const compareBase = compareBaseVersion(versionHistory);
  const renderedArtifact = compareMode && compareSide === 'previous' && compareBase ? compareBase.artifact : artifact;
  const viewingOlderVersion = Boolean(versionHistory && activeVersionIndex >= 0 && activeVersionIndex < versionHistory.versions.length - 1);
  const hasContent = artifact.nodes.length > 0 || artifact.edges.length > 0;
  const versionCount = versionHistory?.versions.length ?? 0;
  const hasPreviousVersion = activeVersionIndex > 0;
  const hasNextVersion = activeVersionIndex >= 0 && activeVersionIndex < versionCount - 1;
  const approvedVersion = versionHistory?.approvedVersionId ? getVersion(versionHistory, versionHistory.approvedVersionId) : undefined;
  const workingCopyApproved = Boolean(approvedVersion && artifactContentEquivalent(approvedVersion.artifact, artifact));
  const workingCopyDirty = Boolean(activeVersion && !artifactContentEquivalent(activeVersion.artifact, artifact));
  const showVersionControls = Boolean(versionHistory && versionCount > 0);
  const showFirstVersionApproval = Boolean(!versionHistory && hasContent);
  const comparingPrevious = compareMode && compareSide === 'previous';
  const compareStateText = comparingPrevious ? 'showing previous version' : 'showing current version';
  const compareAriaLabel = compareMode ? `Compare with previous version: ${compareStateText}` : 'Compare with previous version';
  const approveDisabled = workingCopyApproved || comparingPrevious;
  const editorMetrics = editingText ? measureTextEditor(editingText, camera, viewportSize) : null;
  const selectedNode = selection.length === 1 ? artifact.nodes.find((node) => node.id === selection[0]) : undefined;
  const selectedParent = selectedNode?.parentId ? artifact.nodes.find((node) => node.id === selectedNode.parentId) : undefined;
  const replacementOp = preview?.patch.ops.find((op): op is Extract<PatchOp, { op: 'replaceArtifact' }> => op.op === 'replaceArtifact');
  const previewPostPatchArtifact = useMemo(() => {
    if (!preview) return null;
    if (preview.resultArtifact) return preview.resultArtifact;
    if (!replacementOp) return null;
    try {
      return hydrateCompactArtifact(replacementOp.artifact as Partial<CompactArtifact>);
    } catch {
      return null;
    }
  }, [preview, replacementOp]);
  const replacementPreview = Boolean(replacementOp);
  const previewStaleMessage = preview ? validatePreviewCoordination(preview, artifact) : null;
  const previewCanApply = Boolean(preview && !previewStaleMessage && (preview.patch.ops.length > 0 || (preview.sourceNoteIds?.length ?? 0) > 0));
  const intentPins = compareMode ? [] : (artifact.intentNotes ?? []).flatMap((note, index) => {
    if (note.status === 'dismissed') return [];
    const placement = intentNoteWorldPoint(artifact, note);
    if (!placement) return [];
    const screen = worldToScreen(placement.point, camera, viewportSize);
    const stagger = index % 4;
    return [{
      note,
      targetId: placement.targetId,
      left: screen.x + 10 + stagger * 4,
      top: screen.y - 12 - stagger * 3
    }];
  });
  const intentComposerScreen = intentComposer ? worldToScreen({ x: intentComposer.x, y: intentComposer.y }, camera, viewportSize) : null;
  const intentComposerPosition = intentComposerScreen ? {
    left: clampOverlay(intentComposerScreen.x + 14, 12, viewportSize.width - 280),
    top: clampOverlay(intentComposerScreen.y + 14, 68, viewportSize.height - 208)
  } : null;
  const openIntentNoteCount = (artifact.intentNotes ?? []).filter((note) => note.status === 'open').length;
  const pendingIntentNoteCount = (artifact.intentNotes ?? []).filter((note) => note.status === 'queued' || note.status === 'interpreting' || note.status === 'preview-ready' || note.status === 'stale').length;
  const showIntentBatch = !compareMode && openIntentNoteCount + pendingIntentNoteCount > 0;
  const sceneObjectIds = objectIdsForArtifact(artifact);
  const focusedObjectIndex = focusedObjectId ? sceneObjectIds.indexOf(focusedObjectId) : -1;
  const focusedObjectName = focusedObjectId && focusedObjectIndex >= 0
    ? accessibleObjectName(artifact, focusedObjectId, focusedObjectIndex, sceneObjectIds.length)
    : null;
  const armedToolLabel = creationArm ? tools.find((entry) => entry.id === creationArm)?.label ?? creationArm : null;
  const agentCanvasAvailable = bridgeStatus.state !== 'off';
  const hasVersionChrome = showVersionControls || showFirstVersionApproval;

  useEffect(() => {
    const element = versionControlsRef.current;
    if (!hasVersionChrome || !element) {
      setVersionControlsHeight(0);
      return;
    }
    const update = () => {
      const next = element.getBoundingClientRect().height;
      setVersionControlsHeight((current) => Math.abs(current - next) > 0.5 ? next : current);
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasVersionChrome, activeVersion?.id, versionCount, workingCopyDirty, workingCopyApproved, compareMode, viewportSize.width, viewportSize.height]);

  const standaloneAgentStatus = Boolean(agentStatus && !preview);
  useEffect(() => {
    const element = agentStatusElementRef.current;
    if (!standaloneAgentStatus || !element) {
      setAgentStatusHeight(0);
      return;
    }
    const update = () => {
      const next = element.getBoundingClientRect().height;
      setAgentStatusHeight((current) => Math.abs(current - next) > 0.5 ? next : current);
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [standaloneAgentStatus, agentStatus, viewportSize.width, viewportSize.height]);

  const bottomChromeOffset = versionControlsHeight > 0 ? Math.ceil(versionControlsHeight + 20) : 56;
  const selectionContextBottom = standaloneAgentStatus && agentStatusHeight > 0
    ? bottomChromeOffset + Math.ceil(agentStatusHeight + 8)
    : hasVersionChrome ? bottomChromeOffset : 12;
  const narrowTopChrome = viewportSize.width <= 560;

  useEffect(() => {
    if (!narrowTopChrome) return;
    const chrome = [
      ['bridge', bridgeStatusRef.current],
      ['compare', compareChromeRef.current],
      ['intent', intentBatchRef.current]
    ].filter((entry): entry is ['bridge' | 'compare' | 'intent', HTMLDivElement] => Boolean(entry[1]));
    const update = () => {
      const toolbarHeight = toolbarRef.current?.getBoundingClientRect().height ?? 46;
      let top = 12 + toolbarHeight + 8;
      const next: { bridge?: number; compare?: number; intent?: number } = {};
      for (const [key, element] of chrome) {
        next[key] = Math.ceil(top);
        top += element.getBoundingClientRect().height + 8;
      }
      setTopChromeOffsets((current) => (
        current.bridge === next.bridge && current.compare === next.compare && current.intent === next.intent ? current : next
      ));
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    if (toolbarRef.current) observer.observe(toolbarRef.current);
    for (const [, element] of chrome) observer.observe(element);
    return () => observer.disconnect();
  }, [narrowTopChrome, viewportSize.width, bridgeStatus.state, bridgeStatus.message, bridgeActivity, compareMode, compareSide, compareBase?.id, activeVersion?.id, showIntentBatch, openIntentNoteCount, pendingIntentNoteCount, intentHostPrompt, intentBatchMessage]);

  return (
    <div className="app-shell">
      <header className="toolbar" ref={toolbarRef}>
        <button type="button" className="icon-button fit-button" aria-label="Fit content" title="Fit content (Cmd/Ctrl+0)" onClick={fitContent}>Fit</button>
        <button
          type="button"
          className={`icon-button ${autosnap ? 'active' : ''}`}
          aria-label="Toggle autosnap"
          aria-pressed={autosnap}
          aria-keyshortcuts="S"
          title={`Autosnap ${autosnap ? 'on' : 'off'} (S)`}
          onClick={toggleAutosnap}
        >
          <SnapIcon />
          <kbd className="shortcut-badge" aria-hidden="true">S</kbd>
        </button>
        <span className="toolbar-divider" />
        <div className="tool-group" aria-label="Tools">
          {tools.map((entry) => {
            const button = (
              <button
                key={entry.id}
                type="button"
                className={`tool-button ${tool === entry.id ? 'active' : ''}`}
                aria-pressed={tool === entry.id}
                aria-keyshortcuts={entry.shortcut}
                aria-haspopup={entry.id === 'shape' ? 'menu' : undefined}
                aria-expanded={entry.id === 'shape' ? showShapeMenu : undefined}
                data-shape-variant={entry.id === 'shape' ? shapeVariant : undefined}
                onClick={() => {
                  setCreationArm(null);
                  setShowScreenMenu(false);
                  if (entry.id === 'shape') {
                    if (tool === 'shape') setShowShapeMenu((visible) => !visible);
                    else {
                      setTool('shape');
                      setShowShapeMenu(false);
                    }
                  } else {
                    setShowShapeMenu(false);
                    setTool(entry.id);
                  }
                }}
                aria-label={`${entry.label} (${entry.shortcut})`}
                title={entry.id === 'shape' ? `Shape (${entry.shortcut}) — ${shapeVariantById(shapeVariant).label}` : `${entry.id === 'text' ? 'Add text' : entry.label} (${entry.shortcut})`}
              >
                <ToolIcon tool={entry.id} shapeVariant={shapeVariant} />
                <kbd className="shortcut-badge" aria-hidden="true">{entry.shortcut}</kbd>
              </button>
            );
            if (entry.id !== 'shape') return button;
            return (
              <div key={entry.id} className="shape-tool-slot">
                {button}
                {showShapeMenu ? (
                  <div className="shape-menu" role="menu" aria-label="Shape type">
                    {shapeVariants.map((variant) => (
                      <button
                        key={variant.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={shapeVariant === variant.id}
                        className={shapeVariant === variant.id ? 'active' : ''}
                        onClick={() => {
                          setShapeVariant(variant.id);
                          shapeVariantRef.current = variant.id;
                          setTool('shape');
                          setShowShapeMenu(false);
                        }}
                      >
                        <ShapeVariantIcon variant={variant.id} />
                        <span>{variant.label}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
        <div className="screen-tool-slot">
          <div className="screen-tool-buttons">
            <button
              type="button"
              className="icon-button screen-main-button"
              aria-label={`Add ${screenKind} screen`}
              title={`Add ${screenKind} screen`}
              data-screen-kind={screenKind}
              onClick={() => {
                setShowShapeMenu(false);
                setShowScreenMenu(false);
                insertScreen(screenKind);
              }}
            >
              <ScreenIcon kind={screenKind} />
            </button>
            <button
              type="button"
              className="icon-button screen-menu-button"
              aria-label="Choose screen type"
              aria-haspopup="menu"
              aria-expanded={showScreenMenu}
              title="Choose screen type"
              onClick={() => {
                setShowShapeMenu(false);
                setShowScreenMenu((visible) => !visible);
              }}
            >
              <ChevronDownIcon />
            </button>
          </div>
          {showScreenMenu ? (
            <div className="shape-menu screen-menu" role="menu" aria-label="Screen type">
              {screenKinds.map((kind) => (
                <button
                  key={kind}
                  type="button"
                  role="menuitemradio"
                  aria-checked={screenKind === kind}
                  aria-label={`Add ${kind} screen`}
                  data-screen-menu-item={kind}
                  className={screenKind === kind ? 'active' : ''}
                  onClick={() => chooseScreenKind(kind)}
                >
                  <ScreenIcon kind={kind} />
                  <span>{screenKindLabels[kind]}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <span className="toolbar-divider" />
        <button
          type="button"
          className={`icon-button guide-button ${showHotkeys ? 'active' : ''}`}
          aria-label="Show keyboard shortcuts"
          aria-expanded={showHotkeys}
          title="Keyboard shortcuts"
          onClick={() => setShowHotkeys((visible) => !visible)}
        >?</button>
        {showHotkeys ? (
          <div className="hotkey-guide" role="region" aria-label="Keyboard shortcuts">
            <HotkeyRow action="Select / Arrow / Shape / Erase / Text / Line" keys="V A D E T L" />
            <HotkeyRow action="Previous / next scene object" keys="[ ]" />
            <HotkeyRow action="Select focused object / multi-toggle" keys="Enter Space · ⇧Enter" />
            <HotkeyRow action="Add centered text / shape / arrow / line" keys="T D A L then Enter" />
            <HotkeyRow action="Autosnap" keys="S" />
            <HotkeyRow action="Create intent note for selection" keys="C" />
            <HotkeyRow action="Apply agent preview" keys="Enter" />
            <HotkeyRow action="Copy / Cut / Paste" keys="⌘/Ctrl C X V" />
            <HotkeyRow action="Save .wf" keys="⌘/Ctrl S" />
            <HotkeyRow action="Duplicate screen" keys="⌘/Ctrl D" />
            <HotkeyRow action="Undo / Redo" keys="⌘/Ctrl Z · ⇧Z" />
            <HotkeyRow action="Move selection" keys="Arrows · ⇧Arrows" />
            <HotkeyRow action="Zoom / Fit" keys="⌘/Ctrl + - 0" />
            <HotkeyRow action="Pan" keys="Space + drag" />
            <HotkeyRow action="Delete / Cancel" keys="Del · Esc" />
          </div>
        ) : null}
      </header>

      <main
        className="canvas-viewport"
        ref={viewportRef}
        tabIndex={0}
        aria-label="Drawing canvas. Use left and right bracket to move object focus, Enter or Space to select, and arrow keys to move the selection."
        onPointerDown={(event) => {
          setShowHotkeys(false);
          setShowShapeMenu(false);
          setShowScreenMenu(false);
          if (creationArmRef.current) setCreationArm(null);
          const chromeTarget = event.target instanceof Element && event.target.closest(CHROME_TARGET_SELECTOR);
          if (!chromeTarget) event.currentTarget.focus({ preventScroll: true });
          if (spaceDown && !dragRef.current) {
            spacePanUsedRef.current = true;
            dragRef.current = { type: 'pan', startClient: { x: event.clientX, y: event.clientY }, startCamera: cameraRef.current };
          }
        }}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onDragOver={(event) => {
          if (event.dataTransfer.types.includes('Files')) event.preventDefault();
        }}
        onDrop={onCanvasDrop}
      >
        <div className="sr-only" role="status" aria-live="polite" aria-atomic="true" data-live-announcements="true">
          {liveAnnouncement ? <span key={liveAnnouncement.seq}>{liveAnnouncement.text}</span> : null}
        </div>
        <div className="object-navigator" data-object-navigator="true" onPointerDown={(event) => event.stopPropagation()}>
          <button
            type="button"
            className="object-navigator-button"
            data-focused-object={focusedObjectId ?? ''}
            data-creation-arm={creationArm ?? ''}
            disabled={sceneObjectIds.length === 0 && !creationArm}
            aria-label={focusedObjectName ? `${focusedObjectName}. Press Enter or Space to select it; press Shift Enter to toggle it in the selection.` : 'Scene object cursor. Use left and right bracket to focus previous or next scene objects.'}
            aria-describedby="object-navigator-help"
            title="Scene object navigator ([ / ])"
            onKeyDown={onObjectNavigatorKeyDown}
            onClick={() => {
              if (creationArmRef.current) return;
              if (focusedObjectIdRef.current) activateFocusedObject(false);
              else navigateFocusedObject('next');
            }}
          >
            {armedToolLabel ? `${armedToolLabel} + Enter` : focusedObjectName ? `Object ${focusedObjectIndex + 1}/${sceneObjectIds.length}` : `${sceneObjectIds.length} objects`}
          </button>
          <p id="object-navigator-help" className="sr-only">
            Use left bracket for the previous object and right bracket for the next object. Enter or Space selects the focused object. Shift Enter toggles it in the current selection. Press T, D, A, or L and then Enter to create text, a shape, an arrow, or a line at the viewport center.
          </p>
        </div>
        <SceneSvg
          artifact={renderedArtifact}
          camera={camera}
          viewport={viewportSize}
          interactionMode={spaceDown ? 'pan' : tool}
          selectedIds={compareMode ? [] : selection.filter((id) => id !== editingText?.id)}
          focusedObjectId={compareMode ? null : focusedObjectId}
          affectedIds={preview?.affectedTargets ?? []}
          replacementArtifact={replacementPreview ? previewPostPatchArtifact : null}
          patchPreviewArtifact={replacementPreview ? null : previewPostPatchArtifact}
          dimmed={compareMode && compareSide === 'previous'}
          activeStroke={activeStroke}
          arrowDraft={arrowDraft}
          marquee={marquee ? normalizeBounds(marquee.start, marquee.current) : null}
          onBackgroundPointerDown={onBackgroundPointerDown}
          onNodePointerDown={onNodePointerDown}
          onNodeDoubleClick={onNodeDoubleClick}
          onEdgePointerDown={onEdgePointerDown}
          onResizeHandlePointerDown={onResizeHandlePointerDown}
          onEndpointPointerDown={onEndpointPointerDown}
          onConnectionPointPointerDown={onConnectionPointPointerDown}
          onScreenClose={editingLocked() ? undefined : closeScreen}
        />
        {compareMode && compareBase ? (
          <div ref={compareChromeRef} className="compare-chrome" role="group" aria-label="Compare mode" style={narrowTopChrome ? { top: topChromeOffsets.compare } : undefined} onPointerDown={(event) => event.stopPropagation()}>
            <span>
              Compare: {compareSide === 'previous' ? `showing previous ${compareBase.id}` : `showing current ${activeVersion?.id ?? 'working copy'}`} · editing is locked
            </span>
            <button
              type="button"
              aria-label={`Revert working copy to ${compareBase.id}`}
              title={`Restore ${compareBase.id} as the working copy`}
              onClick={revertToCompareBase}
            >Revert to {compareBase.id}</button>
            <button
              type="button"
              aria-label="Exit compare"
              title="Exit compare and resume editing"
              onClick={() => {
                setCompareMode(false);
                setCompareSide('current');
              }}
            >Exit compare</button>
          </div>
        ) : null}
        {intentPins.map(({ note, targetId, left, top }) => {
          const open = note.status === 'open' && !note.resolution;
          const number = note.id.replace(/^c/, '') || note.id;
          const targetText = targetId ? ` for ${targetId}` : '';
          const resolutionText = note.resolution?.summary ? ` Resolution: ${note.resolution.summary}` : '';
          const accessibleText = open
            ? `Edit intent note ${note.id}${targetText}: ${note.body}`
            : `Intent note ${note.id}${targetText}, status ${note.status}: ${note.body}.${resolutionText}`;
          return (
            <button
              key={note.id}
              type="button"
              className={`intent-pin ${open ? 'open' : 'muted'}`}
              style={{ left, top }}
              data-intent-note-pin={note.id}
              data-status={note.status}
              aria-label={accessibleText}
              title={open ? note.body : `${note.body}${resolutionText}`}
              tabIndex={0}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                if (open) openIntentNoteComposer(note.id);
                else announce(`Intent note ${note.id}, status ${note.status}.${resolutionText || ` ${note.body}`}`);
              }}
            >{number}</button>
          );
        })}
        {intentComposer && intentComposerPosition && !compareMode ? (
          <div
            className="intent-composer"
            role="dialog"
            aria-label={`${intentComposer.noteId ? 'Edit' : 'Create'} intent note for ${intentComposer.targetId}`}
            style={intentComposerPosition}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <div className="intent-composer-target" id="intent-composer-target-context">
              <span>{intentComposer.targetLabel}</span>
              <span className="intent-composer-id">{intentComposer.targetId}</span>
            </div>
            <textarea
              aria-label="Intent note instruction"
              aria-describedby="intent-composer-target-context"
              value={intentComposer.value}
              autoFocus
              rows={4}
              onChange={(event) => setIntentComposer({ ...intentComposer, value: event.target.value })}
              onKeyDown={(event) => {
                event.stopPropagation();
                if (event.key === 'Escape') {
                  event.preventDefault();
                  cancelIntentComposer();
                }
                if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                  event.preventDefault();
                  saveIntentComposer();
                }
              }}
            />
            <div className="intent-composer-actions">
              {intentComposer.noteId ? (
                <button type="button" aria-label="Delete intent note" onClick={deleteIntentComposerNote}>Delete</button>
              ) : null}
              <span className="intent-composer-spacer" />
              <button type="button" aria-label="Cancel intent note" onClick={cancelIntentComposer}>Cancel</button>
              <button type="button" aria-label="Save intent note" disabled={!intentComposer.value.trim()} onClick={saveIntentComposer}>Save</button>
            </div>
          </div>
        ) : null}
        {showIntentBatch ? (
          <div ref={intentBatchRef} className="intent-batch" role="group" aria-label="Intent note batch" style={narrowTopChrome ? { top: topChromeOffsets.intent } : undefined} onPointerDown={(event) => event.stopPropagation()}>
            <span className="intent-batch-count">
              {openIntentNoteCount > 0 ? `${openIntentNoteCount} open` : `${pendingIntentNoteCount} sent`}
              {openIntentNoteCount > 0 && pendingIntentNoteCount > 0 ? ` · ${pendingIntentNoteCount} sent` : ''}
            </span>
            {openIntentNoteCount > 0 ? (
              <button type="button" aria-label="Send intent note batch" onClick={sendOpenIntentNotes}>Send batch</button>
            ) : null}
            {pendingIntentNoteCount > 0 ? <span className="intent-batch-state">waiting for preview</span> : null}
            {pendingIntentNoteCount > 0 ? (
              <>
                <button type="button" aria-label="Reopen pending intent notes" onClick={reopenPendingIntentNotes}>Reopen</button>
                <button type="button" aria-label="Dismiss pending intent notes" onClick={dismissPendingIntentNotes}>Dismiss</button>
              </>
            ) : null}
            {intentHostPrompt ? (
              <>
                <button type="button" aria-label="Copy intent note host prompt" onClick={copyIntentHostPrompt}>Copy prompt</button>
                <details className="intent-batch-prompt">
                  <summary>Manual host prompt</summary>
                  <p>{intentHostPrompt}</p>
                </details>
              </>
            ) : null}
            {intentBatchMessage ? <p className="intent-batch-message" role="status">{intentBatchMessage}</p> : null}
          </div>
        ) : null}
        {agentStatus && !preview ? (
          <AgentStatus
            message={agentStatus}
            error={agentStatusError}
            style={{ bottom: bottomChromeOffset }}
            elementRef={agentStatusElementRef}
            onDismiss={() => setAgentStatus('')}
          />
        ) : null}
        {bridgeStatus.state !== 'off' ? (
          <div ref={bridgeStatusRef} className={`bridge-status ${bridgeStatus.state}`} role="status" aria-live="polite" style={narrowTopChrome ? { top: topChromeOffsets.bridge } : undefined}>
            <span className="bridge-status-dot" aria-hidden="true" />
            {bridgeActivity ? `Agent ${bridgeActivity}` : bridgeStatus.message}
          </div>
        ) : null}
        {showVersionControls && versionHistory && activeVersion ? (
          <div
            ref={versionControlsRef}
            className={`version-controls${viewingOlderVersion ? ' stale' : ''}`}
            role="group"
            aria-label="Version history"
            onPointerDown={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="version-nav"
              aria-label="Previous version"
              title="Previous version"
              disabled={!hasPreviousVersion}
              onClick={() => navigateVersions('previous')}
            >‹</button>
            <span className="version-readout" aria-live="polite">
              {`${activeVersion.id} · ${activeVersionIndex + 1}/${versionCount}`}
              {viewingOlderVersion ? <em className="version-flag">older version</em> : null}
              {workingCopyDirty ? <em className="version-flag">working copy · unversioned edits based on {activeVersion.id}</em> : null}
              {workingCopyApproved ? <em className="version-flag approved">✓ approved</em> : null}
            </span>
            <button
              type="button"
              className="version-nav"
              aria-label="Next version"
              title="Next version"
              disabled={!hasNextVersion}
              onClick={() => navigateVersions('next')}
            >›</button>
            <button
              type="button"
              className={`version-action${compareMode ? ' active' : ''}`}
              aria-label={compareAriaLabel}
              aria-pressed={compareMode}
              title="Compare current with previous version"
              disabled={!compareBase}
              onClick={cycleCompare}
            >{compareMode ? `Compare: ${compareSide}` : 'Compare'}</button>
            {comparingPrevious ? <span id="approve-compare-help" className="sr-only">Approve is unavailable while viewing the previous version. Exit compare or switch to the current version before approving.</span> : null}
            <button
              type="button"
              className="version-action"
              aria-label="Approve version"
              aria-describedby={comparingPrevious ? 'approve-compare-help' : undefined}
              title={comparingPrevious ? 'Exit compare or switch to the current version before approving' : 'Approve this version for implementation'}
              disabled={approveDisabled}
              onClick={approveCurrentVersion}
            >{workingCopyApproved ? 'Approved' : 'Approve'}</button>
          </div>
        ) : null}
        {showFirstVersionApproval ? (
          <div
            ref={versionControlsRef}
            className="version-controls first-version"
            role="group"
            aria-label="Version history"
            onPointerDown={(event) => event.stopPropagation()}
          >
            <span className="version-readout">unversioned working copy</span>
            <button
              type="button"
              className="version-action"
              aria-label="Approve first version"
              title="Create and approve v1"
              onClick={approveCurrentVersion}
            >Approve v1</button>
          </div>
        ) : null}
        {editingText && editorMetrics ? (
          <div
            className="text-editor-shell"
            style={{ left: editorMetrics.left, top: editorMetrics.top, width: editorMetrics.width, height: editorMetrics.height }}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <svg
              className="text-editor-ink"
              width={editorMetrics.width}
              height={editorMetrics.height}
              viewBox={`0 0 ${editorMetrics.width} ${editorMetrics.height}`}
              aria-hidden="true"
            >
              <path d={roughSquirclePath({ x: 2, y: 2, width: Math.max(1, editorMetrics.width - 4), height: Math.max(1, editorMetrics.height - 4) }, editingText.id ?? 'new-text', 10, 62, 1.2)} />
            </svg>
            <textarea
              className="text-editor"
              aria-label="Edit text"
              value={editingText.value}
              autoFocus
              style={{ fontSize: editorMetrics.fontSize, padding: `${editorMetrics.verticalPadding}px 0` }}
              onChange={(event) => setTextEditingState({ ...editingText, value: event.target.value })}
              onBlur={finishTextEditing}
              onKeyDown={(event) => {
                event.stopPropagation();
                if (event.key === 'Escape') cancelTextEditing();
                if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') finishTextEditing();
              }}
            />
          </div>
        ) : null}

        {!hasContent && !emptyStateDismissed ? (
          <section className="empty-state" aria-label="Start a wireframe" onPointerDown={(event) => event.stopPropagation()}>
            <div className="empty-brand">
              <BrandMark size={36} decorative />
              <span>wireframe</span>
            </div>
            <h1>{agentCanvasAvailable ? 'Sketch the idea. Let the agent structure it.' : 'Sketch the idea. Keep the structure editable.'}</h1>
            <ol className="empty-steps">
              <li>{agentCanvasAvailable ? 'Describe the project to your agent, or draw it here.' : 'Draw it here, start from a screen, or drop a .wf file.'}</li>
              <li>Correct the sketch — move, relabel, erase.</li>
              <li>{agentCanvasAvailable ? 'Review each agent preview, then approve the version.' : 'Export a structured .wf file when it is ready to hand off.'}</li>
            </ol>
            <div className="empty-actions">
              <button type="button" className="empty-primary" onClick={() => insertScreen('mobile')}>Start mobile screen</button>
              <button type="button" className="empty-secondary" onClick={loadSupportConsoleExample}>Load support example</button>
              <button type="button" className="empty-secondary" onClick={() => {
                setTool('shape');
                saveEmptyStateDismissedPreference();
                setEmptyStateDismissed(true);
              }}>Draw with Shape</button>
            </div>
            <p className="empty-hints">No design-tool knowledge required. Draw rough boxes with D, arrows with A, lines with L, and add text with T. Cmd/Ctrl+0 fits the board.</p>
          </section>
        ) : null}

        {selectedNode && !compareMode && editingText?.id !== selectedNode.id ? (
          <SelectionContextBar
            node={selectedNode}
            parentLabel={selectedParent?.label || selectedParent?.id || null}
            onCorrectPrimitive={correctSelectedPrimitive}
            onCommitField={commitSelectedNodeField}
            onCreateIntentNote={openSelectionIntentComposer}
            style={{ bottom: selectionContextBottom }}
          />
        ) : null}

        {preview ? (
          <aside
            className="preview-panel"
            ref={previewPanelRef}
            tabIndex={-1}
            aria-label="Agent preview"
            style={{ bottom: bottomChromeOffset }}
            onPointerDown={(event) => event.stopPropagation()}
          >
            {agentStatus ? (
              <AgentStatus
                embedded
                message={agentStatus}
                error={agentStatusError}
                onDismiss={() => setAgentStatus('')}
              />
            ) : null}
            <h2>Agent preview</h2>
            <p className="preview-base">
              Base rev {preview.baseRev}
              {viewingOlderVersion && activeVersion ? ` · branches from ${activeVersion.id}` : ''}
            </p>
            {preview.noteGroups?.length ? (
              <div className="preview-note-groups">
                {preview.noteGroups.map((group) => {
                  const sourceNote = artifact.intentNotes?.find((note) => note.id === group.noteId);
                  return (
                    <section className="preview-note-group" data-intent-note-group={group.noteId} key={group.noteId}>
                      <h3>Intent note {group.noteId}</h3>
                      {sourceNote ? <p className="preview-note-body">“{sourceNote.body}”</p> : null}
                      {group.recognizedInput.length ? (
                        <>
                          <h4>Recognized input</h4>
                          <ul>{group.recognizedInput.map((item) => <li key={item}>{item}</li>)}</ul>
                        </>
                      ) : null}
                      {group.inferredActions.length ? (
                        <>
                          <h4>Inferred action</h4>
                          <ul>{group.inferredActions.map((item) => <li key={item}>{item}</li>)}</ul>
                        </>
                      ) : null}
                      {group.affectedTargets.length ? <p className="preview-note-targets">Targets: {group.affectedTargets.join(', ')}</p> : null}
                      {group.uncertainty.length ? (
                        <>
                          <h4>Uncertainty</h4>
                          <ul>{group.uncertainty.map((item) => <li key={item}>{item}</li>)}</ul>
                        </>
                      ) : null}
                      {group.rationale ? <p className="preview-note-rationale">{group.rationale}</p> : null}
                    </section>
                  );
                })}
              </div>
            ) : null}
            <section>
              <h3>{preview.noteGroups?.length ? 'Overall recognized input' : 'Recognized input'}</h3>
              <ul>{preview.recognizedInput.map((item) => <li key={item}>{item}</li>)}</ul>
            </section>
            <section>
              <h3>Inferred action</h3>
              <ul>{preview.inferredActions.map((item) => <li key={item}>{item}</li>)}</ul>
            </section>
            <section>
              <h3>Affected targets</h3>
              <p>{replacementPreview ? `Entire current artifact (${artifact.nodes.length + artifact.edges.length} ${artifact.nodes.length + artifact.edges.length === 1 ? 'object' : 'objects'})` : preview.affectedTargets.length ? preview.affectedTargets.join(', ') : 'None'}</p>
            </section>
            <section>
              <h3>Uncertainty</h3>
              {preview.uncertainty.length ? <ul>{preview.uncertainty.map((item) => <li key={item}>{item}</li>)}</ul> : <p>None</p>}
            </section>
            {replacementPreview && preview.noteChanges ? (
              <section data-replacement-note-changes="true">
                <h3>Intent note changes</h3>
                {preview.noteChanges.added.length + preview.noteChanges.removed.length + preview.noteChanges.changed.length === 0 ? (
                  <p>No intent note changes.</p>
                ) : (
                  <>
                    <p>Added: {formatNoteChangeIds(preview.noteChanges.added)} · Removed: {formatNoteChangeIds(preview.noteChanges.removed)} · Changed: {formatNoteChangeIds(preview.noteChanges.changed)}</p>
                    {preview.noteChanges.unresolvedRemoved.length > 0 ? (
                      <p><strong>Unresolved notes cleared:</strong> {preview.noteChanges.unresolvedRemoved.join(', ')}</p>
                    ) : null}
                  </>
                )}
              </section>
            ) : null}
            {previewStaleMessage ? <p role="alert" data-preview-stale="true">{previewStaleMessage}</p> : null}
            <div className="preview-actions">
              <button type="button" disabled={!previewCanApply} onClick={applyActivePreview}>Apply preview</button>
              <button type="button" onClick={cancelActivePreview}>Cancel preview</button>
            </div>
          </aside>
        ) : null}
      </main>
    </div>
  );
}

function HotkeyRow({ action, keys }: { action: string; keys: string }) {
  const parts = keys.split(' ');
  return (
    <div className="hotkey-row">
      <span>{action}</span>
      <span className="hotkey-keys">
        {parts.map((part, index) => {
          const isJoiner = part === '+' && parts[index - 1] !== '⌘/Ctrl';
          if (part === '·' || part === 'then' || isJoiner) return <span className="hotkey-key-separator" key={`${part}-${index}`}>{part}</span>;
          if (part === 'drag') return <span className="hotkey-key-note" key={`${part}-${index}`}>{part}</span>;
          return <kbd key={`${part}-${index}`}>{part}</kbd>;
        })}
      </span>
    </div>
  );
}

function unresolvedInstructionNotes(artifact: Artifact): IntentNote[] {
  return (artifact.intentNotes ?? []).filter((note) => (
    note.status === 'open'
    || note.status === 'queued'
    || note.status === 'interpreting'
    || note.status === 'preview-ready'
    || note.status === 'stale'
  ));
}

function artifactContentEquivalent(a: Artifact, b: Artifact): boolean {
  return scenesEquivalent(a, b) && coordinationStateEquivalent(a, b);
}

function isRecoverableIntentNote(note: IntentNote): boolean {
  return note.status === 'queued' || note.status === 'interpreting' || note.status === 'preview-ready' || note.status === 'stale';
}

function recoverableIntentNotes(artifact: Artifact): IntentNote[] {
  return (artifact.intentNotes ?? []).filter(isRecoverableIntentNote);
}

function isBlankString(value: unknown): boolean {
  return typeof value === 'string' && value.trim() === '';
}

function hasBlankSourceNoteReference(patch: ScenePatch, explanation: WireframeHostPatchExplanation): boolean {
  if (patch.ops.some((op) => op && isBlankString(op.sourceNoteId))) return true;
  if (isBlankString(explanation.sourceNoteId)) return true;
  if ((explanation.sourceNoteIds ?? []).some(isBlankString)) return true;
  if ((explanation.noteIds ?? []).some(isBlankString)) return true;
  return explanationNoteEntries(explanation).some((entry) => (
    isBlankString(entry.noteId) || isBlankString(entry.sourceNoteId) || isBlankString(entry.id)
  ));
}

function validateActiveSourceNotes(artifact: Artifact, sourceNoteIds: string[]): string | null {
  for (const id of sourceNoteIds) {
    const note = artifact.intentNotes?.find((entry) => entry.id === id);
    if (!note) return `unknown intent note provenance ${id}`;
    if (note.status === 'applied' || note.status === 'dismissed' || note.resolution) return `intent note ${id} is already resolved`;
  }
  return null;
}

function validatePreviewCoordination(preview: RefinementPreview, artifact: Artifact): string | null {
  const recoveryAdvice = 'Cancel and stage the patch again; the preview was not applied.';
  for (const snapshot of preview.sourceNoteSnapshots ?? []) {
    const note = artifact.intentNotes?.find((entry) => entry.id === snapshot.id);
    if (!note) return `Preview is stale: intent note ${snapshot.id} was deleted after staging. ${recoveryAdvice}`;
    if (note.status === 'applied' || note.status === 'dismissed' || note.resolution) {
      return `Preview is stale: intent note ${snapshot.id} was resolved or dismissed after staging. ${recoveryAdvice}`;
    }
    if (note.body !== snapshot.body || JSON.stringify(note.targetIds) !== JSON.stringify(snapshot.targetIds)) {
      return `Preview is stale: intent note ${snapshot.id} changed after staging. ${recoveryAdvice}`;
    }
  }
  const replacement = preview.patch.ops.some((op) => op.op === 'replaceArtifact');
  if (replacement && preview.coordinationDigest && preview.coordinationDigest !== coordinationDigest(artifact)) {
    return `Preview is stale because intent notes changed after staging. ${recoveryAdvice}`;
  }
  return null;
}

function replacementIntentNoteChanges(before: Artifact, after: Artifact, sourceNoteIds: string[] = []): ReplacementNoteChanges {
  const sourceIds = new Set(sourceNoteIds);
  const beforeNotes = new Map((before.intentNotes ?? []).map((note) => [note.id, note]));
  const afterNotes = new Map((after.intentNotes ?? []).map((note) => {
    if (!sourceIds.has(note.id) || note.status === 'dismissed') return [note.id, note];
    return [note.id, {
      ...note,
      status: 'applied' as const,
      resolution: note.resolution ?? { summary: 'applied by preview' }
    }];
  }));
  const added = [...afterNotes.keys()].filter((id) => !beforeNotes.has(id)).sort();
  const removed = [...beforeNotes.keys()].filter((id) => !afterNotes.has(id)).sort();
  const changed = [...beforeNotes.keys()].filter((id) => {
    const afterNote = afterNotes.get(id);
    return Boolean(afterNote && intentNoteComparisonKey(beforeNotes.get(id)!) !== intentNoteComparisonKey(afterNote));
  }).sort();
  const unresolvedRemoved = removed.filter((id) => {
    const status = beforeNotes.get(id)?.status;
    return status === 'open' || status === 'queued' || status === 'interpreting' || status === 'preview-ready' || status === 'stale';
  });
  return { added, removed, changed, unresolvedRemoved };
}

function intentNoteComparisonKey(note: IntentNote): string {
  return JSON.stringify({
    body: note.body,
    targetIds: [...note.targetIds],
    createdRev: note.createdRev,
    status: note.status,
    anchor: note.anchor ? { x: note.anchor.x, y: note.anchor.y } : undefined,
    resolution: note.resolution ? {
      rev: note.resolution.rev,
      versionId: note.resolution.versionId,
      summary: note.resolution.summary,
      confidence: note.resolution.confidence
    } : undefined
  });
}

function formatNoteChangeIds(ids: string[]): string {
  return ids.length > 0 ? ids.join(', ') : 'none';
}

function collectSourceNoteIds(patch: ScenePatch, explanation: WireframeHostPatchExplanation): string[] {
  const ids: string[] = [];
  const add = (value: unknown): void => {
    if (typeof value !== 'string') return;
    const id = value.trim();
    if (id && !ids.includes(id)) ids.push(id);
  };
  for (const op of patch.ops) if (op) add(op.sourceNoteId);
  add(explanation.sourceNoteId);
  for (const id of explanation.sourceNoteIds ?? []) add(id);
  for (const id of explanation.noteIds ?? []) add(id);
  for (const entry of explanationNoteEntries(explanation)) {
    add(entry.noteId);
    add(entry.sourceNoteId);
    add(entry.id);
  }
  return ids;
}

function explanationNoteEntries(explanation: WireframeHostPatchExplanation): NonNullable<WireframeHostPatchExplanation['notes']> {
  if (Array.isArray(explanation.notes)) return explanation.notes;
  if (Array.isArray(explanation.noteGroups)) return explanation.noteGroups;
  if (Array.isArray(explanation.noteExplanations)) return explanation.noteExplanations;
  return [];
}

function buildIntentNoteGroups(
  artifact: Artifact,
  patch: ScenePatch,
  explanation: WireframeHostPatchExplanation,
  sourceNoteIds: string[]
): IntentNotePreviewGroup[] {
  if (sourceNoteIds.length === 0) return [];
  const entries = new Map<string, NonNullable<WireframeHostPatchExplanation['notes']>[number]>();
  for (const entry of explanationNoteEntries(explanation)) {
    const id = firstNonemptyString(entry.noteId, entry.sourceNoteId, entry.id);
    if (id && !entries.has(id)) entries.set(id, entry);
  }
  return sourceNoteIds.map((noteId) => {
    const entry = entries.get(noteId);
    const note = artifact.intentNotes?.find((candidate) => candidate.id === noteId);
    const ops = patch.ops.filter((op) => op.sourceNoteId === noteId);
    const derivedActions = ops.map(describePatchOp);
    const derivedTargets = uniqueStrings(ops.flatMap((op) => patchOpTargets(op, artifact)));
    return {
      noteId,
      recognizedInput: stringArrayOr(entry?.recognizedInput, note ? [`${noteId}: “${note.body}”`] : []),
      inferredActions: stringArrayOr(entry?.inferredActions, derivedActions),
      affectedTargets: stringArrayOr(entry?.affectedTargets, derivedTargets),
      uncertainty: stringArrayOr(entry?.uncertainty, []),
      ...(typeof entry?.rationale === 'string' && entry.rationale.trim() ? { rationale: entry.rationale.trim() } : {})
    };
  });
}

function firstNonemptyString(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
}

function stringArrayOr(value: unknown, fallback: string[]): string[] {
  if (!Array.isArray(value)) return fallback;
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

function uniqueStrings(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))].sort();
}

function patchOpTargets(op: PatchOp, artifact: Artifact): string[] {
  if (op.op === 'move' || op.op === 'resize' || op.op === 'set' || op.op === 'remove') return [op.id];
  if (op.op === 'connect') return [op.edge, ...(op.from ? [op.from] : []), ...(op.to ? [op.to] : [])];
  if (op.op === 'addNode') return [op.node.id];
  if (op.op === 'addEdge') return [op.edge.id, ...(op.edge.fromId ? [op.edge.fromId] : []), ...(op.edge.toId ? [op.edge.toId] : [])];
  return [...artifact.nodes.map((node) => node.id), ...artifact.edges.map((edge) => edge.id)];
}

function describePatchOp(op: PatchOp): string {
  if (op.op === 'move') return `move ${op.id} to ${op.x},${op.y}`;
  if (op.op === 'resize') return `resize ${op.id} to ${op.width}×${op.height}`;
  if (op.op === 'set') return `set ${op.id} ${op.field} to ${op.value}`;
  if (op.op === 'connect') return `connect ${op.edge}`;
  if (op.op === 'addNode') return `add node ${op.node.id}`;
  if (op.op === 'addEdge') return `add edge ${op.edge.id}`;
  if (op.op === 'remove') return `remove ${op.id}`;
  return 'replace the artifact';
}

function manualIntentNotePrompt(noteIds: string[]): string {
  return `Process the queued wireframe intent notes (${noteIds.join(', ')}). Read the current packet, interpret each note against its explicit targetIds, stage one preview patch with sourceNoteId provenance, and do not mutate the scene directly.`;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the textarea copy fallback.
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand('copy');
    textarea.remove();
    return copied;
  } catch {
    return false;
  }
}

function intentTargetForId(artifact: Artifact, id: string): IntentTarget | null {
  const node = artifact.nodes.find((entry) => entry.id === id);
  if (node) {
    return {
      label: node.label.trim() || node.role || node.id,
      point: { x: node.bounds.x + node.bounds.width, y: node.bounds.y }
    };
  }
  const edge = artifact.edges.find((entry) => entry.id === id);
  if (!edge) return null;
  const endpoints = edgeEndpoints(artifact, edge);
  return {
    label: edge.label.trim() || (edge.role !== 'unknown' ? edge.role : edge.kind),
    point: { x: (endpoints.from.x + endpoints.to.x) / 2, y: (endpoints.from.y + endpoints.to.y) / 2 }
  };
}

function intentNoteWorldPoint(artifact: Artifact, note: IntentNote): { point: Point; targetId: string | null } | null {
  for (const targetId of note.targetIds) {
    const target = intentTargetForId(artifact, targetId);
    if (target) return { point: target.point, targetId };
  }
  return note.anchor ? { point: note.anchor, targetId: null } : null;
}

function clampOverlay(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

function patchTargets(patch: ScenePatch, artifact: Artifact): string[] {
  const targets = new Set<string>();
  for (const op of patch.ops) {
    if (op.op === 'move' || op.op === 'resize' || op.op === 'set' || op.op === 'remove') targets.add(op.id);
    if (op.op === 'connect') {
      targets.add(op.edge);
      if (op.from) targets.add(op.from);
      if (op.to) targets.add(op.to);
    }
    if (op.op === 'addNode') targets.add(op.node.id);
    if (op.op === 'addEdge') {
      targets.add(op.edge.id);
      if (op.edge.fromId) targets.add(op.edge.fromId);
      if (op.edge.toId) targets.add(op.edge.toId);
    }
    if (op.op === 'replaceArtifact') {
      for (const node of artifact.nodes) targets.add(node.id);
      for (const edge of artifact.edges) targets.add(edge.id);
    }
  }
  return [...targets].sort();
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

function objectIdsForArtifact(artifact: Artifact): string[] {
  return [...artifact.nodes.map((node) => node.id), ...artifact.edges.map((edge) => edge.id)];
}

function objectWorldBounds(artifact: Artifact, id: string): { minX: number; minY: number; maxX: number; maxY: number } | null {
  const node = artifact.nodes.find((entry) => entry.id === id);
  if (node) {
    return {
      minX: node.bounds.x,
      minY: node.bounds.y,
      maxX: node.bounds.x + node.bounds.width,
      maxY: node.bounds.y + node.bounds.height
    };
  }
  const edge = artifact.edges.find((entry) => entry.id === id);
  if (!edge) return null;
  const endpoints = edgeEndpoints(artifact, edge);
  return {
    minX: Math.min(endpoints.from.x, endpoints.to.x),
    minY: Math.min(endpoints.from.y, endpoints.to.y),
    maxX: Math.max(endpoints.from.x, endpoints.to.x),
    maxY: Math.max(endpoints.from.y, endpoints.to.y)
  };
}

function accessibleObjectName(artifact: Artifact, id: string, index = -1, total = 0): string {
  const position = index >= 0 && total > 0 ? `, object ${index + 1} of ${total}` : '';
  const node = artifact.nodes.find((entry) => entry.id === id);
  if (node) {
    const kind = node.primitive === 'group' && node.role.startsWith('screen.') ? 'screen' : node.primitive;
    const role = node.role !== 'unknown' && node.role !== node.primitive ? ` ${node.role}` : '';
    const label = node.label.trim() ? ` “${node.label.trim()}”` : '';
    return `${kind}${role}${label} ${node.id}${position}`;
  }
  const edge = artifact.edges.find((entry) => entry.id === id);
  if (!edge) return `Scene object ${id}${position}`;
  const label = edge.label.trim() ? ` “${edge.label.trim()}”` : '';
  const from = edge.fromId ? ` from ${edge.fromId}` : '';
  const to = edge.toId ? ` to ${edge.toId}` : '';
  return `${edge.kind}${label} ${edge.id}${from}${to}${position}`;
}

function isKeyboardActivationTarget(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest('button, a, input, textarea, select, summary, [role="button"], [contenteditable]'));
}

function compareBaseVersion(history: VersionHistory | null): ArtifactVersion | null {
  if (!history) return null;
  const active = getActiveVersion(history);
  if (active.baseVersionId) return getVersion(history, active.baseVersionId) ?? null;
  const index = versionIndex(history, active.id);
  return history.versions[index - 1] ?? null;
}

function fitCameraToArtifact(artifact: Artifact, viewport: ViewportSize): CameraState {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const node of artifact.nodes) {
    xs.push(node.bounds.x, node.bounds.x + node.bounds.width);
    ys.push(node.bounds.y, node.bounds.y + node.bounds.height);
  }
  for (const edge of artifact.edges) {
    const endpoints = edgeEndpoints(artifact, edge);
    xs.push(endpoints.from.x, endpoints.to.x);
    ys.push(endpoints.from.y, endpoints.to.y);
  }
  if (xs.length === 0 || ys.length === 0) return DEFAULT_CAMERA;
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const width = Math.max(1e-12, maxX - minX);
  const height = Math.max(1e-12, maxY - minY);
  const zoom = clampZoom(Math.min((viewport.width - 96) / width, (viewport.height - 96) / height, 1.5));
  return {
    x: (minX + maxX) / 2,
    y: (minY + maxY) / 2,
    zoom
  };
}

function measureTextEditor(edit: TextEditing, camera: CameraState, viewport: ViewportSize): {
  left: number;
  top: number;
  width: number;
  height: number;
  fontSize: number;
  verticalPadding: number;
} {
  const topLeft = worldToScreen({ x: edit.x, y: edit.y }, camera, viewport);
  const baseFontSize = textFontSize(edit.role);
  const layout = textLayout(edit.value || 'Text', TEXT_MAX_WIDTH, baseFontSize);
  const width = Math.max(40, layout.width * camera.zoom);
  const height = Math.max(28, layout.height * camera.zoom);
  const fontSize = Math.max(8, baseFontSize * camera.zoom);
  const textHeight = layout.lines.length * fontSize * 1.25;
  const verticalPadding = Math.max(0, (height - textHeight) / 2);
  return {
    left: topLeft.x,
    top: topLeft.y,
    width,
    height,
    fontSize,
    verticalPadding
  };
}

function ToolIcon({ tool, shapeVariant = 'square' }: { tool: Tool; shapeVariant?: ShapeVariantId }) {
  if (tool === 'select') {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3 L18 12 L12 13.5 L15 20 L12 21 L9 14.5 L5 18 Z" /></svg>;
  }
  if (tool === 'shape') {
    return <ShapeVariantIcon variant={shapeVariant} />;
  }
  if (tool === 'arrow') {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19 L18 5" /><path d="M10 5 L18 5 L18 13" /></svg>;
  }
  if (tool === 'line') {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19 L20 5" /></svg>;
  }
  if (tool === 'text') {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5 L19 5" /><path d="M12 5 L12 19" /><path d="M9 19 L15 19" /></svg>;
  }
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 15 L12.5 7.5 L18 13 L10.5 20.5 L5 20.5 Z" /><path d="M11 9.5 L16 14.5" /><path d="M4 20.5 L20 20.5" /></svg>;
}

function ShapeVariantIcon({ variant }: { variant: ShapeVariantId }) {
  if (variant === 'rectangle') return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="7" width="16" height="10" rx="1" /></svg>;
  if (variant === 'terminator') return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="7" width="16" height="10" rx="5" /></svg>;
  if (variant === 'diamond') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4 L20 12 L12 20 L4 12 Z" /></svg>;
  if (variant === 'parallelogram') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6 L20 6 L16 18 L4 18 Z" /></svg>;
  if (variant === 'document') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5 L19 5 L19 16 C16 19 14 15 12 17 C10 19 8 15 5 17 Z" /></svg>;
  if (variant === 'database') return <svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="6" rx="7" ry="3" /><path d="M5 6 L5 17 C5 18.7 8.1 20 12 20 C15.9 20 19 18.7 19 17 L19 6" /><path d="M5 17 C5 15.3 8.1 14 12 14 C15.9 14 19 15.3 19 17" /></svg>;
  return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="1" /></svg>;
}

function ChevronDownIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10 L12 15 L17 10" /></svg>;
}

function SnapIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="1" /><path d="M3 3 L7 3" /><path d="M3 3 L3 7" /><path d="M21 21 L17 21" /><path d="M21 21 L21 17" /></svg>;
}

function ScreenIcon({ kind }: { kind: ScreenKind }) {
  if (kind === 'mobile') {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="3" width="8" height="18" rx="1.5" /><path d="M10.5 18.5 L13.5 18.5" /></svg>;
  }
  if (kind === 'tablet') {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="1.5" /><path d="M10.5 18.5 L13.5 18.5" /></svg>;
  }
  return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="1" /><path d="M9 20 L15 20" /><path d="M12 16 L12 20" /></svg>;
}



function preserveIdCounters(snapshot: Artifact, current: Artifact, minimumRev = current.rev + 1): Artifact {
  const restored = cloneArtifact(snapshot);
  restored.rev = Math.max(current.rev + 1, minimumRev);
  restored.metadata.nextNode = Math.max(Number(restored.metadata.nextNode ?? 1), Number(current.metadata.nextNode ?? 1));
  restored.metadata.nextEdge = Math.max(Number(restored.metadata.nextEdge ?? 1), Number(current.metadata.nextEdge ?? 1));
  if (restored.metadata.nextNote !== undefined || current.metadata.nextNote !== undefined) {
    restored.metadata.nextNote = Math.max(validIdCounter(restored.metadata.nextNote), validIdCounter(current.metadata.nextNote));
  }
  return restored;
}

function validIdCounter(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 ? value : 1;
}
