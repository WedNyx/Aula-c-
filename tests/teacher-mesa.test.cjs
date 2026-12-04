// Mesa do professor (v1.7.1): fila de ajuda em ordem de chegada, filtros por estado com contagem,
// faixa de estado nos cartões e o botão "Atender" abrindo os detalhes do aluno.
const { launchBrowser, check, summary, mockRoutes, baseKvStore, loginTeacher } = require('./helpers.cjs');

(async () => {
  const browser = await launchBrowser();
  const kv = baseKvStore();
  const now = Date.now();
  const mk = (name, extra) => kv.set(`student:matutino:${name}`, JSON.stringify({
    name, shift: 'matutino', avatar: { bg: '#c084fc' }, lastSeen: now, joinedAt: now - 60000, phase: 'coding', nyxPoints: 40,
    files: [{ name: 'Program.cs', code: 'using System;\nConsole.WriteLine("oi mundo, tudo bem?");' }], ...extra,
  }));
  mk('Ana Souza', { helpAt: now - 120000 });            // pediu ajuda primeiro
  mk('Bruno Lima', { hasError: true, feedback: { ok: false, message: 'Faltou ponto e vírgula' } });
  mk('Carla Dias', { feedback: { ok: true } });
  mk('Davi Rocha', { helpAt: now - 30000 });             // pediu ajuda depois
  mk('Elisa Prado', {});
  mk('Fabio Velho', { helpAt: now - 20 * 60 * 1000 });   // pedido vencido (mais de 15 min): não entra na fila

  const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  const jsErrors = await mockRoutes(page, kv);
  await loginTeacher(page);
  await page.waitForTimeout(2500);

  const fila = page.locator('.fila-ajuda-app');
  check('Fila de ajuda aparece', (await fila.count()) === 1);
  const nomes = await fila.locator('.fila-ajuda-linha b:not(.fila-ajuda-pos)').allInnerTexts();
  check('Fila em ordem de chegada (Ana antes de Davi)', nomes[0] === 'Ana Souza' && nomes[1] === 'Davi Rocha', JSON.stringify(nomes));
  check('Pedido vencido (mais de 15 min) fica fora da fila', !nomes.includes('Fabio Velho'));

  const filtros = page.locator('.mesa-filtros');
  check('Filtro "Todos" com a contagem da turma', (await filtros.locator('button:has-text("Todos · 6")').count()) === 1);
  check('Filtro "Pediu ajuda · 2"', (await filtros.locator('button:has-text("Pediu ajuda · 2")').count()) === 1);
  check('Filtro "Precisa de ajuda · 1"', (await filtros.locator('button:has-text("Precisa de ajuda · 1")').count()) === 1);
  check('Faixa de estado nos cartões', (await page.locator('.teacher-student-card.estado-ajuda').count()) === 2
    && (await page.locator('.teacher-student-card.estado-dif').count()) === 1
    && (await page.locator('.teacher-student-card.estado-bem').count()) === 1);

  await filtros.locator('button:has-text("Pediu ajuda")').click();
  await page.waitForTimeout(300);
  check('Filtrar "Pediu ajuda" mostra só os 2', (await page.locator('.teacher-student-card').count()) === 2);
  await filtros.locator('button:has-text("Todos")').click();
  await page.waitForTimeout(300);
  check('"Todos" volta a mostrar a turma inteira', (await page.locator('.teacher-student-card').count()) === 6);

  await fila.locator('.fila-ajuda-linha').first().locator('button:has-text("Atender")').click();
  await page.waitForTimeout(800);
  check('"Atender" seleciona a aluna da vez', (await page.locator('.teacher-student-card.selected:has-text("Ana Souza")').count()) === 1);

  // o menu de três pontinhos abre para baixo do cartão e não pode ser cortado pela faixa de estado
  await page.locator('.teacher-student-card:has-text("Bruno Lima") .teacher-student-menu').click();
  await page.waitForTimeout(400);
  const ultimo = page.locator('.teacher-student-actions [role="menuitem"]').last();
  await ultimo.scrollIntoViewIfNeeded(); // a grade de alunos tem rolagem própria
  await page.waitForTimeout(200);
  const caixa = await ultimo.boundingBox();
  const noTopo = caixa && await page.evaluate(({ x, y }) => {
    const el = document.elementFromPoint(x, y);
    return !!el && !!el.closest('.teacher-student-actions');
  }, { x: caixa.x + caixa.width / 2, y: caixa.y + caixa.height / 2 });
  check('Última opção do menu do aluno fica visível e clicável (não cortada)', !!noTopo, JSON.stringify(caixa));

  check('SEM erro de JS', jsErrors.length === 0, jsErrors.slice(0, 3).join(' | '));
  await browser.close();
  process.exit(summary('MESA DO PROFESSOR') ? 0 : 1);
})().catch(e => { console.log('FATAL', e.message, e.stack); process.exit(1); });
