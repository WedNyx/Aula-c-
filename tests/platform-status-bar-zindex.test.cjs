// A faixa de baixo (hora, clima, bateria, lua) fica sempre à vista, na frente de tudo. Ela já bloqueou
// botões de janelas e a dica do tour quando flutuava por cima deles; agora tem um espaço só dela:
// tudo que ocupa a tela inteira precisa terminar acima da faixa. Aqui isso é medido com o site aberto.
const { check, summary, launchBrowser, mockRoutes, baseKvStore, loginNewStudent, loginTeacher, closeStudentOverlays } = require('./helpers.cjs');

const medir = page => page.evaluate(() => {
  const faixa = document.querySelector('.platform-status-bar').getBoundingClientRect();
  const naFrente = [.25, .5, .75].every(p => document.elementFromPoint(innerWidth * p, faixa.top + 12)?.closest('.platform-status-bar, .platform-version, .lembrete-agua'));
  const invadem = [...document.querySelectorAll('button, a, input, textarea')].filter(b => {
    let fixo = b; while (fixo && getComputedStyle(fixo).position !== 'fixed') fixo = fixo.parentElement;
    if (!fixo || b.closest('.platform-status-bar, .platform-version, .lembrete-agua')) return false;
    // o que rola por dentro da janela pode passar por baixo: vale a parte visível
    let baixo = b.getBoundingClientRect().bottom; if (!b.getClientRects().length) return false;
    for (let e = b.parentElement; e && e !== fixo.parentElement; e = e.parentElement) if (/auto|scroll|hidden/.test(getComputedStyle(e).overflowY)) baixo = Math.min(baixo, e.getBoundingClientRect().bottom);
    return baixo > faixa.top + 1;
  }).map(b => (b.innerText || b.getAttribute('aria-label') || b.tagName).slice(0, 30));
  return { naFrente, invadem };
});
const confere = async (page, nome) => {
  await page.waitForTimeout(450);
  const m = await medir(page);
  check(`${nome}: a faixa aparece e não cobre nenhum botão`, m.naFrente && !m.invadem.length, JSON.stringify(m));
};

(async () => {
  const browser = await launchBrowser();
  const nova = async (w, h) => { const page = await (await browser.newContext({ viewport: { width: w, height: h } })).newPage(); page.setDefaultTimeout(8000); return { page, erros: await mockRoutes(page, baseKvStore()) }; };
  const aluno = async (w, h) => {
    const { page, erros } = await nova(w, h); const t = `Aluno ${w}x${h}`;
    await loginNewStudent(page, 'Lia Souza'); await closeStudentOverlays(page);
    await confere(page, `${t}, aula`);
    await page.click('[aria-label="Abrir ajustes do painel do aluno"]'); await page.click('button:has-text("Tema e cores")');
    await confere(page, `${t}, temas`);
    await page.click('.tema-janela .fechar-janela');
    await page.click('[aria-label="Ampliar editor de código"]');
    await confere(page, `${t}, editor ampliado`);
    await page.click('[aria-label="Reduzir editor de código"]');
    const abrir = async nome => { if (w <= 700) { await page.click('.nav-aluno-celular button:has-text("Explorar")'); await page.click(`.dashboard-secondary button:has-text("${nome}"), main button:has-text("${nome}"), button:has-text("${nome}") >> visible=true`); } else await page.click(`.dashboard-sidebar button:has-text("${nome}")`); };
    for (const nome of ['Santuário Lunar', 'Jogos']) { await abrir(nome); await confere(page, `${t}, ${nome}`); if (nome === 'Santuário Lunar') await page.click('[aria-label="Fechar Santuário Lunar"]'); }
    check(`${t}: sem erro de JS`, !erros.length, erros.slice(0, 3).join(' | '));
  };
  const professor = async () => {
    const { page, erros } = await nova(1280, 720);
    await loginTeacher(page); await page.waitForTimeout(800);
    await confere(page, 'Professor, painel');
    await page.click('button[title="Conversar com o Nyx"]'); await confere(page, 'Professor, chat do Nyx'); await page.click('.bolha-nyx');
    await page.click('[aria-label="Abrir outras ações do professor"]'); await page.click('button:has-text("Abrir Telão")');
    await confere(page, 'Professor, Telão');
    check('Professor: sem erro de JS', !erros.length, erros.slice(0, 3).join(' | '));
  };
  await Promise.all([aluno(1280, 720), aluno(390, 844), professor()]);
  await browser.close();
  process.exit(summary('FAIXA DE BAIXO SEMPRE À VISTA, SEM COBRIR BOTÕES') ? 0 : 1);
})().catch(e => { console.log('FATAL', e.message); process.exit(1); });
