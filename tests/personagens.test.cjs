// Personagens animados (src/personagens): imagens completas, poses combinando com as reações,
// animação na escolha do avatar e retrato parado para quem pediu menos movimento.
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { check, summary, launchBrowser, mockRoutes, baseKvStore, loginNewStudent } = require('./helpers.cjs');
const RAIZ = path.resolve(__dirname, '..');

async function abreEscolha(browser, opcoes = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 950 }, ...opcoes });
  const page = await ctx.newPage();
  const erros = await mockRoutes(page, baseKvStore());
  await page.goto('http://localhost:4173/', { waitUntil: 'domcontentloaded' });
  await page.locator('text=Aluno').first().click();
  await page.locator('input[placeholder*="nome" i]').first().fill('Aluno Fictício');
  await page.click('button:has-text("Avançar")');
  await page.locator('.avatar-preset-grid button').first().waitFor();
  return { ctx, page, erros };
}

(async () => {
  // o projeto é CommonJS e o Node não lê estes arquivos direto: importa uma cópia .mjs
  const pasta = fs.mkdtempSync(path.join(require('os').tmpdir(), 'personagens-'));
  for (const nome of ['lista', 'movimento']) fs.copyFileSync(path.join(RAIZ, `src/personagens/${nome}.js`), path.join(pasta, `${nome}.mjs`));
  const { PERSONAGENS, REACOES, arquivoDoPersonagem, idDoPersonagem } = await import(pathToFileURL(path.join(pasta, 'lista.mjs')));
  const { posicao, DURACAO } = await import(pathToFileURL(path.join(pasta, 'movimento.mjs')));
  fs.rmSync(pasta, { recursive: true });

  for (const p of PERSONAGENS) {
    const nomes = ['retrato', 'busto', 'rostos', ...Object.keys(p.poses)];
    for (const [nome, pose] of Object.entries(p.poses)) { if (pose.linhas && nome === 'feliz') nomes.push('linhas'); if (pose.mao) nomes.push('mao'); if (pose.cabelo) nomes.push(`${nome}-cabelo`); }
    const faltam = nomes.filter(n => !fs.existsSync(path.join(RAIZ, 'public', arquivoDoPersonagem(p.id, n))));
    check(`${p.id}: todas as imagens existem`, faltam.length === 0, faltam.join(', '));
    check(`${p.id}: tem uma pose para cada reação`, REACOES.every(r => p.poses[r.pose]) && !!p.poses.parada);
  }
  const antigos = ['cosmic', 'future', 'orange', 'overalls', 'street', 'teal', 'varsity', 'violet-cargo', ...['masculino', 'feminino'].flatMap(g => Array.from({ length: 8 }, (_, i) => `${g}-0${i + 1}`))];
  const grupoDe = id => PERSONAGENS.find(p => p.id === idDoPersonagem(id))?.group;
  check('todo boneco antigo tem um personagem no lugar, do mesmo grupo', antigos.every(id => grupoDe(id) === (/^feminino|overalls|violet/.test(id) ? 'feminino' : 'masculino')));
  check('quem nunca escolheu continua com o desenho antigo', idDoPersonagem(null) === null);
  let ruim = '';
  for (const r of REACOES) for (const perto of [false, true]) {
    const poses = new Set();
    for (let t = 0; t <= DURACAO[r.id]; t += 1 / 60) {
      const p = posicao(r.id, t, 5 + t, perto); poses.add(p.pose);
      if (Object.values(p).some(v => typeof v === 'number' && !Number.isFinite(v))) ruim = `${r.id} em ${t.toFixed(2)}s`;
    }
    if (!poses.has(r.pose)) ruim = `${r.id} não mostra ${r.pose}`;
    if (posicao(r.id, DURACAO[r.id], 9, perto).pose !== 'parada') ruim = `${r.id} não volta para a pose parada`;
  }
  check('cada reação mostra a sua pose e volta para a posição parada', !ruim, ruim);

  const browser = await launchBrowser();
  const { ctx, page, erros } = await abreEscolha(browser);
  for (const { id, group } of PERSONAGENS) {
    await page.click(`button[role="tab"]:has-text("${group === 'masculino' ? 'Masculinos' : 'Femininos'}")`);
    await page.locator(`.avatar-preset-grid button:has(img[src*="/${id}/"])`).click();
    const pronto = await page.locator('.avatar-studio-stage .personagem-pronto canvas').waitFor({ timeout: 15000 }).then(() => true, () => false);
    check(`${id}: a animação aparece na prévia`, pronto);
    const pedidas = new Set(); page.on('requestfinished', q => { const m = q.url().match(new RegExp(`/${id}/([\\w-]+)\\.webp`)); if (m) pedidas.add(m[1]); });
    for (const r of REACOES) { await page.locator('.avatar-studio-stage button.personagem').click(); await page.waitForTimeout(350); }
    await page.waitForTimeout(400);
    check(`${id}: tocar no personagem passa por todas as reações`, REACOES.filter(r => r.id !== 'acenar').every(r => pedidas.has(r.pose) && (!PERSONAGENS.find(p => p.id === id).poses[r.pose].cabelo || pedidas.has(`${r.pose}-cabelo`))), [...pedidas].join(', '));
    check(`${id}: um desenho por vez na tela`, await page.locator('.avatar-studio-stage canvas').count() === 1);
  }
  check('só há personagens animados para escolher', await page.locator('.avatar-preset-grid button:not(:has(img[src*="/personagens/"]))').count() === 0);
  for (const width of [1366, 1024, 360]) {
    await page.setViewportSize({ width, height: 768 });
    const sobra = await page.evaluate(() => { const g = document.querySelector('.avatar-preset-grid'), p = g.closest('.avatar-preset-panel') || g.parentElement; return Math.max(g.scrollWidth - g.clientWidth, g.getBoundingClientRect().right - p.getBoundingClientRect().right); });
    check(`os cartões cabem em ${width}px`, sobra <= 1, `sobram ${sobra}px`);
  }
  check('nenhum erro de JS na escolha', erros.length === 0, erros.slice(0, 3).join(' | '));
  await ctx.close();

  const calmo = await abreEscolha(browser, { reducedMotion: 'reduce' });
  await calmo.page.waitForTimeout(800);
  check('com menos movimento, fica o retrato parado', await calmo.page.locator('.personagem canvas').count() === 0 && await calmo.page.locator('.avatar-studio-stage .personagem-retrato').isVisible());
  const desenho = alvo => calmo.page.locator('.personagem canvas').first().waitFor({ state: alvo, timeout: 15000 }).then(() => true, () => false);
  await calmo.page.emulateMedia({ reducedMotion: 'no-preference' });
  check('sem o pedido de menos movimento, volta a animar na mesma tela', await desenho('attached'));
  await calmo.page.emulateMedia({ reducedMotion: 'reduce' });
  check('pedir menos movimento para a animação na hora', await desenho('detached'));
  await calmo.ctx.close();

  // aluno que segue sem clicar em nenhum cartão: salva o que a tela mostra como selecionado
  const kv = baseKvStore();
  const novo = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  const errosAula = await mockRoutes(novo, kv);
  await loginNewStudent(novo, 'Aluno Ficticio');
  const salvo = [...kv.entries()].filter(([k]) => k.startsWith('student:') && k.endsWith(':Aluno_Ficticio')).map(([, v]) => JSON.parse(v).avatar?.render3d)[0];
  check('sem clicar em cartão, salva o personagem mostrado', salvo === PERSONAGENS[0].id, String(salvo));
  const perfil = novo.locator('.student-companion-tabs button:has-text("Meu perfil")');
  if (!await perfil.isVisible()) await novo.locator('button:has-text("Entrar na aula"), button:has-text("Continuar a aula")').first().click();
  await perfil.click();
  check('na aula, "Meu perfil" mostra o personagem animado', await novo.locator('.student-profile-stage .personagem-pronto canvas').waitFor({ timeout: 15000 }).then(() => true, () => false));
  check('no topo da aula aparece o rosto do personagem', await novo.locator(`img[src="${arquivoDoPersonagem(PERSONAGENS[0].id, 'busto')}"]`).count() > 0);
  check('nenhum erro de JS na aula', errosAula.length === 0, errosAula.slice(0, 3).join(' | '));

  await browser.close();
  process.exit(summary('PERSONAGENS ANIMADOS') ? 0 : 1);
})().catch(e => { console.log('FATAL', e.message, e.stack); process.exit(1); });
