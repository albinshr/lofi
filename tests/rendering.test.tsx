import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SceneSvg } from '../src/SceneSvg';
import { createArtifact, makeEdge, makeNode } from '../src/scene';

describe('SVG rendering contract', () => {

  it('exposes required node and edge data attributes', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [
      makeNode('n1', 'box', { x: 10, y: 10, width: 96, height: 96 }, { role: 'service', label: 'API' }),
      makeNode('n2', 'ellipse', { x: 200, y: 10, width: 96, height: 96 }, { role: 'database', label: 'DB' })
    ];
    artifact.edges = [makeEdge('e1', 'arrow', { x: 0, y: 0 }, { x: 0, y: 0 }, { fromId: 'n1', toId: 'n2', role: 'depends-on' })];
    const markup = renderToStaticMarkup(<SceneSvg artifact={artifact} selectedIds={[]} />);
    expect(markup).toContain('data-node-id="n1"');
    expect(markup).toContain('data-role="service"');
    expect(markup).toContain('data-primitive="box"');
    expect(markup).toContain('data-edge-id="e1"');
    expect(markup).toContain('data-from="n1"');
    expect(markup).toContain('data-to="n2"');
    expect(markup).not.toContain('<canvas');
  });


  it('renders flowchart and database primitives as SVG shapes', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [
      makeNode('decision', 'diamond', { x: 0, y: 0, width: 120, height: 80 }),
      makeNode('io', 'parallelogram', { x: 140, y: 0, width: 140, height: 80 }),
      makeNode('doc', 'document', { x: 300, y: 0, width: 140, height: 90 }),
      makeNode('db', 'database', { x: 460, y: 0, width: 120, height: 100 })
    ];
    const markup = renderToStaticMarkup(<SceneSvg artifact={artifact} selectedIds={[]} />);

    for (const primitive of ['diamond', 'parallelogram', 'document', 'database']) {
      expect(markup).toContain(`data-primitive="${primitive}"`);
    }
    expect(markup).not.toContain('<canvas');
  });

  it('shows connector attachment dots while a line-like stroke hovers across connectable shapes', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [
      makeNode('n1', 'box', { x: 10, y: 10, width: 96, height: 96 }),
      makeNode('n2', 'box', { x: 220, y: 10, width: 96, height: 96 })
    ];
    const markup = renderToStaticMarkup(
      <SceneSvg
        artifact={artifact}
        selectedIds={[]}
        activeStroke={[{ x: 58, y: 58 }, { x: 140, y: 58 }, { x: 268, y: 58 }]}
      />
    );

    expect(markup).toContain('data-connection-preview="true"');
    expect(markup).toContain('data-connection-end="from"');
    expect(markup).toContain('data-connection-end="to"');
  });

  it('snaps arrow drafts and snap guides to cardinal connection points', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [
      makeNode('n1', 'box', { x: 10, y: 10, width: 96, height: 96 }),
      makeNode('n2', 'box', { x: 220, y: 10, width: 96, height: 96 })
    ];
    const markup = renderToStaticMarkup(
      <SceneSvg
        artifact={artifact}
        selectedIds={[]}
        interactionMode="arrow"
        arrowDraft={{ from: { x: 58, y: 58 }, to: { x: 268, y: 58 } }}
      />
    );

    expect(markup).toContain('data-arrow-draft="true"');
    expect(markup).toContain('data-connection-preview="true"');
    expect(markup).toContain('data-connection-snap-guides="true"');
    expect(markup).toContain('data-connection-end="from"');
    expect(markup).toContain('data-connection-end="to"');
  });

  it('shows interactive midpoint connector handles on selected shapes while keeping corner resize handles', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [makeNode('n1', 'box', { x: 10, y: 10, width: 96, height: 96 })];
    const markup = renderToStaticMarkup(
      <SceneSvg artifact={artifact} selectedIds={['n1']} interactionMode="select" />
    );

    expect(markup).toContain('data-connection-snap-guides="true"');
    expect(markup.match(/data-connection-node="n1"/g)).toHaveLength(4);
    expect(markup.match(/data-snap-node="n1"/g)).toHaveLength(4);
    expect(markup.match(/data-resize-hit=/g)).toHaveLength(4);
  });

  it('uses the zoom-compensated arrow commit threshold for draft connection previews', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [
      makeNode('n1', 'box', { x: 0, y: 0, width: 2, height: 2 }),
      makeNode('n2', 'box', { x: 4, y: 0, width: 2, height: 2 })
    ];
    const arrowDraft = { from: { x: 1, y: 1 }, to: { x: 5, y: 1 } };
    const zoomedIn = renderToStaticMarkup(
      <SceneSvg artifact={artifact} selectedIds={[]} interactionMode="arrow" arrowDraft={arrowDraft} camera={{ x: 0, y: 0, zoom: 4 }} viewport={{ width: 800, height: 600 }} />
    );
    const zoomedOut = renderToStaticMarkup(
      <SceneSvg artifact={artifact} selectedIds={[]} interactionMode="arrow" arrowDraft={arrowDraft} camera={{ x: 0, y: 0, zoom: 0.25 }} viewport={{ width: 800, height: 600 }} />
    );

    expect(zoomedIn).toContain('data-connection-preview="true"');
    expect(zoomedOut).not.toContain('data-connection-preview="true"');
  });

  it('frustum-culls offscreen nodes when camera and viewport are provided', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [
      makeNode('n-visible', 'box', { x: 0, y: 0, width: 100, height: 100 }),
      makeNode('n-far', 'box', { x: 10000, y: 10000, width: 100, height: 100 })
    ];
    const markup = renderToStaticMarkup(
      <SceneSvg artifact={artifact} selectedIds={[]} camera={{ x: 0, y: 0, zoom: 1 }} viewport={{ width: 800, height: 600 }} />
    );
    expect(markup).toContain('data-visible-nodes="1"');
    expect(markup).toContain('data-node-id="n-visible"');
    expect(markup).not.toContain('data-node-id="n-far"');
  });

  it('sub-pixel-culls geometry too small to occupy half a screen pixel', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [makeNode('n-speck', 'box', { x: 0, y: 0, width: 0.1, height: 0.1 })];
    const markup = renderToStaticMarkup(
      <SceneSvg artifact={artifact} selectedIds={[]} camera={{ x: 0, y: 0, zoom: 1 }} viewport={{ width: 800, height: 600 }} />
    );
    expect(markup).toContain('data-visible-nodes="0"');
    expect(markup).not.toContain('data-node-id="n-speck"');
  });

  it('renders snapped primitives with deterministic hand-drawn vector paths', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [makeNode('n1', 'box', { x: 10, y: 10, width: 96, height: 96 })];
    artifact.edges = [makeEdge('e1', 'arrow', { x: 110, y: 58 }, { x: 180, y: 58 })];
    const first = renderToStaticMarkup(<SceneSvg artifact={artifact} selectedIds={[]} />);
    const second = renderToStaticMarkup(<SceneSvg artifact={artifact} selectedIds={[]} />);
    expect(first).toBe(second);
    expect(first).toContain('stroke-linejoin="round"');
    expect(first).not.toContain('markerEnd');
  });

  it('phases the infinite grid pattern from the camera position', () => {
    const artifact = createArtifact('design');
    const markup = renderToStaticMarkup(
      <SceneSvg artifact={artifact} selectedIds={[]} camera={{ x: 12, y: -12, zoom: 1 }} viewport={{ width: 800, height: 600 }} />
    );

    expect(markup).toContain('data-grid-background="true"');
    expect(markup).toContain('patternTransform="translate(4 0)"');
  });

  it('keeps grid spacing finite at extreme zoom and distant pan positions', () => {
    const artifact = createArtifact('design');
    const cameras = [
      { x: 1e9, y: -1e9, zoom: 1 },
      { x: 1e6, y: -2e6, zoom: 1e12 },
      { x: -1e6, y: 2e6, zoom: 1e-12 }
    ];

    for (const camera of cameras) {
      const markup = renderToStaticMarkup(
        <SceneSvg artifact={artifact} selectedIds={[]} camera={camera} viewport={{ width: 800, height: 600 }} />
      );
      const pattern = markup.match(/<pattern([^>]*)>/);
      const attributes = pattern?.[1] ?? '';
      const width = Number(attributes.match(/width="([^"]+)"/)?.[1]);
      const height = Number(attributes.match(/height="([^"]+)"/)?.[1]);
      const transform = attributes.match(/patternTransform="translate\(([^)]+)\)"/)?.[1] ?? '';
      const [phaseX, phaseY] = transform.split(' ').map(Number);

      expect(Number.isFinite(width)).toBe(true);
      expect(Number.isFinite(height)).toBe(true);
      expect(width).toBeGreaterThanOrEqual(24);
      expect(width).toBeLessThanOrEqual(48);
      expect(height).toBeGreaterThanOrEqual(24);
      expect(height).toBeLessThanOrEqual(48);
      expect(Number.isFinite(phaseX)).toBe(true);
      expect(Number.isFinite(phaseY)).toBe(true);
      expect(phaseX).toBeGreaterThanOrEqual(0);
      expect(phaseX).toBeLessThan(width);
      expect(phaseY).toBeGreaterThanOrEqual(0);
      expect(phaseY).toBeLessThan(height);
    }
  });

  it('wraps long box labels instead of overflowing the block', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [makeNode('box1', 'box', { x: 0, y: 0, width: 192, height: 120 }, { label: 'Train a small model and use evaluation feedback to choose the next experiment' })];
    const markup = renderToStaticMarkup(<SceneSvg artifact={artifact} selectedIds={[]} />);

    expect((markup.match(/<tspan/g) ?? []).length).toBeGreaterThan(1);
    for (const word of ['Train', 'small', 'model', 'evaluation', 'feedback', 'experiment']) {
      expect(markup).toContain(word);
    }
    expect(markup).not.toContain('>Train a small model and use evaluation feedback to choose the next experiment</text>');
  });

  it('centers input labels horizontally and vertically', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [makeNode('input1', 'box', { x: 100, y: 200, width: 240, height: 48 }, { role: 'input', label: 'Search' })];
    const markup = renderToStaticMarkup(<SceneSvg artifact={artifact} selectedIds={[]} />);
    const text = markup.match(/<text([^>]*)>[\s\S]*?<tspan([^>]*)>Search<\/tspan>/);

    expect(text?.[1]).toContain('text-anchor="middle"');
    expect(text?.[2]).toContain('x="220"');
    expect(text?.[2]).toContain('y="224"');
    expect(text?.[2]).toContain('dominant-baseline="middle"');
  });

  it('centers text nodes inside transparent fitted bounds', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [makeNode('text1', 'text', { x: 100, y: 200, width: 80, height: 48 }, { role: 'doc.paragraph', label: 'header' })];
    const markup = renderToStaticMarkup(<SceneSvg artifact={artifact} selectedIds={[]} />);
    const text = markup.match(/<text([^>]*)>[\s\S]*?<tspan([^>]*)>header<\/tspan>/);

    expect(markup).toMatch(/<rect[^>]*fill="none"[^>]*pointer-events="all"/);
    expect(text?.[1]).toContain('text-anchor="middle"');
    expect(text?.[2]).toContain('x="140"');
    expect(text?.[2]).toContain('y="224"');
    expect(text?.[2]).toContain('dominant-baseline="middle"');
  });

  it('renders a close control for screen frames only', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [
      makeNode('screen1', 'group', { x: 96, y: 96, width: 390, height: 844 }, { role: 'screen.mobile', label: 'Mobile 1' }),
      makeNode('box1', 'box', { x: 140, y: 140, width: 96, height: 96 })
    ];
    const markup = renderToStaticMarkup(<SceneSvg artifact={artifact} selectedIds={[]} onScreenClose={() => undefined} />);

    expect(markup).toContain('data-screen-close="screen1"');
    expect(markup).toContain('aria-label="Close Mobile 1"');
    expect(markup.match(/data-screen-close=/g)).toHaveLength(1);
  });

  it('places the close control next to the screen label outside the frame', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [
      makeNode('screen1', 'group', { x: 96, y: 96, width: 390, height: 844 }, { role: 'screen.mobile', label: 'Mobile 1' })
    ];
    const markup = renderToStaticMarkup(<SceneSvg artifact={artifact} selectedIds={[]} onScreenClose={() => undefined} />);

    const control = markup.match(/data-screen-close="screen1"[\s\S]*?<circle cx="([\d.]+)" cy="([\d.]+)"/);
    expect(control).not.toBeNull();
    const cx = Number(control?.[1]);
    const cy = Number(control?.[2]);
    expect(cy).toBeLessThan(96);
    expect(cx).toBeGreaterThan(96);
    expect(cx).toBeLessThan(96 + 390);
  });

  it('renders low-fidelity UI control roles and state decorations', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [
      makeNode('check', 'box', { x: 0, y: 0, width: 24, height: 24 }, { role: 'checkbox', state: 'checked' }),
      makeNode('radio', 'ellipse', { x: 40, y: 0, width: 24, height: 24 }, { role: 'radio', state: 'selected' }),
      makeNode('switch', 'box', { x: 80, y: 0, width: 56, height: 28 }, { role: 'toggle', state: 'on' }),
      makeNode('menu', 'box', { x: 150, y: 0, width: 36, height: 28 }, { role: 'menu' }),
      makeNode('drop', 'box', { x: 200, y: 0, width: 180, height: 44 }, { role: 'dropdown', label: 'Choose' }),
      makeNode('copy', 'text', { x: 0, y: 60, width: 180, height: 52 }, { role: 'text.block' })
    ];
    const markup = renderToStaticMarkup(<SceneSvg artifact={artifact} selectedIds={[]} />);

    expect(markup).toContain('data-control="checkbox-check"');
    expect(markup).toContain('data-control="radio-dot"');
    expect(markup).toContain('data-control="toggle"');
    expect(markup).toContain('data-control="menu"');
    expect(markup).toContain('data-control="dropdown-caret"');
    expect(markup).toContain('data-text-block="true"');
    expect(markup).toContain('data-state="checked"');
  });

  it('uses continuous squircle corner metrics with role hierarchy and explicit overrides', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [
      makeNode('button1', 'box', { x: 0, y: 0, width: 160, height: 44 }, { role: 'button', label: 'Save' }),
      makeNode('card1', 'box', { x: 0, y: 80, width: 240, height: 160 }, { role: 'card', label: 'Card' }),
      makeNode('screen1', 'group', { x: 300, y: 0, width: 390, height: 844 }, { role: 'screen.mobile', label: 'Mobile' }),
      makeNode('custom1', 'box', { x: 0, y: 280, width: 120, height: 80 }, { role: 'panel', style: { cornerRadius: 18, cornerSmoothing: 90 } })
    ];
    const markup = renderToStaticMarkup(<SceneSvg artifact={artifact} selectedIds={[]} />);

    expect(markup).toMatch(/data-node-id="button1"[^>]*data-corner-radius="12"[^>]*data-corner-smoothing="62"/);
    expect(markup).toMatch(/data-node-id="card1"[^>]*data-corner-radius="22"[^>]*data-corner-smoothing="78"/);
    expect(markup).toMatch(/data-node-id="screen1"[^>]*data-corner-radius="36"[^>]*data-corner-smoothing="86"/);
    expect(markup).toMatch(/data-node-id="custom1"[^>]*data-corner-radius="18"[^>]*data-corner-smoothing="90"/);
  });

  it('renders enlarged zoom-aware hit targets for resize handles, endpoints, and edges', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [makeNode('box1', 'box', { x: 0, y: 0, width: 120, height: 80 })];
    artifact.edges = [makeEdge('edge1', 'arrow', { x: 140, y: 40 }, { x: 240, y: 40 })];
    const markup = renderToStaticMarkup(
      <SceneSvg
        artifact={artifact}
        selectedIds={['box1', 'edge1']}
        camera={{ x: 0, y: 0, zoom: 0.5 }}
        viewport={{ width: 800, height: 600 }}
        interactionMode="shape"
      />
    );

    expect(markup).toContain('scene-tool-shape');
    expect(markup.match(/data-resize-hit=/g)).toHaveLength(4);
    expect(markup).toContain('width="40" height="40"');
    expect(markup.match(/data-endpoint-hit=/g)).toHaveLength(2);
    expect(markup).toContain('r="20"');
    expect(markup).toContain('data-hit-width="24"');
  });

});
