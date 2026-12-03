import { useId, useMemo, useState } from 'react';
import type React from 'react';
import { viewportWorldBounds, type CameraState, type ViewportSize, type WorldBounds } from './camera';
import { connectionSnapPoints, edgeEndpoints, type ConnectionTargetHit } from './geometry';
import { connectionPreviewForStroke } from './interaction';
import { continuousSquirclePath, roughArrowheadPath, roughEllipsePath, roughLinePath, roughSquirclePath } from './rough';
import {
  boundsDiagonal,
  boundsFromPoints,
  boundsFromXYWH,
  buildSpatialIndex,
  containsBounds as spatialContainsBounds,
  inflateBounds,
  type SpatialEntry
} from './spatial';
import { isScreenNode } from './screens';
import type { Artifact, Bounds, Point, SceneEdge, SceneNode } from './types';
import { textFontSize, truncateLines, wrapText } from './text';

type ResizeCorner = 'nw' | 'ne' | 'sw' | 'se';
type EdgeEnd = 'from' | 'to';
type RenderItem = { kind: 'node'; node: SceneNode } | { kind: 'edge'; edge: SceneEdge };

interface SceneSvgProps {
  artifact: Artifact;
  camera?: CameraState;
  viewport?: ViewportSize;
  interactionMode?: 'select' | 'shape' | 'arrow' | 'erase' | 'text' | 'line' | 'pan';
  selectedIds: string[];
  focusedObjectId?: string | null;
  affectedIds?: string[];
  replacementArtifact?: Artifact | null;
  patchPreviewArtifact?: Artifact | null;
  dimmed?: boolean;
  activeStroke?: Point[];
  arrowDraft?: { from: Point; to: Point; kind?: 'arrow' | 'line' } | null;
  marquee?: Bounds | null;
  onBackgroundPointerDown?: (event: React.PointerEvent<SVGSVGElement>) => void;
  onNodePointerDown?: (event: React.PointerEvent<SVGElement>, id: string) => void;
  onNodeDoubleClick?: (event: React.MouseEvent<SVGElement>, id: string) => void;
  onEdgePointerDown?: (event: React.PointerEvent<SVGElement>, id: string) => void;
  onResizeHandlePointerDown?: (event: React.PointerEvent<SVGElement>, id: string, corner: ResizeCorner) => void;
  onEndpointPointerDown?: (event: React.PointerEvent<SVGElement>, id: string, end: EdgeEnd) => void;
  onConnectionPointPointerDown?: (event: React.PointerEvent<SVGElement>, id: string, pointIndex: number) => void;
  onScreenClose?: (id: string) => void;
}

export function SceneSvg({
  artifact,
  camera,
  viewport,
  interactionMode = 'select',
  selectedIds,
  focusedObjectId = null,
  affectedIds = [],
  replacementArtifact = null,
  patchPreviewArtifact = null,
  dimmed = false,
  activeStroke = [],
  arrowDraft = null,
  marquee = null,
  onBackgroundPointerDown,
  onNodePointerDown,
  onNodeDoubleClick,
  onEdgePointerDown,
  onResizeHandlePointerDown,
  onEndpointPointerDown,
  onConnectionPointPointerDown,
  onScreenClose
}: SceneSvgProps) {
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const viewportSize = viewport ?? { width: 1280, height: 720 };
  const renderCamera = camera ?? { x: 0, y: 0, zoom: 1 };
  const entries = useMemo(() => sceneEntries(artifact), [artifact]);
  const index = useMemo(() => buildSpatialIndex(entries), [entries]);
  const viewportBounds = viewportWorldBounds(renderCamera, viewportSize, 32);
  const visibleEntries = camera && viewport
    ? index.query(viewportBounds).filter((entry) => passesLod(entry, renderCamera, viewportBounds))
    : entries;
  const nodes: SceneNode[] = [];
  const edges: SceneEdge[] = [];
  for (const entry of visibleEntries) {
    if (entry.value.kind === 'node') nodes.push(entry.value.node);
    else edges.push(entry.value.edge);
  }
  nodes.sort((a, b) => a.zIndex - b.zIndex);
  const offsetX = renderCamera.x;
  const offsetY = renderCamera.y;
  const renderTransform = `translate(${viewportSize.width / 2} ${viewportSize.height / 2}) scale(${renderCamera.zoom})`;
  const activeConnectionPreview = activeStroke.length > 1 ? connectionPreviewForStroke(artifact, activeStroke, 12 / renderCamera.zoom) : null;
  const arrowConnectionPreview = arrowDraft ? connectionPreviewForStroke(artifact, [arrowDraft.from, arrowDraft.to], 12 / renderCamera.zoom, 8 / renderCamera.zoom) : null;
  const connectionPreview = activeConnectionPreview ?? arrowConnectionPreview;
  const renderArrowDraft = arrowDraft
    ? {
        from: arrowConnectionPreview?.from ?? arrowDraft.from,
        to: arrowConnectionPreview?.to ?? arrowDraft.to,
        kind: arrowDraft.kind ?? 'arrow'
      }
    : null;
  const connectableNodeIds = new Set(nodes.filter(isConnectableNode).map((node) => node.id));
  const showAllConnectionAnchors = interactionMode === 'arrow' || interactionMode === 'line' || Boolean(connectionPreview) || selectedIds.some((id) => edges.some((edge) => edge.id === id));
  const contextualConnectionNodeIds = new Set(selectedIds.filter((id) => connectableNodeIds.has(id)));
  if (interactionMode === 'select' && hoveredNodeId && connectableNodeIds.has(hoveredNodeId)) contextualConnectionNodeIds.add(hoveredNodeId);
  const showConnectionAnchors = showAllConnectionAnchors || contextualConnectionNodeIds.size > 0;
  const shadowId = `artboard-shadow-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;

  function updateHoveredNode(event: React.PointerEvent<SVGSVGElement>): void {
    const target = event.target instanceof Element ? event.target : null;
    const connectionNodeId = target?.closest('[data-connection-node]')?.getAttribute('data-connection-node');
    const nodeId = connectionNodeId ?? target?.closest('[data-node-id]')?.getAttribute('data-node-id') ?? null;
    const nextHoveredId = nodeId && connectableNodeIds.has(nodeId) ? nodeId : null;
    if (nextHoveredId !== hoveredNodeId) setHoveredNodeId(nextHoveredId);
  }

  return (
    <svg
      data-wireframe-scene="true"
      data-lofi-scene="true"
      data-camera-zoom={renderCamera.zoom}
      data-visible-nodes={nodes.length}
      data-visible-edges={edges.length}
      className={`scene-svg scene-tool-${interactionMode}`}
      data-interaction-mode={interactionMode}
      width="100%"
      height="100%"
      viewBox={`0 0 ${viewportSize.width} ${viewportSize.height}`}
      onPointerDown={onBackgroundPointerDown}
      onPointerMove={updateHoveredNode}
      onPointerLeave={() => setHoveredNodeId(null)}
      role="img"
      aria-label={`${artifact.title} scene`}
    >
      <GridBackground camera={renderCamera} viewport={viewportSize} />
      <defs>
        <filter id={shadowId} x="-20%" y="-20%" width="140%" height="160%">
          <feGaussianBlur in="SourceAlpha" stdDeviation="8" />
          <feOffset dx="0" dy="10" />
          <feComponentTransfer>
            <feFuncA type="linear" slope="0.12" />
          </feComponentTransfer>
        </filter>
      </defs>
      <g transform={renderTransform}>
        <g opacity={dimmed ? 0.45 : 1}>
          {nodes.map((node) => (
            <NodeShape
              key={node.id}
              node={shiftNode(node, offsetX, offsetY)}
              affected={affectedIds.includes(node.id)}
              shadowId={shadowId}
              onPointerDown={onNodePointerDown}
              onDoubleClick={onNodeDoubleClick}
            />
          ))}
          {edges.map((edge) => (
            <EdgeShape key={edge.id} artifact={artifact} edge={edge} zoom={renderCamera.zoom} offsetX={offsetX} offsetY={offsetY} affected={affectedIds.includes(edge.id)} onPointerDown={onEdgePointerDown} />
          ))}
          {showConnectionAnchors ? (
            <ConnectionSnapGuides
              nodes={nodes}
              zoom={renderCamera.zoom}
              offsetX={offsetX}
              offsetY={offsetY}
              visibleNodeIds={showAllConnectionAnchors ? undefined : contextualConnectionNodeIds}
              interactive={interactionMode === 'select' || interactionMode === 'arrow' || interactionMode === 'line'}
              onPointPointerDown={onConnectionPointPointerDown}
            />
          ) : null}
          {onScreenClose ? nodes.filter(isScreenNode).map((node) => (
            <ScreenCloseControl key={`close-${node.id}`} node={shiftNode(node, offsetX, offsetY)} zoom={renderCamera.zoom} onClose={onScreenClose} />
          )) : null}
        </g>
        {replacementArtifact ? (
          <ReplacementArtifactGhost artifact={replacementArtifact} offsetX={offsetX} offsetY={offsetY} mode="replacement" affectedIds={affectedIds} />
        ) : null}
        {!replacementArtifact && patchPreviewArtifact ? (
          <ReplacementArtifactGhost artifact={patchPreviewArtifact} baseArtifact={artifact} offsetX={offsetX} offsetY={offsetY} mode="patch" affectedIds={affectedIds} />
        ) : null}
        {activeStroke.length > 1 ? (
          <path
            d={activeStroke.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x - offsetX} ${point.y - offsetY}`).join(' ')}
            fill="none"
            stroke="var(--wf-color-ink)"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            pointerEvents="none"
          />
        ) : null}
        <ActiveConnectionPreview
          preview={connectionPreview}
          zoom={renderCamera.zoom}
          offsetX={offsetX}
          offsetY={offsetY}
        />
        {renderArrowDraft ? (
          <g data-arrow-draft="true" pointerEvents="none">
            <path
              d={roughLinePath(
                { x: renderArrowDraft.from.x - offsetX, y: renderArrowDraft.from.y - offsetY },
                { x: renderArrowDraft.to.x - offsetX, y: renderArrowDraft.to.y - offsetY },
                'arrow-draft'
              )}
              fill="none"
              stroke="var(--wf-color-ink)"
              strokeWidth={2}
              strokeLinecap="round"
            />
            {renderArrowDraft.kind !== 'line' ? (
              <path
                d={roughArrowheadPath(
                  { x: renderArrowDraft.from.x - offsetX, y: renderArrowDraft.from.y - offsetY },
                  { x: renderArrowDraft.to.x - offsetX, y: renderArrowDraft.to.y - offsetY },
                  'arrow-draft-head'
                )}
                fill="none"
                stroke="var(--wf-color-ink)"
                strokeWidth={2}
                strokeLinecap="round"
              />
            ) : null}
          </g>
        ) : null}
        {marquee ? (
          <path
            d={continuousSquirclePath(
              { x: marquee.x - offsetX, y: marquee.y - offsetY, width: marquee.width, height: marquee.height },
              6 / renderCamera.zoom,
              62
            )}
            fill="color-mix(in srgb, var(--wf-color-accent) 8%, transparent)"
            stroke="var(--wf-color-accent)"
            strokeWidth={1 / renderCamera.zoom}
            pointerEvents="none"
          />
        ) : null}
        {focusedObjectId ? (
          <ObjectFocusHalo artifact={artifact} id={focusedObjectId} zoom={renderCamera.zoom} offsetX={offsetX} offsetY={offsetY} />
        ) : null}
        {selectedIds.map((id) => {
          const node = artifact.nodes.find((entry) => entry.id === id);
          if (!node) return null;
          return <NodeSelection key={`sel-${id}`} node={shiftNode(node, offsetX, offsetY)} zoom={renderCamera.zoom} onResizeHandlePointerDown={onResizeHandlePointerDown} />;
        })}
        {selectedIds.map((id) => {
          const edge = artifact.edges.find((entry) => entry.id === id);
          if (!edge) return null;
          return <EdgeSelection key={`sel-${id}`} artifact={artifact} edge={edge} zoom={renderCamera.zoom} offsetX={offsetX} offsetY={offsetY} onEndpointPointerDown={onEndpointPointerDown} />;
        })}
      </g>
    </svg>
  );
}

