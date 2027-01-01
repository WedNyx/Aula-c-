// Na conta nova da Vercel só o Gemini tem chave. Quando ele falhou, o aluno via "ANTHROPIC_API_KEY
// ainda não está configurada", que é só a última reserva da fila, e o motivo real sumia.
const { check, summary, launchBrowser, mockRoutes, baseKvStore, closeStudentOverlays } = require('./helpers.cjs');

(async () => {
  const kvStore = baseKvStore();
  kvStore.set('student:matutino:AlunoAnalise', JSON.stringify({
    name: 'AlunoAnalise', shift: 'matutino', avatar: {},
    files: [{ name: 'Program.cs', code: 'int nome = 1;' }],
    phase: 'coding', lastSeen: Date.now(), nyxPoints: 0, score: 0,
  }));

  const browser = await launchBrowser();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const jsErrors = await mockRoutes(page, kvStore);

  // só o Gemini tem chave, e ele está fora do ar; as reservas respondem "falta a chave"
  const pedidos = [];
  await page.route('**/api/claude', async (route) => {
    if (route.request().method() === 'GET') { await route.fulfill({ status: 200, contentType: 'application/json', body: '{"configured":true}' }); return; }
    const { provider } = JSON.parse(route.request().postData() || '{}');
    pedidos.push(provider);
    if (!provider || provider === 'gemini') { await route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'modelo aposentado (simulado)' }) }); return; }
    await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'missing_api_key', message: `${provider.toUpperCase()}_API_KEY ainda não está configurada no Vercel.` }) });
  });

  await page.goto('http://localhost:4173/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(700);
  await page.click('text=Aluno');
  await page.waitForTimeout(500);
  await page.click('text=☀️ Matutino');
  await page.waitForTimeout(500);
  await page.waitForSelector('text=AlunoAnalise', { timeout: 10000 });
  await page.click('text=AlunoAnalise');
  await page.waitForTimeout(1200);
  await closeStudentOverlays(page);

  await page.waitForSelector('button:has-text("✨ Analisar código")', { timeout: 10000 });
  await page.click('button:has-text("✨ Analisar código")');
  // espera o botão voltar ao normal (a sequência gemini→nvidia já terminou)
  await page.waitForSelector('button:has-text("✨ Analisar código"):not(:has-text("Analisando"))', { timeout: 15000 });
  await page.waitForTimeout(500);

  check('SEM erro de JS', jsErrors.length === 0, jsErrors.slice(0, 3).join(' | '));

  const texto = await page.evaluate(() => document.body.innerText);
  check('Tentou o Gemini primeiro e a Anthropic por último', pedidos.filter(Boolean)[0] === 'gemini' && pedidos.at(-1) === 'anthropic', pedidos.join(','));
  check('Mostra a falha de verdade do Gemini', texto.includes('modelo aposentado (simulado)'));
  check('Não mostra a chave que falta na reserva', !texto.includes('ANTHROPIC_API_KEY'));

  await ctx.close();
  await browser.close();
  process.exit(summary('RESERVA SEM CHAVE NÃO ESCONDE A FALHA DO GEMINI') ? 0 : 1);
})().catch(e => { console.log('FATAL', e.message, e.stack); process.exit(1); });
