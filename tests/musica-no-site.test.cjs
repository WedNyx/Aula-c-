// Música no site inteiro: pesquisar, escolher a playlist, tocar fora da central, trocar, voltar,
// parar, recolher, tocar a partir do resumo e o bloqueio do professor chegando no aluno.
const { check, summary, launchBrowser, mockRoutes, baseKvStore, loginTeacher, closeStudentOverlays } = require('./helpers.cjs');
const { faixas, ligarYouTube } = require('./youtube-de-mentira.cjs');

const preparar = (studentsCanAdd = true) => {
  const kv = baseKvStore({ city: 'Sobradinho', classDays: ['2026-07-20'] });
  kv.set('teachermeta:main', JSON.stringify({ city: 'Sobradinho', classDays: ['2026-07-20'], contentNames: {}, allowWeekend: true, schedule: { matutino: { start: '', end: '' } },
    musicSettings: { matutino: { enabled: true, studentsCanAdd, tracks: [{ ...faixas[3], addedBy: 'professor' }, { ...faixas[4], addedBy: 'Aluna_Teste' }, { id: 'velha', provider: 'spotify', externalId: 'x', title: 'Faixa antiga', artist: 'Alguém', url: 'https://open.spotify.com/track/abc' }] } } }));
  kv.set('student:matutino:AlunoSom', JSON.stringify({ name: 'AlunoSom', shift: 'matutino', avatar: {}, files: [{ name: 'Program.cs', code: '' }], phase: 'coding', lastSeen: Date.now(), nyxPoints: 0,
    personalMusicTracks: [faixas[2]], summaryHistory: { '2026-07-20': { intro: 'Resumo de teste', secoes: [{ titulo: 'Variáveis', explicacao: 'Guardam valores.' }] } } }));
  return kv;
};
async function entrar(browser, kv, opcoes) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await ctx.newPage();
  const erros = await mockRoutes(page, kv);
  const yt = await ligarYouTube(page, opcoes);
  await page.goto('http://localhost:4173/');
  await page.click('text=Aluno'); await page.click('text=☀️ Matutino'); await page.click('text=AlunoSom');
  await page.locator('button:has-text("Central de músicas")').first().waitFor({ timeout: 20000 });
  await closeStudentOverlays(page);
  return { ctx, page, erros, yt, player: page.locator('.player-musica') };
}
const central = async page => { await page.locator('button:has-text("Central de músicas")').first().click(); await page.locator('.mus-janela').waitFor(); };
const ate = async (fn, ms = 6000) => { const fim = Date.now() + ms; while (Date.now() < fim) { try { if (await fn()) return true; } catch {} await new Promise(r => setTimeout(r, 100)); } return false; };

