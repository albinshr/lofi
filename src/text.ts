export function wrapText(text: string, width: number, fontSize: number): string[] {
  const maxChars = Math.max(4, Math.floor(width / (fontSize * 0.55)));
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
      if (candidate.length > maxChars && line) {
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
  const longestLineWidth = Math.max(0, ...text.split('\n').map((line) => estimateLineWidth(line, fontSize)));
  const width = Math.min(maxWidth, Math.max(fontSize * 3, Math.ceil(longestLineWidth + fontSize)));
  const lines = wrapText(text, width, fontSize);
  return {
    width,
    height: textHeight(text, width, fontSize),
    lines
  };
}

function estimateLineWidth(line: string, fontSize: number): number {
  return line.length * fontSize * 0.55;
}
