// Verifies LoFi's primary public surface plus the wireframe compatibility aliases.
(async () => {
  const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  const host = window.lofiHost;

  check(host?.format === 'lofi-host-api/v1', 'primary LoFi host bridge missing');
  check(window.wireframeHost === host, 'wireframeHost is not aliased to lofiHost');
  check(window.wireframeHost?.viewport()?.size?.width > 0, 'legacy host alias cannot read the viewport');

  const lofiScene = document.querySelector('[data-lofi-scene="true"]');
  const wireframeScene = document.querySelector('[data-wireframe-scene="true"]');
  check(Boolean(lofiScene), 'data-lofi-scene missing');
  check(lofiScene === wireframeScene, 'wireframe scene data attribute is not preserved on the SVG');

  const background = () => getComputedStyle(document.body).backgroundColor;
  const initialBackground = background();
  document.documentElement.style.setProperty('--wf-color-outside', 'rgb(1, 2, 3)');
  check(background() === 'rgb(1, 2, 3)', `legacy --wf color alias did not apply: ${background()}`);
  document.documentElement.style.setProperty('--lf-color-outside', 'rgb(4, 5, 6)');
  check(background() === 'rgb(4, 5, 6)', `primary --lf color did not override --wf: ${background()}`);
  document.documentElement.style.removeProperty('--lf-color-outside');
  document.documentElement.style.removeProperty('--wf-color-outside');
  check(background() === initialBackground, 'theme variables did not restore after the compatibility check');

  document.querySelector('[aria-label="Add mobile screen"]').click();
  await settle();
  const scene = () => {
    const { pages, activePageId } = JSON.parse(localStorage.getItem('lofi.pages.v1'));
    return pages.find(p => p.id === activePageId).artifact;
  };
  const beforeCopyCount = scene().nodes.length;
  const copyTransfer = new DataTransfer();
  window.dispatchEvent(new ClipboardEvent('copy', { bubbles: true, cancelable: true, clipboardData: copyTransfer }));
  const copiedText = copyTransfer.getData('text/plain');
  check(copiedText.includes('lofi-clipboard/v1'), 'copy did not write the lofi clipboard payload');
  check(copyTransfer.getData('application/x-lofi-scene') === copiedText, 'copy missing the lofi clipboard MIME type');
  check(copyTransfer.getData('application/x-wireframe-scene') === copiedText, 'copy missing the legacy wireframe clipboard MIME type');

  const copiedCount = JSON.parse(copiedText).nodes.length;
  check(copiedCount > 0, 'copy did not include the selected screen fragment');
  const legacyText = copiedText.replace('lofi-clipboard/v1', 'wireframe-clipboard/v1');
  const pasteTransfer = new DataTransfer();
  pasteTransfer.setData('application/x-wireframe-scene', legacyText);
  window.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: pasteTransfer }));
  await settle();
  check(scene().nodes.length === beforeCopyCount + copiedCount, `legacy clipboard paste produced ${scene().nodes.length} nodes, expected ${beforeCopyCount + copiedCount}`);

  if (failures.length) throw new Error(failures.join('; '));
  return 'rebrand compatibility checks passed';
})()