async function tocarPeloSite(browser) {
  const kv = preparar();
  const { ctx, page, erros, yt, player } = await entrar(browser, kv);
  await central(page);
  check('Nada de Spotify na central', !/spotify/i.test(await page.locator('.mus-janela').innerText()));
  await page.fill('input[aria-label="Pesquisar música"]', 'lofi'); await page.keyboard.press('Enter');
  const linhas = page.locator('ul[aria-label="Resultados da pesquisa"] > li');
  await linhas.nth(4).waitFor();
  check('Resultados com capa do vídeo', await ate(() => linhas.locator('img').evaluateAll(i => i.length === 5 && i.every(x => x.naturalWidth > 0))));
  await linhas.nth(0).getByRole('button', { name: /^Adicionar/ }).click();
  check('Pergunta em qual playlist adicionar', await linhas.nth(0).getByRole('button', { name: 'Minha playlist' }).isVisible() && await linhas.nth(0).getByRole('button', { name: 'Playlist da turma' }).isVisible());
  await linhas.nth(0).getByRole('button', { name: 'Minha playlist' }).click();
  check('Música entra na playlist pessoal', await ate(() => JSON.parse(kv.get('student:matutino:AlunoSom')).personalMusicTracks.some(t => t.externalId === faixas[0].externalId)));
  await linhas.nth(1).getByRole('button', { name: /^Adicionar/ }).click();
  await linhas.nth(1).getByRole('button', { name: 'Playlist da turma' }).click();
  check('Música entra na playlist da turma', await ate(() => JSON.parse(kv.get('teachermeta:main')).musicSettings.matutino.tracks.some(t => t.externalId === faixas[1].externalId)));

  await page.locator('.mus-abas button', { hasText: 'Playlist da turma' }).click();
  check('Link antigo aparece apagado, sem botão de tocar', await page.locator('.mus-linha.antiga .mus-capa').isDisabled());
  await page.locator('.mus-tocar .principal').click();
  check('O vídeo toca', await ate(() => yt.video().evaluate(() => window.__estado === 1)));
  await page.click('button[aria-label="Fechar central de músicas"]');
  await page.waitForTimeout(700);
  check('Fechar a central não para a música', await player.isVisible() && await yt.video().evaluate(() => window.__estado) === 1);
  const quadro = await page.locator('.player-musica iframe').elementHandle();
  const titulo = () => page.locator('.pm-faixa b').innerText();
  check('Mostra a primeira da playlist', await titulo() === faixas[3].title, await titulo());
  await player.getByRole('button', { name: 'Próxima música' }).click();
  check('Próxima troca o vídeo', await ate(async () => await titulo() === faixas[4].title && await yt.video().evaluate(() => window.__id === 'musica00005' && window.__estado === 1)));
  await player.getByRole('button', { name: 'Música anterior' }).click();
  check('Anterior volta', await ate(async () => await titulo() === faixas[3].title && await yt.video().evaluate(() => window.__id === 'musica00004' && window.__estado === 1)));
  await yt.video().evaluate(() => window.__fim());
  check('Quando acaba, a próxima entra sozinha', await ate(async () => await titulo() === faixas[4].title && await yt.video().evaluate(() => window.__id === 'musica00005' && window.__estado === 1)));
  await page.waitForTimeout(600);
  check('E avança só uma', await titulo() === faixas[4].title, await titulo());
  await player.getByRole('button', { name: 'Abrir player' }).click();
  check('Aberto mostra o vídeo grande', (await page.locator('.pm-video').boundingBox()).width > 340);
  await player.getByRole('button', { name: 'Recolher player' }).click();
  check('Recolhido fica baixinho', (await player.boundingBox()).height < 80, String((await player.boundingBox()).height));
  check('Vídeo pequeno cabe inteiro na barra', await page.evaluate(() => { const v = document.querySelector('.pm-video'), f = v.querySelector('iframe'); return Math.abs(v.clientHeight - f.clientHeight) <= 1; }));
  check('Recolher não reinicia o vídeo', await quadro.evaluate(el => el.isConnected) && await yt.video().evaluate(() => window.__estado) === 1);
  await player.getByRole('button', { name: 'Pausar música' }).click();
  check('Pausa', await ate(() => yt.video().evaluate(() => window.__estado === 2)));
  await player.getByRole('button', { name: 'Tocar música' }).click();
  check('Continua', await ate(() => yt.video().evaluate(() => window.__estado === 1)));

  await page.locator('button:has-text("Caderno")').first().click();
  const noResumo = page.locator('.mus-resumo');
  await noResumo.waitFor();
  await noResumo.getByRole('button', { name: 'Trocar playlist' }).click();
  await noResumo.getByRole('button', { name: /Minha playlist/ }).click();
  check('No resumo dá para escolher a playlist', await ate(async () => await titulo() === faixas[2].title && await yt.video().evaluate(() => window.__id === 'musica00003' && window.__estado === 1)), await titulo());

  kv.set('musiclock:matutino', '1');
  const t0 = Date.now();
  check('Bloqueio do professor tira o vídeo da tela', await ate(async () => await page.locator('.player-musica iframe').count() === 0 && /bloqueada/i.test(await player.innerText()), 14000));
  check('Em até 12 segundos', Date.now() - t0 < 12000, `${Date.now() - t0} ms`);
  check('O resumo também avisa', /bloqueada/i.test(await noResumo.innerText()));
  kv.set('musiclock:matutino', '0');
  await page.evaluate(() => window.dispatchEvent(new Event('nyx:batida')));
  check('Liberada, volta pausada na mesma música', await ate(async () => await titulo() === faixas[2].title && await player.getByRole('button', { name: 'Tocar música' }).isVisible(), 45000));
  await player.getByRole('button', { name: 'Tocar música' }).click();
  check('E toca de novo', await ate(() => yt.video().evaluate(() => window.__estado === 1)));
  await player.getByRole('button', { name: 'Abrir player' }).click();
  await player.getByRole('button', { name: 'Parar e fechar a música' }).click();
  check('Parar fecha o player', await ate(async () => await player.count() === 0));
  check('A regra de segurança do site não barra nada', yt.bloqueios.length === 0, yt.bloqueios[0]);
  check('SEM erro de JS (aluno)', erros.length === 0, erros.slice(0, 3).join(' | '));
  await ctx.close();
}

