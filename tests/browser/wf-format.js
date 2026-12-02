// Run with tests/browser/run.mjs on a fresh board.
(async () => {
  const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const scene = () => {
    const { pages, activePageId } = JSON.parse(localStorage.getItem('wireframe.pages.v1'));
    return pages.find(p => p.id === activePageId).artifact;
  };
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  const host = window.wireframeHost;
  const clickControl = async (label) => {
    const target = [...document.querySelectorAll('button')].find((entry) => entry.textContent === label || entry.getAttribute('aria-label') === label);
    check(Boolean(target), `${label} control missing`);
    if (!target || target.disabled) return false;
    target.click();
    await settle();
    return true;
  };

  const source = [
    '!wf 1',
    'a|wf1|ui-wireframe|mobile|draft|0|Agent Scene|createdBy=agent|updatedBy=agent',
    'd|source=agent|confidence=.8',
    'n|screen|group|0|0|390|844|screen.mobile|Home||1',
    'n|input|box|24|120|342|48|input|Mobile input|screen|2',
    'n|cta|box|24|760|160|44|button|Add item|screen|3',
    'e|flow|arrow|cta|input|submits|'
  ].join('\n');

  const imported = await host.importWf(source);
  check(imported.ok, `.wf import failed: ${imported.message}`);
  await settle();

  const first = scene();
  check(first.title === 'Agent Scene', `.wf title mismatch: ${first.title}`);
  check(first.template === 'mobile', `.wf template mismatch: ${first.template}`);
  check(first.nodes.length === 3, `.wf node count ${first.nodes.length}, expected 3`);
  check(first.edges.length === 1, `.wf edge count ${first.edges.length}, expected 1`);
  check(first.nodes.find(node => node.id === 'input')?.parent === 'screen' || first.nodes.find(node => node.id === 'input')?.parentId === 'screen', 'parent relationship missing after .wf import');

  const exported = host.sceneWf();
  check(exported.startsWith('!wf 1\n'), 'host.sceneWf missing header');
  check(exported.includes('a|'), 'host.sceneWf missing artifact record');
  check(exported.includes('n|cta|box|24|760|160|44|button|Add item|screen|3'), 'host.sceneWf missing compact node record');
  check(exported.includes('e|flow|arrow|cta|input|submits|'), 'host.sceneWf missing connected edge record');
  check((exported.match(/source=agent/g) || []).length === 1, 'host.sceneWf repeats source=agent instead of using defaults');
  check(!exported.includes('rawStroke'), 'host.sceneWf leaked rawStroke');

  const updated = exported.replace('Add item', 'Save item').replace('n|cta|', 'n|cta2|').replace('arrow|cta|', 'arrow|cta2|');
  check(updated !== exported, 'test fixture did not change exported .wf');
  const staged = await host.importWf(updated);
  check(staged.ok, `.wf replacement staging failed: ${staged.message}`);
  await settle();
  const preview = host.summary().preview;
  check(Boolean(preview), '.wf replacement did not stage preview');
  check(preview?.recognizedInput?.some(text => text.includes('imported scene')), `.wf replacement input recognition missing: ${preview?.recognizedInput}`);

  check(await clickControl('Apply preview'), '.wf replacement apply control did not run');
  const second = scene();
  check(second.nodes.some(node => node.label === 'Save item'), 'updated .wf label missing after apply');
  check(second.nodes.some(node => node.id === 'cta2'), 'noncolliding semantic id cta2 missing after apply');
  check(host.summary().versions.count === 2, `.wf replacement version count ${host.summary().versions.count}, expected 2`);

  const editedRoundTrip = host.sceneWf().replace('Save item', 'Ship item');
  const stagedEdit = await host.replaceWf(editedRoundTrip);
  check(stagedEdit.ok, `.wf replacement round-trip failed: ${stagedEdit.message}`);
  await settle();
  check(host.summary().preview?.recognizedInput?.some(text => text.includes('.wf')), '.wf replacement round-trip missing .wf recognition');
  check(await clickControl('Apply preview'), '.wf replacement round-trip apply control did not run');
  await settle();
  const third = scene();
  check(third.nodes.some(node => node.id === 'cta2' && node.label === 'Ship item'), 'replaceWf did not preserve colliding semantic id cta2');
  const unchanged = await host.replaceWf(host.sceneWf());
  check(!unchanged.ok, 'unchanged .wf round-trip unexpectedly staged a no-effect patch');

  const malformed = await host.importWf('a|bad|ui-wireframe|mobile|draft|0|Bad');
  check(!malformed.ok, 'malformed .wf import unexpectedly succeeded');

  if (failures.length) throw new Error(failures.join('; '));
  return 'wf-format regression checks passed';
})()