function sceneEntries(artifact: Artifact): Array<SpatialEntry<RenderItem>> {
  const entries: Array<SpatialEntry<RenderItem>> = [];
  let order = 0;
  for (const node of artifact.nodes) {
    entries.push({
      id: node.id,
      bounds: inflateBounds(boundsFromXYWH(node.bounds), Math.max(6, node.style.strokeWidth + 4)),
      value: { kind: 'node', node },
      order: order++
    });
  }
  for (const edge of artifact.edges) {
    const endpoints = edgeEndpoints(artifact, edge);
    entries.push({
      id: edge.id,
      bounds: inflateBounds(boundsFromPoints([endpoints.from, endpoints.to]), (edge.strokeWidth ?? 2) + 8),
      value: { kind: 'edge', edge },
      order: order++
    });
  }
  return entries;
}


function shiftNode(node: SceneNode, dx: number, dy: number): SceneNode {
  if (dx === 0 && dy === 0) return node;
  return {
    ...node,
    bounds: { ...node.bounds, x: node.bounds.x - dx, y: node.bounds.y - dy },
    points: node.points?.map((point) => ({ x: point.x - dx, y: point.y - dy }))
  };
}

function passesLod(entry: SpatialEntry<RenderItem>, camera: CameraState, viewportBounds: WorldBounds): boolean {
  const geometricBounds = entry.value.kind === 'node' ? boundsFromXYWH(entry.value.node.bounds) : entry.bounds;
  if (boundsDiagonal(geometricBounds) * camera.zoom < 0.5) return false;
  if (entry.value.kind !== 'node') return true;
  if (!spatialContainsBounds(entry.bounds, viewportBounds)) return true;
  const node = entry.value.node;
  const hasVisibleFill = node.style.fill !== 'none' && node.style.fill !== 'transparent';
  const hasVisibleEdgeInsideViewport = node.style.strokeWidth > 0 && !spatialContainsBounds(inflateBounds(entry.bounds, -node.style.strokeWidth), viewportBounds);
  return hasVisibleFill || hasVisibleEdgeInsideViewport;
}

const replacementGhostShape = {
  fill: 'none',
  stroke: 'var(--wf-color-ink-muted)',
  strokeWidth: 1.5,
  strokeDasharray: '2 5',
  vectorEffect: 'non-scaling-stroke',
  strokeLinecap: 'round',
  strokeLinejoin: 'round'
} as const;

