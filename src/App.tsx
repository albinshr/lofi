import { useEffect, useRef, useState } from 'react';
import {
  DEFAULT_CAMERA,
  clampZoom,
  panCameraByScreenDelta,
  screenToWorld,
  worldToScreen,
  worldRebaseOffset,
  zoomCameraAt,
  type CameraState,
  type ViewportSize
} from './camera';
import { SceneSvg } from './SceneSvg';
import { boundsIntersect, distance, edgeEndpoints, hitTest, simplifyPoints } from './geometry';
import {
  containsBounds,
  adaptiveSmoothStrokePoint,
  isTextInput,
  moveEdgeEndpoint,
  moveSelection,
  findEdgeConnections,
  normalizeBounds,
  nudgeObjects,
  pointInBox,
  resizeNode,
  type DragState,
  type EdgeEnd,
  type ResizeCorner,
  type Tool
} from './interaction';
import { activePage, createPagesState, replaceActiveArtifact, type PagesState } from './pages';
import { loadLocalPages, loadLocalVersionHistory, saveLocalPages, saveLocalVersionHistory } from './persistence';
import { recognizeStrokeAtZoom, type RecognitionResult } from './recognition';
import { cloneArtifact, allocateEdgeId, allocateNodeId, makeEdge, makeNode, removeIds, translateArtifact } from './scene';
import { addScreen, containingScreenId, duplicateScreen, expandScreenSelection, isScreenNode, type ScreenKind } from './screens';
import { textHeight } from './text';
import { applyPatch, type RefinementPreview, type ScenePatch } from './agent';
import { buildFeedbackRefinement } from './feedback';
import { buildGeneratedReplacementPreview, generateProjectArtifact } from './project';
import { createAgentPacket, toCompactArtifact, type ProjectionMode } from './serialization';
import type { WireframeHostApi, WireframeHostPatchExplanation, WireframeHostResult, WireframeHostSummary } from './host';
import {
  appendVersion,
  approveVersion,
  artifactForVersion,
  checkpointWorkingCopy,
  createImplementationHandoff,
  createVersionHistory,
  getActiveVersion,
  getVersion,
  nextRevisionNumber,
  selectVersion,
  stepVersion,
  versionIndex,
  type ArtifactVersion,
  type VersionHistory
} from './versions';
import type { Artifact, Bounds, Point, SceneNode, StrokePoint } from './types';

const tools: Array<{ id: Tool; label: string; shortcut: string }> = [
  { id: 'select', label: 'Select', shortcut: 'V' },
  { id: 'draw', label: 'Draw', shortcut: 'D' },
  { id: 'erase', label: 'Erase', shortcut: 'E' },
  { id: 'text', label: 'Text', shortcut: 'T' }
];

interface TextEditing {
  id: string | null;
  x: number;
  y: number;
  width: number;
  value: string;
  role: string;
}

