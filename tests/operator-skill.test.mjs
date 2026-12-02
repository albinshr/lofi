import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const skill = readFileSync('skills/wireframe/SKILL.md', 'utf8');

describe('wireframe operator skill contract', () => {
  it('teaches the required agent safety boundary and core operations', () => {
    for (const required of [
      'stage_scene_patch',
      'implementation_handoff',
      'baseRev',
      'import_website',
      'import_scene',
      'replace_wf',
      'get_scene_diff',
      'sourceNoteId',
      'targetIds',
      'never',
      'preview'
    ]) {
      expect(skill.toLowerCase()).toContain(required.toLowerCase());
    }
  });

  it('does not instruct agents to bypass user application of previews', () => {
    expect(skill).not.toMatch(/apply_staged_patch/);
    expect(skill).not.toMatch(/^approve\s*$/m);
    expect(skill).toContain('Never bypass the preview boundary');
    expect(skill).toContain('Approval is explicit and canvas-only');
  });

  it('documents the trusted host fallback as a boundary rather than a hidden shortcut', () => {
    expect(skill).toContain('window.wireframeHost');
    expect(skill).toMatch(/trusted|boundary|never/i);
  });
});
