import type { Point } from './types';

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

export interface WorldBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export const MIN_ZOOM = 0.01;
export const MAX_ZOOM = 1e12;
export const DEFAULT_CAMERA: CameraState = { x: 0, y: 0, zoom: 0.6 };

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

export function zoomFactorFromWheel(deltaY: number, deltaMode = 0): number {
  if (!Number.isFinite(deltaY) || deltaY === 0) return 1;
  const unitScale = deltaMode === 1 ? 16 : deltaMode === 2 ? 400 : 1;
  const factor = Math.exp(-deltaY * unitScale * 0.01);
  return Math.min(1.2, Math.max(1 / 1.2, factor));
}

export function screenToWorld(point: Point, camera: CameraState, viewport: ViewportSize): Point {
  return {
    x: camera.x + (point.x - viewport.width / 2) / camera.zoom,
    y: camera.y + (point.y - viewport.height / 2) / camera.zoom
  };
}

export function worldToScreen(point: Point, camera: CameraState, viewport: ViewportSize): Point {
  return {
    x: (point.x - camera.x) * camera.zoom + viewport.width / 2,
    y: (point.y - camera.y) * camera.zoom + viewport.height / 2
  };
}

export function zoomCameraAt(camera: CameraState, screenPoint: Point, factor: number, viewport: ViewportSize): CameraState {
  const anchor = screenToWorld(screenPoint, camera, viewport);
  const zoom = clampZoom(camera.zoom * factor);
  return {
    x: anchor.x - (screenPoint.x - viewport.width / 2) / zoom,
    y: anchor.y - (screenPoint.y - viewport.height / 2) / zoom,
    zoom
  };
}

export function panCameraByScreenDelta(camera: CameraState, dx: number, dy: number): CameraState {
  return {
    ...camera,
    x: camera.x + dx / camera.zoom,
    y: camera.y + dy / camera.zoom
  };
}

export function viewportWorldBounds(camera: CameraState, viewport: ViewportSize, paddingPx = 0): WorldBounds {
  const halfWidth = viewport.width / 2 / camera.zoom + paddingPx / camera.zoom;
  const halfHeight = viewport.height / 2 / camera.zoom + paddingPx / camera.zoom;
  return {
    minX: camera.x - halfWidth,
    minY: camera.y - halfHeight,
    maxX: camera.x + halfWidth,
    maxY: camera.y + halfHeight
  };
}

export function worldRebaseOffset(camera: CameraState): Point {
  const precisionLimit = 4.5e13 / camera.zoom;
  return {
    x: Math.abs(camera.x) > precisionLimit ? camera.x : 0,
    y: Math.abs(camera.y) > precisionLimit ? camera.y : 0
  };
}
