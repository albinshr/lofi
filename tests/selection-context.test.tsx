import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { makeNode } from '../src/scene';
import { SelectionContextBar } from '../src/selectionContext';

describe('selection context bar', () => {
  it('shows recognition confidence and primitive correction choices for sketched nodes', () => {
    const node = makeNode('n1', 'box', { x: 10, y: 10, width: 96, height: 48 }, {
      label: 'API',
      confidence: 0.74,
      rawStroke: [{ x: 10, y: 10, t: 1 }, { x: 100, y: 100, t: 2 }],
      snapped: true
    });
    const markup = renderToStaticMarkup(
      <SelectionContextBar node={node} parentLabel="Mobile 1" onCorrectPrimitive={() => undefined} onCommitField={() => undefined} />
    );

    expect(markup).toContain('Selection context');
    expect(markup).toContain('74% recognition');
    expect(markup).toContain('Correct as');
    expect(markup).toContain('aria-label="Correct as box"');
    expect(markup).toContain('aria-label="Correct as ellipse"');
    expect(markup).toContain('aria-label="Correct as image"');
    expect(markup).toContain('aria-label="Correct as annotation"');
    expect(markup).toContain('aria-pressed="true"');
    expect(markup).toContain('aria-label="Label"');
    expect(markup).toContain('aria-label="Role"');
    expect(markup).toContain('96 × 48');
    expect(markup).toContain('Inside Mobile 1');
  });

  it('hides correction choices for nodes that did not come from sketch recognition', () => {
    const node = makeNode('n1', 'box', { x: 10, y: 10, width: 96, height: 48 });
    const markup = renderToStaticMarkup(
      <SelectionContextBar node={node} parentLabel={null} onCorrectPrimitive={() => undefined} onCommitField={() => undefined} />
    );

    expect(markup).not.toContain('Correct as');
  });
});
