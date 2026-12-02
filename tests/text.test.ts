import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HAND_FONT_STACK, textHeight, textLayout, wrapText } from '../src/text';

describe('text layout', () => {
  it('wraps long text within its bounds', () => {
    expect(wrapText('alpha beta gamma delta epsilon', 100, 16).length).toBeGreaterThan(1);
  });

  it('preserves explicit line breaks', () => {
    expect(wrapText('first\nsecond', 240, 16)).toEqual(['first', 'second']);
  });

  it('grows height for wrapped text', () => {
    expect(textHeight('alpha beta gamma delta epsilon zeta eta theta', 100)).toBeGreaterThan(32);
  });

  it('fits short text width instead of using a fixed input width', () => {
    const layout = textLayout('header', 480, 16);

    expect(layout.lines).toEqual(['header']);
    expect(layout.width).toBeGreaterThan(40);
    expect(layout.width).toBeLessThan(100);
    expect(layout.height).toBeGreaterThanOrEqual(28);
  });

  it('caps long text at the maximum width and wraps it', () => {
    const layout = textLayout('alpha beta gamma delta epsilon zeta eta theta', 120, 16);

    expect(layout.width).toBe(120);
    expect(layout.lines.length).toBeGreaterThan(1);
    expect(layout.height).toBeGreaterThan(32);
  });

  it('uses the longest explicit line when fitting width', () => {
    const short = textLayout('hi', 480, 16);
    const long = textLayout('hi\na much longer line', 480, 16);

    expect(long.width).toBeGreaterThan(short.width);
    expect(long.lines).toEqual(['hi', 'a much longer line']);
  });

  it('uses one hand font stack across chrome, canvas measurement, and export', () => {
    const css = readFileSync(new URL('../src/styles.scss', import.meta.url), 'utf8');
    const persistence = readFileSync(new URL('../src/persistence.ts', import.meta.url), 'utf8');

    expect(css).toContain(`--wf-font-hand: ${HAND_FONT_STACK};`);
    expect(css).toContain('--wf-font-family: var(--wf-font-hand);');
    expect(css).not.toContain('system-ui, -apple-system');
    expect(persistence).toContain("import { HAND_FONT_STACK } from './text';");
    expect(persistence).toContain('text{font-family:${HAND_FONT_STACK}}');
  });

});
