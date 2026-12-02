// Run with tests/browser/run.mjs on a fresh board.
(async () => {
  const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const scene = () => {
    const { pages, activePageId } = JSON.parse(localStorage.getItem('wireframe.pages.v1'));
    return pages.find(p => p.id === activePageId).artifact;
  };
  const history = () => JSON.parse(localStorage.getItem('wireframe.version-history.v1'));
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  const host = window.wireframeHost;
  const button = label => [...document.querySelectorAll('button')].find(entry => entry.textContent === label);

  const imported = await host.importScene({
    title: 'Patch preview',
    nodes: [
      { id: 'cta', role: 'button', label: 'Go', x: 24, y: 24, width: 120, height: 44 },
      { id: 'panel', role: 'card', label: 'Details', x: 200, y: 24, width: 160, height: 80 },
      { id: 'owner', role: 'card', label: 'Owner', x: 420, y: 24, width: 120, height: 44 },
      { id: 'obsolete', role: 'card', label: 'Remove me', x: 24, y: 160, width: 120, height: 44 }
    ],
    edges: [{ id: 'flow', kind: 'arrow', label: '', from: { x: 144, y: 46 }, to: { x: 420, y: 46 } }]
  });
  check(imported.ok, `import failed: ${imported.message}`);
  await settle();
  const baseRev = scene().rev;
  const baseSnapshot = JSON.stringify(scene());

  const validNode = () => ({
    id: 'badge',
    primitive: 'box',
    role: 'badge',
    label: 'New',
    bounds: { x: 240, y: 160, width: 80, height: 32 },
    parentId: null,
    zIndex: 10,
    source: 'agent',
    status: 'draft',
    confidence: 0.9,
    style: { stroke: 'ink', fill: 'paper', strokeWidth: 2 },
    layout: { snapped: false, constraints: [] },
    intent: 'artifact'
  });
  const validEdge = () => ({
    id: 'addedFlow',
    kind: 'arrow',
    role: 'ui.opens',
    label: 'opens',
    fromId: 'badge',
    toId: 'owner',
    from: { x: 320, y: 176 },
    to: { x: 420, y: 46 },
    direction: 'forward',
    source: 'agent',
    status: 'draft',
    confidence: 0.9,
    intent: 'artifact'
  });
  const rejectPatch = async (patch, expected, name) => {
    const result = await host.stagePatch(patch, {});
    check(!result.ok && result.message.includes(expected), `${name} was not rejected at staging: ${result.message}`);
    check(JSON.stringify(scene()) === baseSnapshot, `${name} mutated the scene while rejecting`);
    check(scene().rev === baseRev, `${name} changed the rev while rejecting`);
    check(!document.querySelector('.preview-panel'), `${name} opened a preview while rejecting`);
  };

  await rejectPatch({ baseRev, ops: [{ op: 'move', id: 'cta', x: Number.NaN, y: 90 }] }, 'finite number', 'non-finite move');
  await rejectPatch({ baseRev, ops: [{ op: 'resize', id: 'panel', width: 220 }] }, 'finite number', 'missing resize height');
  const badNode = validNode();
  delete badNode.style;
  await rejectPatch({ baseRev, ops: [{ op: 'addNode', node: badNode }] }, 'style', 'addNode missing style');
  const badEdge = validEdge();
  badEdge.to.x = Infinity;
  await rejectPatch({ baseRev, ops: [{ op: 'addEdge', edge: badEdge }] }, 'finite number', 'addEdge non-finite endpoint');
  const badReplacement = structuredClone(host.scene());
  badReplacement.nodes[0].primitive = 'triangle';
  await rejectPatch({ baseRev, ops: [{ op: 'replaceArtifact', artifact: badReplacement }] }, 'primitive', 'replacement invalid primitive');

  const patch = {
    baseRev,
    ops: [
      { op: 'move', id: 'cta', x: 120, y: 90 },
      { op: 'resize', id: 'panel', width: 220, height: 110 },
      { op: 'set', id: 'cta', field: 'label', value: 'Continue' },
      { op: 'connect', edge: 'flow', from: 'cta', to: 'owner' },
      { op: 'addNode', node: validNode() },
      { op: 'addEdge', edge: validEdge() },
      { op: 'remove', id: 'obsolete' }
    ]
  };
  const staged = await host.stagePatch(patch, {
    inferredActions: ['move, relabel, connect, add, resize, and remove preview objects'],
    confidence: 0.9
  });
  check(staged.ok, `valid incremental patch did not stage: ${staged.message}`);
  await settle();
  check(Boolean(document.querySelector('[data-patch-preview="true"]')), 'incremental patch does not render a post-patch ghost layer');
  const ghostCta = document.querySelector('[data-patch-node="cta"]');
  check(ghostCta?.getAttribute('data-x') === '120' && ghostCta?.getAttribute('data-y') === '90', `cta ghost position ${ghostCta?.getAttribute('data-x')},${ghostCta?.getAttribute('data-y')}`);
  check(ghostCta?.getAttribute('data-label') === 'Continue', 'cta ghost does not show the post-patch label');
  const ghostPanel = document.querySelector('[data-patch-node="panel"]');
  check(ghostPanel?.getAttribute('data-width') === '220' && ghostPanel?.getAttribute('data-height') === '110', 'panel ghost does not show the post-patch size');
  check(Boolean(document.querySelector('[data-patch-node="badge"]')), 'added node missing from patch ghost');
  check(Boolean(document.querySelector('[data-patch-edge="addedFlow"]')), 'added edge missing from patch ghost');
  check(Boolean(document.querySelector('[data-patch-edge="flow"]')), 'connected edge missing from patch ghost');
  check(Boolean(document.querySelector('[data-patch-remove-node="obsolete"]')), 'removed node has no deletion marker');
  check(Boolean(document.querySelector('[data-preview-halo="cta"]')), 'affected move/relabel target has no ghost halo');
  check(scene().nodes.find(node => node.id === 'cta')?.bounds.x === 24, 'staged preview mutated cta before apply');
  check(scene().nodes.some(node => node.id === 'obsolete'), 'staged preview removed obsolete before apply');
  check(scene().rev === baseRev, `staged preview changed rev ${baseRev} → ${scene().rev}`);

  const malformedWhilePreviewActive = await host.stagePatch({ baseRev, ops: [{ op: 'move', id: 'cta', x: Infinity, y: 90 }] }, {});
  check(!malformedWhilePreviewActive.ok, 'malformed patch unexpectedly replaced the active preview');
  check(Boolean(document.querySelector('[data-patch-preview="true"]')), 'malformed staging cleared the active patch ghost');
  check(document.querySelector('[data-patch-node="cta"]')?.getAttribute('data-x') === '120', 'malformed staging replaced the active ghost');
  check(JSON.stringify(scene()) === baseSnapshot, 'malformed staging mutated the scene while a preview was active');

  button('Cancel preview')?.click();
  await settle();
  check(!document.querySelector('[data-patch-preview="true"]'), 'cancel left the patch ghost visible');
  check(JSON.stringify(scene()) === baseSnapshot, 'cancel mutated the scene');
  check(scene().rev === baseRev, 'cancel changed the rev');

  const restaged = await host.stagePatch(patch, {});
  check(restaged.ok, `restaging after cancel failed: ${restaged.message}`);
  await settle();
  button('Apply preview')?.click();
  await settle();
  const after = scene();
  const cta = after.nodes.find(node => node.id === 'cta');
  const panel = after.nodes.find(node => node.id === 'panel');
  const flow = after.edges.find(edge => edge.id === 'flow');
  check(cta?.bounds.x === 120 && cta?.bounds.y === 90 && cta?.label === 'Continue', 'applied result does not equal the move/relabel ghost');
  check(panel?.bounds.width === 220 && panel?.bounds.height === 110, 'applied result does not equal the resize ghost');
  check(flow?.fromId === 'cta' && flow?.toId === 'owner', 'applied result does not equal the connected-edge ghost');
  check(after.nodes.some(node => node.id === 'badge' && node.label === 'New'), 'applied result missing added node');
  check(after.edges.some(edge => edge.id === 'addedFlow' && edge.fromId === 'badge' && edge.toId === 'owner'), 'applied result missing added edge');
  check(!after.nodes.some(node => node.id === 'obsolete'), 'applied result did not remove obsolete');
  check(!document.querySelector('[data-patch-preview="true"]'), 'patch ghost remained after apply');

  const compared = await host.compare();
  check(compared.ok, `compare did not open: ${compared.message}`);
  await settle();
  check(host.summary().compare.side === 'previous', 'compare did not show the previous side first');
  const hiddenApproveButton = document.querySelector('[aria-label="Approve version"]');
  check(hiddenApproveButton?.disabled, 'canvas approve was not disabled while previous compare was visible');
  hiddenApproveButton?.click();
  await settle();
  check(history()?.approvedVersionId == null, 'disabled compare approve changed approval state');
  check(typeof host.approve === 'undefined', 'public host API exposes remote approval while compare is visible');
  await host.compare();
  await settle();
  check(host.summary().compare.side === 'current', 'compare did not cycle to the current side');
  const visibleApproveButton = document.querySelector('[aria-label="Approve version"]');
  check(!visibleApproveButton?.disabled, 'canvas approve is not enabled when the current compare side is visible');
  visibleApproveButton?.click();
  await settle();
  check(Boolean(history()?.approvedVersionId), 'canvas approve did not approve the current compare side');

  if (failures.length) throw new Error(failures.join('; '));
  return 'patch-preview visual correctness and safety checks passed';
})()
