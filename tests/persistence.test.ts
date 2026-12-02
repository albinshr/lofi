import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPagesState } from '../src/pages';
import {
  loadAutosnapPreference,
  loadLocalPages,
  loadLocalVersionHistory,
  saveAutosnapPreference,
  saveLocalPages,
  serializePagesState
} from '../src/persistence';
import { createArtifact, makeNode } from '../src/scene';
import { serializeArtifact } from '../src/serialization';
import { createVersionHistory, serializeVersionHistory } from '../src/versions';

function installStorage() {
  const data = new Map<string, string>();
  const storage = {
    get length() { return data.size; },
    clear: () => data.clear(),
    getItem: (key: string) => data.get(key) ?? null,
    key: (index: number) => [...data.keys()][index] ?? null,
    removeItem: (key: string) => { data.delete(key); },
    setItem: (key: string, value: string) => { data.set(key, String(value)); }
  };
  vi.stubGlobal('localStorage', storage);
  return data;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('local persistence rebrand migration', () => {
  it('writes pages and autosnap preferences to lofi keys', () => {
    const data = installStorage();
    saveLocalPages(createPagesState());
    saveAutosnapPreference(false);

    expect(data.has('lofi.pages.v1')).toBe(true);
    expect(data.get('lofi.autosnap')).toBe('off');
    expect(data.has('wireframe.pages.v1')).toBe(false);
    expect(data.has('wireframe.autosnap')).toBe(false);
  });

  it('reads and non-destructively migrates legacy pages', () => {
    const data = installStorage();
    const legacy = serializePagesState(createPagesState());
    data.set('wireframe.pages.v1', legacy);

    const loaded = loadLocalPages();
    expect(loaded?.pages[0].artifact.title).toBe('Page 1');
    expect(data.get('lofi.pages.v1')).toBe(legacy);
    expect(data.get('wireframe.pages.v1')).toBe(legacy);
  });

  it('prefers current pages over stale legacy pages', () => {
    const data = installStorage();
    const currentState = createPagesState();
    currentState.pages[0].artifact.title = 'Current board';
    const legacyState = createPagesState();
    legacyState.pages[0].artifact.title = 'Legacy board';
    data.set('lofi.pages.v1', serializePagesState(currentState));
    data.set('wireframe.pages.v1', serializePagesState(legacyState));

    expect(loadLocalPages()?.pages[0].artifact.title).toBe('Current board');
    expect(data.get('lofi.pages.v1')).toBe(serializePagesState(currentState));
  });

  it('migrates the legacy single-artifact fallback with raw strokes', () => {
    const data = installStorage();
    const artifact = createArtifact('design', 'Legacy artifact', false);
    artifact.nodes = [makeNode('n1', 'box', { x: 1, y: 2, width: 30, height: 40 }, { rawStroke: [{ x: 1, y: 2, t: 1 }] })];
    data.set('wireframe.artifact.v1', serializeArtifact(artifact));
    data.set('wireframe.raw-strokes.v1', JSON.stringify({ n1: [{ x: 1, y: 2, t: 1 }] }));

    const loaded = loadLocalPages();
    expect(loaded?.pages[0].artifact.title).toBe('Legacy artifact');
    expect(loaded?.pages[0].artifact.nodes[0].rawStroke).toHaveLength(1);
    expect(data.has('lofi.artifact.v1')).toBe(true);
    expect(data.has('lofi.raw-strokes.v1')).toBe(true);
    expect(data.has('wireframe.artifact.v1')).toBe(true);
  });

  it('reads legacy version history payloads and migrates the storage key', () => {
    const data = installStorage();
    const artifact = createArtifact('design', 'Versioned artifact', false);
    const history = createVersionHistory(artifact, 'generated', 'Legacy history');
    const legacyJson = serializeVersionHistory(history).replace('lofi-version-history/v1', 'wireframe-version-history/v1');
    data.set('wireframe.version-history.v1', legacyJson);

    const loaded = loadLocalVersionHistory(artifact.id);
    expect(loaded?.activeVersionId).toBe('v1');
    expect(loaded?.versions[0].note).toBe('Legacy history');
    expect(data.get('lofi.version-history.v1')).toBe(legacyJson);
    expect(data.get('wireframe.version-history.v1')).toBe(legacyJson);
  });

  it('reads legacy autosnap and writes updates only to the lofi key', () => {
    const data = installStorage();
    data.set('wireframe.autosnap', 'off');

    expect(loadAutosnapPreference()).toBe(false);
    expect(data.get('lofi.autosnap')).toBe('off');

    saveAutosnapPreference(true);
    expect(data.get('lofi.autosnap')).toBe('on');
    expect(data.get('wireframe.autosnap')).toBe('off');
  });
});
