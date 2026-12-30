// Uma leitura que falha não é "vazio": nada do que está guardado pode ser salvo em branco por cima.
const { check, summary, launchBrowser, mockRoutes, baseKvStore, loginTeacher, closeStudentOverlays, BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:4173' } = require('./helpers.cjs');

const ALUNA = 'student:matutino:Lia_Souza', CODIGO = 'teachercode:matutino';
const semRede = e => !/ERR_FAILED|Failed to fetch|Failed to load|NetworkError/.test(e);

(async () => {
  const browser = await launchBrowser();
  const novo = async (chave, semear) => {
    const kv = baseKvStore(); semear(kv);
    const page = await (await browser.newContext({ viewport: { width: 1366, height: 800 } })).newPage();
    page.setDefaultTimeout(15000);
    const erros = await mockRoutes(page, kv);
    await page.addInitScript(() => sessionStorage.setItem('aula-csharp:cinematic-intro-seen:v2', 'true'));
    const rede = { caida: true };
    await page.route('**/api/kv', r => {
      const c = r.request().postDataJSON() || {};
      const le = (c.action === 'get' && c.key === chave) || (c.action === 'mget' && c.keys?.includes(chave));
      return rede.caida && le ? r.abort() : r.fallback();
    });
    return { kv, page, erros, rede };
  };

  const aluna = async () => {
    const perfil = { name: 'Lia Souza', shift: 'matutino', nyxPoints: 240, achievements: ['primeiro'], files: [{ name: 'Program.cs', code: 'Console.WriteLine("guardado");' }], code: 'Console.WriteLine("guardado");', createdAt: Date.now() - 9e8, lastSeen: Date.now() - 9e7, phase: 'coding' };
    const { kv, page, erros, rede } = await novo(ALUNA, k => k.set(ALUNA, JSON.stringify(perfil)));
    await page.goto(BASE_URL + '/', { waitUntil: 'domcontentloaded' });
    await page.click('text=Aluno'); await page.click('text=☀️ Matutino'); await page.click('text=Lia Souza');
    check('Aluna: sem conexão, o site avisa que o perfil está guardado', await page.waitForSelector('text=Seu perfil está guardado', { timeout: 6000 }).then(() => true, () => false));
    await page.waitForTimeout(14000); // passa do autosave de 12 s
    const no = JSON.parse(kv.get(ALUNA));
    check('Aluna: pontos e código continuam guardados', no.nyxPoints === 240 && /guardado/.test(no.files[0].code), JSON.stringify([no.nyxPoints, no.files]));
    rede.caida = false;
    await closeStudentOverlays(page);
    check('Aluna: quando a conexão volta, o código dela aparece', await page.waitForFunction(() => [...document.querySelectorAll('textarea')].some(t => t.value.includes('guardado'))).then(() => true, () => false));
    check('Aluna: sem erro de JS', erros.filter(semRede).length === 0, erros.join(' | '));
  };

  const professor = async () => {
    const { kv, page, erros, rede } = await novo(CODIGO, k => k.set(CODIGO, JSON.stringify({ files: [{ name: 'Program.cs', code: '// aula do professor' }], at: 1 })));
    await loginTeacher(page); await page.waitForTimeout(3000);
    check('Professor: o código da turma não é trocado por um arquivo em branco', /aula do professor/.test(kv.get(CODIGO)), kv.get(CODIGO));
    rede.caida = false;
    await page.waitForTimeout(6000);
    const salvos = [];
    await page.route('**/api/kv', r => { const c = r.request().postDataJSON() || {}; if (c.action === 'set' && String(c.key).startsWith('teachercode:')) salvos.push(c.key); return r.fallback(); });
    await page.click('.dashboard-sidebar-item:has-text("Meu código")');
    const editor = page.locator('textarea').filter({ visible: true }).first();
    check('Professor: quando a conexão volta, o código aparece', await page.waitForFunction(() => [...document.querySelectorAll('textarea')].some(t => t.value.includes('aula do professor'))).then(() => true, () => false));
    await editor.focus(); await page.keyboard.press('End'); await page.keyboard.type(' nova');
    await page.waitForTimeout(2500);
    check('Professor: editar salva só a turma mexida', /nova/.test(kv.get(CODIGO)) && new Set(salvos).size === 1, JSON.stringify([salvos, kv.get(CODIGO)]));
    check('Professor: sem erro de JS', erros.filter(semRede).length === 0, erros.join(' | '));
  };

  await Promise.all([aluna(), professor()]);
  await browser.close();
  process.exit(summary('LEITURA QUE FALHA NÃO APAGA NADA') ? 0 : 1);
})().catch(e => { console.log('FATAL', e.message); process.exit(1); });
