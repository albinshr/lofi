// Run with tests/browser/run.mjs on a fresh board.
(async () => {
  const scene = () => {
    const { pages, activePageId } = JSON.parse(localStorage.getItem('wireframe.pages.v1'));
    return pages.find(p => p.id === activePageId).artifact;
  };
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  const host = window.wireframeHost;

  check((await host.importScene({
    title: 'Approval safety',
    nodes: [{ id: 'cta', role: 'button', label: 'Go', x: 24, y: 24, width: 120, height: 44 }]
  })).ok, 'import failed');
  check((await host.approve()).ok, 'initial approval failed');

  const compact = host.scene();
  const replacement = structuredClone(compact);
  replacement.title = 'Changed title without approval';
  const staged = await host.stagePatch({ baseRev: compact.rev, ops: [{ op: 'replaceArtifact', artifact: replacement }] }, { note: 'title-only replacement' });
  check(staged.ok, `title-only replacement did not stage: ${staged.message}`);
  check((await host.applyPreview()).ok, 'title-only replacement did not apply');
  check(scene().title === 'Changed title without approval', 'title-only replacement did not change the working title');
  check(host.summary().versions.workingCopyMatchesApproved === false, 'summary still reports clean approval after artifact-level edit');
  const refused = await host.implementationHandoff();
  check(!refused.ok && refused.message.includes('unapproved changes'), `artifact-level dirty handoff was not refused: ${refused.message}`);

  check((await host.approve()).ok, 'reapproval after artifact-level edit failed');
  const handoff = await host.implementationHandoff();
  check(handoff.ok && handoff.markdown.includes('Changed title without approval'), 'reapproved artifact-level handoff failed');

  if (failures.length) throw new Error(failures.join('; '));
  return 'approval-safety regression checks passed';
})()
