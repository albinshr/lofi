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
    expect(markup).toContain('aria-label="Draw (D)"');
    expect(markup).toContain('aria-label="Erase (E)"');
    expect(markup).toContain('Toggle autosnap');
    expect(markup).toContain('Add mobile screen');
    expect(markup).toContain('Add desktop screen');
    expect(markup).toContain('data-camera-zoom="0.6"');
    expect(markup).not.toContain('New page');
    expect(markup).not.toContain('Delete page');
    expect(markup).toContain('Text (T)');
    expect(markup).toContain('Project prompt');
    expect(markup).toContain('Generate artifact');
    expect(markup).toContain('Send');
    expect(markup).toContain('Refine');
    expect(markup).toContain('Previous version');
    expect(markup).toContain('Next version');
    expect(markup).toContain('Approve');
    expect(markup).toContain('Copy handoff');
    expect(markup).toContain('Start with one sentence');
    expect(markup).toContain('Try AI eval loop');
    expect(markup).toContain('Try mobile app');
    expect(markup).toContain('Hide agent panel');
    expect(markup).toContain('Zoom out');
    expect(markup).toContain('Zoom in');
    expect(markup).toContain('Fit content');
  });
});
