// Animações: abertura, barra de cima, temas vivos, e tudo parado para quem prefere menos movimento.
const { check, summary, launchBrowser, mockRoutes, baseKvStore, loginNewStudent, closeStudentOverlays, BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:4173' } = require('./helpers.cjs');

const CLIMA = { temperature_2m: 22, apparent_temperature: 22, weather_code: 63, is_day: 1 };
const abrir = async (browser, { nucleos = 8, ...opcoes } = {}) => {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, ...opcoes })).newPage();
  page.setDefaultTimeout(8000);
  const erros = await mockRoutes(page, baseKvStore());
  await page.route('**/api/public-content?*provider=weather*', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { current: CLIMA } }) }));
  await page.addInitScript(n => Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => n }), nucleos);
  return { page, erros };
};
const escolher = async (page, nome, id) => {
  await page.click('[aria-label="Abrir ajustes do painel do aluno"]');
  await page.click('button:has-text("Tema e cores")');
  await page.click(`.tema-opcao:has-text("${nome}")`);
  await page.waitForFunction(i => document.documentElement.dataset.tema === i, id);
  await page.click('.tema-janela .fechar-janela');
};
// animações sem fim que mexem em algo além de transform e opacity (as que pesam)
const pesadas = page => page.evaluate(() => document.getAnimations().filter(a => a.effect.target?.closest('.ceu-barra, .vida, .cinematic-intro'))
  .flatMap(a => a.effect.getKeyframes().flatMap(k => Object.keys(k))).filter(k => !['offset', 'computedOffset', 'easing', 'composite', 'transform', 'opacity', 'strokeDashoffset'].includes(k)));
const rodando = (page, onde) => page.evaluate(s => document.getAnimations().filter(a => a.playState === 'running' && a.effect.target?.closest(s)).length, onde);

(async () => {
  const browser = await launchBrowser();

  const abertura = async () => {
    const { page, erros } = await abrir(browser);
    await page.goto(BASE_URL + '/', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.cinematic-intro');
    check('A abertura só mexe no que é leve', (await rodando(page, '.cinematic-intro')) > 10 && (await pesadas(page)).length === 0, JSON.stringify(await pesadas(page)));
    check('O Nyx espera a abertura acabar para começar', (await page.locator('.login-nyx-panel .nyx-pronto').count()) === 0);
    await page.waitForSelector('.cinematic-intro', { state: 'detached', timeout: 7000 });
    check('Depois da abertura o Nyx ganha vida', await page.waitForSelector('.login-nyx-panel .nyx-pronto canvas', { state: 'attached', timeout: 15000 }).then(() => true, () => false));
    check('Depois dela a tela de entrada aparece inteira', await page.waitForFunction(() => getComputedStyle(document.querySelector('.login-card')).opacity === '1', null, { timeout: 4000 }).then(() => true, () => false));
    await page.reload(); await page.waitForSelector('.login-card');
    check('Ela não repete na mesma sessão', (await page.locator('.cinematic-intro').count()) === 0);
    await page.evaluate(() => sessionStorage.clear()); await page.reload();
    await page.click('.cinematic-intro__skip');
    check('"Pular" fecha na hora', (await page.locator('.cinematic-intro').count()) === 0);
    check('Abertura sem erros', erros.length === 0, erros.join(' | '));
  };

  const vivo = async () => {
    const { page, erros } = await abrir(browser);
    await loginNewStudent(page, 'Lia Souza'); await closeStudentOverlays(page);
    await page.waitForSelector('.ceu-barra.chuva');
    check('Com chuva, a barra de cima chove', (await rodando(page, '.ceu-barra')) >= 5);
    await escolher(page, 'Floresta', 'floresta');
    await page.waitForSelector('.vida .vagalume', { state: 'attached' });
    check('A floresta ganha vaga-lumes', (await rodando(page, '.vida')) >= 10);
    check('Barra e tema só mexem no que é leve', (await pesadas(page)).length === 0, JSON.stringify(await pesadas(page)));
    check('Nada disso recebe clique', await page.evaluate(() => ['.ceu-barra', '.ceu'].every(s => getComputedStyle(document.querySelector(s)).pointerEvents === 'none')));
    await escolher(page, 'Fundo do mar', 'mar');
    check('Ao trocar de tema, a vida do anterior some', await page.waitForFunction(() => document.querySelector('.vida .bolha') && !document.querySelector('.vida .vagalume')).then(() => true, () => false));
    check('A barra não cria rolagem para o lado', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    check('Painel sem erros', erros.length === 0, erros.join(' | '));
  };

  const parado = async (nome, opcoes) => {
    const { page, erros } = await abrir(browser, opcoes);
    await loginNewStudent(page, 'Lia Souza'); await closeStudentOverlays(page);
    await page.waitForSelector('.ceu-barra.chuva', { state: 'attached' });
    await escolher(page, 'Floresta', 'floresta');
    await page.waitForTimeout(300);
    const n = await rodando(page, '.ceu-barra, .vida');
    check(`${nome}: barra e tema ficam parados`, n === 0, `${n} rodando`);
    check(`${nome}: sem erros`, erros.length === 0, erros.join(' | '));
  };

  const calmo = async () => {
    const { page } = await abrir(browser);
    await loginNewStudent(page, 'Lia Souza'); await closeStudentOverlays(page);
    await page.waitForSelector('.ceu-barra.chuva', { state: 'attached' });
    await escolher(page, 'Floresta', 'floresta');
    await page.waitForSelector('.vida .vagalume', { state: 'attached' });
    // o ajuste mora na aula, que pode estar atrás da página inicial: clica direto no botão
    const clicar = texto => page.evaluate(t => [...document.querySelectorAll('button')].find(b => b.textContent.includes(t))?.click(), texto);
    await clicar('Ir para a aula'); await page.waitForTimeout(400);
    await clicar('Preciso de um ajuste hoje?'); await page.waitForTimeout(200);
    await clicar('Sensorial');
    await page.waitForSelector('.calm', { state: 'attached' });
    await page.waitForTimeout(400);
    const n = await rodando(page, '.ceu-barra, .vida');
    check('Modo calmo: barra e tema param na hora', n === 0, `${n} rodando`);
  };

  await Promise.all([calmo(), abertura(), vivo(), parado('Menos movimento', { reducedMotion: 'reduce' }), parado('Aparelho fraco', { nucleos: 2 })]);
  await browser.close();
  process.exit(summary('MOVIMENTO') ? 0 : 1);
})().catch(e => { console.error('❌', e); process.exit(1); });
