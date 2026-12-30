// Aluno novo com a aula aberta: uma janela de cada vez. O Santuário espera o primeiro acesso terminar.
const { check, summary, launchBrowser, mockRoutes, baseKvStore, passLobby, BASE_URL } = require('./helpers.cjs');

(async () => {
  const browser = await launchBrowser();
  const page = await (await browser.newContext({ viewport: { width: 1366, height: 800 } })).newPage();
  page.setDefaultTimeout(15000);
  const erros = await mockRoutes(page, baseKvStore());
  await page.addInitScript(() => sessionStorage.setItem('aula-csharp:cinematic-intro-seen:v2', 'true'));
  await page.goto(BASE_URL + '/', { waitUntil: 'domcontentloaded' });
  await page.click('text=Aluno');
  await page.fill('input[placeholder="Seu nome completo"]', 'Nina Prado');
  await page.click('button:has-text("Avançar")');
  await page.click('button:has-text("Escolher meu companheiro")');
  await page.click('button:has-text("Salvar meu perfil")');
  await passLobby(page);
  await page.waitForSelector('button:has-text("Continuar →")');
  const santuario = page.locator('.lunar-overlay');
  await page.waitForTimeout(3000); // tempo de sobra para o Santuário carregar, se fosse abrir
  check('O Santuário não cobre a janela de boas-vindas', (await santuario.count()) === 0);
  await page.click('button:has-text("Continuar →")');
  const botoes = ['Conhecer minha sala!', 'Próximo →', 'Entendi! 🚀', 'Pular hoje'].map(t => page.locator(`button:has-text("${t}")`));
  let cobriu = false;
  for (let i = 0; i < 80 && !(await santuario.count()); i++) {
    for (const b of botoes) if (await b.count()) { await b.first().click({ timeout: 3000 }).catch(() => { cobriu = true; }); break; }
    await page.waitForTimeout(200);
  }
  check('Dá para passar por todas as janelas, uma a uma', !cobriu);
  check('No fim, o Santuário aparece', await santuario.waitFor({ timeout: 8000 }).then(() => true, () => false));
  check('Sem erro de JS', erros.length === 0, erros.join(' | '));
  await browser.close();
  process.exit(summary('PRIMEIRO ACESSO, UMA JANELA POR VEZ') ? 0 : 1);
})().catch(e => { console.log('FATAL', e.message); process.exit(1); });
