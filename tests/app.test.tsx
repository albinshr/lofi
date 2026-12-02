import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import App from '../src/App';

describe('minimal app shell', () => {
  it('exposes drawing, autosnap, and screen controls without page chrome', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
      clear: () => undefined,
      key: () => null,
      length: 0
    });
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
    expect(markup).toContain('Ask your agent for a wireframe');
    expect(markup).toContain('host agent conversation');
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
  });
});
