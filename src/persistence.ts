import { parseArtifact, serializeArtifact, toCompactArtifact } from './serialization';
import { serializeWf } from './wf';
import { flattenPagesState, type PagesState, type LofiPage } from './pages';
import { parseVersionHistory, serializeVersionHistory, type VersionHistory } from './versions';
import type { Artifact } from './types';

const STORAGE_KEY = 'lofi.artifact.v1';
const RAW_STROKE_KEY = 'lofi.raw-strokes.v1';
const PAGES_KEY = 'lofi.pages.v1';
const VERSIONS_KEY = 'lofi.version-history.v1';
const AUTOSNAP_KEY = 'lofi.autosnap';
const LEGACY_STORAGE_KEY = 'wireframe.artifact.v1';
const LEGACY_RAW_STROKE_KEY = 'wireframe.raw-strokes.v1';
const LEGACY_PAGES_KEY = 'wireframe.pages.v1';
const LEGACY_VERSIONS_KEY = 'wireframe.version-history.v1';
const LEGACY_AUTOSNAP_KEY = 'wireframe.autosnap';

function readStoredValue(key: string, legacyKey: string): string | null {
  const current = localStorage.getItem(key);
  if (current !== null) return current;
  const legacy = localStorage.getItem(legacyKey);
  if (legacy !== null) localStorage.setItem(key, legacy);
  return legacy;
}

export function loadAutosnapPreference(): boolean {
  return readStoredValue(AUTOSNAP_KEY, LEGACY_AUTOSNAP_KEY) !== 'off';
}

export function saveAutosnapPreference(enabled: boolean): void {
  localStorage.setItem(AUTOSNAP_KEY, enabled ? 'on' : 'off');
}

export function saveLocalPages(state: PagesState): void {
  localStorage.setItem(PAGES_KEY, serializePagesState(state));
}

export function serializePagesState(state: PagesState): string {
  return JSON.stringify({
    activePageId: state.activePageId,
    nextPage: state.nextPage,
    pages: state.pages.map((page) => ({ id: page.id, artifact: toCompactArtifact(page.artifact) }))
  });
}

export function parsePagesState(json: string): PagesState | null {
  try {
    const input = JSON.parse(json) as { activePageId?: unknown; nextPage?: unknown; pages?: unknown };
    if (!Array.isArray(input.pages) || input.pages.length === 0) return null;
    const pages: LofiPage[] = [];
    for (const entry of input.pages) {
      if (!entry || typeof entry !== 'object') return null;
      const candidate = entry as { id?: unknown; artifact?: unknown };
      if (typeof candidate.id !== 'string' || !candidate.artifact) return null;
      pages.push({ id: candidate.id, artifact: parseArtifact(JSON.stringify(candidate.artifact)) });
    }
    const activePageId = typeof input.activePageId === 'string' && pages.some((page) => page.id === input.activePageId)
      ? input.activePageId
      : pages[0].id;
    const highestPageNumber = pages.reduce((highest, page) => {
      const match = /^p(\d+)$/.exec(page.id);
      return match ? Math.max(highest, Number(match[1])) : highest;
    }, 0);
    const storedNextPage = Number(input.nextPage);
    return flattenPagesState({
      pages,
      activePageId,
      nextPage: Math.max(Number.isFinite(storedNextPage) ? storedNextPage : 1, highestPageNumber + 1)
    });
  } catch {
    return null;
  }
}

export function loadLocalPages(): PagesState | null {
  const storedPages = readStoredValue(PAGES_KEY, LEGACY_PAGES_KEY);
  if (storedPages) {
    const parsed = parsePagesState(storedPages);
    if (parsed) return parsed;
  }
  const legacyArtifact = loadLocalArtifact();
  if (!legacyArtifact) return null;
  if (legacyArtifact.title === 'Untitled artifact') legacyArtifact.title = 'Page 1';
  return {
    pages: [{ id: 'p1', artifact: legacyArtifact }],
    activePageId: 'p1',
    nextPage: 2
  };
}

export function saveLocalVersionHistory(history: VersionHistory): void {
  localStorage.setItem(VERSIONS_KEY, serializeVersionHistory(history));
}

export function loadLocalVersionHistory(artifactId: string): VersionHistory | null {
  const stored = readStoredValue(VERSIONS_KEY, LEGACY_VERSIONS_KEY);
  if (!stored) return null;
  const parsed = parseVersionHistory(stored);
  return parsed?.artifactId === artifactId ? parsed : null;
}

export function saveLocalArtifact(artifact: Artifact): void {
  localStorage.setItem(STORAGE_KEY, serializeArtifact(artifact));
  const rawStrokes = Object.fromEntries(artifact.nodes.filter((node) => node.rawStroke).map((node) => [node.id, node.rawStroke]));
  localStorage.setItem(RAW_STROKE_KEY, JSON.stringify(rawStrokes));
}

export function loadLocalArtifact(): Artifact | null {
  const value = readStoredValue(STORAGE_KEY, LEGACY_STORAGE_KEY);
  if (!value) return null;
  try {
    const artifact = parseArtifact(value);
    const rawStrokes = JSON.parse(readStoredValue(RAW_STROKE_KEY, LEGACY_RAW_STROKE_KEY) ?? '{}') as Record<string, Artifact['nodes'][number]['rawStroke']>;
    for (const node of artifact.nodes) {
      if (rawStrokes[node.id]) node.rawStroke = rawStrokes[node.id];
    }
    return artifact;
  } catch {
    return null;
  }
}

export function downloadText(filename: string, text: string, type = 'application/json'): void {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function exportSceneJson(artifact: Artifact): void {
  downloadText(`${artifact.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'wireframe'}.json`, serializeArtifact(artifact));
}

export function exportSceneWf(artifact: Artifact): void {
  downloadText(`${artifact.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'wireframe'}.wf`, serializeWf(artifact), 'text/plain');
}

export function exportRenderedSvg(): void {
  const svg = document.querySelector<SVGSVGElement>('[data-lofi-scene="true"], [data-wireframe-scene="true"]');
  if (!svg) return;
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  style.textContent = `:root{--wf-color-paper:#fff;--wf-color-outside:#e5e5e5;--wf-color-grid:#e5e5e5;--wf-color-ink:#171717;--wf-color-ink-muted:#737373;--wf-color-placeholder:#d4d4d4;--wf-color-accent:#2563eb;}text{font-family:"Noteworthy","Marker Felt","Segoe Print","Comic Sans MS",cursive}`;
  clone.insertBefore(style, clone.firstChild);
  downloadText('lofi.svg', clone.outerHTML, 'image/svg+xml');
}

export async function importSceneJson(file: File): Promise<Artifact> {
  return parseArtifact(await file.text());
}
