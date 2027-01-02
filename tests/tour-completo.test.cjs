// Percorre o tour inteiro do aluno e o do professor: todo passo precisa destacar algo que existe na tela.
const H = require('./helpers.cjs');
const { check, summary } = H;

async function percorre(page, nome) {
  const vistos = [], semAlvo = [];
  for (let i = 0; i < 60; i++) {
    const caixa = page.locator('.pop').filter({ has: page.locator('button', { hasText: /Próximo →|Entendi! 🚀/ }) }).last();
    if (!(await caixa.count())) break;
    const titulo = (await caixa.innerText()).split('\n')[0];
    vistos.push(titulo);
    // o anel é o primeiro filho da camada do tour e só ganha borda quando o alvo foi encontrado
    const achou = await page.waitForFunction(() => {
      const c = [...document.querySelectorAll('.pop')].find(p => /Próximo →|Entendi! 🚀/.test(p.innerText));
      return Boolean(c?.parentElement.firstElementChild.style.border);
    }, null, { timeout: 2500 }).then(() => true, () => false);
    if (!achou) semAlvo.push(titulo);
    await caixa.locator('button', { hasText: /Próximo →|Entendi! 🚀/ }).click();
    await page.waitForTimeout(60);
  }
  check(`${nome}: todo passo destaca algo na tela (${vistos.length} passos)`, vistos.length > 25 && !semAlvo.length, semAlvo.join(' | '));
  return vistos;
}

const novaPagina = async (browser, kv) => {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  return { page, erros: await H.mockRoutes(page, kv) };
};

(async () => {
  const browser = await H.launchBrowser();
  const aluno = async (music) => {
    const kv = H.baseKvStore({ musicSettings: { matutino: { enabled: music, surface: 'student', studentsCanAdd: true, tracks: [] } } });
    const { page, erros } = await novaPagina(browser, kv);
    await H.loginNewStudent(page, 'Aluno Tour');
    await H.closeStudentOverlays(page);
    await page.click('.dashboard-sidebar [data-tour="repetir-tour"]');
    const passos = await percorre(page, music ? 'Aluno com música liberada' : 'Aluno');
    check(music ? 'Com a música liberada, o tour mostra a Central de músicas' : 'Sem música liberada, o tour pula a Central de músicas', passos.some(t => t.includes('Central de músicas')) === music);
    check('O tour mostra Versões anteriores e Analisar código', ['Versões anteriores', 'Analisar código'].every(n => passos.some(t => t.includes(n))));
    check('Aluno: sem erro de JS', erros.length === 0, erros.slice(0, 3).join(' | '));
  };
  const professor = async () => {
    const kv = H.baseKvStore(); const n = Date.now();
    kv.set('student:matutino:Aluno_Um', JSON.stringify({ name: 'Aluno Um', shift: 'matutino', joinedAt: n, createdAt: n, lastSeen: n, phase: 'coding', files: [{ name: 'Program.cs', code: 'int a = 1;' }] }));
    const { page, erros } = await novaPagina(browser, kv);
    await H.loginTeacher(page);
    await page.click('[aria-label="Abrir outras ações do professor"]');
    await page.click('button:has-text("Refazer tour")');
    await percorre(page, 'Professor');
    check('Professor: sem erro de JS', erros.length === 0, erros.slice(0, 3).join(' | '));
  };
  const r = await Promise.allSettled([aluno(false), aluno(true), professor()]);
  r.forEach(x => x.reason && check('O tour roda até o fim', false, x.reason.message.slice(0, 300)));
  await browser.close();
  process.exit(summary('tour completo') ? 0 : 1);
})();
