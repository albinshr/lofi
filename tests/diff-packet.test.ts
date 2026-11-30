import { expect, it } from 'vitest';
import { createArtifact, makeNode } from '../src/scene';
import { createAgentPacket } from '../src/serialization';

it('does not resend unchanged objects or questions anywhere in a diff packet', () => {
  const base = createArtifact('design');
  const bounds = { x: 0, y: 0, width: 48, height: 24 };
  base.nodes = [
    makeNode('n1', 'text', bounds, { role: 'doc.question', label: 'Keep the unchanged question?' }),
    makeNode('n2', 'text', bounds, { role: 'doc.question', label: 'Before?' })
  ];
  const next = structuredClone(base);
  next.rev++;
  next.nodes[1].label = 'After?';
  const packet = createAgentPacket(next, 'refine', 'diff', { base });
  expect(packet.projection).toMatchObject({ rev: 1, sinceRev: 0, upsertNodes: [{ id: 'n2', label: 'After?' }] });
  expect(packet.openQuestions).toEqual([{ id: 'n2', question: 'After?' }]);
  expect(JSON.stringify(packet)).not.toContain('n1');
  expect(JSON.stringify(packet)).not.toContain('Keep the unchanged question?');
});
