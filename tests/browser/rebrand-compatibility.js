// Verifies wireframe's primary public surface plus the lofi compatibility aliases.
(async () => {
  const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  const host = window.wireframeHost;

  check(host?.format === 'wireframe-host-api/v1', 'primary wireframe host bridge missing');
  check(window.lofiHost === host, 'lofiHost is not aliased to wireframeHost');
  check(window.lofiHost?.viewport()?.size?.width > 0, 'legacy host alias cannot read the viewport');

  const wireframeScene = document.querySelector('[data-wireframe-scene="true"]');
  const lofiScene = document.querySelector('[data-lofi-scene="true"]');
  check(Boolean(wireframeScene), 'data-wireframe-scene missing');
  check(lofiScene === wireframeScene, 'lofi scene data attribute is not preserved on the SVG');

  const background = () => getComputedStyle(document.body).backgroundColor;
  const initialBackground = background();
  document.documentElement.style.setProperty('--wf-color-outside', 'rgb(1, 2, 3)');
  check(background() === 'rgb(1, 2, 3)', `--wf color token did not apply: ${background()}`);
  document.documentElement.style.removeProperty('--wf-color-outside');
  check(background() === initialBackground, 'theme variables did not restore after the compatibility check');

  document.querySelector('[aria-label="Choose screen type"]').click();
  await settle();
  document.querySelector('[data-screen-menu-item="mobile"]').click();
  await settle();
  const scene = () => {
    const { pages, activePageId } = JSON.parse(localStorage.getItem('wireframe.pages.v1'));
    return pages.find(p => p.id === activePageId).artifact;
  };
  const beforeCopyCount = scene().nodes.length;
  const copyTransfer = new DataTransfer();
  window.dispatchEvent(new ClipboardEvent('copy', { bubbles: true, cancelable: true, clipboardData: copyTransfer }));
  const copiedText = copyTransfer.getData('text/plain');
  check(copiedText.includes('wireframe-clipboard/v1'), 'copy did not write the wireframe clipboard payload');
  check(copyTransfer.getData('application/x-wireframe-scene') === copiedText, 'copy missing the wireframe clipboard MIME type');
  check(copyTransfer.getData('application/x-lofi-scene') === copiedText, 'copy missing the legacy lofi clipboard MIME type');

  const copiedCount = JSON.parse(copiedText).nodes.length;
  check(copiedCount > 0, 'copy did not include the selected screen fragment');
  const legacyText = copiedText.replace('wireframe-clipboard/v1', 'lofi-clipboard/v1');
  const pasteTransfer = new DataTransfer();
  pasteTransfer.setData('application/x-lofi-scene', legacyText);
  window.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: pasteTransfer }));
  await settle();
  check(scene().nodes.length === beforeCopyCount + copiedCount, `legacy clipboard paste produced ${scene().nodes.length} nodes, expected ${beforeCopyCount + copiedCount}`);

  if (failures.length) throw new Error(failures.join('; '));
  return 'rebrand compatibility checks passed';
})()
