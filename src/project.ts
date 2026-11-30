import { generateAiRdArtifact } from './ai';
import { allocateNodeId, createArtifact, makeNode } from './scene';
import type { Artifact } from './types';

export function isAiResearchPrompt(prompt: string): boolean {
  const normalized = prompt.toLowerCase();
  const interfaceIntent = /\b(app|application|interface|ui|ux|wireframe|screen|dashboard|website|web app|mobile|desktop|landing page)\b/.test(normalized);
  if (interfaceIntent) return false;
  return /\b(ai|ml|machine learning|model|research|experiment|training|evaluation|dataset|checkpoint|agentic)\b/.test(normalized);
}

function promptTitle(prompt: string, fallback: string): string {
  const firstLine = prompt.trim().split(/[\n.!?]/)[0]?.trim() ?? '';
  if (!firstLine) return fallback;
  if (firstLine.length <= 56) return firstLine;
  const truncated = firstLine.slice(0, 53);
  const lastSpace = truncated.lastIndexOf(' ');
  return `${truncated.slice(0, lastSpace > 28 ? lastSpace : 53).trimEnd()}...`;
}

export function generateUiWireframeArtifact(prompt: string): Artifact {
  const mobile = /\b(mobile|ios|android|phone)\b/i.test(prompt);
  const artifact = createArtifact(mobile ? 'mobile' : 'desktop', promptTitle(prompt, 'UI wireframe'), true);
  artifact.metadata.createdBy = 'agent';
  artifact.metadata.updatedBy = 'agent';
  artifact.metadata.prompt = prompt.trim();

  const width = mobile ? 390 : 1440;
  const margin = mobile ? 16 : 64;
  const top = mobile ? 72 : 120;
  const contentWidth = width - margin * 2;
  const title = promptTitle(prompt, 'Screen title');
  const add = (role: string, label: string, x: number, y: number, w: number, h: number, primitive: 'box' | 'text' = 'box') => {
    artifact.nodes.push(makeNode(allocateNodeId(artifact), primitive, { x, y, width: w, height: h }, {
      role,
      label,
      source: 'agent',
      confidence: 0.82
    }));
  };

  add('doc.title', title, margin, top, Math.min(360, contentWidth), 32, 'text');
  add('input', 'Search or input', margin, top + 56, contentWidth, mobile ? 44 : 48);
  add('card', 'Primary content', margin, top + 124, contentWidth, mobile ? 180 : 260);
  add('button', 'Primary action', margin, top + (mobile ? 328 : 408), mobile ? 160 : 192, 44);
  return artifact;
}

export function generateProjectArtifact(prompt: string): Artifact {
  return isAiResearchPrompt(prompt) ? generateAiRdArtifact(prompt) : generateUiWireframeArtifact(prompt);
}
