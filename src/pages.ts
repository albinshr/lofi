import { allocateEdgeId, allocateNodeId, cloneArtifact, createArtifact } from './scene';
import type { Artifact, Bounds, Point } from './types';

export interface WireframePage {
  id: string;
  artifact: Artifact;
}

export interface PagesState {
  pages: WireframePage[];
  activePageId: string;
  nextPage: number;
}

export function createPage(pageNumber: number): WireframePage {
  const artifact = createArtifact('design', `Page ${pageNumber}`, false);
  artifact.id = `a${pageNumber}`;
  artifact.title = `Page ${pageNumber}`;
  return { id: `p${pageNumber}`, artifact };
}

export function createPagesState(): PagesState {
  const first = createPage(1);
  return { pages: [first], activePageId: first.id, nextPage: 2 };
}

export function activePage(state: PagesState): WireframePage {
  return state.pages.find((page) => page.id === state.activePageId) ?? state.pages[0];
}


export function flattenPagesState(state: PagesState): PagesState {
  if (state.pages.length <= 1) {
    const only = state.pages[0] ?? createPage(1);
    return { pages: [only], activePageId: only.id, nextPage: 2 };
  }
  return {
    pages: [{ id: 'p1', artifact: mergePageArtifacts(state.pages.map((page) => page.artifact)) }],
    activePageId: 'p1',
    nextPage: 2
  };
}

function mergePageArtifacts(artifacts: Artifact[]): Artifact {
  const output = cloneArtifact(artifacts[0]);
  output.nodes = [];
  output.edges = [];
  output.metadata.nextNode = 1;
  output.metadata.nextEdge = 1;
  output.rev = Math.max(...artifacts.map((artifact) => artifact.rev));

  let cursorX: number | null = null;
  let alignmentY = 0;
  for (const artifact of artifacts) {
    const bounds = artifactContentBounds(artifact);
    if (!bounds) continue;
    let dx = 0;
    let dy = 0;
    if (cursorX === null) {
      alignmentY = bounds.y;
      cursorX = bounds.x + bounds.width;
    } else {
      dx = cursorX + 240 - bounds.x;
      dy = alignmentY - bounds.y;
      cursorX += bounds.width + 240;
    }

    const idMap = new Map<string, string>();
    const copiedNodeIds: string[] = [];
    for (const sourceNode of artifact.nodes) {
      const copied = structuredClone(sourceNode);
      copied.id = allocateNodeId(output);
      idMap.set(sourceNode.id, copied.id);
      copiedNodeIds.push(copied.id);
      copied.bounds = offsetBounds(copied.bounds, dx, dy);
      copied.points = copied.points?.map((point) => offsetPoint(point, dx, dy));
      copied.rawStroke = copied.rawStroke?.map((point) => ({ ...offsetPoint(point, dx, dy), t: point.t }));
      output.nodes.push(copied);
    }
    for (const copiedId of copiedNodeIds) {
      const copied = output.nodes.find((node) => node.id === copiedId);
      if (copied?.parentId) copied.parentId = idMap.get(copied.parentId) ?? null;
    }
    for (const sourceEdge of artifact.edges) {
      const copied = structuredClone(sourceEdge);
      copied.id = allocateEdgeId(output);
      copied.fromId = copied.fromId ? idMap.get(copied.fromId) ?? null : null;
      copied.toId = copied.toId ? idMap.get(copied.toId) ?? null : null;
      copied.from = offsetPoint(copied.from, dx, dy);
      copied.to = offsetPoint(copied.to, dx, dy);
      output.edges.push(copied);
    }
  }
  return output;
}

function artifactContentBounds(artifact: Artifact): Bounds | null {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const node of artifact.nodes) {
    xs.push(node.bounds.x, node.bounds.x + node.bounds.width);
    ys.push(node.bounds.y, node.bounds.y + node.bounds.height);
  }
  for (const edge of artifact.edges) {
    xs.push(edge.from.x, edge.to.x);
    ys.push(edge.from.y, edge.to.y);
  }
  if (!xs.length || !ys.length) return null;
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return { x: minX, y: minY, width: Math.max(...xs) - minX, height: Math.max(...ys) - minY };
}

function offsetBounds(bounds: Bounds, dx: number, dy: number): Bounds {
  return { ...bounds, x: bounds.x + dx, y: bounds.y + dy };
}

function offsetPoint(point: Point, dx: number, dy: number): Point {
  return { x: point.x + dx, y: point.y + dy };
}

export function replaceActiveArtifact(state: PagesState, artifact: Artifact): PagesState {
  return {
    ...state,
    pages: state.pages.map((page) => page.id === state.activePageId ? { ...page, artifact } : page)
  };
}