function ReplacementArtifactGhost({
  artifact,
  baseArtifact,
  offsetX,
  offsetY,
  mode,
  affectedIds
}: {
  artifact: Artifact;
  baseArtifact?: Artifact;
  offsetX: number;
  offsetY: number;
  mode: 'replacement' | 'patch';
  affectedIds: string[];
}) {
  const nodes = [...artifact.nodes].sort((a, b) => a.zIndex - b.zIndex);
  const modeProps = mode === 'replacement' ? { 'data-replacement-preview': 'true' } : { 'data-patch-preview': 'true' };
  return (
    <g {...modeProps} pointerEvents="none" opacity="0.56">
      {nodes.map((node) => <ReplacementNodeGhost key={node.id} node={node} offsetX={offsetX} offsetY={offsetY} mode={mode} affected={affectedIds.includes(node.id)} />)}
      {artifact.edges.map((edge) => <ReplacementEdgeGhost key={edge.id} artifact={artifact} edge={edge} offsetX={offsetX} offsetY={offsetY} mode={mode} affected={affectedIds.includes(edge.id)} />)}
      {mode === 'patch' && baseArtifact ? (
        <RemovedObjectGhosts baseArtifact={baseArtifact} previewArtifact={artifact} offsetX={offsetX} offsetY={offsetY} />
      ) : null}
    </g>
  );
}

function ReplacementNodeGhost({
  node,
  offsetX,
  offsetY,
  mode,
  affected
}: {
  node: SceneNode;
  offsetX: number;
  offsetY: number;
  mode: 'replacement' | 'patch';
  affected: boolean;
}) {
  const shifted = shiftNode(node, offsetX, offsetY);
  const corners = cornerMetricsForNode(shifted);
  const identityProps = mode === 'replacement' ? { 'data-replacement-node': node.id } : { 'data-patch-node': node.id };
  return (
    <g
      {...identityProps}
      data-primitive={node.primitive}
      data-x={node.bounds.x}
      data-y={node.bounds.y}
      data-width={node.bounds.width}
      data-height={node.bounds.height}
      data-label={node.label}
    >
      {affected ? (
        <path
          data-preview-halo={node.id}
          d={continuousSquirclePath(
            { x: shifted.bounds.x - 5, y: shifted.bounds.y - 5, width: shifted.bounds.width + 10, height: shifted.bounds.height + 10 },
            corners.radius + 5,
            corners.smoothing
          )}
          fill="none"
          stroke="var(--wf-color-accent)"
          strokeWidth="4"
          opacity="0.45"
          pointerEvents="none"
        />
      ) : null}
      {node.primitive === 'ellipse' ? (
        <ellipse
          cx={shifted.bounds.x + shifted.bounds.width / 2}
          cy={shifted.bounds.y + shifted.bounds.height / 2}
          rx={shifted.bounds.width / 2}
          ry={shifted.bounds.height / 2}
          {...replacementGhostShape}
        />
      ) : flowShapePrimitive(node.primitive) ? (
        <path d={flowShapeOutline(node.primitive, shifted.bounds) ?? ''} {...replacementGhostShape} />
      ) : node.primitive === 'path' ? (
        <path d={pathData(shifted)} {...replacementGhostShape} />
      ) : (
        <path
          d={continuousSquirclePath(shifted.bounds, corners.radius, corners.smoothing)}
          {...replacementGhostShape}
        />
      )}
      <GhostNodeLabel node={shifted} />
    </g>
  );
}

function GhostNodeLabel({ node }: { node: SceneNode }) {
  if (!node.label) return null;
  const size = node.primitive === 'text' ? textFontSize(node.role) : 12;
  return (
    <text
      data-ghost-node-label={node.id}
      x={node.bounds.x + node.bounds.width / 2}
      y={node.bounds.y + node.bounds.height / 2}
      fontSize={size}
      fontWeight={node.role === 'doc.title' ? 650 : 400}
      textAnchor="middle"
      dominantBaseline="middle"
      fill="var(--wf-color-ink-muted)"
      pointerEvents="none"
    >
      {node.label}
    </text>
  );
}

function ReplacementEdgeGhost({
  artifact,
  edge,
  offsetX,
  offsetY,
  mode,
  affected
}: {
  artifact: Artifact;
  edge: SceneEdge;
  offsetX: number;
  offsetY: number;
  mode: 'replacement' | 'patch';
  affected: boolean;
}) {
  const worldEndpoints = edgeEndpoints(artifact, edge);
  const endpoints = {
    from: { x: worldEndpoints.from.x - offsetX, y: worldEndpoints.from.y - offsetY },
    to: { x: worldEndpoints.to.x - offsetX, y: worldEndpoints.to.y - offsetY }
  };
  const identityProps = mode === 'replacement' ? { 'data-replacement-edge': edge.id } : { 'data-patch-edge': edge.id };
  return (
    <g
      {...identityProps}
      data-kind={edge.kind}
      data-from-x={worldEndpoints.from.x}
      data-from-y={worldEndpoints.from.y}
      data-to-x={worldEndpoints.to.x}
      data-to-y={worldEndpoints.to.y}
      data-label={edge.label}
    >
      {affected ? (
        <line
          data-preview-halo={edge.id}
          x1={endpoints.from.x}
          y1={endpoints.from.y}
          x2={endpoints.to.x}
          y2={endpoints.to.y}
          stroke="var(--wf-color-accent)"
          strokeWidth={(edge.strokeWidth ?? 2) + 5}
          opacity="0.28"
          strokeLinecap="round"
          pointerEvents="none"
        />
      ) : null}
      <line x1={endpoints.from.x} y1={endpoints.from.y} x2={endpoints.to.x} y2={endpoints.to.y} {...replacementGhostShape} />
      {edge.kind === 'arrow' ? <path d={roughArrowheadPath(endpoints.from, endpoints.to, `${edge.id}:replacement`)} {...replacementGhostShape} /> : null}
      {edge.label ? (
        <text
          data-ghost-edge-label={edge.id}
          x={(endpoints.from.x + endpoints.to.x) / 2}
          y={(endpoints.from.y + endpoints.to.y) / 2 - 6}
          fontSize="12"
          textAnchor="middle"
          fill="var(--wf-color-ink-muted)"
        >
          {edge.label}
        </text>
      ) : null}
    </g>
  );
}

const removalGhostShape = {
  fill: 'none',
  stroke: 'var(--wf-color-accent)',
  strokeWidth: 2,
  strokeDasharray: '4 4',
  vectorEffect: 'non-scaling-stroke',
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  opacity: 0.86
} as const;

function RemovedObjectGhosts({
  baseArtifact,
  previewArtifact,
  offsetX,
  offsetY
}: {
  baseArtifact: Artifact;
  previewArtifact: Artifact;
  offsetX: number;
  offsetY: number;
}) {
  const remainingIds = new Set([
    ...previewArtifact.nodes.map((node) => node.id),
    ...previewArtifact.edges.map((edge) => edge.id)
  ]);
  const removedNodes = baseArtifact.nodes.filter((node) => !remainingIds.has(node.id));
  const removedEdges = baseArtifact.edges.filter((edge) => !remainingIds.has(edge.id));
  return (
    <g data-patch-removals="true">
      {removedNodes.map((node) => <RemovedNodeGhost key={`removed-node-${node.id}`} node={node} offsetX={offsetX} offsetY={offsetY} />)}
      {removedEdges.map((edge) => <RemovedEdgeGhost key={`removed-edge-${edge.id}`} artifact={baseArtifact} edge={edge} offsetX={offsetX} offsetY={offsetY} />)}
    </g>
  );
}

