// Run with Vite dev on a fresh board, e.g. clear storage, reload, then:
// agent-browser eval --stdin < tests/browser/image-import.js
(async () => {
  const scene = () => {
    const { pages, activePageId } = JSON.parse(localStorage.getItem('wireframe.pages.v1'));
    return pages.find(p => p.id === activePageId).artifact;
  };
  const history = () => JSON.parse(localStorage.getItem('wireframe.version-history.v1'));
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  const host = window.wireframeHost;
  const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const clickControl = async (label) => {
    let target;
    for (let attempt = 0; attempt < 20 && (!target || target.disabled); attempt += 1) {
      target = [...document.querySelectorAll('button')].find((entry) => entry.textContent === label || entry.getAttribute('aria-label') === label);
      if (!target || target.disabled) await settle();
    }
    check(Boolean(target), `${label} control missing`);
    if (!target || target.disabled) return false;
    target.click();
    await settle();
    return true;
  };

  const imageScene = {
    title: 'Habit tracker home',
    template: 'mobile',
    nodes: [
      { id: 'screen', primitive: 'group', role: 'screen.mobile', label: 'Home', x: 0, y: 0, width: 390, height: 844, zIndex: 1 },
      { id: 'title', type: 'text', role: 'doc.title', label: 'Habits', x: 24, y: 80, width: 160, height: 32, parentId: 'screen', zIndex: 2 },
      { id: 'list', role: 'list', label: 'Today', x: 24, y: 140, width: 342, height: 240, parentId: 'screen', zIndex: 2 },
      { id: 'add', role: 'button', label: 'Add habit', x: 24, y: 760, width: 160, height: 44, parentId: 'screen', zIndex: 2 },
      { id: 'question', type: 'text', role: 'doc.question', label: 'Sync with calendar?', x: 24, y: 420, width: 220, height: 24, parentId: 'screen', zIndex: 2 }
    ],
    edges: [{ fromId: 'add', toId: 'list', role: 'creates' }]
  };

  check(host?.format === 'wireframe-host-api/v1', 'host bridge missing');
  const imported = await host.importScene(imageScene);
  check(imported.ok, `image scene import failed: ${imported.message}`);
  check(scene().title === 'Habit tracker home', `awaited import did not persist scene title; got ${scene().title}`);
  check(scene().nodes.length === 5, `expected 5 image nodes, got ${scene().nodes.length}`);
  check(scene().template === 'mobile', `expected mobile template, got ${scene().template}`);
  check(scene().nodes.find(node => node.id === 'screen')?.zIndex === 1, 'image import did not preserve explicit zIndex');
  check(scene().nodes.find(node => node.id === 'add')?.parentId === 'screen', 'image import did not preserve parent links');
  check(scene().edges[0]?.fromId === 'add' && scene().edges[0]?.toId === 'list', 'image import did not preserve edge endpoints');
  check(history()?.activeVersionId === 'v1', 'image import did not create v1');

  const replacementScene = {
    title: 'Habit tracker detail',
    template: 'mobile',
    nodes: [
      { id: 'detail', role: 'card', label: 'Habit detail', x: 24, y: 120, width: 342, height: 280 },
      { id: 'done', role: 'button', label: 'Mark done', x: 24, y: 430, width: 160, height: 44 }
    ]
  };
  const beforeReplacement = scene().title;
  const staged = await host.importScene(replacementScene);
  check(staged.ok, `image replacement staging failed: ${staged.message}`);
  check(scene().title === beforeReplacement, 'image replacement mutated the scene before apply');
  check(host.summary().preview?.patchOps === 1, 'image replacement did not stage one replacement patch');
  check(await clickControl('Apply preview'), 'image replacement apply control did not run');
  check(scene().title === 'Habit tracker detail', `expected replacement title, got ${scene().title}`);
  check(history()?.activeVersionId === 'v2', `expected replacement v2, got ${history()?.activeVersionId}`);

  check(await clickControl('Approve version'), 'approval control after image import did not run');
  check(host.summary().versions.workingCopyMatchesApproved, 'approved image scene does not match working copy');
  const handoff = await host.implementationHandoff();
  check(handoff.ok, `implementation handoff failed: ${handoff.message}`);
  check(!handoff.markdown?.includes('Sync with calendar?'), 'replacement handoff leaked a question from the replaced scene');

  const doneId = scene().nodes.find(node => node.label === 'Mark done')?.id;
  check(Boolean(doneId), 'replacement scene missing Mark done button');
  const patched = await host.stagePatch({ baseRev: scene().rev, ops: [{ op: 'set', id: doneId, field: 'label', value: 'Complete' }] }, {
    recognizedInput: ['feedback: rename Mark done to Complete'],
    inferredActions: ['rename done to Complete'],
    affectedTargets: [doneId]
  });
  check(patched.ok, `post-approval patch staging failed: ${patched.message}`);
  check(await clickControl('Apply preview'), 'post-approval patch apply control did not run');
  check((scene().status ?? 'draft') === 'draft', `post-approval edit stayed ${scene().status} instead of draft`);
  check(!host.summary().versions.workingCopyMatchesApproved, 'summary does not report unapproved changes after approval');
  const staleHandoff = await host.implementationHandoff();
  check(!staleHandoff.ok && staleHandoff.message.includes('unapproved changes'), 'stale approved scene was handed off after unapproved edits');

  if (failures.length) throw new Error(failures.join('; '));
  return 'image-import regression checks passed';
})()
