// Painel do professor (v1.16.0): avisos empilhados abaixo do cabeçalho sem cobrir botões, pedido de
// ajuda separado de dificuldade, lista única "Quem precisa de você", Relatórios e Manutenção em página própria.
const { launchBrowser, check, summary, mockRoutes, baseKvStore, loginTeacher, loginNewStudent } = require('./helpers.cjs');

const aluno = (kv, name, extra) => {
  const now = Date.now();
  kv.set(`student:matutino:${name}`, JSON.stringify({
    name, shift: 'matutino', avatar: { bg: '#c084fc' }, lastSeen: now, joinedAt: now - 60000, phase: 'coding', nyxPoints: 40,
    files: [{ name: 'Program.cs', code: 'Console.WriteLine("oi");' }], ...extra,
  }));
};
const comErro = message => ({ hasError: true, feedback: { ok: false, message } });
const abrir = async (browser, kv, viewport) => {
  const page = await (await browser.newContext({ viewport })).newPage();
  const erros = await mockRoutes(page, kv);
  await loginTeacher(page);
  await page.waitForSelector('.fila-ajuda-app', { timeout: 15000 });
  return { page, erros };
};

(async () => {
  const browser = await launchBrowser();
  const kv = baseKvStore();
  aluno(kv, 'Ana Souza', { helpAt: Date.now() - 60000, ...comErro('Falta fechar a chave') });
  ['Bruno', 'Caio', 'Dora', 'Edu', 'Fabi', 'Gil'].forEach(n => aluno(kv, n, comErro('Faltou ponto e vírgula')));
  aluno(kv, 'Hugo', { feedback: { ok: true } });

  // telas em contextos separados: o painel entra em tela cheia e o Chrome recusa mudar o tamanho
  const [pc, tablet] = await Promise.all([
    abrir(browser, kv, { width: 1366, height: 860 }), abrir(browser, kv, { width: 900, height: 800 }),
  ]);
  const { page } = pc;
  const lista = page.locator('.fila-ajuda-app');
  check('Separa quem pediu ajuda de quem está com dificuldade', /1 pediu ajuda · 6 com dificuldade/.test(await lista.innerText()));
  check('Quem pediu ajuda aparece uma vez só, com o motivo do erro junto',
    (await lista.locator('text=Ana Souza').count()) === 1 && (await lista.locator('text=/Falta fechar a chave/').count()) === 1);
  check('Lista longa mostra 4 com dificuldade e um botão para o resto', (await lista.locator('.dificuldade').count()) === 4);
  await lista.locator('button:has-text("Mostrar mais 2")').click();
  check('"Mostrar mais" abre todos', (await lista.locator('.dificuldade').count()) === 6);
  check('Erro no código não é chamado de "pedido de ajuda"', (await page.locator('text=/pedidos? de ajuda:/').count()) === 0);

  await page.click('.resumo-turma button:has-text("Ver aluno por aluno")');
  await page.waitForSelector('h2:has-text("Situação da turma")');
  check('O motivo de cada aluno continua na janela Situação', (await page.locator('text=Código sem erros até agora.').count()) > 0);
  await page.locator('h2:has-text("Situação da turma") + button').click();

  // cada assunto na sua página: o Monitoramento só tem a aula
  const titulos = () => page.evaluate(() => [...document.querySelectorAll('.painel-monitor-lado h4, .painel-pagina h4')].map(h => h.textContent).join(' | '));
  const noMonitor = await titulos();
  check('Monitoramento sem relatórios nem manutenção', noMonitor.includes('Lista de Chamada') && !/Boletim|Retrospectiva|Conexão|Erros recentes|administrativas|Backup/.test(noMonitor), noMonitor);
  await page.click('.dashboard-sidebar-item:has-text("Relatórios")');
  await page.waitForSelector('.painel-pagina h2:has-text("Relatórios")');
  const relatorios = await titulos();
  check('Relatórios reúne planilha/PDF, boletim e retrospectiva', ['Planilha', 'Boletim', 'Retrospectiva'].every(n => relatorios.includes(n)), relatorios);
  await page.click('.dashboard-sidebar-item:has-text("Manutenção")');
  await page.waitForSelector('.painel-pagina h2:has-text("Manutenção")');
  const manutencao = await titulos();
  check('Manutenção reúne conexão, erros, ações e backup', ['Conexão', 'Erros recentes', 'Ações administrativas', 'Backup completo'].every(n => manutencao.includes(n)), manutencao);
  await page.click('.dashboard-sidebar-item:has-text("Monitoramento")');
  await page.waitForSelector('.fila-ajuda-app');
  const largura = await page.evaluate(() => ['.teacher-lobby', '.fila-ajuda-app'].map(s => Math.round(document.querySelector(s).getBoundingClientRect().right)));
  check('Portões alinhado com os outros cartões', Math.abs(largura[0] - largura[1]) <= 1, largura.join(' / '));

  const acima = await tablet.page.evaluate(() =>
    document.querySelector('.painel-monitor-meio').getBoundingClientRect().top < document.querySelector('.painel-monitor-lado').getBoundingClientRect().top);
  check('Em tela menor, os alunos vêm antes dos cartões de apoio', acima);

  // dois avisos ao mesmo tempo, nas duas telas
  aluno(kv, 'Iris Melo', { helpAt: Date.now() });
  aluno(kv, 'Joca Reis', comErro('Falta aspas'));
  // (as duas telas em paralelo: cada aviso some sozinho em 7 ou 8 segundos)
  await Promise.all([['computador', page], ['tablet', tablet.page]].map(async ([nome, p]) => {
    await p.waitForFunction(() => /Iris Melo pediu ajuda!/.test(document.querySelector('.aviso-professor.ajuda')?.textContent)
      && /Joca Reis/.test(document.querySelector('.aviso-professor.dificuldade')?.textContent), null, { timeout: 20000 });
    const r = await p.evaluate(() => {
      const caixa = el => el.getBoundingClientRect();
      const els = [...document.querySelectorAll('.aviso-professor')];
      const avisos = els.map(caixa);
      const botoes = [...document.querySelectorAll('.teacher-command-actions button, [data-tour-prof="turma"] button')].map(caixa);
      const bate = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      return {
        n: avisos.length, cobre: avisos.some(a => botoes.some(b => bate(a, b))),
        sobrepoe: avisos.some((a, i) => avisos.some((b, j) => j > i && bate(a, b))),
        seguraClique: els.every((el, i) => el.contains(document.elementFromPoint(avisos[i].left + 30, avisos[i].top + avisos[i].height / 2))),
      };
    });
    check(`Avisos não cobrem os botões do topo, os de turma nem uns aos outros (${nome})`, r.n === 2 && !r.cobre && !r.sobrepoe, JSON.stringify(r));
    check(`Clicar no aviso não aciona um botão escondido atrás (${nome})`, r.seguraClique);
    await p.click('.aviso-professor.ajuda button[aria-label="Fechar aviso"]', { timeout: 3000 });
    check(`O X fecha só aquele aviso (${nome})`, (await p.locator('.aviso-professor.ajuda').count()) === 0 && (await p.locator('.aviso-professor.dificuldade').count()) === 1);
  }));
  check('SEM erro de JS (professor)', pc.erros.length + tablet.erros.length === 0, [...pc.erros, ...tablet.erros].slice(0, 3).join(' | '));

  // tour do aluno: com o grupo Perfil recolhido, o passo da Loja aponta para o próprio grupo
  const pa = await (await browser.newContext({ viewport: { width: 1366, height: 860 } })).newPage();
  await mockRoutes(pa, baseKvStore());
  await loginNewStudent(pa, 'AlunoTour');
  check('Perfil aberto: o alvo é o item Loja', (await pa.locator('.dashboard-sidebar [data-tour-grupo="profile"]').count()) === 0);
  await pa.click('.dashboard-sidebar button[aria-label="Lista de Perfil"]');
  check('Perfil recolhido: o alvo é o grupo', (await pa.locator('.dashboard-sidebar [data-tour-grupo="profile"]').count()) === 1);

  await browser.close();
  process.exit(summary('PAINEL DO PROFESSOR ORGANIZADO') ? 0 : 1);
})().catch(e => { console.log('FATAL', e.message, e.stack); process.exit(1); });
