import type { WorldBounds } from './camera';

export interface SpatialEntry<T> {
  id: string;
  bounds: WorldBounds;
  value: T;
  order: number;
}

interface QuadtreeNode<T> {
  centerX: number;
  centerY: number;
  size: number;
  depth: number;
  items: Array<SpatialEntry<T>>;
  children: Array<QuadtreeNode<T>> | null;
}

const CAPACITY = 8;
const MAX_DEPTH = 32;
const INITIAL_SIZE = 1024;

export class QuadtreeSpatialIndex<T> {
  private root: QuadtreeNode<T> = makeNode(0, 0, INITIAL_SIZE, 0);

  constructor(entries: Array<SpatialEntry<T>> = []) {
    let size = INITIAL_SIZE;
    for (const entry of entries) {
      if (!finiteBounds(entry.bounds)) continue;
      while (!containsBounds(nodeBounds(makeNode(0, 0, size, 0)), entry.bounds)) size *= 2;
    }
    this.root = makeNode(0, 0, size, 0);
    for (const entry of entries) this.insert(entry);
  }

  insert(entry: SpatialEntry<T>): void {
    if (!finiteBounds(entry.bounds)) return;
    while (!containsBounds(nodeBounds(this.root), entry.bounds)) {
      this.root.size *= 2;
    }
    this.insertInto(this.root, entry);
  }

  query(range: WorldBounds): Array<SpatialEntry<T>> {
    if (!finiteBounds(range)) return [];
    const output: Array<SpatialEntry<T>> = [];
    this.queryNode(this.root, range, output);
    return output.sort((a, b) => a.order - b.order);
  }

  private insertInto(node: QuadtreeNode<T>, entry: SpatialEntry<T>): void {
    if (node.children) {
      const child = containingChild(node, entry.bounds);
      if (child) {
        this.insertInto(child, entry);
        return;
      }
      node.items.push(entry);
      return;
    }

    if (node.items.length < CAPACITY || node.depth >= MAX_DEPTH) {
      node.items.push(entry);
      return;
    }

    subdivide(node);
    const remaining: Array<SpatialEntry<T>> = [];
    for (const item of node.items) {
      const child = containingChild(node, item.bounds);
      if (child) this.insertInto(child, item);
      else remaining.push(item);
    }
    node.items = remaining;

    const child = containingChild(node, entry.bounds);
    if (child) this.insertInto(child, entry);
    else node.items.push(entry);
  }

  private queryNode(node: QuadtreeNode<T>, range: WorldBounds, output: Array<SpatialEntry<T>>): void {
    if (!boundsOverlap(nodeBounds(node), range)) return;
    for (const item of node.items) {
      if (boundsOverlap(item.bounds, range)) output.push(item);
    }
    if (!node.children) return;
    for (const child of node.children) this.queryNode(child, range, output);
  }
}

export function buildSpatialIndex<T>(entries: Array<SpatialEntry<T>>): QuadtreeSpatialIndex<T> {
  return new QuadtreeSpatialIndex(entries);
}

export function boundsOverlap(a: WorldBounds, b: WorldBounds): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}

export function containsBounds(outer: WorldBounds, inner: WorldBounds): boolean {
  return inner.minX >= outer.minX && inner.maxX <= outer.maxX && inner.minY >= outer.minY && inner.maxY <= outer.maxY;
}

export function inflateBounds(bounds: WorldBounds, amount: number): WorldBounds {
  return {
    minX: bounds.minX - amount,
    minY: bounds.minY - amount,
    maxX: bounds.maxX + amount,
    maxY: bounds.maxY + amount
  };
}

export function boundsDiagonal(bounds: WorldBounds): number {
  return Math.hypot(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY);
}

export function boundsFromXYWH(bounds: { x: number; y: number; width: number; height: number }): WorldBounds {
  return {
    minX: bounds.x,
    minY: bounds.y,
    maxX: bounds.x + bounds.width,
    maxY: bounds.y + bounds.height
  };
}

export function boundsFromPoints(points: Array<{ x: number; y: number }>): WorldBounds {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  return {
    minX: Math.min(...xs),
    minY: Math.min(...ys),
    maxX: Math.max(...xs),
    maxY: Math.max(...ys)
  };
}

function makeNode<T>(centerX: number, centerY: number, size: number, depth: number): QuadtreeNode<T> {
  return { centerX, centerY, size, depth, items: [], children: null };
}

function nodeBounds<T>(node: QuadtreeNode<T>): WorldBounds {
  const half = node.size / 2;
  return {
    minX: node.centerX - half,
    minY: node.centerY - half,
    maxX: node.centerX + half,
    maxY: node.centerY + half
  };
}

function subdivide<T>(node: QuadtreeNode<T>): void {
  const childSize = node.size / 2;
  const offset = node.size / 4;
  const depth = node.depth + 1;
  node.children = [
    makeNode(node.centerX - offset, node.centerY - offset, childSize, depth),
    makeNode(node.centerX + offset, node.centerY - offset, childSize, depth),
    makeNode(node.centerX - offset, node.centerY + offset, childSize, depth),
    makeNode(node.centerX + offset, node.centerY + offset, childSize, depth)
  ];
}

function containingChild<T>(node: QuadtreeNode<T>, bounds: WorldBounds): QuadtreeNode<T> | null {
  if (!node.children) return null;
  for (const child of node.children) {
    if (containsBounds(nodeBounds(child), bounds)) return child;
  }
  return null;
}

function finiteBounds(bounds: WorldBounds): boolean {
  return Number.isFinite(bounds.minX) && Number.isFinite(bounds.minY) && Number.isFinite(bounds.maxX) && Number.isFinite(bounds.maxY);
}
