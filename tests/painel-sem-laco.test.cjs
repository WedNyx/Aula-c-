// O painel do professor relia o teclado travado sem parar: a lista de turmas era recriada a cada
// desenho, o que disparava a leitura, que redesenhava a tela... milhares de pedidos por minuto.
// Também confere que o aluno parado avisa que está na sala sem regravar o perfil inteiro.
const { check, summary, launchBrowser, mockRoutes, baseKvStore, loginTeacher, closeStudentOverlays, BASE_URL } = require('./helpers.cjs');

(async () => {
  const kv = baseKvStore({});
  kv.set('student:matutino:AlunoParado', JSON.stringify({ name: 'AlunoParado', shift: 'matutino', avatar: {}, files: [{ name: 'Program.cs', code: 'int x = 1;' }], phase: 'coding', lastSeen: Date.now(), nyxPoints: 0 }));
  const browser = await launchBrowser();
  const conta = page => { const pedidos = []; page.on('request', r => { if (r.url().endsWith('/api/kv')) pedidos.push(JSON.parse(r.postData() || '{}')); }); return pedidos; };

  const prof = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const errosP = await mockRoutes(prof, kv);
  const pedidosP = conta(prof);
  await loginTeacher(prof);
  await prof.waitForTimeout(3000);

  const aluno = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const errosA = await mockRoutes(aluno, kv);
  const pedidosA = conta(aluno);
  await aluno.goto(BASE_URL + '/', { waitUntil: 'domcontentloaded' });
  await aluno.click('text=Aluno'); await aluno.click('text=☀️ Matutino'); await aluno.click('text=AlunoParado');
  await closeStudentOverlays(aluno);
  await aluno.waitForTimeout(21000); // passa a primeira batida, que ainda pode salvar conquistas
  pedidosP.length = 0; pedidosA.length = 0;
  const visto = JSON.parse(kv.get('student:matutino:AlunoParado')).lastSeen;
  await aluno.waitForTimeout(31000);

  check('Painel aberto faz poucos pedidos', pedidosP.length > 0 && pedidosP.length <= 25, `${pedidosP.length} em 31s`);
  check('Aluno parado faz poucos pedidos', pedidosA.length > 0 && pedidosA.length <= 5, `${pedidosA.length} em 31s: ${pedidosA.map(p => p.action + ':' + (p.key || p.prefix || ''))}`);
  check('Aluno parado não regrava o perfil', !pedidosA.some(p => p.action === 'set' && String(p.key).startsWith('student:')));
  check('Aluno parado continua aparecendo online', JSON.parse(kv.get('student:matutino:AlunoParado')).lastSeen > visto);

  // digitou e saiu da aba: o código é salvo na hora, sem esperar a próxima batida
  await aluno.locator('textarea').first().click();
  await aluno.keyboard.type('// novo');
  await aluno.waitForTimeout(400);
  await aluno.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await aluno.waitForTimeout(1500);
  check('Código salvo ao sair da aba', JSON.stringify(JSON.parse(kv.get('student:matutino:AlunoParado')).files).includes('// novo'));
  check('SEM erro de JS', errosP.length + errosA.length === 0, [...errosP, ...errosA].join(' | '));
  const ok = summary('PAINEL SEM LAÇO E ALUNO PARADO ECONÔMICO');
  await browser.close();
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
