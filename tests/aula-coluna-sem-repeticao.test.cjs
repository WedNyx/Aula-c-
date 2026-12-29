// A coluna da direita da aula não repete o menu lateral, mas quando o menu some (modo foco, celular)
// ou esconde itens (modo estudo) tudo continua ao alcance. No Início, os blocos fecham as linhas.
const { check, summary, launchBrowser, mockRoutes, baseKvStore, closeStudentOverlays, BASE_URL } = require('./helpers.cjs');

const REPETIDOS = ['Ranking da turma', 'Conquistas', 'Caderno', 'Jornada', 'Testar conhecimento', 'Desafio livre', 'Hall da Fama', 'Loja do Nyx', 'Santuário Lunar'];
const DA_AULA = ['Próximos passos', 'Meu desempenho', 'Tutorial de teclado', 'Pedir ajuda do professor'];

async function entrar(browser, viewport, selfSupport) {
  const kvStore = baseKvStore();
  kvStore.set('student:matutino:AlunoColuna', JSON.stringify({
    name: 'AlunoColuna', shift: 'matutino', avatar: {}, files: [{ name: 'Program.cs', code: 'int x = 1;' }],
    phase: 'coding', lastSeen: Date.now(), nyxPoints: 10, score: null, selfSupport,
  }));
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  const erros = await mockRoutes(page, kvStore);
  await page.goto(BASE_URL + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(700);
  await page.click('text=Aluno');
  await page.mouse.move(2, 2); // no celular o cursor pararia na borda do botão de turno e ele ficaria oscilando
  await page.waitForTimeout(500);
  await page.click('text=☀️ Matutino');
  await page.waitForSelector('text=AlunoColuna', { timeout: 10000 });
  await page.click('text=AlunoColuna');
  await page.waitForTimeout(1200);
  await closeStudentOverlays(page);
  const naColuna = async nome => (await page.locator(`.side-col button:has-text("${nome}")`).count()) > 0;
  const naTela = async nome => (await page.locator(`button:visible:has-text("${nome}")`).count()) > 0;
  return { ctx, page, erros, naColuna, naTela };
}

(async () => {
  const browser = await launchBrowser();

  const pc = await entrar(browser, { width: 1366, height: 860 }, {});
  for (const nome of REPETIDOS) {
    check(`PC: "${nome}" não se repete na coluna`, !(await pc.naColuna(nome)));
    check(`PC: "${nome}" está no menu`, (await pc.page.locator(`.dashboard-sidebar-item:has-text("${nome}")`).count()) === 1);
  }
  for (const nome of DA_AULA) check(`PC: "${nome}" continua na coluna`, await pc.naColuna(nome));
  await pc.page.click('.dashboard-sidebar-item:has-text("Meu perfil")');
  await pc.page.waitForTimeout(400);
  check('PC: o link para a família está em "Meu perfil"', (await pc.page.locator('div.pop:has-text("Criar link público do meu progresso")').count()) > 0);
  check('PC: sem erro de JS', pc.erros.length === 0, pc.erros.slice(0, 2).join(' | '));
  await pc.ctx.close();

  const foco = await entrar(browser, { width: 1366, height: 860 }, { foco: true });
  for (const nome of ['Caderno', 'Jornada', 'Conquistas', 'Hall da Fama', ...DA_AULA]) check(`Foco: "${nome}" ao alcance`, await foco.naColuna(nome));
  await foco.ctx.close();

  const estudo = await entrar(browser, { width: 1366, height: 860 }, { estudo: true });
  for (const nome of ['Conquistas', 'Hall da Fama', 'Caderno', 'Jornada', ...DA_AULA]) check(`Estudo: "${nome}" ao alcance`, await estudo.naTela(nome));
  await estudo.ctx.close();

  const cel = await entrar(browser, { width: 390, height: 844 }, {});
  for (const nome of ['Caderno', 'Santuário Lunar', ...DA_AULA]) check(`Celular: "${nome}" ao alcance`, await cel.naTela(nome));
  check('Celular: o menu do topo tem cinco botões', (await cel.page.locator('.nav-aluno-celular button').count()) === 5);
  const GRUPOS = {
    Aprender: ['Caderno', 'Novidades', 'Feedback da aula', 'Sites da turma', 'Missões de hoje'],
    Explorar: ['Jornada', 'Jogos', 'Santuário Lunar', 'Testar conhecimento', 'Desafio livre'],
    Perfil: ['Meu perfil', 'Conquistas', 'Loja do Nyx', 'Ranking da turma', 'Hall da Fama', 'Repetir tour'],
  };
  for (const [grupo, itens] of Object.entries(GRUPOS)) {
    await cel.page.click(`.nav-aluno-celular button:has-text("${grupo}")`);
    await cel.page.waitForTimeout(300);
    for (const nome of itens) check(`Celular: "${nome}" está em ${grupo}`, (await cel.page.locator(`.bloco:visible:has-text("${nome}")`).count()) === 1);
  }

  const estudoCel = await entrar(browser, { width: 390, height: 844 }, { estudo: true });
  for (const nome of ['Conquistas', 'Hall da Fama', 'Caderno', ...DA_AULA]) check(`Estudo no celular: "${nome}" ao alcance`, await estudoCel.naTela(nome));
  await estudoCel.page.click('.nav-aluno-celular button:has-text("Explorar")');
  await estudoCel.page.waitForTimeout(300);
  check('Estudo no celular: "Jornada" está em Explorar', (await estudoCel.page.locator('.bloco:visible:has-text("Jornada")').count()) === 1);
  await estudoCel.ctx.close();

  await cel.ctx.close();

  // página do grupo: todas as linhas de blocos terminam na mesma borda direita. Uma janela nova por
  // tamanho: o site entra em tela cheia no login, e o Chrome não deixa redimensionar em tela cheia
  for (const width of [390, 900, 1366]) {
    const { ctx, page } = await entrar(browser, { width, height: 860 }, {});
    for (const grupo of Object.keys(GRUPOS)) {
      await page.click(`${width <= 700 ? '.nav-aluno-celular button' : '.dashboard-sidebar-open'}:has-text("${grupo}")`);
      await page.waitForTimeout(300);
      const falhas = await page.evaluate(() => [...document.querySelectorAll('.grade-blocos')].flatMap(g => {
        const borda = g.getBoundingClientRect().right;
        const linhas = {};
        for (const b of g.children) { const r = b.getBoundingClientRect(); const k = Math.round(r.top); linhas[k] = Math.max(linhas[k] || 0, r.right); }
        return Object.values(linhas).filter(d => Math.abs(d - borda) > 2);
      }).length);
      check(`${grupo} em ${width}px: nenhuma linha de blocos fica incompleta`, falhas === 0 && (await page.locator('.bloco').count()) > 0, `${falhas} linhas`);
    }
    await ctx.close();
  }

  await browser.close();
  process.exit(summary('COLUNA DA AULA SEM REPETIÇÃO E PÁGINAS DO MENU') ? 0 : 1);
})().catch(e => { console.log('FATAL', e.message, e.stack); process.exit(1); });