function RemovedNodeGhost({ node, offsetX, offsetY }: { node: SceneNode; offsetX: number; offsetY: number }) {
  const shifted = shiftNode(node, offsetX, offsetY);
  const { x, y, width, height } = shifted.bounds;
  return (
    <g data-patch-remove-node={node.id} data-x={node.bounds.x} data-y={node.bounds.y}>
      {node.primitive === 'ellipse' ? (
        <ellipse cx={x + width / 2} cy={y + height / 2} rx={width / 2} ry={height / 2} {...removalGhostShape} />
      ) : flowShapePrimitive(node.primitive) ? (
        <path d={flowShapeOutline(node.primitive, shifted.bounds) ?? ''} {...removalGhostShape} />
      ) : node.primitive === 'path' ? (
        <path d={pathData(shifted)} {...removalGhostShape} />
      ) : (
        <path d={continuousSquirclePath(shifted.bounds, cornerMetricsForNode(shifted).radius, cornerMetricsForNode(shifted).smoothing)} {...removalGhostShape} />
      )}
      <path d={`M ${x + 4} ${y + 4} L ${x + width - 4} ${y + height - 4} M ${x + width - 4} ${y + 4} L ${x + 4} ${y + height - 4}`} {...removalGhostShape} />
    </g>
  );
}

function RemovedEdgeGhost({ artifact, edge, offsetX, offsetY }: { artifact: Artifact; edge: SceneEdge; offsetX: number; offsetY: number }) {
  const worldEndpoints = edgeEndpoints(artifact, edge);
  const from = { x: worldEndpoints.from.x - offsetX, y: worldEndpoints.from.y - offsetY };
  const to = { x: worldEndpoints.to.x - offsetX, y: worldEndpoints.to.y - offsetY };
  const midX = (from.x + to.x) / 2;
  const midY = (from.y + to.y) / 2;
  return (
    <g data-patch-remove-edge={edge.id} data-from-x={worldEndpoints.from.x} data-from-y={worldEndpoints.from.y} data-to-x={worldEndpoints.to.x} data-to-y={worldEndpoints.to.y}>
      <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} {...removalGhostShape} />
      <path d={`M ${midX - 6} ${midY - 6} L ${midX + 6} ${midY + 6} M ${midX + 6} ${midY - 6} L ${midX - 6} ${midY + 6}`} {...removalGhostShape} />
    </g>
  );
}

function isConnectableNode(node: SceneNode): boolean {
  return node.source !== 'template' && node.primitive !== 'text' && node.primitive !== 'path';
}

function ConnectionSnapGuides({
  nodes,
  zoom,
  offsetX,
  offsetY,
  visibleNodeIds,
  interactive = false,
  onPointPointerDown
}: {
  nodes: SceneNode[];
  zoom: number;
  offsetX: number;
  offsetY: number;
  visibleNodeIds?: Set<string>;
  interactive?: boolean;
  onPointPointerDown?: (event: React.PointerEvent<SVGElement>, id: string, pointIndex: number) => void;
}) {
  const size = 7 / zoom;
  const strokeWidth = 1.4 / zoom;
  return (
    <g data-connection-snap-guides="true">
      {nodes.flatMap((node) => {
        if (!isConnectableNode(node) || (visibleNodeIds && !visibleNodeIds.has(node.id))) return [];
        const hitRadius = Math.min(7 / zoom, Math.max(1 / zoom, Math.min(node.bounds.width, node.bounds.height) * 0.35));
        return connectionSnapPoints(shiftNode(node, offsetX, offsetY)).map((point, index) => (
          <g key={`${node.id}:snap:${index}`}>
            {interactive ? (
              <circle
                data-connection-node={node.id}
                data-connection-index={index}
                className="connection-hit"
                cx={point.x}
                cy={point.y}
                r={hitRadius}
                fill="transparent"
                pointerEvents="all"
                onPointerDown={(event) => onPointPointerDown?.(event, node.id, index)}
              />
            ) : null}
            <rect
              data-snap-node={node.id}
              data-snap-index={index}
              x={point.x - size / 2}
              y={point.y - size / 2}
              width={size}
              height={size}
              fill="var(--wf-color-accent)"
              stroke="var(--wf-color-paper)"
              strokeWidth={strokeWidth}
              opacity="0.78"
              pointerEvents="none"
            />
          </g>
        ));
      })}
    </g>
  );
}

function ActiveConnectionPreview({
  preview,
  zoom,
  offsetX,
  offsetY
}: {
  preview: { from: Point; to: Point; fromNode?: SceneNode; toNode?: SceneNode; fromTarget?: ConnectionTargetHit; toTarget?: ConnectionTargetHit } | null;
  zoom: number;
  offsetX: number;
  offsetY: number;
}) {
  if (!preview) return null;
  const endpoints = [
    preview.fromTarget || preview.fromNode ? { end: 'from' as const, point: preview.from } : null,
    preview.toTarget || preview.toNode ? { end: 'to' as const, point: preview.to } : null
  ].filter((entry): entry is { end: 'from' | 'to'; point: Point } => Boolean(entry));
  return (
    <g data-connection-preview="true" pointerEvents="none">
      {endpoints.map(({ end, point }) => (
        <g key={end} data-connection-end={end}>
          <circle
            cx={point.x - offsetX}
            cy={point.y - offsetY}
            r={8 / zoom}
            fill="var(--wf-color-accent)"
            opacity="0.14"
          />
          <circle
            cx={point.x - offsetX}
            cy={point.y - offsetY}
            r={4.5 / zoom}
            fill="var(--wf-color-paper)"
            stroke="var(--wf-color-accent)"
            strokeWidth={1.8 / zoom}
          />
        </g>
      ))}
    </g>
  );
}

function GridBackground({ camera, viewport }: { camera: CameraState; viewport: ViewportSize }) {
  const reactId = useId();
  const gridId = `wf-grid-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const spacing = adaptiveGridSpacing(camera.zoom);
  const screenSpacing = spacing * camera.zoom;
  const phaseX = gridPhase(camera.x, spacing, camera.zoom, viewport.width);
  const phaseY = gridPhase(camera.y, spacing, camera.zoom, viewport.height);

  return (
    <>
      <rect x="0" y="0" width={viewport.width} height={viewport.height} fill="var(--wf-color-outside)" />
      <defs>
        <pattern
          id={gridId}
          width={screenSpacing}
          height={screenSpacing}
          patternUnits="userSpaceOnUse"
          patternTransform={`translate(${phaseX} ${phaseY})`}
        >
          <path
            d={`M 0 0 H ${screenSpacing} M 0 0 V ${screenSpacing}`}
            fill="none"
            stroke="var(--wf-color-workspace-grid, var(--wf-color-grid))"
            strokeWidth="1"
            opacity="0.55"
          />
        </pattern>
      </defs>
      <rect
        data-grid-background="true"
        x="0"
        y="0"
        width={viewport.width}
        height={viewport.height}
        fill={`url(#${gridId})`}
        pointerEvents="none"
      />
    </>
  );
}

function gridPhase(cameraOffset: number, spacing: number, zoom: number, viewportSize: number): number {
  const worldPhase = positiveModulo(cameraOffset, spacing);
  return positiveModulo(viewportSize / 2 - worldPhase * zoom, spacing * zoom);
}

function positiveModulo(value: number, divisor: number): number {
  const remainder = value % divisor;
  return remainder < 0 ? remainder + divisor : remainder;
}

