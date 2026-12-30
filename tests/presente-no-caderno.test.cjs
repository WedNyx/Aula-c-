// Presente misterioso do dia no Caderno: a atividade hoje é respondida pelo Caderno, mas o presente
// só existia na tela antiga de "Aula Concluída" (que não abre mais), então ninguém recebia.
// Confere: aparece ao enviar, soma UMA vez nos pontos, não volta no mesmo dia, não aparece antes de
// enviar nem ao rever atividade antiga. De quebra, o texto de ajuda do Desafio livre.
// FOTOS=<pasta> salva imagens de cada passo.
const { BASE_URL, check, summary, launchBrowser, mockRoutes, baseKvStore, closeStudentOverlays } = require('./helpers.cjs');

const dia = (n = 0) => { const d = new Date(Date.now() - n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const semana = () => { const n = new Date(); const d = new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())); d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7)); const a = new Date(Date.UTC(d.getUTCFullYear(), 0, 1)); return [d.getUTCFullYear(), Math.ceil(((d - a) / 864e5 + 1) / 7)]; };
const atividade = [
  { q: 'Qual laço repete enquanto a condição for verdadeira?', opts: ['if', 'while', 'switch', 'return'], correct: 1 },
  { q: 'O que i++ faz com a variável i?', opts: ['Diminui 1', 'Zera o valor', 'Soma 1', 'Mostra na tela'], correct: 2 },
];
const resumo = t => ({ intro: t, secoes: [{ emoji: '🔁', titulo: 'Laços', explicacao: 'Repetem um bloco.', exemplo: 'while (x < 3) x++;' }], dica: 'Confira a condição.', atividade });

async function entrar(browser, kv, viewport) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: process.env.FOTOS ? 2 : 1 });
  const page = await ctx.newPage();
  const erros = await mockRoutes(page, kv);
  await page.goto(BASE_URL + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(700);
  await page.click('text=Aluno');
  await page.waitForTimeout(500);
  await page.click('text=☀️ Matutino');
  await page.waitForSelector('text=Lia Souza', { timeout: 10000 });
  await page.click('text=Lia Souza');
  await page.waitForTimeout(1200);
  await closeStudentOverlays(page);
  return { ctx, page, erros };
}
const abrirMenu = async (page, nome) => {
  // no celular, o que não cabe na barra de baixo fica dentro de "Explorar"
  if (!(await page.locator(`button:has-text("${nome}")`).count())) { await page.click('.nav-aluno-celular button:has-text("Explorar")'); await page.waitForTimeout(600); }
  await page.evaluate(n => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim().startsWith(n)); if (!b) throw new Error('sem botão ' + n); b.click(); }, nome);
  await page.waitForTimeout(900);
};
const presente = page => page.locator('button:has-text("Presente misterioso do dia")');

