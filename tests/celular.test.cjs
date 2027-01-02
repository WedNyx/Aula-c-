// Celular: nada fixo na tela pode ficar em cima de outra coisa, o menu do aluno fica sempre ao
// alcance, o menu do professor só abre ao tocar e o tour aponta para onde a função está de verdade.
const { check, summary, launchBrowser, mockRoutes, baseKvStore, loginNewStudent, loginTeacher, closeStudentOverlays } = require('./helpers.cjs');

const caixa = (page, sel) => page.locator(sel).first().evaluate(el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, dir: r.right, baixo: r.bottom }; });
const cruza = (a, b) => a.x < b.dir - 1 && b.x < a.dir - 1 && a.y < b.baixo - 1 && b.y < a.baixo - 1;
const novaPagina = async (browser, kv) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  return { page, erros: await mockRoutes(page, kv) };
};

const aluno = async browser => {
  const { page, erros } = await novaPagina(browser, baseKvStore());
  await loginNewStudent(page, 'Lia Souza'); // passa pelo tour inteiro com cliques de verdade
  await closeStudentOverlays(page);

  const barra = await caixa(page, '.platform-status-bar');
  const versao = await caixa(page, '.platform-version');
  const menu = await caixa(page, '.nav-aluno-celular');
  const itens = await page.locator('.platform-status-bar > span').evaluateAll(l => l.map(e => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, dir: r.right, baixo: r.bottom }; }));
  check('Hora, clima e bateria aparecem inteiros, sem encostar na versão', itens.length === 3 && itens.every(i => i.x >= 0 && !cruza(i, versao)), JSON.stringify({ itens, versao }));
  check('A versão fica dentro da faixa de baixo', versao.y >= barra.y - 1 && versao.baixo <= 845, JSON.stringify(versao));
  check('O menu do aluno fica logo acima da faixa', Math.abs(menu.baixo - barra.y) <= 1, JSON.stringify({ menu, barra }));
  await page.evaluate(() => window.scrollTo(0, 900));
  check('O menu continua no lugar ao rolar a página', Math.abs((await caixa(page, '.nav-aluno-celular')).y - menu.y) < 1);
  const topo = await caixa(page, '.student-command-header');
  check('O cabeçalho do aluno cabe em uma linha', topo.baixo - topo.y <= 62, `${topo.baixo - topo.y}px`);

  await page.click('[aria-label="Abrir ajustes do painel do aluno"]');
  const ajustes = await caixa(page, '.dashboard-action-menu-panel');
  check('O painel de Ajustes abre inteiro dentro da tela', ajustes.x >= 0 && ajustes.y >= 0 && ajustes.dir <= 391 && ajustes.baixo <= 844, JSON.stringify(ajustes));
  await page.keyboard.press('Escape');

  // alto contraste usava filtro no painel, o que soltava da tela tudo que é fixo
  await page.evaluate(() => { document.querySelector('.nav-aluno-celular').parentElement.classList.add('high-contrast'); window.scrollTo(0, 500); });
  check('No alto contraste o menu também fica preso embaixo', Math.abs((await caixa(page, '.nav-aluno-celular')).baixo - (await caixa(page, '.platform-status-bar')).y) <= 1);
  await page.evaluate(() => document.querySelector('.high-contrast').classList.remove('high-contrast'));

  // o tour diz em que menu está o que não aparece na tela
  await page.click('.nav-aluno-celular button:has-text("Perfil")');
  await page.click('button:has-text("Repetir tour")');
  await page.waitForSelector('text=1/32');
  for (let i = 0; i < 13; i++) await page.click('button:has-text("Próximo →")');
  await page.waitForSelector('text=14/32');
  await page.waitForTimeout(700);
  const dica = await page.locator('.pop').last().innerText();
  check('O passo do Caderno manda tocar em Aprender', /toque em Aprender/.test(dica), dica);
  check('A caixa do tour não cobre o botão destacado', !cruza(await caixa(page, '.pop:has-text("14/32")'), await caixa(page, '.nav-aluno-celular button:has-text("Aprender")')));
  for (let i = 0; i < 19; i++) await page.click('.pop button:has-text("Próximo →"), .pop button:has-text("Entendi! 🚀")');

  await page.click('.nav-aluno-celular button:has-text("Explorar")');
  await page.click('button:has-text("Santuário Lunar")');
  await page.waitForSelector('.lunar-altar');
  const altar = await caixa(page, '.lunar-altar');
  const fundo = await caixa(page, '.lunar-overlay');
  check('O Nyx aparece no Santuário (o altar sumia no celular)', altar.dir - altar.x > 250, `${altar.dir - altar.x}px`);
  const embaixo = await caixa(page, '.platform-status-bar');
  check('O fundo do Santuário cobre a tela até a faixa de baixo', fundo.dir - fundo.x >= 389 && fundo.y <= 0 && Math.abs(fundo.baixo - embaixo.y) <= 1, JSON.stringify({ fundo, embaixo }));
  check('Aluno: sem erro de JS', erros.length === 0, erros.slice(0, 3).join(' | '));
};