export default function App() {
  const [pagesState, setPagesState] = useState<PagesState>(() => loadLocalPages() ?? createPagesState());
  const artifact = activePage(pagesState).artifact;
  const [tool, setTool] = useState<Tool>('draw');
  const [autosnap, setAutosnap] = useState(() => localStorage.getItem('wireframe.autosnap') !== 'off');
  const [selection, setSelection] = useState<string[]>([]);
  const [camera, setCamera] = useState<CameraState>(DEFAULT_CAMERA);
  const [viewportSize, setViewportSize] = useState<ViewportSize>({ width: 1280, height: 720 });
  const [activeStroke, setActiveStroke] = useState<StrokePoint[]>([]);
  const [marquee, setMarquee] = useState<{ start: Point; current: Point } | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);
  const [editingText, setEditingText] = useState<TextEditing | null>(null);
  const [versionHistory, setVersionHistoryState] = useState<VersionHistory | null>(() => loadLocalVersionHistory(activePage(pagesState).artifact.id));
  const [feedback, setFeedbackState] = useState('');
  const [preview, setPreviewState] = useState<RefinementPreview | null>(null);
  const [compareMode, setCompareModeState] = useState(false);
  const [compareSide, setCompareSideState] = useState<'current' | 'previous'>('current');
  const [agentStatus, setAgentStatusState] = useState('');

  const viewportRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const strokeRef = useRef<StrokePoint[]>([]);
  const rawStrokeRef = useRef<StrokePoint[]>([]);
  const undoStack = useRef<Artifact[]>([]);
  const redoStack = useRef<Artifact[]>([]);
  const artifactRef = useRef(artifact);
  const cameraRef = useRef(camera);
  const viewportSizeRef = useRef(viewportSize);
  const activePageIdRef = useRef(pagesState.activePageId);
  const cameraByPage = useRef(new Map<string, CameraState>());
  const strokeZoomRef = useRef(1);
  const editingTextRef = useRef<TextEditing | null>(null);
  const versionHistoryRef = useRef<VersionHistory | null>(versionHistory);
  const feedbackRef = useRef(feedback);
  const previewRef = useRef<RefinementPreview | null>(preview);
  const compareModeRef = useRef(compareMode);
  const compareSideRef = useRef<'current' | 'previous'>(compareSide);
  const agentStatusRef = useRef(agentStatus);
  const hostActionsRef = useRef<WireframeHostApi | null>(null);

  function setFeedback(next: string): void {
    feedbackRef.current = next;
    setFeedbackState(next);
  }

  function setPreview(next: RefinementPreview | null): void {
    previewRef.current = next;
    setPreviewState(next);
  }

  function setCompareMode(next: boolean): void {
    compareModeRef.current = next;
    setCompareModeState(next);
  }

  function setCompareSide(next: 'current' | 'previous'): void {
    compareSideRef.current = next;
    setCompareSideState(next);
  }

  function setAgentStatus(next: string): void {
    agentStatusRef.current = next;
    setAgentStatusState(next);
  }

  function updateVersionHistory(next: VersionHistory | null): void {
    versionHistoryRef.current = next;
    setVersionHistoryState(next);
  }

  function agentResult(ok: boolean, message: string): WireframeHostResult {
    setAgentStatus(message);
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
    cameraRef.current = camera;
  }, [camera]);

  useEffect(() => {
    activePageIdRef.current = pagesState.activePageId;
  }, [pagesState.activePageId]);

  useEffect(() => {
    saveLocalPages(pagesState);
  }, [pagesState]);

  useEffect(() => {
    if (versionHistory) saveLocalVersionHistory(versionHistory);
  }, [versionHistory]);

  useEffect(() => {
    if (!versionHistoryRef.current && (artifactRef.current.nodes.length > 0 || artifactRef.current.edges.length > 0)) {
      updateVersionHistory(createVersionHistory(artifactRef.current, 'checkpoint', 'Existing working artifact'));
    }
  }, []);

  useEffect(() => {
    if (tool !== 'draw') cancelActiveStroke();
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
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = viewport.getBoundingClientRect();
      const size = { width: rect.width, height: rect.height };
      const pointer = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      if (event.metaKey || event.ctrlKey) {
        const factor = Math.exp(-event.deltaY * 0.0015);
        const targetZoom = clampZoom(cameraRef.current.zoom * factor);
        const prepared = prepareCameraForZoom(targetZoom);
        applyCamera(zoomCameraAt(prepared, pointer, factor, size), activePageIdRef.current, targetZoom);
        return;
      }
      applyCamera(panCameraByScreenDelta(cameraRef.current, event.deltaX, event.deltaY));
    };
    viewport.addEventListener('wheel', onWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === ' ') {
        setSpaceDown(true);
        if (!isTextInput(event.target)) event.preventDefault();
        return;
      }
      if (isTextInput(event.target)) return;
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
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
        event.preventDefault();
        applyActivePreview();
        return;
      }
      if (!mod && !event.altKey && !event.isComposing) {
        const entry = tools.find(({ shortcut }) => shortcut.toLowerCase() === key);
        if (entry) setTool(entry.id);
        else if (key === 's') setTool('draw'); // Existing sketch alias.
        else if (key === 'a' && !event.repeat) toggleAutosnap();
      }
      if (key === 'delete' || key === 'backspace') deleteSelection();
      if (key === 'escape') handleEscape();
      if (event.key.startsWith('Arrow')) nudgeSelection(event.key, event.shiftKey ? 8 : 1, event);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === ' ') setSpaceDown(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  });


  function zoomBy(factor: number): void {
    const size = viewportSizeRef.current;
    const center = { x: size.width / 2, y: size.height / 2 };
    const targetZoom = clampZoom(cameraRef.current.zoom * factor);
    const prepared = prepareCameraForZoom(targetZoom);
    applyCamera(zoomCameraAt(prepared, center, factor, size), activePageIdRef.current, targetZoom);
  }

  function fitContent(): void {
    applyCamera(fitCameraToArtifact(artifactRef.current, viewportSizeRef.current));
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
      setPagesState((current) => replaceActiveArtifact(current, shifted));
      next = { ...next, x: next.x - offset.x, y: next.y - offset.y };
    }
    cameraRef.current = next;
    cameraByPage.current.set(pageId, next);
    setCamera(next);
  }

  function setActiveArtifact(next: Artifact): void {
    artifactRef.current = next;
    setPagesState((current) => replaceActiveArtifact(current, next));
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
    return compareMode;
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
    if (dragRef.current?.type === 'draw') dragRef.current = null;
    strokeRef.current = [];
    rawStrokeRef.current = [];
    setActiveStroke([]);
  }

  function onBackgroundPointerDown(event: React.PointerEvent<SVGSVGElement>): void {
    if (event.button !== 0 || editingLocked()) return;
    const point = toWorld(event);
    if (spaceDown) {
      dragRef.current = { type: 'pan', startClient: { x: event.clientX, y: event.clientY }, startCamera: cameraRef.current };
    } else if (tool === 'draw') {
      dragRef.current = { type: 'draw' };
      startStroke(point, event.pointerType);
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
      const next = moveSelection(drag.original, selection, dx, dy);
      dragRef.current = { ...drag, moved: true };
      setActiveArtifact(next);
      return;
    }
    if (drag.type === 'resize') {
      const dx = point.x - drag.start.x;
      const dy = point.y - drag.start.y;
      const next = resizeNode(drag.original, drag.id, drag.corner, dx, dy, !event.altKey, 8 / cameraRef.current.zoom);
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
    const targetNode = event.target instanceof Element ? event.target.closest('[data-node-id]') : null;
    const targetIsText = targetNode?.getAttribute('data-primitive') === 'text';
    if (tool === 'text' && !dragRef.current && !targetIsText && !editingLocked()) {
      startTextEditing(point);
      return;
    }
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    if (drag.type === 'draw') {
      completeStroke(point, event.pointerType);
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

  function finishStroke(stroke: StrokePoint[], rawStroke: StrokePoint[] = stroke): void {
    if (stroke.length < 2 || editingLocked()) return;
    const strokeZoom = strokeZoomRef.current;
    const [result] = recognizeStrokeAtZoom(stroke, strokeZoom, { snap: autosnap });
    if (!result) return;
    const currentArtifact = artifactRef.current;
    const next = cloneArtifact(currentArtifact);
    const strokeWidth = 2;
    if (result.kind === 'line' || result.kind === 'arrow') {
      const id = allocateEdgeId(next);
      const from = result.from ?? stroke[0];
      const to = result.to ?? stroke[stroke.length - 1];
      const { fromNode, toNode } = findEdgeConnections(next, from, to, 12 / strokeZoom);
      next.edges.push(makeEdge(id, result.kind, from, to, {
        fromId: fromNode?.id ?? null,
        toId: toNode?.id ?? null,
        confidence: result.confidence,
        role: result.kind === 'arrow' ? 'unknown' : 'divider',
        strokeWidth
      }));
      commitScene(next);
      setSelection([id]);
      return;
    }

    const id = allocateNodeId(next);
    const primitive = result.kind === 'path' ? 'path' : result.kind;
    const bounds = snapToSimilarSize(result, currentArtifact.nodes, 12 / strokeZoom);
    const points = result.points.length ? simplifyPoints(result.points, 2 / strokeZoom) : undefined;
    next.nodes.push(makeNode(id, primitive, bounds, {
      role: primitive === 'image' ? 'image' : primitive === 'path' ? 'annotation' : 'unknown',
      confidence: result.confidence,
      points,
      rawStroke,
      snapped: primitive !== 'path',
      sizeQuantum: primitive !== 'path' ? 24 / strokeZoom : undefined,
      zIndex: 10 + next.nodes.length,
      style: { strokeWidth }
    }));
    const created = next.nodes.find((node) => node.id === id);
    if (created) created.parentId = containingScreenId(next, created.bounds);
    commitScene(next);
    setSelection([id]);
  }

  function snapToSimilarSize(result: RecognitionResult, nodes: SceneNode[], tolerance: number): Bounds {
    if (result.kind !== 'box' && result.kind !== 'ellipse' && result.kind !== 'image') return result.bounds;
    const similar = nodes.find((node) => {
      if (node.primitive !== result.kind) return false;
      return Math.abs(node.bounds.width - result.bounds.width) <= tolerance && Math.abs(node.bounds.height - result.bounds.height) <= tolerance;
    });
    return similar ? { ...result.bounds, width: similar.bounds.width, height: similar.bounds.height } : result.bounds;
  }

  function setTextEditingState(next: TextEditing | null): void {
    editingTextRef.current = next;
    setEditingText(next);
  }

  function startTextEditing(point: Point, node?: SceneNode): void {
    setTextEditingState({
      id: node?.id ?? null,
      x: node?.bounds.x ?? point.x,
      y: node?.bounds.y ?? point.y,
      width: node?.bounds.width ?? 240,
      value: node?.label ?? '',
      role: node?.role ?? 'doc.paragraph'
    });
  }

  function cancelTextEditing(): void {
    setTextEditingState(null);
  }

  function finishTextEditing(): void {
    const edit = editingTextRef.current;
    if (!edit || editingLocked()) return;
    setTextEditingState(null);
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
    const height = textHeight(label, edit.width);
    if (edit.id) {
      const node = next.nodes.find((entry) => entry.id === edit.id);
      if (!node) return;
      node.label = label;
      node.bounds.height = height;
      node.parentId = containingScreenId(next, node.bounds);
    } else {
      const id = allocateNodeId(next);
      next.nodes.push(makeNode(id, 'text', { x: edit.x, y: edit.y, width: edit.width, height }, {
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
    if (!node || node.primitive !== 'text') return;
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
    const nextSelection = event.shiftKey ? (selection.includes(id) ? selection.filter((entry) => entry !== id) : [...selection, id]) : [id];
    setSelection(nextSelection);
    dragRef.current = { type: 'move', start: toWorld(event), original: cloneArtifact(artifactRef.current), moved: false };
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
    setSelection(event.shiftKey ? (selection.includes(id) ? selection.filter((entry) => entry !== id) : [...selection, id]) : [id]);
    dragRef.current = { type: 'move', start: toWorld(event), original: cloneArtifact(artifactRef.current), moved: false };
  }

  function onResizeHandlePointerDown(event: React.PointerEvent<SVGElement>, id: string, corner: ResizeCorner): void {
    if (spaceDown || tool !== 'select' || editingLocked()) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { type: 'resize', start: toWorld(event), original: cloneArtifact(artifactRef.current), id, corner, moved: false };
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
    if (activeStroke.length > 0 || strokeRef.current.length > 0) {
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
    localStorage.setItem('wireframe.autosnap', next ? 'on' : 'off');
  }

  function insertScreen(kind: ScreenKind): void {
    if (editingLocked()) return;
    const camera = cameraRef.current;
    const result = addScreen(artifactRef.current, kind, { x: camera.x, y: camera.y });
    commitScene(result.artifact);
    setSelection([result.id]);
    applyCamera(fitCameraToArtifact(result.artifact, viewportSizeRef.current));
  }

  function generateInitialArtifact(prompt: string): WireframeHostResult {
    const trimmed = prompt.trim();
    if (!trimmed) return agentResult(false, 'A project prompt is required before generation.');
    if (artifactRef.current.nodes.length > 0 || artifactRef.current.edges.length > 0) {
      const generated = generateProjectArtifact(trimmed);
      const replacementPreview = buildGeneratedReplacementPreview(artifactRef.current, generated);
      setCompareMode(false);
      setCompareSide('current');
      setPreview(replacementPreview);
      return agentResult(true, 'Replacement preview ready. Apply it only if the current artifact should be replaced.');
    }

    const generated = generateProjectArtifact(trimmed);
    let history = versionHistoryRef.current;
    let versionId = 'v1';
    if (history) {
      const checkpointed = checkpointWorkingCopy(history, artifactRef.current).history;
      generated.rev = nextRevisionNumber(checkpointed, artifactRef.current.rev);
      const appended = appendVersion(checkpointed, generated, {
        origin: 'generated',
        baseVersionId: checkpointed.activeVersionId,
        note: 'Agent-generated artifact'
      });
      history = appended.history;
      versionId = appended.version.id;
    } else {
      generated.rev = 0;
      history = createVersionHistory(generated, 'generated', 'Agent-generated first artifact');
    }
    undoStack.current = [];
    redoStack.current = [];
    endReviewState();
    updateVersionHistory(history);
    setActiveArtifact(cloneArtifact(generated));
    applyCamera(fitCameraToArtifact(generated, viewportSizeRef.current));
    return agentResult(true, `Generated ${generated.kind === 'ai-rd-system' ? 'AI R&D system diagram' : 'UI wireframe'} as ${versionId}.`);
  }

  function currentAgentPacket(
    intent: 'interpret' | 'refine' | 'implement' | 'review' = 'interpret',
    projectionMode: ProjectionMode = 'summary'
  ): Record<string, unknown> {
    const packet = createAgentPacket(artifactRef.current, intent, projectionMode);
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
    const nextPreview = buildFeedbackRefinement(artifactRef.current, feedbackText);
    setCompareMode(false);
    setCompareSide('current');
    setPreview(nextPreview);
    return agentResult(true, nextPreview.patch.ops.length === 0 ? 'Preview ready with no safe changes.' : 'Preview ready. Apply it only if the interpretation is correct.');
  }

  function stagePatch(patch: ScenePatch, explanation: WireframeHostPatchExplanation = {}): WireframeHostResult {
    if (!patch || !Array.isArray(patch.ops)) return agentResult(false, 'A staged patch must include an ops array.');
    if (patch.baseRev !== artifactRef.current.rev) {
      return agentResult(false, `Patch is stale: baseRev ${patch.baseRev}, scene rev ${artifactRef.current.rev}. Read the current scene again.`);
    }
    const stagedPatch = structuredClone(patch);
    const nextPreview: RefinementPreview = {
      id: `host-preview-${artifactRef.current.rev}`,
      baseRev: artifactRef.current.rev,
      recognizedInput: explanation.recognizedInput ?? [`${artifactRef.current.nodes.length} nodes`, `${artifactRef.current.edges.length} edges`],
      inferredActions: explanation.inferredActions ?? ['apply the staged scene patch'],
      affectedTargets: explanation.affectedTargets ?? patchTargets(stagedPatch, artifactRef.current),
      uncertainty: explanation.uncertainty ?? [],
      changeList: explanation.changeList ?? [],
      patch: stagedPatch,
      confidence: explanation.confidence ?? 0.8,
      note: explanation.note
    };
    setCompareMode(false);
    setCompareSide('current');
    setPreview(nextPreview);
    return agentResult(true, 'Patch preview ready. Apply it only if the interpretation is correct.');
  }

  function applyActivePreview(): WireframeHostResult {
    const currentPreview = previewRef.current;
    if (!currentPreview) return agentResult(false, 'No preview is active.');
    if (currentPreview.patch.ops.length === 0) return agentResult(false, 'The active preview has no changes to apply.');
    const base = artifactRef.current;
    if (currentPreview.baseRev !== base.rev) {
      return agentResult(false, `Preview is stale: baseRev ${currentPreview.baseRev}, scene rev ${base.rev}. Request refinement again.`);
    }
    try {
      const refined = applyPatch(base, currentPreview.patch);
      let history = versionHistoryRef.current ?? createVersionHistory(base, 'checkpoint', 'Initial working artifact');
      history = checkpointWorkingCopy(history, base).history;
      refined.rev = nextRevisionNumber(history, base.rev);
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

  function implementationHandoff(): WireframeHostResult & { markdown?: string } {
    const history = versionHistoryRef.current;
    if (!history) return agentResult(false, 'No version history is available.');
    try {
      const handoff = createImplementationHandoff(history);
      const brief = handoff.agentBriefMarkdown;
      return {
        ...agentResult(true, `Implementation brief ready for approved ${handoff.approvedVersion.id} (~${estimateTokens(brief)} tokens).`),
        markdown: brief
      };
    } catch (error) {
      return agentResult(false, error instanceof Error ? error.message : 'Implementation handoff requires approval.');
    }
  }

  function hostSummary(): WireframeHostSummary {
    const currentArtifact = artifactRef.current;
    const history = versionHistoryRef.current;
    const activeIndex = history ? versionIndex(history) : -1;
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
        patchOps: previewRef.current.patch.ops.length
      } : null,
      compare: { mode: compareModeRef.current, side: compareSideRef.current },
      status: agentStatusRef.current
    };
  }

  function requireHostActions(): WireframeHostApi {
    if (!hostActionsRef.current) throw new Error('Wireframe host bridge is not ready.');
    return hostActionsRef.current;
  }

  function hostAction<T extends WireframeHostResult>(action: () => T): Promise<T> {
    return new Promise((resolve, reject) => {
      let result: T;
      try {
        result = action();
      } catch (error) {
        reject(error);
        return;
      }
      setTimeout(() => resolve(result), 0);
    });
  }

  useEffect(() => {
    hostActionsRef.current = {
      format: 'wireframe-host-api/v1',
      summary: hostSummary,
      scene: () => toCompactArtifact(artifactRef.current),
      packet: (intent, projection) => currentAgentPacket(intent, projection),
      generate: (prompt) => hostAction(() => generateInitialArtifact(prompt)),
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
      packet: (intent, projection) => requireHostActions().packet(intent, projection),
      generate: (prompt) => requireHostActions().generate(prompt),
      refine: (feedbackText) => requireHostActions().refine(feedbackText),
      stagePatch: (patch, explanation) => requireHostActions().stagePatch(patch, explanation),
      applyPreview: () => requireHostActions().applyPreview(),
      cancelPreview: () => requireHostActions().cancelPreview(),
      previousVersion: () => requireHostActions().previousVersion(),
      nextVersion: () => requireHostActions().nextVersion(),
      compare: () => requireHostActions().compare(),
      revert: () => requireHostActions().revert(),
      approve: () => requireHostActions().approve(),
      implementationHandoff: () => requireHostActions().implementationHandoff()
    };
    window.wireframeHost = api;
    return () => {
      if (window.wireframeHost === api) delete window.wireframeHost;
    };
  }, []);

  const activeVersion = versionHistory ? getActiveVersion(versionHistory) : null;
  const activeVersionIndex = versionHistory ? versionIndex(versionHistory) : -1;
  const compareBase = compareBaseVersion(versionHistory);
  const renderedArtifact = compareMode && compareSide === 'previous' && compareBase ? compareBase.artifact : artifact;
  const viewingOlderVersion = Boolean(versionHistory && activeVersionIndex >= 0 && activeVersionIndex < versionHistory.versions.length - 1);
  const hasContent = artifact.nodes.length > 0 || artifact.edges.length > 0;

  return (
    <div className="app-shell">
      <header className="toolbar">
        <div className="tool-group" aria-label="Tools">
          {tools.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className={`tool-button ${tool === entry.id ? 'active' : ''}`}
              aria-pressed={tool === entry.id}
              aria-keyshortcuts={entry.shortcut}
              onClick={() => setTool(entry.id)}
              aria-label={`${entry.label} (${entry.shortcut})`}
              title={`${entry.label} (${entry.shortcut})`}
            >
              <ToolIcon tool={entry.id} />
              <kbd className="shortcut-badge" aria-hidden="true">{entry.shortcut}</kbd>
            </button>
          ))}
        </div>
        <button
          type="button"
          className={`icon-button ${autosnap ? 'active' : ''}`}
          aria-label="Toggle autosnap"
          aria-pressed={autosnap}
          aria-keyshortcuts="A"
          title={`Autosnap ${autosnap ? 'on' : 'off'} (A)`}
          onClick={toggleAutosnap}
        >
          <SnapIcon />
          <kbd className="shortcut-badge" aria-hidden="true">A</kbd>
        </button>
        <span className="toolbar-divider" />
        <button type="button" className="icon-button" aria-label="Add mobile screen" title="Add mobile screen" onClick={() => insertScreen('mobile')}>
          <ScreenIcon kind="mobile" />
        </button>
        <button type="button" className="icon-button" aria-label="Add desktop screen" title="Add desktop screen" onClick={() => insertScreen('desktop')}>
          <ScreenIcon kind="desktop" />
        </button>
        <span className="toolbar-divider" />
        <button type="button" className="icon-button" aria-label="Zoom out" title="Zoom out (Cmd/Ctrl+-)" onClick={() => zoomBy(1 / 1.2)}>−</button>
        <span className="zoom-readout" aria-label="Current zoom">{Math.round(camera.zoom * 100)}%</span>
        <button type="button" className="icon-button" aria-label="Zoom in" title="Zoom in (Cmd/Ctrl+=)" onClick={() => zoomBy(1.2)}>+</button>
        <button type="button" className="icon-button fit-button" aria-label="Fit content" title="Fit content (Cmd/Ctrl+0)" onClick={fitContent}>Fit</button>
      </header>

      <main
        className="canvas-viewport"
        ref={viewportRef}
        onPointerDown={(event) => {
          if (spaceDown && !dragRef.current) {
            dragRef.current = { type: 'pan', startClient: { x: event.clientX, y: event.clientY }, startCamera: cameraRef.current };
          }
        }}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
      >
        <SceneSvg
          artifact={renderedArtifact}
          camera={camera}
          viewport={viewportSize}
          selectedIds={compareMode ? [] : selection}
          affectedIds={preview?.affectedTargets ?? []}
          dimmed={compareMode && compareSide === 'previous'}
          activeStroke={activeStroke}
          marquee={marquee ? normalizeBounds(marquee.start, marquee.current) : null}
          onBackgroundPointerDown={onBackgroundPointerDown}
          onNodePointerDown={onNodePointerDown}
          onNodeDoubleClick={onNodeDoubleClick}
          onEdgePointerDown={onEdgePointerDown}
          onResizeHandlePointerDown={onResizeHandlePointerDown}
          onEndpointPointerDown={onEndpointPointerDown}
          onScreenClose={editingLocked() ? undefined : closeScreen}
        />
        {editingText ? (
          <textarea
            className="text-editor"
            aria-label="Edit text"
            value={editingText.value}
            autoFocus
            style={textEditorStyle(editingText, camera, viewportSize)}
            onPointerDown={(event) => event.stopPropagation()}
            onChange={(event) => setTextEditingState({ ...editingText, value: event.target.value })}
            onBlur={finishTextEditing}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === 'Escape') cancelTextEditing();
              if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') finishTextEditing();
            }}
          />
        ) : null}

        {!hasContent ? (
          <section className="empty-state" aria-label="Start a wireframe" onPointerDown={(event) => event.stopPropagation()}>
            <h1>Ask your agent for a wireframe</h1>
            <p>Describe the project in the host agent conversation. The agent stages previews here; this canvas stays for drawing, review, and correction.</p>
            <p className="empty-hints">Draw with D, edit with T. Cmd/Ctrl+0 fits the board.</p>
          </section>
        ) : null}

        {preview ? (
          <aside className="preview-panel" aria-label="Agent preview" onPointerDown={(event) => event.stopPropagation()}>
            <h2>Agent preview</h2>
            <p className="preview-base">
              Base rev {preview.baseRev}
              {viewingOlderVersion && activeVersion ? ` · branches from ${activeVersion.id}` : ''}
            </p>
            <section>
              <h3>Recognized input</h3>
              <ul>{preview.recognizedInput.map((item) => <li key={item}>{item}</li>)}</ul>
            </section>
            <section>
              <h3>Inferred action</h3>
              <ul>{preview.inferredActions.map((item) => <li key={item}>{item}</li>)}</ul>
            </section>
            <section>
              <h3>Affected targets</h3>
              <p>{preview.affectedTargets.length ? preview.affectedTargets.join(', ') : 'None'}</p>
            </section>
            <section>
              <h3>Uncertainty</h3>
              {preview.uncertainty.length ? <ul>{preview.uncertainty.map((item) => <li key={item}>{item}</li>)}</ul> : <p>None</p>}
            </section>
            <div className="preview-actions">
              <button type="button" disabled={preview.patch.ops.length === 0} onClick={applyActivePreview}>Apply preview</button>
              <button type="button" onClick={() => setPreview(null)}>Cancel preview</button>
            </div>
          </aside>
        ) : null}
      </main>
    </div>
  );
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

function textEditorStyle(edit: TextEditing, camera: CameraState, viewport: ViewportSize): React.CSSProperties {
  const topLeft = worldToScreen({ x: edit.x, y: edit.y }, camera, viewport);
  const height = textHeight(edit.value || 'Text', edit.width);
  return {
    left: topLeft.x,
    top: topLeft.y,
    width: Math.max(80, edit.width * camera.zoom),
    height: Math.max(34, height * camera.zoom),
    fontSize: Math.max(8, 16 * camera.zoom)
  };
}

function ToolIcon({ tool }: { tool: Tool }) {
  if (tool === 'select') {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3 L18 12 L12 13.5 L15 20 L12 21 L9 14.5 L5 18 Z" /></svg>;
  }
  if (tool === 'draw') {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20 L6.5 14.5 L16.5 4.5 L19.5 7.5 L9.5 17.5 Z" /><path d="M14.5 6.5 L17.5 9.5" /></svg>;
  }
  if (tool === 'text') {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5 L19 5" /><path d="M12 5 L12 19" /><path d="M9 19 L15 19" /></svg>;
  }
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 15 L12.5 7.5 L18 13 L10.5 20.5 L5 20.5 Z" /><path d="M11 9.5 L16 14.5" /><path d="M4 20.5 L20 20.5" /></svg>;
}

function SnapIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="1" /><path d="M3 3 L7 3" /><path d="M3 3 L3 7" /><path d="M21 21 L17 21" /><path d="M21 21 L21 17" /></svg>;
}

function ScreenIcon({ kind }: { kind: ScreenKind }) {
  if (kind === 'mobile') {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="3" width="8" height="18" rx="1.5" /><path d="M10.5 18.5 L13.5 18.5" /></svg>;
  }
  return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="1" /><path d="M9 20 L15 20" /><path d="M12 16 L12 20" /></svg>;
}



function preserveIdCounters(snapshot: Artifact, current: Artifact, minimumRev = current.rev + 1): Artifact {
  const restored = cloneArtifact(snapshot);
  restored.rev = Math.max(current.rev + 1, minimumRev);
  restored.metadata.nextNode = Math.max(Number(restored.metadata.nextNode ?? 1), Number(current.metadata.nextNode ?? 1));
  restored.metadata.nextEdge = Math.max(Number(restored.metadata.nextEdge ?? 1), Number(current.metadata.nextEdge ?? 1));
  return restored;
}