async function sugestaoEBloqueio(browser) {
  const kv = preparar(false);
  const { ctx, page, erros, player } = await entrar(browser, kv, { resultados: [{ ...faixas[0], externalId: 'proibido001', id: 'youtube:proibido001', title: 'Vídeo fechado' }, faixas[1]] });
  await central(page);
  await page.fill('input[aria-label="Pesquisar música"]', 'qualquer'); await page.keyboard.press('Enter');
  const linhas = page.locator('ul[aria-label="Resultados da pesquisa"] > li');
  await linhas.nth(1).waitFor();
  await linhas.nth(0).locator('.mus-capa').click();
  check('Vídeo que não pode tocar é pulado sozinho', await ate(async () => await player.locator('.pm-faixa b').innerText() === faixas[1].title, 8000));
  await linhas.nth(1).getByRole('button', { name: /^Adicionar/ }).click();
  await linhas.nth(1).getByRole('button', { name: 'Sugerir para a turma' }).click();
  check('Sem adição direta, a música vai para aprovação', await ate(async () => /quando o professor aprovar/.test(await linhas.nth(1).innerText())));
  check('SEM erro de JS (aluno da sugestão)', erros.length === 0, erros.slice(0, 3).join(' | '));
  await ctx.close();

  const ctxT = await browser.newContext({ viewport: { width: 1400, height: 950 } });
  const prof = await ctxT.newPage();
  const errosT = await mockRoutes(prof, kv);
  await ligarYouTube(prof);
  await loginTeacher(prof);
  await prof.click('text=Música da turma');
  await prof.locator('.mus-abas button', { hasText: 'Sugestões' }).click();
  const pedido = prof.locator('.mus-linha', { hasText: faixas[1].title });
  await pedido.waitFor();
  check('Professor vê quem sugeriu', /AlunoSom/.test(await pedido.innerText()), await pedido.innerText());
  await pedido.getByRole('button', { name: 'Aprovar' }).click();
  check('Aprovada entra na playlist da turma', await ate(() => JSON.parse(kv.get('teachermeta:main')).musicSettings.matutino.tracks.some(t => t.externalId === faixas[1].externalId && t.addedBy === 'AlunoSom')));
  check('E sai da fila', await ate(() => ![...kv.keys()].some(k => k.startsWith('musicsuggestion:'))));
  await prof.getByRole('button', { name: 'Bloquear agora' }).click();
  check('Botão bloqueia a turma', await ate(() => kv.get('musiclock:matutino') === '1') && await prof.locator('text=Música bloqueada').first().isVisible());
  await prof.locator('button:has-text("Monitoramento")').first().click();
  const noMonitor = prof.locator('button:has-text("Liberar música: ")').first();
  await noMonitor.waitFor();
  await noMonitor.click();
  check('E o Monitoramento também libera', await ate(() => kv.get('musiclock:matutino') === '0'));
  check('SEM erro de JS (professor)', errosT.length === 0, errosT.slice(0, 3).join(' | '));
  await ctxT.close();
}

(async () => {
  const browser = await launchBrowser();
  await Promise.all([tocarPeloSite(browser), sugestaoEBloqueio(browser)]);
  await browser.close();
  process.exit(summary('MÚSICA EM QUALQUER TELA, COM BLOQUEIO DO PROFESSOR') ? 0 : 1);
})().catch(e => { console.log('FATAL', e.message, e.stack); process.exit(1); });
