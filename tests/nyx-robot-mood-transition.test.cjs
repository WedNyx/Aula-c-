// O Nyx reage a cada mudança de humor: pensa enquanto a IA analisa e comemora quando o código está
// certo. Este teste compara o desenho de verdade (os pixels do canvas), porque a cor vive lá dentro:
// orelhas, antena e cristal ficam amarelos ao pensar e verdes ao acertar, e o corpo continua roxo.
const { check, summary, launchBrowser, mockRoutes, baseKvStore, closeStudentOverlays } = require('./helpers.cjs');

const csharpCode = 'using System;\nclass Program { static void Main() { Console.WriteLine("oi"); } }';

// quantos pontos do desenho são azuis, amarelos, verdes e roxos
const cores = tela => {
  const d = tela.getContext('2d').getImageData(0, 0, tela.width, tela.height).data, n = { azul: 0, amarelo: 0, verde: 0, roxo: 0 };
  for (let i = 0; i < d.length; i += 4) {
    const [r, g, b, a] = [d[i], d[i + 1], d[i + 2], d[i + 3]]; if (a < 200) continue;
    if (b > 190 && g > 120 && r < 120) n.azul++;
    if (r > 200 && g > 130 && b < 110) n.amarelo++;
    if (g > 170 && r < 120 && b < 190) n.verde++;
    if (b > 110 && g < 80 && r > 50 && r < 130) n.roxo++;
  }
  return n;
};

(async () => {
  const kvStore = baseKvStore();
  kvStore.set('student:matutino:AlunoRobo', JSON.stringify({
    name: 'AlunoRobo', shift: 'matutino', avatar: {}, files: [{ name: 'Program.cs', code: csharpCode }],
    phase: 'coding', lastSeen: Date.now(), nyxPoints: 0, score: 0,
  }));

  const browser = await launchBrowser();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const jsErrors = await mockRoutes(page, kvStore);

  // a resposta só chega quando o teste manda, pra dar tempo de ver o Nyx pensando
  let responde; const liberado = new Promise(r => { responde = r; });
  await page.route('**/api/claude', async (route) => {
    if (route.request().method() === 'GET') { await route.fulfill({ status: 200, contentType: 'application/json', body: '{"configured":true}' }); return; }
    await liberado;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ content: [{ text: JSON.stringify({ analise: 'ok', ok: true, message: 'Mandou bem!', missingChars: [], errors: [] }) }] }) });
  });

  await page.goto('http://localhost:4173/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(700);
  await page.click('text=Aluno');
  await page.waitForTimeout(500);
  await page.click('text=☀️ Matutino');
  await page.waitForSelector('text=AlunoRobo', { timeout: 10000 });
  await page.click('text=AlunoRobo');
  await page.waitForTimeout(1200);
  await closeStudentOverlays(page);

  const nyx = page.locator('.student-nyx-stage .nyx-vivo');
  await page.locator('.student-nyx-stage .nyx-pronto canvas').waitFor({ state: 'attached', timeout: 20000 });
  // espera o desenho chegar na cor pedida, em vez de contar com um tempo fixo
  const ate = async (passou) => { let c; for (let i = 0; i < 60; i++) { c = await nyx.locator('canvas').evaluate(cores); if (passou(c)) break; await page.waitForTimeout(200); } return c; };

  await page.waitForSelector('button:has-text("✨ Analisar código")', { timeout: 10000 });
  await page.click('button:has-text("✨ Analisar código")');
  const pensando = await ate(c => c.amarelo > 300);
  check('Pensando: orelhas, antena e cristal ficam amarelos', pensando.amarelo > 300, JSON.stringify(pensando));
  check('Pensando: o corpo continua roxo', pensando.roxo > 2000, JSON.stringify(pensando));
  check('O estado aparece para leitura de tela e testes', (await nyx.getAttribute('data-nyx')) === 'thinking');

  responde();
  const certo = await ate(c => c.verde > 300 && c.amarelo < pensando.amarelo);
  check('Acertou: as mesmas partes ficam verdes', certo.verde > 300, JSON.stringify(certo));
  check('Acertou: o corpo continua roxo', certo.roxo > 2000, JSON.stringify(certo));

  check('SEM erro de JS', jsErrors.length === 0, jsErrors.slice(0, 5).join(' | '));

  await ctx.close();
  await browser.close();
  process.exit(summary('NYX: O HUMOR MUDA A POSE E A COR DOS CRISTAIS, E O CORPO CONTINUA ROXO') ? 0 : 1);
})().catch(e => { console.log('FATAL', e.message, e.stack); process.exit(1); });
