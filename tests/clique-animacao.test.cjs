// Em computador lento, a animação de entrada do cartão não pode engolir o clique do botão que está nele.
const { check, summary, launchBrowser, mockRoutes, baseKvStore, loginTeacher } = require('./helpers.cjs');

(async () => {
  const browser = await launchBrowser();
  const page = await (await browser.newContext({ viewport: { width: 1366, height: 800 } })).newPage();
  page.setDefaultTimeout(15000);
  await mockRoutes(page, baseKvStore());
  // segura o aviso "o cartão apareceu" e só o solta com o botão do mouse apertado
  await page.addInitScript(() => sessionStorage.setItem('aula-csharp:cinematic-intro-seen:v2', 'true'));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 });
    const Original = window.IntersectionObserver; window.__fila = []; window.__segura = false;
    window.IntersectionObserver = class extends Original { constructor(f, o) { super((e, ob) => (window.__segura ? window.__fila.push(() => f(e, ob)) : f(e, ob)), o); } };
  });
  await loginTeacher(page); await page.waitForTimeout(800);
  await page.evaluate(() => { window.__segura = true; });
  await page.click('.dashboard-sidebar-item:has-text("Sites da turma")');
  await page.getByLabel('Nome do site').fill('Documentação'); await page.getByLabel('Endereço').fill('https://exemplo.com/doc');
  await page.waitForTimeout(400);
  const r = await page.locator('button:has-text("Adicionar site")').boundingBox();
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await page.mouse.down();
  const presos = await page.evaluate(() => { window.__segura = false; window.__fila.forEach(f => f()); return window.__fila.length; });
  await page.mouse.up();
  check('A animação do cartão não engole o clique', presos > 0 && await page.waitForSelector('text=Site liberado', { timeout: 4000 }).then(() => true, () => false), `${presos} cartões`);
  await browser.close();
  process.exit(summary('CLIQUE DURANTE A ANIMAÇÃO') ? 0 : 1);
})().catch(e => { console.log('FATAL', e.message); process.exit(1); });
