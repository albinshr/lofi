// Verifies the type ramp split: chrome uses the system chrome font, while
// artifact ink (canvas text and the brand wordmark) keeps the hand font.
(async () => {
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

  const bodyFont = getComputedStyle(document.body).fontFamily;
  check(bodyFont.includes('Noteworthy'), `body does not use the hand font stack: ${bodyFont}`);

  const toolButton = document.querySelector('.tool-button');
  check(Boolean(toolButton), 'toolbar button missing');
  const toolbarFont = toolButton && getComputedStyle(toolButton).fontFamily;
  check(toolbarFont && !toolbarFont.includes('Noteworthy'), `toolbar should use the chrome font, got: ${toolbarFont}`);

  const emptyHeadline = document.querySelector('.empty-state h1');
  check(Boolean(emptyHeadline), 'empty-state headline missing');
  const headlineFont = emptyHeadline && getComputedStyle(emptyHeadline).fontFamily;
  check(headlineFont && !headlineFont.includes('Noteworthy'), `empty-state headline should use the chrome font, got: ${headlineFont}`);

  const emptyBrand = document.querySelector('.empty-brand');
  check(Boolean(emptyBrand), 'empty-state brand missing');
  check(emptyBrand && getComputedStyle(emptyBrand).fontFamily === bodyFont, `empty-state brand should keep the hand font: ${emptyBrand && getComputedStyle(emptyBrand).fontFamily} vs ${bodyFont}`);

  document.querySelector('[aria-label="Choose screen type"]').click();
  await settle();
  document.querySelector('[data-screen-menu-item="mobile"]').click();
  await settle();
  const sceneText = document.querySelector('.scene-svg text');
  check(Boolean(sceneText), 'scene text missing');
  check(sceneText && getComputedStyle(sceneText).fontFamily === bodyFont, `canvas font differs: ${sceneText && getComputedStyle(sceneText).fontFamily} vs ${bodyFont}`);

  if (failures.length) throw new Error(failures.join('; '));
  return 'typography regression checks passed';
})()
