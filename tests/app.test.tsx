import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import App from '../src/App';
import { createPagesState } from '../src/pages';
import { serializePagesState } from '../src/persistence';
import { makeNode } from '../src/scene';
import { appendVersion, createVersionHistory, serializeVersionHistory } from '../src/versions';

function stubStorage(entries: Record<string, string> = {}): void {
  const store = new Map(Object.entries(entries));
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, String(value)); },
    removeItem: (key: string) => { store.delete(key); },
    clear: () => store.clear(),
    key: () => null,
    length: 0
  });
}

describe('minimal app shell', () => {
  it('exposes drawing, autosnap, and screen controls without page chrome', () => {
    stubStorage();
    const markup = renderToStaticMarkup(<App />);

    expect(markup).toContain('aria-label="Select (V)"');
    expect(markup).toContain('aria-label="Shape (D)"');
    expect(markup).toContain('aria-label="Erase (E)"');
    expect(markup).toContain('Toggle autosnap');
    expect(markup).toContain('Add mobile screen');
    expect(markup).toContain('Add tablet screen');
    expect(markup).toContain('Add desktop screen');
    expect(markup).toContain('data-camera-zoom="0.6"');
    expect(markup).not.toContain('New page');
    expect(markup).not.toContain('Delete page');
    expect(markup).toContain('Text (T)');
    expect(markup).not.toContain('Project prompt');
    expect(markup).not.toContain('Generate artifact');
    expect(markup).not.toContain('Send');
    expect(markup).not.toContain('Refine');
    expect(markup).not.toContain('Previous version');
    expect(markup).not.toContain('Next version');
    expect(markup).not.toContain('Approve');
    expect(markup).not.toContain('Copy handoff');
    expect(markup).not.toContain('agent-panel');
    expect(markup).toContain('Sketch the idea. Let the agent structure it.');
    expect(markup).toContain('No design-tool knowledge required');
    expect(markup).toContain('class="shortcut-badge" aria-hidden="true">V<');
    expect(markup).toContain('class="shortcut-badge" aria-hidden="true">D<');
    expect(markup).toContain('class="shortcut-badge" aria-hidden="true">E<');
    expect(markup).toContain('class="shortcut-badge" aria-hidden="true">T<');
    expect(markup).toContain('class="shortcut-badge" aria-hidden="true">A<');
    expect(markup).toContain('class="shortcut-badge" aria-hidden="true">S<');
    expect(markup).not.toContain('Zoom out');
    expect(markup).not.toContain('Zoom in');
    expect(markup).not.toContain('zoom-readout');
    expect(markup).toContain('Fit content');
    expect(markup).toContain('aria-label="Show keyboard shortcuts"');
    expect(markup).toContain('Describe the project to your agent, or draw it here.');
    expect(markup).toContain('Correct the sketch');
    expect(markup).toContain('Review each agent preview, then approve the version.');
    expect(markup).toContain('Start mobile screen');
    expect(markup).toContain('Draw with Shape');
    expect(markup).not.toContain('version-controls');
  });

  it('exposes version navigation, compare, and approve controls when version history exists', () => {
    const pages = createPagesState();
    const artifact = pages.pages[0].artifact;
    artifact.nodes = [makeNode('n1', 'box', { x: 0, y: 0, width: 120, height: 80 }, { label: 'Box' })];
    let history = createVersionHistory(artifact, 'generated', 'Initial artifact');
    const refined = { ...artifact, rev: artifact.rev + 1 };
    history = appendVersion(history, refined, { origin: 'refinement', note: 'Refinement' }).history;
    stubStorage({
      'lofi.pages.v1': serializePagesState(pages),
      'lofi.version-history.v1': serializeVersionHistory(history)
    });
    const markup = renderToStaticMarkup(<App />);

    expect(markup).toContain('aria-label="Version history"');
    expect(markup).toContain('aria-label="Previous version"');
    expect(markup).toContain('aria-label="Next version"');
    expect(markup).toContain('aria-label="Compare with previous version"');
    expect(markup).toContain('aria-label="Approve version"');
    expect(markup).toContain('v2 · 2/2');
    expect(markup).toMatch(/aria-label="Next version"[^>]*disabled/);
    expect(markup).not.toContain('older version');
  });
});
