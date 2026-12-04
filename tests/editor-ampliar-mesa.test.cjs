// O editor ampliado ("Ampliar editor de código") precisa ocupar a tela inteira mesmo dentro do
// cartão de vidro da mesa da aula: backdrop-filter/overflow no cartão prendiam e cortavam o editor.
const { launchBrowser, check, summary, mockRoutes, baseKvStore, loginNewStudent, closeStudentOverlays } = require('./helpers.cjs');

(async () => {
  const browser = await launchBrowser();
  const kv = baseKvStore();
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  const jsErrors = await mockRoutes(page, kv);
  await loginNewStudent(page, 'Teo Amplia');
  await closeStudentOverlays(page);
  await page.waitForTimeout(800);

  await page.click('button[aria-label="Ampliar editor de código"]');
  await page.waitForTimeout(600);
  const box = await page.locator('[data-expanded="true"]').first().boundingBox();
  check('Editor ampliado aparece', !!box);
  check('Ocupa quase a largura toda da tela', !!box && box.width > 1280 * 0.85, JSON.stringify(box));
  check('Ocupa quase a altura toda da tela', !!box && box.height > 800 * 0.75, JSON.stringify(box));
  check('Começa perto do topo da tela (não preso dentro do cartão)', !!box && box.y < 80, JSON.stringify(box));

  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  check('Esc volta ao tamanho normal', (await page.locator('[data-expanded="true"]').count()) === 0);
  check('SEM erro de JS', jsErrors.length === 0, jsErrors.slice(0, 3).join(' | '));
  await browser.close();
  process.exit(summary('EDITOR AMPLIADO NA MESA DA AULA') ? 0 : 1);
})().catch(e => { console.log('FATAL', e.message, e.stack); process.exit(1); });
