import { describe, expect, it } from 'vitest';
import { applyPatch } from '../src/agent';
import { buildFeedbackRefinement } from '../src/feedback';
import { generateProjectArtifact } from '../src/project';

const artifact = () => generateProjectArtifact('customer support console for ticket triage');

describe('UI feedback refinement', () => {
  it('removes a uniquely referenced object and cascades descendants', () => {
    const scene = artifact();
    const panel = scene.nodes.find((node) => node.role === 'section')!;
    const preview = buildFeedbackRefinement(scene, 'remove the customer context panel');

    expect(preview.patch.ops.length).toBeGreaterThan(0);
    expect(preview.affectedTargets).toContain(panel.id);
    const applied = applyPatch(scene, preview.patch);
    expect(applied.nodes.some((node) => node.id === panel.id)).toBe(false);
    expect(applied.nodes.some((node) => node.parentId === panel.id)).toBe(false);
    expect(applied.edges.every((edge) => edge.fromId !== panel.id && edge.toId !== panel.id)).toBe(true);
    expect(preview.inferredActions.join(' ')).toContain('remove');
  });

  it('stages nothing when a removal reference is missing', () => {
    const preview = buildFeedbackRefinement(artifact(), 'remove the settings panel');
    expect(preview.patch.ops).toHaveLength(0);
    expect(preview.uncertainty.join(' ')).toContain('settings');
  });

  it('moves a target above or below an anchor', () => {
    const scene = artifact();
    const search = scene.nodes.find((node) => node.role === 'input')!;
    const list = scene.nodes.find((node) => node.role === 'list')!;
    const preview = buildFeedbackRefinement(scene, 'move the search below the review queue');

    expect(preview.patch.ops.some((op) => op.op === 'move' && op.id === search.id)).toBe(true);
    const applied = applyPatch(scene, preview.patch);
    const moved = applied.nodes.find((node) => node.id === search.id)!;
    const anchor = applied.nodes.find((node) => node.id === list.id)!;
    expect(moved.bounds.y).toBeGreaterThanOrEqual(anchor.bounds.y + anchor.bounds.height);
  });

  it('resizes targets relatively', () => {
    const scene = artifact();
    const card = scene.nodes.find((node) => node.role === 'card' && node.label.includes('TCK'))!;
    const before = card.bounds.height;
    const preview = buildFeedbackRefinement(scene, 'make the invoice discrepancy card taller');

    const op = preview.patch.ops.find((entry) => entry.op === 'resize' && entry.id === card.id);
    expect(op && op.op === 'resize' ? op.height : 0).toBeGreaterThan(before);
  });

  it('adds a labeled control inside a referenced container', () => {
    const scene = artifact();
    const detail = scene.nodes.find((node) => node.role === 'content.panel')!;
    const preview = buildFeedbackRefinement(scene, 'add a button labeled Mark spam to the ticket detail');

    const addOp = preview.patch.ops.find((op) => op.op === 'addNode');
    expect(addOp && addOp.op === 'addNode' ? addOp.node.role : '').toBe('button');
    expect(addOp && addOp.op === 'addNode' ? addOp.node.label : '').toBe('Mark spam');
    expect(addOp && addOp.op === 'addNode' ? addOp.node.parentId : '').toBe(detail.id);
    const applied = applyPatch(scene, preview.patch);
    expect(applied.nodes.some((node) => node.label === 'Mark spam')).toBe(true);
  });

  it('stays silent with explicit uncertainty for ambiguous references', () => {
    const scene = artifact();
    const preview = buildFeedbackRefinement(scene, 'remove the dropdown');
    expect(preview.patch.ops).toHaveLength(0);
    expect(preview.uncertainty.join(' ')).toContain('ambiguous');
  });

  it('does not interfere with AI R&D refinement', () => {
    const aiScene = generateProjectArtifact('train a small model with evaluation feedback');
    const preview = buildFeedbackRefinement(aiScene, 'add a metric');
    expect(preview.patch.ops.some((op) => op.op === 'addNode')).toBe(true);
  });

  it('swaps two referenced objects', () => {
    const scene = artifact();
    const list = scene.nodes.find((node) => node.role === 'list')!;
    const detail = scene.nodes.find((node) => node.role === 'content.panel')!;
    const preview = buildFeedbackRefinement(scene, 'swap the review queue and the ticket detail');

    expect(preview.patch.ops.filter((op) => op.op === 'move')).toHaveLength(2);
    const applied = applyPatch(scene, preview.patch);
    const movedList = applied.nodes.find((node) => node.id === list.id)!;
    const movedDetail = applied.nodes.find((node) => node.id === detail.id)!;
    expect(movedList.bounds.x).toBe(detail.bounds.x);
    expect(movedDetail.bounds.x).toBe(list.bounds.x);
  });

  it('duplicates a referenced object below the original', () => {
    const scene = artifact();
    const card = scene.nodes.find((node) => node.role === 'card' && node.label.includes('TCK-1042'))!;
    const before = scene.nodes.length;
    const preview = buildFeedbackRefinement(scene, 'duplicate the invoice discrepancy card');

    const addOp = preview.patch.ops.find((op) => op.op === 'addNode');
    expect(addOp && addOp.op === 'addNode' ? addOp.node.label : '').toBe(card.label);
    const applied = applyPatch(scene, preview.patch);
    expect(applied.nodes.length).toBe(before + 1);
    const copy = applied.nodes.find((node) => node.id !== card.id && node.label === card.label)!;
    expect(copy.bounds.y).toBeGreaterThan(card.bounds.y);
    expect(copy.id).not.toBe(card.id);
  });

  it('stays silent when a swap reference is missing', () => {
    const preview = buildFeedbackRefinement(artifact(), 'swap the review queue and the settings panel');
    expect(preview.patch.ops).toHaveLength(0);
    expect(preview.uncertainty.length).toBeGreaterThan(0);
  });


  it('interprets compound feedback as multiple instructions', () => {
    const scene = artifact();
    const closeBtn = scene.nodes.find((node) => node.role === 'button' && node.label === 'Close')!;
    const search = scene.nodes.find((node) => node.role === 'input')!;
    const preview = buildFeedbackRefinement(scene, 'remove the close button and move the search below the review queue');

    expect(preview.patch.ops.some((op) => op.op === 'remove' && op.id === closeBtn.id)).toBe(true);
    expect(preview.patch.ops.some((op) => op.op === 'move' && op.id === search.id)).toBe(true);
    const applied = applyPatch(scene, preview.patch);
    expect(applied.nodes.some((node) => node.id === closeBtn.id)).toBe(false);
  });

  it('interprets semicolon and period separated instructions', () => {
    const scene = artifact();
    const card = scene.nodes.find((node) => node.role === 'card' && node.label.includes('TCK-1042'))!;
    const preview = buildFeedbackRefinement(scene, 'make the invoice discrepancy card taller; duplicate the invoice discrepancy card');

    expect(preview.patch.ops.some((op) => op.op === 'resize' && op.id === card.id)).toBe(true);
    expect(preview.patch.ops.some((op) => op.op === 'addNode')).toBe(true);
  });

  it('keeps swap objects joined across the and conjunction', () => {
    const scene = artifact();
    const preview = buildFeedbackRefinement(scene, 'swap the review queue and the ticket detail');
    expect(preview.patch.ops.filter((op) => op.op === 'move')).toHaveLength(2);
  });


  it('moves objects toward absolute canvas directions', () => {
    const scene = artifact();
    const list = scene.nodes.find((node) => node.role === 'list')!;
    const maxRight = Math.max(...scene.nodes.map((node) => node.bounds.x + node.bounds.width));
    const preview = buildFeedbackRefinement(scene, 'move the review queue to the right');

    const moveOp = preview.patch.ops.find((op) => op.op === 'move' && op.id === list.id);
    expect(moveOp && moveOp.op === 'move' ? moveOp.x : 0).toBeGreaterThan(list.bounds.x);
    const applied = applyPatch(scene, preview.patch);
    const moved = applied.nodes.find((node) => node.id === list.id)!;
    expect(moved.bounds.x + moved.bounds.width).toBeLessThanOrEqual(maxRight + 1);
  });

  it('resolves type-only references like the list', () => {
    const scene = artifact();
    const list = scene.nodes.find((node) => node.role === 'list')!;
    const preview = buildFeedbackRefinement(scene, 'make the list taller');
    expect(preview.patch.ops.some((op) => op.op === 'resize' && op.id === list.id)).toBe(true);
  });


  it('resolves search bar references to the search input', () => {
    const scene = artifact();
    const search = scene.nodes.find((node) => node.role === 'input')!;
    const preview = buildFeedbackRefinement(scene, 'delete the search bar');
    expect(preview.patch.ops.some((op) => op.op === 'remove' && op.id === search.id)).toBe(true);
  });

  it('renames the semantic object when a label is shared with captions', () => {
    const scene = artifact();
    const list = scene.nodes.find((node) => node.role === 'list')!;
    const preview = buildFeedbackRefinement(scene, 'rename "Review queue" to "Triage"');
    expect(preview.patch.ops.some((op) => op.op === 'set' && op.id === list.id)).toBe(true);
  });

  it('resizes both dimensions for bigger and smaller', () => {
    const scene = artifact();
    const detail = scene.nodes.find((node) => node.role === 'content.panel')!;
    const preview = buildFeedbackRefinement(scene, 'make the detail panel bigger');
    const resizeOp = preview.patch.ops.find((op) => op.op === 'resize' && op.id === detail.id);
    expect(resizeOp && resizeOp.op === 'resize' ? resizeOp.width : 0).toBeGreaterThan(detail.bounds.width);
    expect(resizeOp && resizeOp.op === 'resize' ? resizeOp.height : 0).toBeGreaterThan(detail.bounds.height);
  });

  it('adds typed controls with adjective labels to referenced parents', () => {
    const scene = artifact();
    const list = scene.nodes.find((node) => node.role === 'list')!;
    const preview = buildFeedbackRefinement(scene, 'add a filter dropdown to the review queue');

    const addOp = preview.patch.ops.find((op) => op.op === 'addNode');
    expect(addOp && addOp.op === 'addNode' ? addOp.node.role : '').toBe('dropdown');
    expect(addOp && addOp.op === 'addNode' ? addOp.node.label : '').toBe('Filter');
    expect(addOp && addOp.op === 'addNode' ? addOp.node.parentId : '').toBe(list.id);
  });


  it('interprets should-be phrasing as resize feedback', () => {
    const scene = artifact();
    const detail = scene.nodes.find((node) => node.role === 'content.panel')!;
    const preview = buildFeedbackRefinement(scene, 'the detail panel should be bigger');
    expect(preview.patch.ops.some((op) => op.op === 'resize' && op.id === detail.id)).toBe(true);
  });


  it('does not orphan controls added to a container removed in the same feedback', () => {
    const scene = artifact();
    const before = scene.nodes.length;
    const preview = buildFeedbackRefinement(scene, 'remove the customer context panel and add a button labeled Archive to the customer context panel');

    if (preview.patch.ops.length > 0) {
      const applied = applyPatch(scene, preview.patch);
      const archive = applied.nodes.find((node) => node.label === 'Archive');
      if (archive) {
        expect(applied.nodes.some((node) => node.id === archive.parentId)).toBe(true);
      }
      expect(applied.nodes.length).toBeLessThanOrEqual(before + 1);
    }
  });


  it('rejects moving an object relative to itself', () => {
    const preview = buildFeedbackRefinement(artifact(), 'move the search below the search');
    expect(preview.patch.ops).toHaveLength(0);
    expect(preview.uncertainty.length).toBeGreaterThan(0);
  });


  it('duplicates a container with its descendants', () => {
    const scene = artifact();
    const list = scene.nodes.find((node) => node.role === 'list')!;
    const children = scene.nodes.filter((node) => node.parentId === list.id);
    expect(children.length).toBeGreaterThan(0);
    const before = scene.nodes.length;
    const preview = buildFeedbackRefinement(scene, 'duplicate the review queue');

    const applied = applyPatch(scene, preview.patch);
    expect(applied.nodes.length).toBe(before + 1 + children.length);
    const copy = applied.nodes.find((node) => node.id !== list.id && node.label === list.label && node.role === 'list')!;
    const copiedChildren = applied.nodes.filter((node) => node.parentId === copy.id);
    expect(copiedChildren.length).toBe(children.length);
  });


  it('resolves ordinal references in visual order', () => {
    const scene = artifact();
    const cards = scene.nodes.filter((node) => node.role === 'card').sort((a, b) => a.bounds.y - b.bounds.y || a.bounds.x - b.bounds.x);
    expect(cards.length).toBeGreaterThanOrEqual(2);
    const preview = buildFeedbackRefinement(scene, 'remove the second card');

    expect(preview.patch.ops.some((op) => op.op === 'remove' && op.id === cards[1].id)).toBe(true);
    expect(preview.patch.ops.some((op) => op.op === 'remove' && op.id === cards[0].id)).toBe(false);
  });

  it('resolves the last ordinal reference', () => {
    const scene = artifact();
    const cards = scene.nodes.filter((node) => node.role === 'card').sort((a, b) => a.bounds.y - b.bounds.y || a.bounds.x - b.bounds.x);
    const preview = buildFeedbackRefinement(scene, 'make the last card taller');

    expect(preview.patch.ops.some((op) => op.op === 'resize' && op.id === cards[cards.length - 1].id)).toBe(true);
  });


  it('connects two referenced objects with a flow edge', () => {
    const scene = artifact();
    const before = scene.edges.length;
    const preview = buildFeedbackRefinement(scene, 'connect the close button to the review queue');

    const edgeOp = preview.patch.ops.find((op) => op.op === 'addEdge');
    expect(edgeOp).toBeTruthy();
    const applied = applyPatch(scene, preview.patch);
    expect(applied.edges.length).toBe(before + 1);
    const closeBtn = scene.nodes.find((node) => node.role === 'button' && node.label === 'Close')!;
    const list = scene.nodes.find((node) => node.role === 'list')!;
    expect(applied.edges.some((edge) => edge.fromId === closeBtn.id && edge.toId === list.id)).toBe(true);
  });

  it('does not duplicate an existing connection', () => {
    const scene = artifact();
    const preview = buildFeedbackRefinement(scene, 'connect the close button to the review queue');
    const applied = applyPatch(scene, preview.patch);
    const second = buildFeedbackRefinement(applied, 'connect the close button to the review queue');
    expect(second.patch.ops.filter((op) => op.op === 'addEdge')).toHaveLength(0);
  });


  it('removes a flow edge referenced by its endpoints', () => {
    const scene = artifact();
    const connected = applyPatch(scene, buildFeedbackRefinement(scene, 'connect the close button to the review queue').patch);
    expect(connected.edges.length).toBe(scene.edges.length + 1);
    const preview = buildFeedbackRefinement(connected, 'remove the arrow from the close button to the review queue');

    expect(preview.patch.ops.some((op) => op.op === 'remove')).toBe(true);
    const applied = applyPatch(connected, preview.patch);
    expect(applied.edges.length).toBe(scene.edges.length);
  });

  it('stays silent when no such edge exists', () => {
    const preview = buildFeedbackRefinement(artifact(), 'remove the arrow from the search to the title');
    expect(preview.patch.ops).toHaveLength(0);
  });


  it('resolves the title as the document title among panel titles', () => {
    const scene = artifact();
    const docTitle = scene.nodes.find((node) => node.role === 'doc.title' && node.label === scene.title)!;
    const search = scene.nodes.find((node) => node.role === 'input')!;
    const preview = buildFeedbackRefinement(scene, 'move the search below the title');

    expect(preview.patch.ops.some((op) => op.op === 'move' && op.id === search.id)).toBe(true);
    expect(docTitle).toBeTruthy();
  });

  it('applies plural type references to every matching object', () => {
    const scene = artifact();
    const cards = scene.nodes.filter((node) => node.role === 'card');
    expect(cards.length).toBeGreaterThanOrEqual(2);
    const preview = buildFeedbackRefinement(scene, 'make the cards taller');

    const resized = preview.patch.ops.filter((op) => op.op === 'resize').map((op) => op.id);
    for (const card of cards) expect(resized).toContain(card.id);
  });

  it('renames without quotes when the to separator is present', () => {
    const scene = artifact();
    const closeBtn = scene.nodes.find((node) => node.role === 'button' && node.label === 'Close')!;
    const preview = buildFeedbackRefinement(scene, 'rename Close to Close ticket');

    expect(preview.patch.ops.some((op) => op.op === 'set' && op.id === closeBtn.id)).toBe(true);
    const applied = applyPatch(scene, preview.patch);
    expect(applied.nodes.find((node) => node.id === closeBtn.id)!.label).toBe('Close ticket');
  });


  it('removes every matching object for plural type references', () => {
    const scene = artifact();
    const cards = scene.nodes.filter((node) => node.role === 'card');
    const preview = buildFeedbackRefinement(scene, 'delete the cards');

    const removed = preview.patch.ops.filter((op) => op.op === 'remove').map((op) => op.id);
    for (const card of cards) expect(removed).toContain(card.id);
  });


  it('moves an object into a referenced container', () => {
    const scene = artifact();
    const closeBtn = scene.nodes.find((node) => node.role === 'button' && node.label === 'Close')!;
    const list = scene.nodes.find((node) => node.role === 'list')!;
    const preview = buildFeedbackRefinement(scene, 'move the close button into the review queue');

    expect(preview.patch.ops.some((op) => op.op === 'set' && op.id === closeBtn.id && op.field === 'parentId')).toBe(true);
    const applied = applyPatch(scene, preview.patch);
    const moved = applied.nodes.find((node) => node.id === closeBtn.id)!;
    expect(moved.parentId).toBe(list.id);
  });

  it('rejects moving a container into itself or its descendant', () => {
    const scene = artifact();
    const preview = buildFeedbackRefinement(scene, 'move the review queue into the review queue');
    expect(preview.patch.ops).toHaveLength(0);
  });

  it('reparenting patch rejects cycles at apply time', () => {
    const scene = artifact();
    const list = scene.nodes.find((node) => node.role === 'list')!;
    const card = scene.nodes.find((node) => node.parentId === list.id)!;
    expect(() => applyPatch(scene, {
      baseRev: scene.rev,
      ops: [{ op: 'set', id: list.id, field: 'parentId', value: card.id }]
    })).toThrow();
  });


  it('translates descendants when reparenting a container', () => {
    const scene = artifact();
    const sidePanel = scene.nodes.find((node) => node.label === 'Customer context')!;
    const detailPanel = scene.nodes.find((node) => node.role === 'content.panel')!;
    const children = scene.nodes.filter((node) => node.parentId === sidePanel.id);
    expect(children.length).toBeGreaterThan(0);
    const child = children[0];
    const preview = buildFeedbackRefinement(scene, 'move the customer context panel into the ticket detail panel');

    const applied = applyPatch(scene, preview.patch);
    const movedContainer = applied.nodes.find((node) => node.id === sidePanel.id)!;
    const movedChild = applied.nodes.find((node) => node.id === child.id)!;
    expect(movedChild.bounds.x - child.bounds.x).toBe(movedContainer.bounds.x - sidePanel.bounds.x);
    expect(movedChild.bounds.y - child.bounds.y).toBe(movedContainer.bounds.y - sidePanel.bounds.y);
    expect(detailPanel).toBeTruthy();
  });


  it('does not reparent into a container removed by the same feedback', () => {
    const scene = artifact();
    const closeBtn = scene.nodes.find((node) => node.role === 'button' && node.label === 'Close')!;
    const preview = buildFeedbackRefinement(scene, 'move the close button into the customer context panel and remove the customer context panel');

    const applied = applyPatch(scene, preview.patch);
    const archive = applied.nodes.find((node) => node.id === closeBtn.id);
    if (archive) {
      const parentGone = !applied.nodes.some((node) => node.id === archive.parentId);
      expect(parentGone).toBe(false);
    }
  });


  it('splits compound instructions at and-then conjunctions', () => {
    const scene = artifact();
    const closeBtn = scene.nodes.find((node) => node.role === 'button' && node.label === 'Close')!;
    const preview = buildFeedbackRefinement(scene, 'make the review queue taller and then remove the close button');

    expect(preview.patch.ops.some((op) => op.op === 'resize')).toBe(true);
    expect(preview.patch.ops.some((op) => op.op === 'remove' && op.id === closeBtn.id)).toBe(true);
  });


  it('splits comma-separated instructions at verb boundaries', () => {
    const scene = artifact();
    const closeBtn = scene.nodes.find((node) => node.role === 'button' && node.label === 'Close')!;
    const search = scene.nodes.find((node) => node.role === 'input')!;
    const preview = buildFeedbackRefinement(scene, 'remove the close button, move the search below the review queue');

    expect(preview.patch.ops.some((op) => op.op === 'remove' && op.id === closeBtn.id)).toBe(true);
    expect(preview.patch.ops.some((op) => op.op === 'move' && op.id === search.id)).toBe(true);
  });

  it('ignores trailing courtesy words', () => {
    const scene = artifact();
    const list = scene.nodes.find((node) => node.role === 'list')!;
    const preview = buildFeedbackRefinement(scene, 'could you make the review queue taller please');
    expect(preview.patch.ops.some((op) => op.op === 'resize' && op.id === list.id)).toBe(true);
  });


  it('interprets resize verb synonyms', () => {
    const scene = artifact();
    const detail = scene.nodes.find((node) => node.role === 'content.panel')!;
    const shrunk = buildFeedbackRefinement(scene, 'shrink the detail panel');
    const shrinkOp = shrunk.patch.ops.find((op) => op.op === 'resize' && op.id === detail.id);
    expect(shrinkOp && shrinkOp.op === 'resize' ? shrinkOp.width : detail.bounds.width).toBeLessThan(detail.bounds.width);

    const list = scene.nodes.find((node) => node.role === 'list')!;
    const widened = buildFeedbackRefinement(scene, 'widen the review queue');
    const widenOp = widened.patch.ops.find((op) => op.op === 'resize' && op.id === list.id);
    expect(widenOp && widenOp.op === 'resize' ? widenOp.width : 0).toBeGreaterThan(list.bounds.width);
  });

  it('removes multiple objects joined by and', () => {
    const scene = artifact();
    const closeBtn = scene.nodes.find((node) => node.role === 'button' && node.label === 'Close')!;
    const search = scene.nodes.find((node) => node.role === 'input')!;
    const preview = buildFeedbackRefinement(scene, 'remove the close button and the search');

    expect(preview.patch.ops.some((op) => op.op === 'remove' && op.id === closeBtn.id)).toBe(true);
    expect(preview.patch.ops.some((op) => op.op === 'remove' && op.id === search.id)).toBe(true);
  });


  it('interprets observational too-adjective feedback as resize intent', () => {
    const scene = artifact();
    const detail = scene.nodes.find((node) => node.role === 'content.panel')!;
    const narrow = buildFeedbackRefinement(scene, 'the detail panel is too narrow');
    expect(narrow.patch.ops.some((op) => op.op === 'resize' && op.id === detail.id && op.width > detail.bounds.width)).toBe(true);

    const cards = scene.nodes.filter((node) => node.role === 'card');
    const small = buildFeedbackRefinement(scene, 'the cards are too small');
    expect(small.patch.ops.filter((op) => op.op === 'resize').length).toBeGreaterThanOrEqual(cards.length - 1);
  });

  it('maps too-big and too-tall observations to shrinking', () => {
    const scene = artifact();
    const list = scene.nodes.find((node) => node.role === 'list')!;
    const preview = buildFeedbackRefinement(scene, 'the review queue looks too tall');
    expect(preview.patch.ops.some((op) => op.op === 'resize' && op.id === list.id && op.height < list.bounds.height)).toBe(true);
  });


  it('never resolves pronouns or bare references', () => {
    const scene = artifact();
    for (const probe of ['remove it', 'delete this', 'remove that', 'delete them']) {
      const preview = buildFeedbackRefinement(scene, probe);
      expect(preview.patch.ops, probe).toHaveLength(0);
    }
  });

  it('does not substring-match fragments inside longer words', () => {
    const scene = artifact();
    const preview = buildFeedbackRefinement(scene, 'remove the prior');
    expect(preview.patch.ops).toHaveLength(0);
  });


  it('interprets plural observational verb forms', () => {
    const scene = artifact();
    const cards = scene.nodes.filter((node) => node.role === 'card');
    const preview = buildFeedbackRefinement(scene, 'the cards look cramped');
    expect(preview.patch.ops.filter((op) => op.op === 'resize').length).toBeGreaterThanOrEqual(cards.length - 1);
  });

  it('interprets removal synonyms get rid of and take out', () => {
    const scene = artifact();
    const closeBtn = scene.nodes.find((node) => node.role === 'button' && node.label === 'Close')!;
    for (const text of ['get rid of the close button', 'take out the close button']) {
      const preview = buildFeedbackRefinement(scene, text);
      expect(preview.patch.ops.some((op) => op.op === 'remove' && op.id === closeBtn.id), text).toBe(true);
    }
  });

  it('interprets positional should-be feedback as move intent', () => {
    const scene = artifact();
    const search = scene.nodes.find((node) => node.role === 'input')!;
    const list = scene.nodes.find((node) => node.role === 'list')!;
    const preview = buildFeedbackRefinement(scene, 'the search should be below the review queue');

    expect(preview.patch.ops.some((op) => op.op === 'move' && op.id === search.id)).toBe(true);
    const applied = applyPatch(scene, preview.patch);
    const moved = applied.nodes.find((node) => node.id === search.id)!;
    expect(moved.bounds.y).toBeGreaterThanOrEqual(list.bounds.y + list.bounds.height - 1);
  });

  it('interprets desire phrasing for resize intent', () => {
    const scene = artifact();
    const list = scene.nodes.find((node) => node.role === 'list')!;
    const preview = buildFeedbackRefinement(scene, 'I want the review queue to be wider');
    expect(preview.patch.ops.some((op) => op.op === 'resize' && op.id === list.id && op.width > list.bounds.width)).toBe(true);
  });


  it('resizes multiple objects joined by and with per-object directions', () => {
    const scene = artifact();
    const list = scene.nodes.find((node) => node.role === 'list')!;
    const detail = scene.nodes.find((node) => node.role === 'content.panel')!;
    const preview = buildFeedbackRefinement(scene, 'make the review queue bigger and the detail panel smaller');

    const listOp = preview.patch.ops.find((op) => op.op === 'resize' && op.id === list.id);
    const detailOp = preview.patch.ops.find((op) => op.op === 'resize' && op.id === detail.id);
    expect(listOp && listOp.op === 'resize' ? listOp.width : 0).toBeGreaterThan(list.bounds.width);
    expect(detailOp && detailOp.op === 'resize' ? detailOp.width : detail.bounds.width * 2).toBeLessThan(detail.bounds.width);
  });

  it('interprets shift as a move synonym', () => {
    const scene = artifact();
    const list = scene.nodes.find((node) => node.role === 'list')!;
    const preview = buildFeedbackRefinement(scene, 'shift the review queue to the left');
    expect(preview.patch.ops.some((op) => op.op === 'move' && op.id === list.id)).toBe(true);
  });


  it('interprets should-connect phrasing as connect intent', () => {
    const scene = artifact();
    const escalate = scene.nodes.find((node) => node.role === 'button' && node.label.startsWith('Escalate'))!;
    const list = scene.nodes.find((node) => node.role === 'list')!;
    const preview = buildFeedbackRefinement(scene, 'the escalate button should connect to the review queue');

    expect(preview.patch.ops.some((op) => op.op === 'addEdge')).toBe(true);
    const applied = applyPatch(scene, preview.patch);
    expect(applied.edges.some((edge) => edge.fromId === escalate.id && edge.toId === list.id)).toBe(true);
  });


  it('interprets put as a move synonym', () => {
    const scene = artifact();
    const search = scene.nodes.find((node) => node.role === 'input')!;
    const list = scene.nodes.find((node) => node.role === 'list')!;
    const preview = buildFeedbackRefinement(scene, 'put the search below the review queue');

    expect(preview.patch.ops.some((op) => op.op === 'move' && op.id === search.id)).toBe(true);
    const applied = applyPatch(scene, preview.patch);
    const moved = applied.nodes.find((node) => node.id === search.id)!;
    expect(moved.bounds.y).toBeGreaterThanOrEqual(list.bounds.y + list.bounds.height - 1);
  });

  it('interprets not-needed negation as removal', () => {
    const scene = artifact();
    const closeBtn = scene.nodes.find((node) => node.role === 'button' && node.label === 'Close')!;
    for (const text of ['we do not need the close button', "we don't need the close button"]) {
      const preview = buildFeedbackRefinement(scene, text);
      expect(preview.patch.ops.some((op) => op.op === 'remove' && op.id === closeBtn.id), text).toBe(true);
    }
  });

  it('interprets lose and drop as removal synonyms', () => {
    const scene = artifact();
    const closeBtn = scene.nodes.find((node) => node.role === 'button' && node.label === 'Close')!;
    for (const text of ['can we lose the close button', 'drop the close button']) {
      const preview = buildFeedbackRefinement(scene, text);
      expect(preview.patch.ops.some((op) => op.op === 'remove' && op.id === closeBtn.id), text).toBe(true);
    }
  });

  it('resolves positional references among same-type candidates', () => {
    const scene = artifact();
    const section = scene.nodes.find((node) => node.role === 'section')!;
    const detail = scene.nodes.find((node) => node.role === 'content.panel')!;
    const rightmost = section.bounds.x + section.bounds.width / 2 > detail.bounds.x + detail.bounds.width / 2 ? section : detail;
    const leftmost = rightmost === section ? detail : section;
    const right = buildFeedbackRefinement(scene, 'the panel on the right is too narrow');
    expect(right.patch.ops.some((op) => op.op === 'resize' && op.id === rightmost.id)).toBe(true);
    const left = buildFeedbackRefinement(scene, 'the panel on the left is too narrow');
    expect(left.patch.ops.some((op) => op.op === 'resize' && op.id === leftmost.id)).toBe(true);
  });

  it('interprets swap-the-positions-of phrasing', () => {
    const scene = artifact();
    const preview = buildFeedbackRefinement(scene, 'swap the positions of the review queue and the ticket detail');
    expect(preview.patch.ops.filter((op) => op.op === 'move').length).toBeGreaterThanOrEqual(2);
  });


  it('adds controls to structural containers like the header', () => {
    const scene = artifact();
    const header = scene.nodes.find((node) => node.role === 'navigation.header')!;
    const preview = buildFeedbackRefinement(scene, 'add a button labeled Export to the header');
    const addOp = preview.patch.ops.find((op) => op.op === 'addNode');
    expect(addOp).toBeTruthy();
    const applied = applyPatch(scene, preview.patch);
    const added = applied.nodes.find((node) => node.label === 'Export');
    expect(added).toBeTruthy();
    expect(added!.parentId).toBe(header.id);
  });

  it('resolves the sidebar as a type reference', () => {
    const scene = artifact();
    const sidebar = scene.nodes.find((node) => node.role === 'navigation.sidebar')!;
    const preview = buildFeedbackRefinement(scene, 'add a button labeled Filters to the sidebar');
    const applied = applyPatch(scene, preview.patch);
    const added = applied.nodes.find((node) => node.label === 'Filters');
    expect(added).toBeTruthy();
    expect(added!.parentId).toBe(sidebar.id);
  });


  it('resolves column references to top-level kanban cards', () => {
    const scene = generateProjectArtifact('kanban board for hiring pipeline');
    const columns = scene.nodes.filter((node) => node.role === 'card' && node.parentId === scene.nodes.find((n) => n.role === 'content.main')?.id);
    expect(columns.length).toBeGreaterThan(1);
    const first = [...columns].sort((a, b) => a.bounds.x - b.bounds.x)[0];
    const preview = buildFeedbackRefinement(scene, 'remove the first column');
    expect(preview.patch.ops.some((op) => op.op === 'remove' && op.id === first.id)).toBe(true);

    const wide = buildFeedbackRefinement(scene, 'make the columns wider');
    expect(wide.patch.ops.filter((op) => op.op === 'resize').length).toBe(columns.length);
  });


  it('never deletes move targets mentioned after removal conjunctions', () => {
    const scene = artifact();
    const list = scene.nodes.find((node) => node.role === 'list')!;
    const closeBtn = scene.nodes.find((node) => node.role === 'button' && node.label === 'Close')!;
    const search = scene.nodes.find((node) => node.role === 'input')!;
    const preview = buildFeedbackRefinement(scene, 'remove the close button and put the search below the review queue');
    const applied = applyPatch(scene, preview.patch);

    expect(applied.nodes.some((node) => node.id === list.id)).toBe(true);
    expect(applied.nodes.some((node) => node.id === closeBtn.id)).toBe(false);
    expect(applied.nodes.some((node) => node.id === search.id)).toBe(true);
    expect(preview.patch.ops.some((op) => op.op === 'move' && op.id === search.id)).toBe(true);
  });

  it('splits compound observational complaints', () => {
    const scene = artifact();
    const detail = scene.nodes.find((node) => node.role === 'content.panel')!;
    const preview = buildFeedbackRefinement(scene, 'the cards look cramped and the detail panel is too narrow');
    expect(preview.patch.ops.some((op) => op.op === 'resize' && op.id === detail.id)).toBe(true);
    expect(preview.patch.ops.filter((op) => op.op === 'resize').length).toBeGreaterThanOrEqual(2);
  });

  it('splits at synonym verb boundaries in compounds', () => {
    const scene = artifact();
    const list = scene.nodes.find((node) => node.role === 'list')!;
    const closeBtn = scene.nodes.find((node) => node.role === 'button' && node.label === 'Close')!;
    const preview = buildFeedbackRefinement(scene, 'shift the review queue to the right and drop the close button');
    expect(preview.patch.ops.some((op) => op.op === 'move' && op.id === list.id)).toBe(true);
    expect(preview.patch.ops.some((op) => op.op === 'remove' && op.id === closeBtn.id)).toBe(true);
  });


  it('resolves short noun-phrase synonyms like search box', () => {
    const scene = artifact();
    const search = scene.nodes.find((node) => node.role === 'input')!;
    const preview = buildFeedbackRefinement(scene, 'move the search box below the review queue');
    expect(preview.patch.ops.some((op) => op.op === 'move' && op.id === search.id)).toBe(true);
  });


  it('clamps repeated widening at the parent layout edge', () => {
    let scene = artifact();
    const section = scene.nodes.find((node) => node.role === 'section')!;
    const main = scene.nodes.find((node) => node.role === 'content.main')!;
    const mainRight = main.bounds.x + main.bounds.width;
    for (let i = 0; i < 5; i += 1) {
      const preview = buildFeedbackRefinement(scene, 'widen the customer context panel');
      if (preview.patch.ops.length === 0) break;
      scene = applyPatch(scene, preview.patch);
    }
    const widened = scene.nodes.find((node) => node.id === section.id)!;
    expect(widened.bounds.x + widened.bounds.width).toBeLessThanOrEqual(mainRight);
  });


  it('never widens into a left sibling when absorbing space', () => {
    let scene = artifact();
    const section = scene.nodes.find((node) => node.role === 'section')!;
    const detail = scene.nodes.find((node) => node.role === 'content.panel')!;
    const detailRight = detail.bounds.x + detail.bounds.width;
    for (let i = 0; i < 5; i += 1) {
      const preview = buildFeedbackRefinement(scene, 'widen the customer context panel');
      if (preview.patch.ops.length === 0) break;
      scene = applyPatch(scene, preview.patch);
    }
    const widened = scene.nodes.find((node) => node.id === section.id)!;
    expect(widened.bounds.x).toBeGreaterThanOrEqual(detailRight);
  });


  it('keeps absolute moves inside the parent container', () => {
    const scene = artifact();
    const list = scene.nodes.find((node) => node.role === 'list')!;
    const parent = scene.nodes.find((node) => node.id === list.parentId)!;
    const bottom = buildFeedbackRefinement(scene, 'move the review queue to the bottom');
    const appliedBottom = applyPatch(scene, bottom.patch);
    const movedBottom = appliedBottom.nodes.find((node) => node.id === list.id)!;
    expect(movedBottom.bounds.y + movedBottom.bounds.height).toBeLessThanOrEqual(parent.bounds.y + parent.bounds.height);

    const right = buildFeedbackRefinement(scene, 'move the review queue to the right');
    const appliedRight = applyPatch(scene, right.patch);
    const movedRight = appliedRight.nodes.find((node) => node.id === list.id)!;
    expect(movedRight.bounds.x + movedRight.bounds.width).toBeLessThanOrEqual(parent.bounds.x + parent.bounds.width);
  });


  it('fits reparented nodes within the target container interior', () => {
    const scene = artifact();
    const list = scene.nodes.find((node) => node.role === 'list')!;
    const section = scene.nodes.find((node) => node.role === 'section')!;
    const preview = buildFeedbackRefinement(scene, 'move the review queue into the customer context panel');
    const applied = applyPatch(scene, preview.patch);
    const moved = applied.nodes.find((node) => node.id === list.id)!;

    expect(moved.parentId).toBe(section.id);
    expect(moved.bounds.x).toBeGreaterThanOrEqual(section.bounds.x);
    expect(moved.bounds.x + moved.bounds.width).toBeLessThanOrEqual(section.bounds.x + section.bounds.width);
    expect(moved.bounds.y).toBeGreaterThanOrEqual(section.bounds.y);
    expect(moved.bounds.y + moved.bounds.height).toBeLessThanOrEqual(section.bounds.y + section.bounds.height);
  });

});
