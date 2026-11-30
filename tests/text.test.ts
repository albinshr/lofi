import { describe, expect, it } from 'vitest';
import { textHeight, wrapText } from '../src/text';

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
});
