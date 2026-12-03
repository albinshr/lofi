// Run on a fresh board, e.g. clear storage, reload, then:
// agent-browser eval --stdin < tests/browser/agent-loop.js
(async () => {
  const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const scene = () => {
    const { pages, activePageId } = JSON.parse(localStorage.getItem('wireframe.pages.v1'));
    return pages.find(p => p.id === activePageId).artifact;
  };
  const history = () => JSON.parse(localStorage.getItem('wireframe.version-history.v1'));
  const button = label => [...document.querySelectorAll('button')].find(entry => entry.textContent === label);
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  const host = window.wireframeHost;

  check(host?.format === 'wireframe-host-api/v1', 'host bridge missing');
  const liveViewport = host?.viewport();
  const viewportPacket = host?.packet('interpret', 'viewport');
  check(Number.isFinite(liveViewport?.world?.width), 'host viewport world bounds missing');
  check(viewportPacket?.projection?.mode === 'viewport', 'viewport packet mode missing');
  check(viewportPacket?.projection?.viewport?.width === liveViewport.world.width, 'viewport packet did not use live viewport bounds');
  check(Number.isFinite(host.summary()?.viewport?.world?.width), 'summary viewport bounds missing');
  check(!document.querySelector('.agent-panel'), 'embedded agent panel is still rendered');

  await host.generate('Train a small model and use evaluation feedback to choose the next experiment');
  await settle();
  check(scene().kind === 'ai-rd-system', `expected AI R&D artifact, got ${scene().kind}`);
  check(scene().nodes.some(node => node.role === 'ai.training-run'), 'generated diagram missing training run');
  check(scene().edges.some(edge => edge.role === 'ai.feeds-back'), 'generated diagram missing feedback edge');
  check(history()?.activeVersionId === 'v1', 'first generation did not create active v1');

  const staged = await host.stagePatch({ baseRev: scene().rev, ops: [] }, { inferredActions: ['inspect the scene without changing it'] });
  check(staged.ok, `stagePatch failed: ${staged.message}`);
  await settle();
  check(Boolean(document.querySelector('.preview-panel')), 'stagePatch did not show preview');
  check((await host.cancelPreview()).ok, 'cancelPreview failed');
  await settle();
  check(scene().rev === 0, `cancel preview mutated rev to ${scene().rev}`);

  await host.refine('add a metric');
  await settle();
  check(Boolean(document.querySelector('.preview-panel')), 'refine did not show preview');
  button('Apply preview').click();
  await settle();
  check(scene().nodes.some(node => node.role === 'ai.metric'), 'applied preview missing metric');
  check(history()?.versions.length === 2, `expected 2 versions, got ${history()?.versions.length}`);

  check((await host.previousVersion()).ok, 'previousVersion failed');
  await settle();
  check(history()?.activeVersionId === 'v1', 'previous navigation did not activate v1');
  await host.refine('add a checkpoint');
  await settle();
  button('Apply preview').click();
  await settle();
  check(history()?.versions.length === 3, 'branch from v1 did not preserve v2 and add v3');
  check(history()?.versions.at(-1).baseVersionId === 'v1', 'branch version did not use v1 as base');

  const unreviewedRevert = await host.revert();
  check(!unreviewedRevert.ok && unreviewedRevert.message.includes('compare mode'), `remote revert without visible compare was not refused: ${unreviewedRevert.message}`);
  check((await host.compare()).ok, 'compare failed');
  await settle();
  check(host.summary().compare.mode, 'compare mode did not activate');
  check((await host.revert()).ok, 'revert failed');
  await settle();
  check(history()?.activeVersionId === 'v1', 'revert did not activate compare base v1');
  check(history()?.versions.length === 3, 'revert deleted newer immutable versions');

  check((await host.nextVersion()).ok, 'first nextVersion failed');
  await settle();
  check((await host.nextVersion()).ok, 'second nextVersion failed');
  await settle();
  check(typeof host.approve === 'undefined', 'public host API exposes remote approval');
  check(typeof host.applyPreview === 'undefined', 'public host API exposes remote preview application');
  button('Approve')?.click();
  await settle();
  check(history()?.approvedVersionId, 'canvas approve control did not approve the active version');
  check(history()?.approvedVersionId === 'v3', `expected approved v3, got ${history()?.approvedVersionId}`);
  const handoff = await host.implementationHandoff();
  check(handoff.ok && handoff.markdown?.includes('Approved version: v3'), 'implementation handoff missing approved v3 brief');
  check(handoff.markdown?.includes('```wf\n!wf 1'), 'implementation handoff does not embed .wf scene');

  const beforeReplacement = scene().title;
  check((await host.generate('Mobile app for tracking habits')).ok, 'replacement generation failed');
  await settle();
  check(Boolean(document.querySelector('.preview-panel')), 'replacement generation did not stage preview');
  check(scene().title === beforeReplacement, 'replacement preview mutated artifact before apply');
  button('Apply preview').click();
  await settle();
  check(scene().kind === 'ui-wireframe', `expected UI wireframe replacement, got ${scene().kind}`);
  check(scene().template === 'mobile', `expected mobile template, got ${scene().template}`);
  check(scene().title === 'Mobile app for tracking habits', 'replacement did not update artifact title');

  document.querySelector('[aria-label="Choose screen type"]').click();
  await settle();
  document.querySelector('[data-screen-menu-item="mobile"]').click();
  await settle();
  const close = document.querySelector('[data-screen-close]');
  check(Boolean(close), 'mobile screen did not render close control');
  close?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  await settle();
  check(!scene().nodes.some(node => node.role === 'screen.mobile'), 'close control did not remove mobile screen');

  if (failures.length) throw new Error(failures.join('; '));
  return 'agent-loop regression checks passed';
})()
