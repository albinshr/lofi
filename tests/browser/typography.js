// Verifies the hand font is inherited consistently across chrome and artifact text.
(async () => {
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

  const bodyFont = getComputedStyle(document.body).fontFamily;
  check(bodyFont.includes('Noteworthy'), `body does not use the hand font stack: ${bodyFont}`);

  const toolButton = document.querySelector('.tool-button');
  check(Boolean(toolButton), 'toolbar button missing');
  check(toolButton && getComputedStyle(toolButton).fontFamily === bodyFont, `toolbar font differs: ${toolButton && getComputedStyle(toolButton).fontFamily} vs ${bodyFont}`);

  const emptyBrand = document.querySelector('.empty-brand');
  check(Boolean(emptyBrand), 'empty-state brand missing');
  check(emptyBrand && getComputedStyle(emptyBrand).fontFamily === bodyFont, `empty-state font differs: ${emptyBrand && getComputedStyle(emptyBrand).fontFamily} vs ${bodyFont}`);

  document.querySelector('[aria-label="Add mobile screen"]').click();
  await settle();
  const sceneText = document.querySelector('.scene-svg text');
  check(Boolean(sceneText), 'scene text missing');
  check(sceneText && getComputedStyle(sceneText).fontFamily === bodyFont, `canvas font differs: ${sceneText && getComputedStyle(sceneText).fontFamily} vs ${bodyFont}`);

  if (failures.length) throw new Error(failures.join('; '));
  return 'typography regression checks passed';
})()
