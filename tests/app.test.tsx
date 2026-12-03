import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import App from '../src/App';
import { createPagesState } from '../src/pages';
import { serializePagesState } from '../src/persistence';
import { makeIntentNote, makeNode } from '../src/scene';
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
    expect(markup).toContain('data-shape-variant="square"');
    expect(markup).toContain('aria-label="Erase (E)"');
    expect(markup).toContain('Toggle autosnap');
    expect(markup).toContain('aria-label="Line (L)"');
    expect(markup).toContain('data-screen-kind="desktop"');
    expect(markup).toContain('aria-label="Choose screen type"');
    expect(markup.indexOf('Fit content')).toBeLessThan(markup.indexOf('Toggle autosnap'));
    expect(markup.indexOf('Toggle autosnap')).toBeLessThan(markup.indexOf('aria-label="Select (V)"'));
    expect(markup.indexOf('aria-label="Select (V)"')).toBeLessThan(markup.indexOf('aria-label="Arrow (A)"'));
    expect(markup.indexOf('aria-label="Arrow (A)"')).toBeLessThan(markup.indexOf('aria-label="Shape (D)"'));
    expect(markup.indexOf('aria-label="Shape (D)"')).toBeLessThan(markup.indexOf('aria-label="Erase (E)"'));
    expect(markup.indexOf('aria-label="Erase (E)"')).toBeLessThan(markup.indexOf('aria-label="Text (T)"'));
    expect(markup.indexOf('aria-label="Text (T)"')).toBeLessThan(markup.indexOf('aria-label="Line (L)"'));
    expect(markup.indexOf('aria-label="Line (L)"')).toBeLessThan(markup.indexOf('aria-label="Add desktop screen"'));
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
    expect(markup).toContain('Sketch the idea. Keep the structure editable.');
    expect(markup).toContain('No design-tool knowledge required');
    expect(markup).toContain('Draw rough boxes with D, arrows with A, lines with L, and add text with T');
    expect(markup).not.toContain('edit with T');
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
    expect(markup).toContain('Draw it here, start from a screen, or drop a .wf file.');
    expect(markup).toContain('Correct the sketch');
    expect(markup).toContain('Export a structured .wf file when it is ready to hand off.');
    expect(markup).not.toContain('Describe the project to your agent');
    expect(markup).not.toContain('Review each agent preview');
    expect(markup).toContain('Start mobile screen');
    expect(markup).toContain('Draw with Shape');
    expect(markup).not.toContain('version-controls');
  });

  it('uses the remembered screen kind as the main screen action default', () => {
    stubStorage({ 'wireframe.screen-kind': 'mobile' });
    const markup = renderToStaticMarkup(<App />);

    expect(markup).toContain('data-screen-kind="mobile"');
    expect(markup).toContain('aria-label="Add mobile screen"');
    expect(markup).not.toContain('aria-label="Add desktop screen"');
  });

  it('does not render the empty-state overlay after its first dismissal is stored', () => {
    stubStorage({ 'wireframe.empty-state-dismissed': 'yes' });
    const markup = renderToStaticMarkup(<App />);

    expect(markup).not.toContain('class="empty-state"');
    expect(markup).not.toContain('Start mobile screen');
  });

  it('renders intent notes as non-scene chrome pins and hides dismissed notes', () => {
    const pages = createPagesState();
    const artifact = pages.pages[0].artifact;
    artifact.nodes = [makeNode('n1', 'box', { x: 0, y: 0, width: 120, height: 80 }, { label: 'Box' })];
    artifact.intentNotes = [
      makeIntentNote('c1', 'make this clearer', 0, { targetIds: ['n1'], status: 'open' }),
      makeIntentNote('c2', 'already done', 0, { targetIds: ['n1'], status: 'applied', resolution: { rev: 1 } }),
      makeIntentNote('c3', 'hidden', 0, { targetIds: ['n1'], status: 'dismissed' })
    ];
    stubStorage({ 'wireframe.pages.v1': serializePagesState(pages) });

    const markup = renderToStaticMarkup(<App />);

    expect(markup).toContain('data-intent-note-pin="c1"');
    expect(markup).toContain('data-status="open"');
    expect(markup).toContain('data-intent-note-pin="c2"');
    expect(markup).toContain('data-status="applied"');
    expect(markup).not.toContain('data-intent-note-pin="c3"');
    expect(markup).not.toContain('data-node-id="c1"');
    expect(markup).toContain('aria-label="Edit intent note c1 for n1: make this clearer"');
  });

  it('exposes version navigation, compare, and approve controls when version history exists', () => {
    const pages = createPagesState();
    const artifact = pages.pages[0].artifact;
    artifact.nodes = [makeNode('n1', 'box', { x: 0, y: 0, width: 120, height: 80 }, { label: 'Box' })];
    let history = createVersionHistory(artifact, 'generated', 'Initial artifact');
    const refined = { ...artifact, rev: artifact.rev + 1 };
    history = appendVersion(history, refined, { origin: 'refinement', note: 'Refinement' }).history;
    stubStorage({
      'wireframe.pages.v1': serializePagesState(pages),
      'wireframe.version-history.v1': serializeVersionHistory(history)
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

  it('keeps recovery controls and marks unversioned edits when the working copy is empty', () => {
    const pages = createPagesState();
    const artifact = pages.pages[0].artifact;
    artifact.nodes = [makeNode('n1', 'box', { x: 0, y: 0, width: 120, height: 80 }, { label: 'Recoverable' })];
    const history = createVersionHistory(artifact, 'generated', 'Initial artifact');
    artifact.nodes = [];
    stubStorage({
      'wireframe.pages.v1': serializePagesState(pages),
      'wireframe.version-history.v1': serializeVersionHistory(history)
    });

    const markup = renderToStaticMarkup(<App />);

    expect(markup).toContain('aria-label="Version history"');
    expect(markup).toContain('aria-label="Previous version"');
    expect(markup).toContain('working copy · unversioned edits based on v1');
  });

  it('shows an explicit first-version approval affordance for manual content without history', () => {
    const pages = createPagesState();
    const artifact = pages.pages[0].artifact;
    artifact.nodes = [makeNode('n1', 'box', { x: 0, y: 0, width: 120, height: 80 }, { label: 'Manual' })];
    stubStorage({ 'wireframe.pages.v1': serializePagesState(pages) });

    const markup = renderToStaticMarkup(<App />);

    expect(markup).toContain('unversioned working copy');
    expect(markup).toContain('aria-label="Approve first version"');
    expect(markup).toContain('Approve v1');
  });
});
