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
  const fill = async (input, value) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
  };
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };

  button('Try AI eval loop').click();
  await settle();
  check(scene().kind === 'ai-rd-system', `expected AI R&D artifact, got ${scene().kind}`);
  check(scene().nodes.some(node => node.role === 'ai.training-run'), 'generated diagram missing training run');
  check(scene().edges.some(edge => edge.role === 'ai.feeds-back'), 'generated diagram missing feedback edge');
  check(history()?.activeVersionId === 'v1', 'first generation did not create active v1');

  await fill(document.querySelectorAll('.agent-field input')[1], 'add a metric');
  button('Refine').click();
  await settle();
  check(Boolean(document.querySelector('.preview-panel')), 'refine did not show preview');
  button('Apply preview').click();
  await settle();
  check(scene().nodes.some(node => node.role === 'ai.metric'), 'applied preview missing metric');
  check(history()?.versions.length === 2, `expected 2 versions, got ${history()?.versions.length}`);

  document.querySelector('[aria-label="Previous version"]').click();
  await settle();
  check(history()?.activeVersionId === 'v1', 'previous navigation did not activate v1');
  await fill(document.querySelectorAll('.agent-field input')[1], 'add a checkpoint');
  button('Refine').click();
  await settle();
  button('Apply preview').click();
  await settle();
  check(history()?.versions.length === 3, 'branch from v1 did not preserve v2 and add v3');
  check(history()?.versions.at(-1).baseVersionId === 'v1', 'branch version did not use v1 as base');

  button('Compare').click();
  await settle();
  button('Revert').click();
  await settle();
  check(history()?.activeVersionId === 'v1', 'revert did not activate compare base v1');
  check(history()?.versions.length === 3, 'revert deleted newer immutable versions');

  document.querySelector('[aria-label="Next version"]').click();
  await settle();
  document.querySelector('[aria-label="Next version"]').click();
  await settle();
  button('Approve').click();
  await settle();
  check(history()?.approvedVersionId === 'v3', `expected approved v3, got ${history()?.approvedVersionId}`);
  check(!button('Copy handoff').disabled, 'approved handoff button is disabled');

  document.querySelector('[aria-label="Add mobile screen"]').click();
  await settle();
  const close = document.querySelector('[data-screen-close]');
  check(Boolean(close), 'mobile screen did not render close control');
  close?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  await settle();
  check(!scene().nodes.some(node => node.role === 'screen.mobile'), 'close control did not remove mobile screen');

  if (failures.length) throw new Error(failures.join('; '));
  return 'agent-loop regression checks passed';
})()