(async () => {
  const kv = baseKvStore({ classDays: [dia()] });
  const [ano, sem] = semana();
  const wk = `${ano}-W${String(sem).padStart(2, '0')}`;
  kv.set('student:matutino:Lia_Souza', JSON.stringify({
    name: 'Lia Souza', shift: 'matutino', avatar: {}, files: [{ name: 'Program.cs', code: 'int x = 1;' }], phase: 'coding',
    lastSeen: Date.now(), nyxPoints: 50, summaryHistory: { [dia()]: resumo('Laços de repetição.'), [dia(3)]: resumo('Aula antiga.') },
    activityResults: { [dia(3)]: { score: 100, correct: 2, total: 2, answers: { 0: 1, 1: 2 }, submittedAt: Date.now() - 3 * 864e5 } },
    scoreHistory: { [dia(3)]: 100 },
    weeklyChallenge: { weekKey: wk, idea: 'Um jogo de adivinhar o número', steps: ['Sortear um número', 'Pedir o palpite', 'Comparar'], doneSteps: [0], status: 'building', createdAt: Date.now() },
  }));
  const browser = await launchBrowser();
  const foto = async (page, nome) => { if (process.env.FOTOS) await page.screenshot({ path: `${process.env.FOTOS}/${nome}.png` }); };
  const tela = process.env.CELULAR ? { width: 390, height: 844 } : { width: 1280, height: 800 };
  let { ctx, page, erros } = await entrar(browser, kv, tela);

  await abrirMenu(page, 'Caderno');
  check('Sem presente antes de enviar a atividade', (await presente(page).count()) === 0);
  const inicio = JSON.parse(kv.get('student:matutino:Lia_Souza')).nyxPoints;
  await page.locator('button:has-text("while")').first().click();
  await page.locator('button:has-text("Soma 1")').first().click();
  await page.click('button:has-text("Enviar respostas (vale nota)")');
  await page.waitForTimeout(900);
  await foto(page, '1-resultado');
  const antes = JSON.parse(kv.get('student:matutino:Lia_Souza')).nyxPoints;
  // este aluno já tem uma atividade antiga: da segunda em diante os pontos se perdiam no servidor
  check('A segunda atividade do aluno também soma os pontos (2 acertos)', antes === inicio + 2, `antes=${inicio} depois=${antes}`);
  await page.evaluate(() => { const b = [...document.querySelectorAll('button')].filter(x => /continuar|fechar|voltar|ok|entendi/i.test(x.textContent)); if (b.length) b[b.length - 1].click(); });
  await page.waitForTimeout(500);
  check('O presente aparece no Caderno depois de enviar', (await presente(page).count()) === 1);
  if (await presente(page).count()) {
    await presente(page).scrollIntoViewIfNeeded(); await page.waitForTimeout(400);
    await foto(page, '2-presente');
    await presente(page).evaluate(b => { b.click(); b.click(); });
    await page.waitForTimeout(900);
    await foto(page, '3-aberto');
    const pts = Number(((await page.locator('text=/\\+\\d+ pontos do Nyx/').first().textContent()).match(/\+(\d+)/) || [])[1]);
    const depois = JSON.parse(kv.get('student:matutino:Lia_Souza'));
    check('Dois toques rápidos somam só um presente', depois.nyxPoints === antes + pts, `antes=${antes} presente=${pts} depois=${depois.nyxPoints}`);
    check('Fica salvo que o presente de hoje já foi aberto', depois.giftLastClaim === dia());
  }
  check('SEM erro de JS', erros.length === 0, erros.slice(0, 3).join(' | '));
  await ctx.close();

  // volta no mesmo dia: a atividade está respondida e não há presente novo
  ({ ctx, page, erros } = await entrar(browser, kv, tela));
  await abrirMenu(page, 'Caderno');
  check('Ao voltar, a atividade aparece respondida', (await page.locator('button:has-text("Enviar respostas (vale nota)")').count()) === 0);
  check('Não ganha outro presente no mesmo dia', (await presente(page).count()) === 0);
  // sem presente aberto hoje, rever a atividade antiga também não dá presente
  const [, m, d] = dia(3).split('-');
  const s = JSON.parse(kv.get('student:matutino:Lia_Souza')); s.giftLastClaim = null; delete s.activityResults[dia()]; kv.set('student:matutino:Lia_Souza', JSON.stringify(s));
  await ctx.close();
  ({ ctx, page, erros } = await entrar(browser, kv, tela));
  await abrirMenu(page, 'Caderno');
  await page.locator(`button:has-text("${d}/${m}")`).first().click();
  await page.waitForTimeout(500);
  check('A atividade antiga abre com a nota guardada', (await page.locator('text=2/2').count()) > 0);
  check('Rever atividade antiga não dá presente', (await presente(page).count()) === 0);
  await page.keyboard.press('Escape');
  await page.locator('.fechar-janela, [aria-label="Fechar"]').first().click().catch(() => {});
  await page.waitForTimeout(400);

  await abrirMenu(page, 'Desafio livre');
  await foto(page, '4-desafio');
  check('Desafio livre abre no plano da semana', (await page.locator('text=Um jogo de adivinhar o número').count()) > 0);
  check('Desafio livre não manda mais para um chat que o aluno não tem', (await page.locator('text=/no chat/i').count()) === 0);
  check('Desafio livre indica o Analisar código', (await page.locator('p:has-text("Analisar código")').count()) > 0);
  check('SEM erro de JS ao voltar', erros.length === 0, erros.slice(0, 3).join(' | '));
  await ctx.close();
  await browser.close();
  process.exit(summary('PRESENTE DO DIA NO CADERNO') ? 0 : 1);
})().catch(e => { console.log('FATAL', e.message, e.stack); process.exit(1); });
