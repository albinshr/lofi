import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPagesState } from '../src/pages';
import {
  flushPendingWrites,
  hasPendingWrites,
  loadAutosnapPreference,
  loadLocalPages,
  loadLocalVersionHistory,
  saveAutosnapPreference,
  saveLocalPages,
  saveLocalVersionHistory,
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
  flushPendingWrites();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('local persistence rebrand migration', () => {
  it('writes pages and autosnap preferences to wireframe keys', () => {
    const data = installStorage();
    saveLocalPages(createPagesState());
    flushPendingWrites();
    saveAutosnapPreference(false);

    expect(data.has('wireframe.pages.v1')).toBe(true);
    expect(data.get('wireframe.autosnap')).toBe('off');
    expect(data.has('lofi.pages.v1')).toBe(false);
    expect(data.has('lofi.autosnap')).toBe(false);
  });

  it('reads and non-destructively migrates legacy lofi pages', () => {
    const data = installStorage();
    const legacy = serializePagesState(createPagesState());
    data.set('lofi.pages.v1', legacy);

    const loaded = loadLocalPages();
    expect(loaded?.pages[0].artifact.title).toBe('Page 1');
    expect(data.get('wireframe.pages.v1')).toBe(legacy);
    expect(data.get('lofi.pages.v1')).toBe(legacy);
  });

  it('prefers current wireframe pages over stale legacy lofi pages', () => {
    const data = installStorage();
    const currentState = createPagesState();
    currentState.pages[0].artifact.title = 'Current board';
    const legacyState = createPagesState();
    legacyState.pages[0].artifact.title = 'Legacy board';
    data.set('wireframe.pages.v1', serializePagesState(currentState));
    data.set('lofi.pages.v1', serializePagesState(legacyState));

    expect(loadLocalPages()?.pages[0].artifact.title).toBe('Current board');
    expect(data.get('wireframe.pages.v1')).toBe(serializePagesState(currentState));
    expect(data.get('lofi.pages.v1')).toBe(serializePagesState(legacyState));
  });

  it('migrates the legacy lofi single-artifact fallback with raw strokes', () => {
    const data = installStorage();
    const artifact = createArtifact('design', 'Legacy artifact', false);
    artifact.nodes = [makeNode('n1', 'box', { x: 1, y: 2, width: 30, height: 40 }, { rawStroke: [{ x: 1, y: 2, t: 1 }] })];
    data.set('lofi.artifact.v1', serializeArtifact(artifact));
    data.set('lofi.raw-strokes.v1', JSON.stringify({ n1: [{ x: 1, y: 2, t: 1 }] }));

    const loaded = loadLocalPages();
    expect(loaded?.pages[0].artifact.title).toBe('Legacy artifact');
    expect(loaded?.pages[0].artifact.nodes[0].rawStroke).toHaveLength(1);
    expect(data.has('wireframe.artifact.v1')).toBe(true);
    expect(data.has('wireframe.raw-strokes.v1')).toBe(true);
    expect(data.has('lofi.artifact.v1')).toBe(true);
  });



  it('preserves raw strokes through current page persistence', () => {
    installStorage();
    const state = createPagesState();
    state.pages[0].artifact.nodes = [makeNode('n1', 'box', { x: 1, y: 2, width: 30, height: 40 }, { rawStroke: [{ x: 1, y: 2, t: 1 }, { x: 29, y: 39, t: 2 }] })];

    saveLocalPages(state);
    flushPendingWrites();
    const serialized = serializePagesState(state);
    expect(serialized).toContain('rawStrokes');
    const parsed = JSON.parse(serialized);
    expect(parsed.pages[0].artifact.nodes[0].rawStroke).toBeUndefined();

    const loaded = loadLocalPages();
    expect(loaded?.pages[0].artifact.nodes[0].rawStroke).toHaveLength(2);
    expect(loaded?.pages[0].artifact.nodes[0].rawStroke?.[1]).toEqual({ x: 29, y: 39, t: 2 });
  });

  it('reads legacy lofi version history payloads and migrates the storage key', () => {
    const data = installStorage();
    const artifact = createArtifact('design', 'Versioned artifact', false);
    const history = createVersionHistory(artifact, 'generated', 'Legacy history');
    const legacyJson = serializeVersionHistory(history).replace('wireframe-version-history/v1', 'lofi-version-history/v1');
    data.set('lofi.version-history.v1', legacyJson);

    const loaded = loadLocalVersionHistory(artifact.id);
    expect(loaded?.activeVersionId).toBe('v1');
    expect(loaded?.versions[0].note).toBe('Legacy history');
    expect(data.get('wireframe.version-history.v1')).toBe(legacyJson);
    expect(data.get('lofi.version-history.v1')).toBe(legacyJson);
  });

  it('reads legacy lofi autosnap and writes updates only to the wireframe key', () => {
    const data = installStorage();
    data.set('lofi.autosnap', 'off');

    expect(loadAutosnapPreference()).toBe(false);
    expect(data.get('wireframe.autosnap')).toBe('off');
    expect(data.get('lofi.autosnap')).toBe('off');

    saveAutosnapPreference(true);
    expect(data.get('wireframe.autosnap')).toBe('on');
    expect(data.get('lofi.autosnap')).toBe('off');
  });
});

describe('write-behind persistence', () => {
  function titledState(title: string) {
    const state = createPagesState();
    state.pages[0].artifact.title = title;
    return state;
  }

  it('defers writes until flush and tracks dirty state', () => {
    const data = installStorage();
    saveLocalPages(titledState('Deferred'));
    expect(hasPendingWrites()).toBe(true);
    expect(data.has('wireframe.pages.v1')).toBe(false);

    flushPendingWrites();
    expect(hasPendingWrites()).toBe(false);
    expect(loadLocalPages()?.pages[0].artifact.title).toBe('Deferred');
  });

  it('coalesces rapid writes into a single latest-state write', () => {
    const data = installStorage();
    let writes = 0;
    const storage = {
      get length() { return data.size; },
      clear: () => data.clear(),
      getItem: (key: string) => data.get(key) ?? null,
      key: (index: number) => [...data.keys()][index] ?? null,
      removeItem: (key: string) => { data.delete(key); },
      setItem: (key: string, value: string) => { writes += 1; data.set(key, String(value)); }
    };
    vi.stubGlobal('localStorage', storage);

    saveLocalPages(titledState('First'));
    saveLocalPages(titledState('Second'));
    saveLocalPages(titledState('Third'));
    flushPendingWrites();

    expect(writes).toBe(1);
    expect(loadLocalPages()?.pages[0].artifact.title).toBe('Third');
  });

  it('flushes automatically on the scheduled macrotask when no animation frame exists', () => {
    vi.useFakeTimers();
    installStorage();
    saveLocalPages(titledState('Timer flushed'));
    expect(hasPendingWrites()).toBe(true);

    vi.runAllTimers();
    expect(hasPendingWrites()).toBe(false);
    expect(loadLocalPages()?.pages[0].artifact.title).toBe('Timer flushed');
  });

  it('coalesces version history writes with latest-state wins', () => {
    installStorage();
    const artifact = createArtifact('design', 'Versioned artifact', false);
    const first = createVersionHistory(artifact, 'generated', 'First history');
    const second = createVersionHistory(artifact, 'generated', 'Second history');
    saveLocalVersionHistory(first);
    saveLocalVersionHistory(second);
    flushPendingWrites();

    expect(loadLocalVersionHistory(artifact.id)?.versions[0].note).toBe('Second history');
  });
});
