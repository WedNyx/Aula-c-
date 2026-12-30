// Janelas (v1.17.0): todo título com o mesmo componente (ícone de linha, sem emoji nem degradê),
// botão de fechar igual e acessível, campos com rótulo e páginas do professor abrindo do começo.
const { launchBrowser, check, summary, mockRoutes, baseKvStore, loginTeacher, loginNewStudent } = require('./helpers.cjs');

const lerTitulo = el => {
  const s = getComputedStyle(el);
  return { texto: el.textContent.trim(), icone: !!el.querySelector('svg'), cor: s.color, fonte: s.fontFamily, fundo: s.backgroundImage };
};
const emoji = /\p{Extended_Pictographic}/u;

(async () => {
  const browser = await launchBrowser();
  const novo = async (viewport = { width: 1366, height: 800 }) => {
    const page = await (await browser.newContext({ viewport })).newPage();
    return { page, erros: await mockRoutes(page, baseKvStore()) };
  };

  const aluno = async () => {
    const { page, erros } = await novo();
    await loginNewStudent(page, 'AlunoJanelas');
    const vistos = [];
    for (const nome of ['Caderno', 'Feedback da aula', 'Sites da turma', 'Missões de hoje', 'Jornada', 'Jogos', 'Testar conhecimento', 'Desafio livre', 'Meu perfil', 'Conquistas', 'Loja do Nyx', 'Ranking da turma', 'Hall da Fama']) {
      await page.locator(`.dashboard-sidebar-item:has-text("${nome}")`).first().click();
      const titulo = page.locator('.titulo-janela').last();
      await titulo.waitFor({ timeout: 8000 });
      const fechar = page.locator('.titulo-janela').last().locator('xpath=following::button[contains(@class,"fechar-janela")][1]');
      // offsetWidth: a janela entra com uma animação de tamanho, que mudaria a medida na tela
      const lado = await fechar.evaluate(el => Math.min(el.offsetWidth, el.offsetHeight));
      vistos.push({ nome, ...(await titulo.evaluate(lerTitulo)), rotulo: await fechar.getAttribute('aria-label'), lado });
      await fechar.click();
      await page.waitForFunction(() => !document.querySelector('.titulo-janela'), null, { timeout: 5000 });
    }
    const ruins = f => vistos.filter(f).map(v => v.nome).join(', ');
    check('Aluno: 13 janelas abrem e fecham pelo mesmo botão', vistos.length === 13);
    check('Aluno: todo título tem ícone de linha e nenhum emoji', !ruins(v => !v.icone || emoji.test(v.texto)), ruins(v => !v.icone || emoji.test(v.texto)));
    check('Aluno: mesma cor e mesma fonte, sem degradê', new Set(vistos.map(v => v.cor + v.fonte)).size === 1 && vistos.every(v => v.fundo === 'none'), JSON.stringify([...new Set(vistos.map(v => v.cor + v.fonte))]));
    check('Aluno: botão de fechar tem nome e pelo menos 36px', !ruins(v => !/^Fechar/.test(v.rotulo || '') || v.lado < 36), ruins(v => !/^Fechar/.test(v.rotulo || '') || v.lado < 36));
    return erros;
  };

  const professor = async () => {
    const { page, erros } = await novo();
    await loginTeacher(page);
    const cortados = [];
    for (const [item, titulo] of [['Calendário', 'Calendário de aulas'], ['Resumos, atividades', 'Resumos, atividades e provas'], ['Quiz', 'Quiz da Turma'], ['Sites da turma', 'Sites da turma'], ['Música da turma', 'Música da turma'], ['Avisos programados', 'Avisos programados']]) {
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.click(`.dashboard-sidebar-item:has-text("${item}")`);
      const t = page.locator(`.titulo-janela:has-text("${titulo}")`).first();
      await t.waitFor({ timeout: 8000 });
      // o cartão entra com uma animação curta: espera o título ficar clicável (nada por cima dele)
      const visivel = await t.elementHandle().then(h => page.waitForFunction(el => {
        const r = el.getBoundingClientRect();
        return window.scrollY === 0 && el.contains(document.elementFromPoint(r.left + 40, r.top + r.height / 2));
      }, h, { timeout: 3000 })).then(() => true, () => false);
      if (!visivel || emoji.test(await t.textContent())) cortados.push(item);
    }
    check('Professor: cada página abre com o título à vista', !cortados.length, cortados.join(', '));

    await page.click('.dashboard-sidebar-item:has-text("Sites da turma")');
    await page.getByLabel('Nome do site').fill('Documentação');
    await page.getByLabel('Endereço').fill('https://exemplo.com/doc');
    await page.getByLabel('Descrição (opcional)').fill('Para consultar');
    const campo = await page.getByLabel('Endereço').evaluate(el => ({ raio: getComputedStyle(el).borderRadius, fundo: getComputedStyle(el).backgroundColor }));
    check('Professor: campos de Sites da turma no estilo do site', campo.raio === '10px' && campo.fundo !== 'rgb(255, 255, 255)', JSON.stringify(campo));
    await page.click('button:has-text("Adicionar site")');
    await page.waitForSelector('text=https://exemplo.com/doc', { timeout: 8000 }).catch(async e => {
      console.log('Na tela:', await page.locator('[role="status"]').allTextContents(), await page.locator('.campo').evaluateAll(cs => cs.map(c => c.value)));
      throw e;
    });
    check('Professor: cadastrar site continua funcionando', (await page.locator('b:text-is("Documentação")').count()) === 1);
    return erros;
  };

  const erros = (await Promise.all([aluno(), professor()])).flat();
  check('SEM erro de JS nas janelas', erros.length === 0, erros.slice(0, 3).join(' | '));
  await browser.close();
  process.exit(summary('JANELAS PADRÃO') ? 0 : 1);
})().catch(e => { console.log('FATAL', e.message, e.stack); process.exit(1); });