const professor = async browser => {
  const kv = baseKvStore();
  const agora = Date.now();
  const cria = (name, extra) => kv.set(`student:matutino:${name}`, JSON.stringify({ name, shift: 'matutino', avatar: {}, lastSeen: agora, joinedAt: agora - 60000, phase: 'coding', files: [{ name: 'Program.cs', code: 'x' }], ...extra }));
  cria('Bruno Lima', { hasError: true, feedback: { ok: false, message: 'Faltou ponto e vírgula' } });
  cria('Carla Dias', { helpAt: agora - 120000 });
  const { page, erros } = await novaPagina(browser, kv);
  await loginTeacher(page);
  await page.waitForSelector('text=Turma agora');
  await page.waitForSelector('text=✋ Pediu ajuda');
  const carla = await caixa(page, 'text=Carla Dias');
  const bruno = await caixa(page, 'text=Bruno Lima');
  check('Quem pediu ajuda aparece primeiro no modo simples', carla.y < bruno.y);

  await page.click('text=Modo completo');
  await page.waitForSelector('.menu-celular-botao');
  check('O menu do professor começa fechado e mostra a área aberta', (await page.locator('.menu-celular-lista').count()) === 0 && /Monitoramento/.test(await page.locator('.menu-celular-botao').innerText()));
  await page.click('.menu-celular-botao');
  check('Ao tocar, aparecem as 14 áreas', (await page.locator('.menu-celular-lista button').count()) === 14);
  await page.click('.menu-celular-lista button:has-text("Calendário")');
  check('Escolher uma área fecha o menu e troca o nome', (await page.locator('.menu-celular-lista').count()) === 0 && /Calendário/.test(await page.locator('.menu-celular-botao').innerText()));

  await page.click('[aria-label="Abrir outras ações do professor"]');
  const naFrente = await page.locator('.dashboard-action-menu-panel button').evaluateAll(l => l.every(b => { const r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }));
  check('Todas as opções de "Mais" ficam na frente e dá para tocar', naFrente);
  await page.keyboard.press('Escape');

  const faixa = await caixa(page, '.platform-status-bar');
  const nyx = await caixa(page, '.bolha-nyx');
  const avisos = await caixa(page, '.bolha-avisos > button');
  check('As bolhas do Nyx não cobrem a faixa nem uma à outra', !cruza(nyx, faixa) && !cruza(avisos, faixa) && !cruza(nyx, avisos), JSON.stringify({ nyx, avisos, faixa }));
  check('Professor: sem erro de JS', erros.length === 0, erros.slice(0, 3).join(' | '));
};

(async () => {
  const browser = await launchBrowser();
  await Promise.all([aluno(browser), professor(browser)]);
  await browser.close();
  process.exit(summary('CELULAR: NADA EM CIMA DE NADA') ? 0 : 1);
})().catch(e => { console.log('FATAL', e.message, e.stack); process.exit(1); });