function adaptiveGridSpacing(zoom: number): number {
  if (!Number.isFinite(zoom) || zoom <= 0) return 24;
  const power = -Math.floor(Math.log2(zoom));
  return 24 * 2 ** power;
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function cornerMetricsForNode(node: SceneNode): { radius: number; smoothing: number } {
  const role = node.role.toLowerCase();
  const minSize = Math.min(node.bounds.width, node.bounds.height);
  let radius: number;
  let smoothing: number;

  if (node.role === 'screen.mobile') {
    radius = 36;
    smoothing = 86;
  } else if (node.role === 'screen.tablet') {
    radius = 34;
    smoothing = 85;
  } else if (node.role === 'screen.desktop') {
    radius = 24;
    smoothing = 80;
  } else if (role.includes('terminal') || role.includes('start-end')) {
    radius = node.bounds.height / 2;
    smoothing = 72;
  } else if (role.includes('modal') || role.includes('sheet') || role.includes('popover')) {
    radius = 28;
    smoothing = 84;
  } else if (role.includes('card') || role.includes('panel') || node.primitive === 'image') {
    radius = 22;
    smoothing = 78;
  } else if (role.includes('list') || role.includes('row')) {
    radius = 16;
    smoothing = 72;
  } else if (role.includes('toggle')) {
    radius = node.bounds.height / 2;
    smoothing = 65;
  } else if (role.includes('button') || role.includes('input') || role.includes('dropdown')) {
    radius = 12;
    smoothing = 62;
  } else if (role.includes('badge') || role.includes('chip') || role.includes('checkbox') || role.includes('menu')) {
    radius = 8;
    smoothing = 60;
  } else if (node.primitive === 'group') {
    radius = 18;
    smoothing = 76;
  } else if (node.source === 'template') {
    radius = 8;
    smoothing = 60;
  } else if (minSize < 48) {
    radius = 8;
    smoothing = 60;
  } else if (minSize < 160) {
    radius = 14;
    smoothing = 70;
  } else {
    radius = 20;
    smoothing = 78;
  }

  radius = node.style.cornerRadius ?? radius;
  smoothing = node.style.cornerSmoothing ?? smoothing;
  return {
    radius: clampNumber(radius, 0, minSize / 2),
    smoothing: clampNumber(smoothing, 0, 100)
  };
}

function diamondPath(bounds: Bounds): string {
  const { x, y, width, height } = bounds;
  return `M ${x + width / 2} ${y} L ${x + width} ${y + height / 2} L ${x + width / 2} ${y + height} L ${x} ${y + height / 2} Z`;
}

function parallelogramPath(bounds: Bounds): string {
  const { x, y, width, height } = bounds;
  const slant = Math.min(width * 0.22, height * 0.55);
  return `M ${x + slant} ${y} L ${x + width} ${y} L ${x + width - slant} ${y + height} L ${x} ${y + height} Z`;
}

function documentPath(bounds: Bounds): string {
  const { x, y, width, height } = bounds;
  const wave = Math.min(12, height * 0.18);
  const bottom = y + height;
  const base = bottom - wave;
  return [
    `M ${x} ${y}`,
    `L ${x + width} ${y}`,
    `L ${x + width} ${base}`,
    `C ${x + width * 0.82} ${bottom + wave * 0.25} ${x + width * 0.68} ${base - wave * 0.45} ${x + width * 0.5} ${base}`,
    `C ${x + width * 0.32} ${bottom + wave * 0.25} ${x + width * 0.18} ${base - wave * 0.45} ${x} ${base}`,
    'Z'
  ].join(' ');
}

function databaseGeometry(bounds: Bounds): { body: string; cx: number; cy: number; rx: number; ry: number } {
  const { x, y, width, height } = bounds;
  const rx = width / 2;
  const ry = Math.min(height * 0.18, 18);
  const top = y + ry;
  const bottom = y + height - ry;
  const body = `M ${x} ${top} L ${x} ${bottom} A ${rx} ${ry} 0 0 0 ${x + width} ${bottom} L ${x + width} ${top} Z`;
  return { body, cx: x + rx, cy: top, rx, ry };
}

function flowShapePrimitive(primitive: SceneNode['primitive']): boolean {
  return primitive === 'diamond' || primitive === 'parallelogram' || primitive === 'document' || primitive === 'database';
}

function flowShapeOutline(primitive: SceneNode['primitive'], bounds: Bounds): string | null {
  if (primitive === 'diamond') return diamondPath(bounds);
  if (primitive === 'parallelogram') return parallelogramPath(bounds);
  if (primitive === 'document') return documentPath(bounds);
  if (primitive === 'database') {
    const geometry = databaseGeometry(bounds);
    return `${geometry.body} M ${geometry.cx - geometry.rx} ${geometry.cy} A ${geometry.rx} ${geometry.ry} 0 0 1 ${geometry.cx + geometry.rx} ${geometry.cy} A ${geometry.rx} ${geometry.ry} 0 0 1 ${geometry.cx - geometry.rx} ${geometry.cy}`;
  }
  return null;
}

function FlowShape({ node, fill, stroke, dash }: { node: SceneNode; fill: string; stroke: string; dash?: string }) {
  const common = {
    stroke,
    strokeWidth: node.style.strokeWidth,
    strokeLinejoin: 'round' as const,
    strokeDasharray: dash
  };
  if (node.primitive === 'database') {
    const geometry = databaseGeometry(node.bounds);
    return (
      <g>
        <path d={geometry.body} fill={fill} {...common} />
        <ellipse cx={geometry.cx} cy={geometry.cy} rx={geometry.rx} ry={geometry.ry} fill={fill} {...common} />
      </g>
    );
  }
  const outline = flowShapeOutline(node.primitive, node.bounds);
  if (!outline) return null;
  return <path d={outline} fill={fill} {...common} />;
}

function NodeShape({
  node,
  affected,
  shadowId,
  onPointerDown,
  onDoubleClick
}: {
  node: SceneNode;
  affected: boolean;
  shadowId: string;
  onPointerDown?: (event: React.PointerEvent<SVGElement>, id: string) => void;
  onDoubleClick?: (event: React.MouseEvent<SVGElement>, id: string) => void;
}) {
  const stroke = node.source === 'agent' ? 'var(--wf-color-accent)' : colorVar(node.style.stroke);
  const fill = colorVar(node.style.fill);
  const common = {
    onPointerDown: (event: React.PointerEvent<SVGElement>) => onPointerDown?.(event, node.id),
    onDoubleClick: (event: React.MouseEvent<SVGElement>) => onDoubleClick?.(event, node.id)
  };
  const dash = node.source === 'agent' || node.status === 'refined' ? '6 4' : undefined;
  const screen = isScreenNode(node);
  const corners = cornerMetricsForNode(node);
  return (
    <g
      data-node-id={node.id}
      data-role={node.role}
      data-primitive={node.primitive}
      data-source={node.source}
      data-status={node.status}
      data-state={node.state}
      data-corner-radius={corners.radius}
      data-corner-smoothing={corners.smoothing}
      {...common}
    >
      {screen ? (
        <path
          d={continuousSquirclePath(node.bounds, corners.radius, corners.smoothing)}
          fill="var(--wf-color-ink)"
          filter={`url(#${shadowId})`}
          pointerEvents="none"
        />
      ) : null}
      {affected ? (
        <path
          d={continuousSquirclePath(
            { x: node.bounds.x - 5, y: node.bounds.y - 5, width: node.bounds.width + 10, height: node.bounds.height + 10 },
            corners.radius + 5,
            corners.smoothing
          )}
          fill="none"
          stroke="var(--wf-color-accent)"
          strokeWidth="4"
          opacity="0.45"
          pointerEvents="none"
        />
      ) : null}
      {(node.primitive === 'box' || node.primitive === 'group') && node.role !== 'menu' && node.role !== 'toggle' ? (
        <RoughRect
          bounds={node.bounds}
          seed={node.id}
          fill={fill}
          stroke={stroke}
          strokeWidth={node.style.strokeWidth}
          dash={node.primitive === 'group' && !screen ? '4 4' : dash}
          template={node.source === 'template'}
          radius={corners.radius}
          smoothing={corners.smoothing}
        />
      ) : null}
      {node.primitive === 'ellipse' ? (
        <path
          d={roughEllipsePath(node.bounds, node.id)}
          fill={fill}
          stroke={stroke}
          strokeWidth={node.style.strokeWidth}
          strokeLinejoin="round"
          strokeDasharray={dash}
        />
      ) : null}
      {flowShapePrimitive(node.primitive) ? <FlowShape node={node} fill={fill} stroke={stroke} dash={dash} /> : null}
      {node.primitive === 'image' ? (
        <g>
          <RoughRect
            bounds={node.bounds}
            seed={`${node.id}:image`}
            fill="var(--wf-color-placeholder)"
            stroke={stroke}
            strokeWidth={node.style.strokeWidth}
            dash={dash}
            radius={corners.radius}
            smoothing={corners.smoothing}
          />
          <path d={roughLinePath({ x: node.bounds.x, y: node.bounds.y }, { x: node.bounds.x + node.bounds.width, y: node.bounds.y + node.bounds.height }, `${node.id}:x1`)} fill="none" stroke={stroke} strokeWidth={node.style.strokeWidth * 0.75} strokeLinecap="round" />
          <path d={roughLinePath({ x: node.bounds.x + node.bounds.width, y: node.bounds.y }, { x: node.bounds.x, y: node.bounds.y + node.bounds.height }, `${node.id}:x2`)} fill="none" stroke={stroke} strokeWidth={node.style.strokeWidth * 0.75} strokeLinecap="round" />
        </g>
      ) : null}
      {node.primitive === 'path' ? <path d={pathData(node)} fill="none" stroke={stroke} strokeWidth={node.style.strokeWidth} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dash} /> : null}
      {node.primitive === 'text' ? <TextShape node={node} /> : null}
      <ControlDecoration node={node} stroke={stroke} />
      {screen && node.label ? (
        <text
          x={node.bounds.x}
          y={node.bounds.y - 12}
          fontSize="14"
          fontWeight="650"
          fill="var(--wf-color-ink-muted)"
          pointerEvents="none"
        >
          {node.label}
        </text>
      ) : null}
      {node.label && node.primitive !== 'text' && node.source !== 'template' && !screen ? <WrappedNodeLabel node={node} /> : null}
    </g>
  );
}

