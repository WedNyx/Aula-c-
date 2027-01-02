// O aviso de erro flutua por cima do painel do Nyx: o fundo precisa ser cheio (em todos os temas),
// e a correção não pode aparecer na tela antes de o aluno pedir a dica.
const { check, summary, launchBrowser, mockRoutes, baseKvStore, closeStudentOverlays, BASE_URL } = require('./helpers.cjs');
const TEMAS = ['', 'celestial', 'mar', 'floresta', 'algodao', 'carmesim', 'prisma', 'sonhos', 'lua', 'taverna', 'sombrio', 'claro', 'classico'];

(async () => {
  const kv = baseKvStore();
  kv.set('student:matutino:AlunoDica', JSON.stringify({
    name: 'AlunoDica', shift: 'matutino', avatar: {}, phase: 'coding', lastSeen: Date.now(), nyxPoints: 0, score: 0,
    files: [{ name: 'Program.cs', code: 'string nome = "Lia";\nConsole.WriteLine(nome)' }],
  }));
  const browser = await launchBrowser();
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const erros = await mockRoutes(page, kv);
  await page.goto(BASE_URL + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(700);
  await page.click('text=Aluno');
  await page.click('text=☀️ Matutino');
  await page.click('text=AlunoDica');
  await page.waitForTimeout(1200);
  await closeStudentOverlays(page);
  await page.click('button:has-text("✨ Analisar código")');
  const balao = page.locator('.balao-erro');
  await balao.waitFor({ timeout: 10000 });
  await page.waitForTimeout(500);

  const painel = page.locator('.student-companion-card');
  const status = page.locator('.editor-status-app [role=status]');
  check('O painel do Nyx convida a tentar, sem contar a resposta', /peça uma dica/.test(await painel.innerText()) && !/Exemplo:|Teclas para usar/.test(await painel.innerText()), await painel.innerText());
  check('A linha embaixo do editor também não conta a resposta', !/Exemplo:/.test(await status.innerText()), await status.innerText());

  const transparentes = [];
  for (const t of TEMAS) {
    const cor = await page.evaluate(t => {
      if (t) document.documentElement.dataset.tema = t; else delete document.documentElement.dataset.tema;
      const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      c.fillStyle = getComputedStyle(document.querySelector('.balao-erro')).backgroundColor; c.fillRect(0, 0, 1, 1);
      return c.getImageData(0, 0, 1, 1).data[3];
    }, t);
    if (cor !== 255) transparentes.push(`${t || 'padrão'}:${cor}`);
  }
  check('O fundo do aviso é cheio em todos os temas', transparentes.length === 0, transparentes.join(' '));

  const porCima = await page.evaluate(() => {
    const anel = [...document.querySelectorAll('div')].find(d => d.style.position === 'fixed' && d.style.borderWidth === '3px');
    const b = document.querySelector('.balao-erro');
    return !!anel && b.parentElement === document.body && Number(getComputedStyle(b).zIndex) > Number(getComputedStyle(anel).zIndex) && !anel.contains(b);
  });
  check('O aviso fica por cima da borda vermelha do editor', porCima);

  await balao.locator('button:has-text("Quero uma dica")').click();
  await page.waitForTimeout(300);
  check('Depois de pedir a dica, as teclas aparecem', /Teclas para usar/.test(await painel.innerText()));
  await balao.locator('button:has-text("mostra a correção")').click();
  check('Pedindo de novo, a correção aparece no aviso', /;/.test(await balao.innerText()));
  await balao.locator('button:has-text("✕")').click();
  await page.waitForTimeout(300);
  check('Fechando o aviso, a explicação continua no painel do Nyx', /Linha 2/.test(await painel.innerText()), await painel.innerText());
  check('Nenhum erro de JavaScript', erros.length === 0, erros.join(' | '));
  await browser.close();
  summary('AVISO DE ERRO');
})();
