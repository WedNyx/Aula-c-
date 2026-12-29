// Temas, calendário lunar, barra de cima conforme o clima e lembrete de água.
const { check, summary, launchBrowser, mockRoutes, baseKvStore, loginNewStudent, loginTeacher, closeStudentOverlays } = require('./helpers.cjs');

const preparar = async (browser, kv, clima, agora) => {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  page.setDefaultTimeout(8000);
  const erros = await mockRoutes(page, kv);
  const estado = { clima };
  await page.route('**/api/public-content?*provider=weather*', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { current: estado.clima } }) }));
  await page.addInitScript(v => localStorage.setItem('nyx_agua_em', String(Date.now() - v)), agora ?? 50 * 60000);
  return { page, erros, estado };
};
const html = (page, nome) => page.evaluate(n => document.documentElement.dataset[n] || '', nome);
// a página nova aparece aos poucos: espera a troca, com limite curto (não mudar em 2 s é defeito)
const trocou = (page, tema) => page.waitForFunction(t => (document.documentElement.dataset.tema || '') === t, tema, { timeout: 2000 }).then(() => true, () => false);
const topo = page => page.locator('.barra-topo').first().evaluate(e => getComputedStyle(e).backgroundImage);

(async () => {
  const browser = await launchBrowser();
  const quente = async () => {
    const kv = baseKvStore();
    const { page, erros } = await preparar(browser, kv, { temperature_2m: 30, apparent_temperature: 32, weather_code: 0, is_day: 1 });
    await loginNewStudent(page, 'Lia Souza'); await closeStudentOverlays(page);
    check('Dia de sol e calor muda a barra de cima', (await html(page, 'clima')) === 'dia-limpo' && (await html(page, 'temperatura')) === 'quente' && /gradient/.test(await topo(page)));
    await page.waitForSelector('.lembrete-agua');
    check('No calor aparece o lembrete de água', true);
    await page.click('.lembrete-agua button:has-text("Já bebi")');
    check('"Já bebi" guarda o aviso', (await page.locator('.lembrete-agua').count()) === 0 && Date.now() - Number(await page.evaluate(() => localStorage.getItem('nyx_agua_em'))) < 10000);

    await page.click('.lua-botao');
    const painel = page.locator('[role="dialog"][aria-label="Calendário lunar"]');
    check('A lua abre o calendário com 4 fases', (await painel.locator('li').count()) === 4, await painel.innerText());
    await page.keyboard.press('Escape');
    check('Esc fecha o calendário lunar', (await painel.count()) === 0);

    await page.click('[aria-label="Abrir ajustes do painel do aluno"]'); await page.click('button:has-text("Tema e cores")');
    check('São 12 temas e o claro', (await page.locator('.tema-opcao').count()) === 13);
    const roxo = await page.evaluate(() => getComputedStyle(document.querySelector('.tema-janela')).backgroundColor);
    await page.click('.tema-opcao:has-text("Floresta encantada")');
    check('A floresta troca as cores e o fundo', (await trocou(page, 'floresta')) && roxo !== await page.evaluate(() => getComputedStyle(document.querySelector('.tema-janela')).backgroundColor)
      && /floresta-pc/.test(await page.evaluate(() => getComputedStyle(document.querySelector('.ceu'), '::before').backgroundImage)));
    await page.waitForTimeout(1200);
    const salvo = JSON.parse(kv.get([...kv.keys()].find(k => k.startsWith('student:') && /Lia/i.test(k))) || '{}');
    check('O tema fica salvo no perfil do aluno', salvo.theme === 'floresta', JSON.stringify([salvo.theme, [...kv.keys()]]));
    await page.click('[title="Verde"]');
    check('Uma cor pinta a paleta e tira a imagem', (await trocou(page, '')) && (await page.evaluate(() => document.documentElement.style.getPropertyValue('--giro'))) !== '');
    await page.click('.tema-opcao:has-text("Noite lunar")');
    check('Noite lunar volta ao padrão', await page.waitForFunction(() => document.documentElement.style.getPropertyValue('--giro') === '', null, { timeout: 2000 }).then(() => true, () => false));
    check('Aluno: sem erro de JS', erros.length === 0, erros.slice(0, 3).join(' | '));
  };
  const frio = async () => {
    const { page, erros } = await preparar(browser, baseKvStore(), { temperature_2m: 14, apparent_temperature: 13, weather_code: 61, is_day: 0 });
    await loginTeacher(page); await page.waitForTimeout(800);
    check('Noite de chuva e frio muda a barra do professor', (await html(page, 'clima')) === 'noite-chuva' && (await html(page, 'temperatura')) === 'frio' && (await page.locator('.barra-topo .ceu-barra.noite.chuva .ceu-chuva').count()) === 2);
    await page.click('[aria-label="Abrir outras ações do professor"]'); await page.click('button:has-text("Tema e cores")');
    await page.click('.tema-opcao:has-text("Taverna")'); await page.click('.tema-janela .fechar-janela');
    check('O tema do professor fica neste aparelho', (await html(page, 'tema')) === 'taverna' && (await page.evaluate(() => localStorage.getItem('nyx_teacher_theme'))) === 'taverna');
    check('Professor: sem erro de JS', erros.length === 0, erros.slice(0, 3).join(' | '));
  };
  const semAgua = async () => {
    const ameno = await preparar(browser, baseKvStore(), { temperature_2m: 22, apparent_temperature: 22, weather_code: 3, is_day: 1 });
    await loginNewStudent(ameno.page, 'Rui Lima'); await closeStudentOverlays(ameno.page);
    check('Com tempo ameno não há lembrete de água', (await ameno.page.locator('.lembrete-agua').count()) === 0 && (await html(ameno.page, 'temperatura')) === 'ameno');
  };
  const arSeco = async () => {
    const { page, erros } = await preparar(browser, baseKvStore(), { temperature_2m: 23, apparent_temperature: 22, relative_humidity_2m: 18, weather_code: 0, is_day: 1 });
    await loginNewStudent(page, 'Nina Reis'); await closeStudentOverlays(page);
    const texto = await page.locator('.lembrete-agua').textContent({ timeout: 8000 }).catch(() => '');
    check('Com ar seco e sem calor, o lembrete aparece e diz o motivo', /18% de umidade/.test(texto) && !/°C/.test(texto), texto);
    check('Ar seco: sem erro de JS', erros.length === 0, erros.join(' | '));
  };
  const arUmido = async () => {
    const { page } = await preparar(browser, baseKvStore(), { temperature_2m: 23, apparent_temperature: 22, relative_humidity_2m: 55, weather_code: 0, is_day: 1 });
    await loginNewStudent(page, 'Caio Melo'); await closeStudentOverlays(page);
    check('Com umidade normal não há lembrete', (await html(page, 'clima')) === 'dia-limpo' && (await page.locator('.lembrete-agua').count()) === 0);
  };
  await Promise.all([quente(), frio(), semAgua(), arSeco(), arUmido()]);
  await browser.close();
  process.exit(summary('TEMAS, LUA, CLIMA E ÁGUA') ? 0 : 1);
})().catch(e => { console.log('FATAL', e.message); process.exit(1); });