function ControlDecoration({ node, stroke }: { node: SceneNode; stroke: string }) {
  const { x, y, width, height } = node.bounds;
  if (node.role === 'menu') {
    const rows = [0.25, 0.5, 0.75];
    return (
      <g data-control="menu">
        <rect x={x} y={y} width={width} height={height} fill="transparent" pointerEvents="all" />
        {rows.map((row, index) => {
          const yy = y + height * row;
          return <path key={index} d={roughLinePath({ x: x + width * 0.12, y: yy }, { x: x + width * 0.88, y: yy }, `${node.id}:menu:${index}`)} fill="none" stroke={stroke} strokeWidth={node.style.strokeWidth} strokeLinecap="round" />;
        })}
      </g>
    );
  }
  if (node.role === 'toggle') {
    const on = node.state === 'on';
    const knobRadius = Math.max(3, height * 0.32);
    const knobX = on ? x + width - height / 2 : x + height / 2;
    return (
      <g data-control="toggle" data-state={node.state ?? 'off'}>
        <path
          d={roughSquirclePath(node.bounds, `${node.id}:toggle`, height / 2, 65)}
          fill="var(--wf-color-paper)"
          stroke={stroke}
          strokeWidth={node.style.strokeWidth}
          strokeLinejoin="round"
        />
        <path
          d={roughEllipsePath({ x: knobX - knobRadius, y: y + height / 2 - knobRadius, width: knobRadius * 2, height: knobRadius * 2 }, `${node.id}:toggle-knob`)}
          fill="var(--wf-color-paper)"
          stroke={stroke}
          strokeWidth={node.style.strokeWidth}
          strokeLinejoin="round"
        />
      </g>
    );
  }
  if (node.role === 'checkbox' && node.state === 'checked') {
    return <path data-control="checkbox-check" d={`M ${x + width * 0.22} ${y + height * 0.54} L ${x + width * 0.43} ${y + height * 0.74} L ${x + width * 0.8} ${y + height * 0.25}`} fill="none" stroke={stroke} strokeWidth={node.style.strokeWidth} strokeLinecap="round" strokeLinejoin="round" />;
  }
  if (node.role === 'radio' && node.state === 'selected') {
    return <circle data-control="radio-dot" cx={x + width / 2} cy={y + height / 2} r={Math.max(2.5, Math.min(width, height) * 0.22)} fill={stroke} />;
  }
  if (node.role === 'dropdown') {
    const cx = x + width - Math.min(18, Math.max(10, height * 0.34));
    const cy = y + height / 2;
    const arm = Math.min(6, height * 0.16);
    return <path data-control="dropdown-caret" d={`M ${cx - arm} ${cy - arm * 0.55} L ${cx} ${cy + arm * 0.55} L ${cx + arm} ${cy - arm * 0.55}`} fill="none" stroke={stroke} strokeWidth={node.style.strokeWidth * 0.85} strokeLinecap="round" strokeLinejoin="round" />;
  }
  return null;
}

function TextBlockShape({ node }: { node: SceneNode }) {
  const { x, y, width, height } = node.bounds;
  const rows = height >= 42 ? 3 : 2;
  const gap = height / (rows + 0.35);
  return (
    <g data-text-block="true">
      <rect x={x} y={y} width={width} height={height} fill="transparent" pointerEvents="all" />
      {Array.from({ length: rows }, (_, index) => {
        const yy = y + gap * (index + 0.72);
        const end = index === rows - 1 ? x + width * 0.72 : x + width;
        return <path key={index} d={roughLinePath({ x, y: yy }, { x: end, y: yy }, `${node.id}:copy:${index}`)} fill="none" stroke="var(--wf-color-ink)" strokeWidth={node.style.strokeWidth} strokeLinecap="round" />;
      })}
    </g>
  );
}

function WrappedNodeLabel({ node }: { node: SceneNode }) {
  const fontSize = 13;
  const lineHeight = fontSize * 1.25;
  const width = Math.max(24, node.bounds.width - 20);
  const maxLines = Math.max(1, Math.floor((node.bounds.height - 10) / lineHeight));
  const lines = wrapText(node.label, width, fontSize);
  const visible = lines.slice(0, maxLines);
  if (lines.length > visible.length) visible[visible.length - 1] = `${visible[visible.length - 1].replace(/[.\s]+$/u, '')}…`;
  const centerX = node.bounds.x + node.bounds.width / 2;
  const centerY = node.bounds.y + node.bounds.height / 2;
  const firstY = centerY - ((visible.length - 1) * lineHeight) / 2;

  return (
    <text
      textAnchor="middle"
      dominantBaseline="middle"
      fontSize={fontSize}
      fill="var(--wf-color-ink)"
      pointerEvents="none"
    >
      {visible.map((line, index) => (
        <tspan key={`${node.id}:label:${index}`} x={centerX} y={firstY + index * lineHeight} dominantBaseline="middle">
          {line}
        </tspan>
      ))}
    </text>
  );
}

