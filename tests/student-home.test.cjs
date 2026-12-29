// Página inicial do aluno (estética do PRG System): o aluno chega nela, os blocos abrem as mesmas
// janelas da barra lateral, "Ir para a aula" leva ao editor e recarregar a página no meio da aula
// volta para o editor (a escolha fica guardada na aba).
const { launchBrowser, check, summary, mockRoutes, baseKvStore, loginNewStudent, closeStudentOverlays } = require('./helpers.cjs');

(async () => {
  const browser = await launchBrowser();
  const kv = baseKvStore();
  const page = await (await browser.newContext({ viewport: { width: 1366, height: 860 } })).newPage();
  const jsErrors = await mockRoutes(page, kv, { telaInicial: true });

  // aluno novo: o tour do primeiro acesso leva para a aula (ele aponta para o editor)
  await loginNewStudent(page, 'Lia Souza');
  await closeStudentOverlays(page);
  await page.waitForTimeout(800);

  // ao abrir o site de novo numa aba nova, cai na página inicial
  const page2 = await (await browser.newContext({ viewport: { width: 1366, height: 860 } })).newPage();
  const jsErrors2 = await mockRoutes(page2, kv, { telaInicial: true });
  await page2.goto(require('./helpers.cjs').BASE_URL + '/', { waitUntil: 'domcontentloaded' });
  await page2.waitForTimeout(800);
  await page2.click('text=Aluno');
  await page2.waitForTimeout(500);
  const perfil = page2.locator('text=Lia Souza').first();
  if (await perfil.count()) { await perfil.click(); await page2.waitForTimeout(1500); }
  await closeStudentOverlays(page2);
  await page2.waitForTimeout(800);

  check('Aluno que volta cai na página inicial', (await page2.locator('.inicio-aluno').count()) > 0);
  check('Saudação com o primeiro nome', (await page2.locator('h1:has-text("Que bom te ver, Lia!")').count()) > 0);
  check('Início só com o essencial, sem os blocos dos grupos', (await page2.locator('.inicio-aluno .bloco').count()) === 0);
  check('Editor escondido (mas montado) na página inicial', !(await page2.locator('.code-main-col').first().isVisible()));

  // o nome do grupo no menu abre a página dele, com os mesmos itens da barra lateral
  const itensDoMenu = grupo => page2.locator('.dashboard-sidebar-group', { has: page2.locator(`.dashboard-sidebar-open:has-text("${grupo}")`) }).locator('.dashboard-sidebar-item').count();
  for (const grupo of ['Aprender', 'Explorar', 'Perfil']) {
    await page2.click(`.dashboard-sidebar-open:has-text("${grupo}")`);
    await page2.waitForTimeout(300);
    check(`"${grupo}" abre a página do grupo`, (await page2.locator(`.inicio-aluno h1:text-is("${grupo}")`).count()) === 1);
    check(`"${grupo}" mostra todos os itens do menu`, (await page2.locator('.inicio-aluno .bloco').count()) === await itensDoMenu(grupo));
    check(`"${grupo}" fica marcado no menu`, (await page2.locator('.dashboard-sidebar [aria-current="page"]').allInnerTexts()).join().toLowerCase() === grupo.toLowerCase());
  }
  await page2.click('.inicio-aluno button:has-text("Voltar ao Início")');
  await page2.waitForTimeout(300);
  check('"Voltar ao Início" mostra a saudação de novo', (await page2.locator('h1:has-text("Que bom te ver, Lia!")').count()) > 0);

  // a setinha só recolhe a lista, sem trocar de página
  await page2.click('[aria-label="Lista de Explorar"]');
  check('A setinha recolhe a lista do grupo', (await page2.locator('.dashboard-sidebar-item:has-text("Jornada")').count()) === 0 && (await page2.locator('.heroi').count()) === 1);
  await page2.click('[aria-label="Lista de Explorar"]');

  // um bloco abre a mesma janela da barra lateral
  await page2.click('.dashboard-sidebar-open:has-text("Perfil")');
  await page2.click('.inicio-aluno .bloco:has-text("Conquistas")');
  await page2.waitForTimeout(700);
  check('Bloco "Conquistas" abre a janela de conquistas', (await page2.locator('text=/de \\d+ desbloqueadas/').count()) > 0);
  await page2.keyboard.press('Escape');
  const fechar = page2.locator('[aria-label="Fechar conquistas"], button:has-text("✕")').first();
  if (await page2.locator('text=/de \\d+ desbloqueadas/').count()) { if (await fechar.count()) await fechar.click({ force: true }); }
  await page2.waitForTimeout(400);

  // "Ir para a aula" leva ao editor
  await page2.click('.dashboard-sidebar-item:has-text("Início")');
  await page2.click('.inicio-aluno button:has-text("Ir para a aula")');
  await page2.waitForTimeout(700);
  check('"Ir para a aula" mostra o editor', await page2.locator('.code-main-col').first().isVisible());
  check('Página inicial sai da tela', (await page2.locator('.inicio-aluno').count()) === 0);

  // recarregar no meio da aula volta para o editor
  await page2.reload({ waitUntil: 'domcontentloaded' });
  await page2.waitForTimeout(1500);
  // recarregar volta ao login; entra de novo com o mesmo perfil (a aba ainda é a mesma)
  if (await page2.locator('text=Aluno').count()) {
    await page2.click('text=Aluno');
    await page2.waitForTimeout(500);
    const denovo = page2.locator('text=Lia Souza').first();
    if (await denovo.count()) { await denovo.click(); await page2.waitForTimeout(1500); }
  }
  await closeStudentOverlays(page2);
  await page2.waitForTimeout(600);
  if (process.env.FOTO) await page2.screenshot({ path: '/tmp/shots/reload.png' });
  check('Recarregar no meio da aula volta para o editor', (await page2.locator('.inicio-aluno').count()) === 0 && await page2.locator('.code-main-col').first().isVisible());

  // a barra lateral leva de volta ao Início
  await page2.click('.dashboard-sidebar-item:has-text("Início")');
  await page2.waitForTimeout(600);
  check('"Início" na barra lateral volta para a página inicial', (await page2.locator('.inicio-aluno').count()) > 0);

  check('SEM erro de JS', jsErrors.length === 0 && jsErrors2.length === 0, [...jsErrors, ...jsErrors2].slice(0, 3).join(' | '));
  await browser.close();
  process.exit(summary('PÁGINA INICIAL DO ALUNO') ? 0 : 1);
})().catch(e => { console.log('FATAL', e.message, e.stack); process.exit(1); });
