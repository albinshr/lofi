export const HAND_FONT_STACK = '"Noteworthy", "Marker Felt", "Segoe Print", "Comic Sans MS", cursive';

let measureContext: CanvasRenderingContext2D | null | undefined;
const measureCache = new Map<string, number>();

function measureLineWidth(line: string, fontSize: number): number {
  if (measureContext === undefined) {
    measureContext = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  }
  if (measureContext) {
    const key = `${fontSize}|${line}`;
    const cached = measureCache.get(key);
    if (cached !== undefined) return cached;
    measureContext.font = `${fontSize}px ${HAND_FONT_STACK}`;
    const width = measureContext.measureText(line).width;
    if (measureCache.size > 4000) measureCache.clear();
    measureCache.set(key, width);
    return width;
  }
  return line.length * fontSize * 0.62;
}

export function wrapText(text: string, width: number, fontSize: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && measureLineWidth(candidate, fontSize) > width) {
        lines.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    if (line) lines.push(line);
  }
  return lines.length ? lines : [''];
}

export function truncateLines(lines: string[], maxLines: number): string[] {
  if (lines.length <= maxLines) return lines;
  const visible = lines.slice(0, Math.max(1, maxLines));
  visible[visible.length - 1] = `${visible[visible.length - 1].replace(/[.\s]+$/u, '')}…`;
  return visible;
}

export function textHeight(text: string, width: number, fontSize = 16): number {
  const lineHeight = fontSize * 1.25;
  return Math.max(fontSize * 2, wrapText(text, width, fontSize).length * lineHeight + fontSize * 0.5);
}

export interface TextLayout {
  width: number;
  height: number;
  lines: string[];
}

export function textFontSize(role: string): number {
  return role === 'doc.title' ? 24 : 16;
}

export function textLayout(text: string, maxWidth = 480, fontSize = 16): TextLayout {
  const longestLineWidth = Math.max(0, ...text.split('\n').map((line) => measureLineWidth(line, fontSize)));
  const width = Math.min(maxWidth, Math.max(fontSize * 3, Math.ceil(longestLineWidth + fontSize)));
  const lines = wrapText(text, width, fontSize);
  return {
    width,
    height: textHeight(text, width, fontSize),
    lines
  };
}