function ScreenCloseControl({
  node,
  zoom,
  onClose
}: {
  node: SceneNode;
  zoom: number;
  onClose?: (id: string) => void;
}) {
  const inverseZoom = 1 / Math.max(0.001, zoom);
  const hitRadius = 13 * inverseZoom;
  const backdropRadius = 8 * inverseZoom;
  const focusRadius = 10.5 * inverseZoom;
  const arm = 3.4 * inverseZoom;
  const labelWidth = (node.label ?? '').length * 14 * 0.62;
  const cx = node.bounds.x + labelWidth + 8 * inverseZoom + backdropRadius;
  const cy = node.bounds.y - 17 * inverseZoom;

  function activate(event: React.MouseEvent<SVGElement> | React.KeyboardEvent<SVGElement>): void {
    event.preventDefault();
    event.stopPropagation();
    onClose?.(node.id);
  }

  function swallowPointer(event: React.PointerEvent<SVGElement>): void {
    event.preventDefault();
    event.stopPropagation();
  }

  return (
    <g
      className="screen-close"
      data-screen-close={node.id}
      role="button"
      aria-label={node.label ? `Close ${node.label}` : 'Close screen'}
      tabIndex={0}
      onPointerDown={swallowPointer}
      onPointerUp={swallowPointer}
      onClick={activate}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') activate(event);
      }}
    >
      <circle cx={cx} cy={cy} r={hitRadius} fill="var(--wf-color-paper)" opacity="0" pointerEvents="all" />
      <circle className="screen-close-backdrop" cx={cx} cy={cy} r={backdropRadius} fill="var(--wf-color-paper)" stroke="var(--wf-color-accent)" strokeWidth={1.2} vectorEffect="non-scaling-stroke" opacity="0" pointerEvents="none" />
      <circle className="screen-close-focus" cx={cx} cy={cy} r={focusRadius} fill="none" stroke="var(--wf-color-accent)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" opacity="0" pointerEvents="none" />
      <path
        className="screen-close-mark"
        d={`M ${cx - arm} ${cy - arm} L ${cx + arm} ${cy + arm} M ${cx + arm} ${cy - arm} L ${cx - arm} ${cy + arm}`}
        fill="none"
        stroke="var(--wf-color-ink-muted)"
        strokeWidth={1.5}
        vectorEffect="non-scaling-stroke"
        strokeLinecap="round"
        pointerEvents="none"
      />
    </g>
  );
}

function RoughRect({
  bounds,
  seed,
  fill,
  stroke,
  strokeWidth,
  dash,
  template = false,
  radius,
  smoothing
}: {
  bounds: Bounds;
  seed: string;
  fill: string;
  stroke: string;
  strokeWidth: number;
  dash?: string;
  template?: boolean;
  radius: number;
  smoothing: number;
}) {
  const outline = roughSquirclePath(bounds, seed, radius, smoothing);
  return (
    <>
      <path d={outline} fill={fill} stroke="none" pointerEvents={template ? 'none' : undefined} />
      <path
        d={outline}
        fill="none"
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={dash}
        pointerEvents={template ? 'visibleStroke' : undefined}
      />
    </>
  );
}

function TextShape({ node }: { node: SceneNode }) {
  if (node.role === 'text.block') return <TextBlockShape node={node} />;
  const title = node.role === 'doc.title';
  const size = textFontSize(node.role);
  const lineHeight = size * 1.25;
  const wrapWidth = Math.max(1, node.bounds.width - size * 0.5);
  const maxLines = Math.max(1, Math.floor(node.bounds.height / lineHeight));
  const lines = truncateLines(wrapText(node.label || 'Text', wrapWidth, size), maxLines);
  const centerX = node.bounds.x + node.bounds.width / 2;
  const centerY = node.bounds.y + node.bounds.height / 2;
  const firstY = centerY - ((lines.length - 1) * lineHeight) / 2;
  return (
    <>
      <rect x={node.bounds.x} y={node.bounds.y} width={node.bounds.width} height={node.bounds.height} fill="none" pointerEvents="all" />
      <clipPath id={`wf-clip-${node.id}`}>
        <rect x={node.bounds.x} y={node.bounds.y} width={node.bounds.width} height={node.bounds.height} />
      </clipPath>
      <text
        textAnchor="middle"
        dominantBaseline="middle"
        fontSize={size}
        fontWeight={title ? 650 : 400}
        fill="var(--wf-color-ink)"
        data-text-role={node.role}
        clipPath={`url(#wf-clip-${node.id})`}
      >
        {lines.map((line, index) => (
          <tspan key={index} x={centerX} y={firstY + index * lineHeight} dominantBaseline="middle">
            {line}
          </tspan>
        ))}
      </text>
    </>
  );
}

