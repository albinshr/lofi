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

  it('wraps long box labels instead of overflowing the block', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [makeNode('box1', 'box', { x: 0, y: 0, width: 192, height: 72 }, { label: 'Train a small model and use evaluation feedback to choose the next experiment' })];
    const markup = renderToStaticMarkup(<SceneSvg artifact={artifact} selectedIds={[]} />);

    expect((markup.match(/<tspan/g) ?? []).length).toBeGreaterThan(1);
    expect(markup).toContain('Train a small model and');
    expect(markup).toContain('use evaluation feedback');
    expect(markup).not.toContain('>Train a small model and use evaluation feedback to choose the next experiment</text>');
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
});
