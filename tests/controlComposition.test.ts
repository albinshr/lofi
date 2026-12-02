import { describe, expect, it } from 'vitest';
import { composeMenuIcon, consumeControlMark, toggleControlState } from '../src/controlComposition';
import { recognizeStroke } from '../src/recognition';
import { createArtifact, makeEdge, makeNode } from '../src/scene';
import type { Point, StrokePoint } from '../src/types';

function stroke(points: Point[]): StrokePoint[] {
  return points.map((point, index) => ({ ...point, t: index * 16 }));
}

function line(a: Point, b: Point, count: number): Point[] {
  return Array.from({ length: count }, (_, index) => {
    const t = index / (count - 1);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  });
}

function circle(cx: number, cy: number, radius: number): Point[] {
  return Array.from({ length: 37 }, (_, index) => {
    const angle = (index / 36) * Math.PI * 2;
    return { x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius };
  });
}

describe('control mark composition', () => {
  it('merges an X inside a rectangle into an image placeholder', () => {
    const artifact = createArtifact('design', 'test', false);
    artifact.nodes.push(makeNode('box', 'box', { x: 100, y: 100, width: 140, height: 100 }));
    const cross = [
      ...line({ x: 120, y: 120 }, { x: 220, y: 180 }, 12),
      ...line({ x: 220, y: 120 }, { x: 120, y: 180 }, 12)
    ];
    const [result] = recognizeStroke(stroke(cross));

    const consumed = consumeControlMark(artifact, result, 1);

    expect(consumed).toEqual({ targetId: 'box', component: 'image_placeholder' });
    expect(artifact.nodes[0]).toMatchObject({ primitive: 'image', role: 'image' });
  });

  it('merges a right-edge caret inside an input into a dropdown', () => {
    const artifact = createArtifact('design', 'test', false);
    artifact.nodes.push(makeNode('field', 'box', { x: 100, y: 100, width: 240, height: 44 }, { role: 'input' }));
    const caret = [
      ...line({ x: 300, y: 114 }, { x: 308, y: 124 }, 6),
      ...line({ x: 308, y: 124 }, { x: 316, y: 114 }, 6).slice(1)
    ];
    const [result] = recognizeStroke(stroke(caret));

    const consumed = consumeControlMark(artifact, result, 1);

    expect(consumed).toEqual({ targetId: 'field', component: 'dropdown' });
    expect(artifact.nodes[0].role).toBe('dropdown');
  });

  it('merges a circle inside a pill into a positioned toggle switch', () => {
    const artifact = createArtifact('design', 'test', false);
    artifact.nodes.push(makeNode('pill', 'ellipse', { x: 100, y: 100, width: 72, height: 32 }));
    const [result] = recognizeStroke(stroke(circle(150, 116, 10)));

    const consumed = consumeControlMark(artifact, result, 1);

    expect(consumed).toEqual({ targetId: 'pill', component: 'toggle_switch' });
    expect(artifact.nodes[0]).toMatchObject({ primitive: 'box', role: 'toggle', state: 'on' });
  });

  it('composes three nearby equal horizontal divider lines into a menu icon', () => {
    const artifact = createArtifact('design', 'test', false);
    artifact.edges.push(
      makeEdge('e1', 'line', { x: 100, y: 100 }, { x: 136, y: 100 }, { role: 'divider' }),
      makeEdge('e2', 'line', { x: 100, y: 110 }, { x: 136, y: 110 }, { role: 'divider' }),
      makeEdge('e3', 'line', { x: 100, y: 120 }, { x: 136, y: 120 }, { role: 'divider' })
    );

    const menuId = composeMenuIcon(artifact, 'e3', 1);

    expect(menuId).toBeTruthy();
    expect(artifact.edges).toHaveLength(0);
    expect(artifact.nodes.at(-1)).toMatchObject({ primitive: 'box', role: 'menu' });
  });

  it('toggles checkbox, radio, and switch state', () => {
    const artifact = createArtifact('design', 'test', false);
    artifact.nodes.push(
      makeNode('check', 'box', { x: 0, y: 0, width: 24, height: 24 }, { role: 'checkbox', state: 'unchecked' }),
      makeNode('radio', 'ellipse', { x: 40, y: 0, width: 24, height: 24 }, { role: 'radio', state: 'unselected' }),
      makeNode('switch', 'box', { x: 80, y: 0, width: 56, height: 28 }, { role: 'toggle', state: 'off' })
    );

    const next = toggleControlState(toggleControlState(toggleControlState(artifact, 'check'), 'radio'), 'switch');

    expect(next.nodes.map((node) => node.state)).toEqual(['checked', 'selected', 'on']);
    expect(artifact.nodes.map((node) => node.state)).toEqual(['unchecked', 'unselected', 'off']);
  });
});