function EdgeShape({
  artifact,
  edge,
  zoom,
  offsetX,
  offsetY,
  affected,
  onPointerDown
}: {
  artifact: Artifact;
  edge: SceneEdge;
  zoom: number;
  offsetX: number;
  offsetY: number;
  affected: boolean;
  onPointerDown?: (event: React.PointerEvent<SVGElement>, id: string) => void;
}) {
  const worldEndpoints = edgeEndpoints(artifact, edge);
  const endpoints = {
    from: { x: worldEndpoints.from.x - offsetX, y: worldEndpoints.from.y - offsetY },
    to: { x: worldEndpoints.to.x - offsetX, y: worldEndpoints.to.y - offsetY }
  };
  const strokeWidth = edge.strokeWidth ?? 2;
  const hitStrokeWidth = Math.max(strokeWidth + 8 / Math.max(0.001, zoom), 12 / Math.max(0.001, zoom));
  const dash = edge.source === 'agent' || edge.status === 'refined' ? '6 4' : undefined;
  return (
    <g
      data-edge-id={edge.id}
      data-kind={edge.kind}
      data-role={edge.role}
      data-from={edge.fromId ?? `${Math.round(edge.from.x)},${Math.round(edge.from.y)}`}
      data-to={edge.toId ?? `${Math.round(edge.to.x)},${Math.round(edge.to.y)}`}
      data-from-x={worldEndpoints.from.x}
      data-from-y={worldEndpoints.from.y}
      data-to-x={worldEndpoints.to.x}
      data-to-y={worldEndpoints.to.y}
      onPointerDown={(event) => onPointerDown?.(event, edge.id)}
    >
      {affected ? (
        <line
          x1={endpoints.from.x}
          y1={endpoints.from.y}
          x2={endpoints.to.x}
          y2={endpoints.to.y}
          stroke="var(--wf-color-accent)"
          strokeWidth={strokeWidth + 5}
          opacity="0.28"
          strokeLinecap="round"
          pointerEvents="none"
        />
      ) : null}
      <line
        data-edge-hit={edge.id}
        data-hit-width={hitStrokeWidth}
        x1={endpoints.from.x}
        y1={endpoints.from.y}
        x2={endpoints.to.x}
        y2={endpoints.to.y}
        stroke="var(--wf-color-accent)"
        strokeWidth={hitStrokeWidth}
        opacity="0"
        strokeLinecap="round"
      />
      <path
        d={roughLinePath(endpoints.from, endpoints.to, edge.id)}
        fill="none"
        stroke={edge.source === 'agent' ? 'var(--wf-color-accent)' : 'var(--wf-color-ink)'}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={dash}
      />
      {edge.kind === 'arrow' ? (
        <path
          d={roughArrowheadPath(endpoints.from, endpoints.to, edge.id)}
          fill="none"
          stroke={edge.source === 'agent' ? 'var(--wf-color-accent)' : 'var(--wf-color-ink)'}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : null}
      {edge.label ? (
        <text x={(endpoints.from.x + endpoints.to.x) / 2} y={(endpoints.from.y + endpoints.to.y) / 2 - 6} fontSize="12" textAnchor="middle" fill="var(--wf-color-ink-muted)" stroke="var(--wf-color-paper)" strokeWidth="4" paintOrder="stroke" strokeLinejoin="round">
          {edge.label}
        </text>
      ) : null}
    </g>
  );
}

function ObjectFocusHalo({
  artifact,
  id,
  zoom,
  offsetX,
  offsetY
}: {
  artifact: Artifact;
  id: string;
  zoom: number;
  offsetX: number;
  offsetY: number;
}) {
  const node = artifact.nodes.find((entry) => entry.id === id);
  const gap = 5 / zoom;
  if (node) {
    const shifted = shiftNode(node, offsetX, offsetY);
    const corners = cornerMetricsForNode(node);
    return (
      <path
        data-object-focus-halo={id}
        d={continuousSquirclePath(
          {
            x: shifted.bounds.x - gap,
            y: shifted.bounds.y - gap,
            width: shifted.bounds.width + gap * 2,
            height: shifted.bounds.height + gap * 2
          },
          corners.radius + gap,
          corners.smoothing
        )}
        fill="none"
        stroke="var(--wf-color-accent)"
        strokeWidth="3"
        vectorEffect="non-scaling-stroke"
        strokeLinecap="round"
        strokeLinejoin="round"
        pointerEvents="none"
      />
    );
  }
  const edge = artifact.edges.find((entry) => entry.id === id);
  if (!edge) return null;
  const endpoints = edgeEndpoints(artifact, edge);
  return (
    <line
      data-object-focus-halo={id}
      x1={endpoints.from.x - offsetX}
      y1={endpoints.from.y - offsetY}
      x2={endpoints.to.x - offsetX}
      y2={endpoints.to.y - offsetY}
      stroke="var(--wf-color-accent)"
      strokeWidth="5"
      vectorEffect="non-scaling-stroke"
      opacity="0.7"
      strokeLinecap="round"
      pointerEvents="none"
    />
  );
}

function NodeSelection({
  node,
  zoom,
  onResizeHandlePointerDown
}: {
  node: SceneNode;
  zoom: number;
  onResizeHandlePointerDown?: (event: React.PointerEvent<SVGElement>, id: string, corner: ResizeCorner) => void;
}) {
  const outlineGap = 3 / zoom;
  const outlineWidth = 2 / zoom;
  const handleSize = 8 / zoom;
  const handleHitSize = 20 / zoom;
  const corners: Record<ResizeCorner, Point> = {
    nw: { x: node.bounds.x, y: node.bounds.y },
    ne: { x: node.bounds.x + node.bounds.width, y: node.bounds.y },
    sw: { x: node.bounds.x, y: node.bounds.y + node.bounds.height },
    se: { x: node.bounds.x + node.bounds.width, y: node.bounds.y + node.bounds.height }
  };
  const fixedSize = isScreenNode(node) || node.source === 'template';
  const shapeCorners = cornerMetricsForNode(node);
  const hitRectForCorner = (corner: ResizeCorner): Bounds => {
    const inset = handleSize / 2;
    const point = corners[corner];
    const midX = node.bounds.x + node.bounds.width / 2;
    const midY = node.bounds.y + node.bounds.height / 2;
    const x = corner.includes('w') ? point.x - handleHitSize + inset : Math.max(point.x - inset, midX);
    const y = corner.includes('n') ? point.y - handleHitSize + inset : Math.max(point.y - inset, midY);
    const right = corner.includes('w') ? Math.min(point.x + inset, midX) : point.x + handleHitSize - inset;
    const bottom = corner.includes('n') ? Math.min(point.y + inset, midY) : point.y + handleHitSize - inset;
    return {
      x,
      y,
      width: Math.max(1 / zoom, right - x),
      height: Math.max(1 / zoom, bottom - y)
    };
  };
  return (
    <g pointerEvents="none">
      <path
        d={continuousSquirclePath(
          {
            x: node.bounds.x - outlineGap,
            y: node.bounds.y - outlineGap,
            width: node.bounds.width + outlineGap * 2,
            height: node.bounds.height + outlineGap * 2
          },
          shapeCorners.radius + outlineGap,
          shapeCorners.smoothing
        )}
        fill="none"
        stroke="var(--wf-color-accent)"
        strokeWidth={outlineWidth}
      />
      {!fixedSize ? (Object.keys(corners) as ResizeCorner[]).map((corner) => {
        const hitRect = hitRectForCorner(corner);
        return (
          <g key={corner} data-resize-handle={`${node.id}:${corner}`}>
            <rect
              data-resize-hit={corner}
              className={`resize-hit resize-hit-${corner}`}
              x={hitRect.x}
              y={hitRect.y}
              width={hitRect.width}
              height={hitRect.height}
              fill="transparent"
              pointerEvents="all"
              onPointerDown={(event) => onResizeHandlePointerDown?.(event, node.id, corner)}
            />
            <path
              d={continuousSquirclePath(
                {
                  x: corners[corner].x - handleSize / 2,
                  y: corners[corner].y - handleSize / 2,
                  width: handleSize,
                  height: handleSize
                },
                2.5 / zoom,
                60
              )}
              fill="var(--wf-color-paper)"
              stroke="var(--wf-color-accent)"
              strokeWidth={outlineWidth}
              pointerEvents="none"
            />
          </g>
        );
      }) : null}
    </g>
  );
}

function EdgeSelection({
  artifact,
  edge,
  zoom,
  offsetX,
  offsetY,
  onEndpointPointerDown
}: {
  artifact: Artifact;
  edge: SceneEdge;
  zoom: number;
  offsetX: number;
  offsetY: number;
  onEndpointPointerDown?: (event: React.PointerEvent<SVGElement>, id: string, end: EdgeEnd) => void;
}) {
  const worldEndpoints = edgeEndpoints(artifact, edge);
  const endpoints = {
    from: { x: worldEndpoints.from.x - offsetX, y: worldEndpoints.from.y - offsetY },
    to: { x: worldEndpoints.to.x - offsetX, y: worldEndpoints.to.y - offsetY }
  };
  const outlineWidth = 2 / zoom;
  const endpointHitRadius = 10 / zoom;
  return (
    <g>
      <line x1={endpoints.from.x} y1={endpoints.from.y} x2={endpoints.to.x} y2={endpoints.to.y} stroke="var(--wf-color-accent)" strokeWidth={5 / zoom} opacity="0.2" pointerEvents="none" />
      {(['from', 'to'] as EdgeEnd[]).map((end) => (
        <g key={end} data-endpoint-handle={`${edge.id}:${end}`}>
          <circle
            data-endpoint-hit={end}
            className="endpoint-hit"
            cx={endpoints[end].x}
            cy={endpoints[end].y}
            r={endpointHitRadius}
            fill="transparent"
            pointerEvents="all"
            onPointerDown={(event) => onEndpointPointerDown?.(event, edge.id, end)}
          />
          <circle
            cx={endpoints[end].x}
            cy={endpoints[end].y}
            r={6 / zoom}
            fill="var(--wf-color-paper)"
            stroke="var(--wf-color-accent)"
            strokeWidth={outlineWidth}
            pointerEvents="none"
          />
        </g>
      ))}
    </g>
  );
}

function pathData(node: SceneNode): string {
  if (!node.points || node.points.length === 0) return '';
  return node.points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ');
}

function colorVar(token: string): string {
  const name = token.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
  return `var(--wf-color-${name})`;
}
