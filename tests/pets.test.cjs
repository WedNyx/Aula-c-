// Pets animados (src/pets): desenhos completos, coreografia, reações na escolha do companheiro e na
// aula, e retrato parado para quem pediu menos movimento.
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { check, summary, launchBrowser, mockRoutes, baseKvStore, loginNewStudent } = require('./helpers.cjs');
const RAIZ = path.resolve(__dirname, '..');

(async () => {
  // o projeto é CommonJS e o Node não lê estes arquivos direto: importa de uma pasta marcada como módulo
  const pasta = fs.mkdtempSync(path.join(require('os').tmpdir(), 'pets-'));
  for (const nome of fs.readdirSync(path.join(RAIZ, 'src/pets')).filter(n => n.endsWith('.js'))) fs.copyFileSync(path.join(RAIZ, 'src/pets', nome), path.join(pasta, nome));
  fs.writeFileSync(path.join(pasta, 'package.json'), '{"type":"module"}');
  const { PETS_ANIMADOS, TELA } = await import(pathToFileURL(path.join(pasta, 'lista.js')));
  fs.rmSync(pasta, { recursive: true });
  const falas = [...fs.readFileSync(path.join(RAIZ, 'src/components/Avatar.jsx'), 'utf8').match(/const PET_CONTEXT_MESSAGES = \{([\s\S]*?)\n\};/)[1].matchAll(/^\s*"?([\w:]+)"?\s*:/gm)].map(m => m[1]);

  for (const pet of Object.values(PETS_ANIMADOS)) {
    const nomes = ['retrato'];
    for (const [n, p] of Object.entries(pet.poses)) { nomes.push(n, ...(p.pecas || []).map(k => `${n}-${k}`)); if (p.fechado) nomes.push(`${n}-fechado`); }
    const faltam = nomes.filter(n => !fs.existsSync(path.join(RAIZ, 'public/pets', pet.id, `${n}.webp`)));
    check(`${pet.id}: todos os desenhos existem`, faltam.length === 0, faltam.join(', '));
    const pontos = Object.entries(pet.poses).filter(([, p]) => p.pontos.length !== pet.poses.sentado.pontos.length || p.pontos.some(([x, y]) => x < 0 || y < 0 || x > TELA.w || y > TELA.h)).map(([n]) => n);
    check(`${pet.id}: todas as poses marcam os mesmos lugares do corpo`, pontos.length === 0, pontos.join(', '));
    let ruim = '';
    for (const r of pet.reacoes) {
      for (let t = 0; t <= r.dura; t += 1 / 60) {
        const p = pet.posicao(r.id, t, 5 + t);
        if (!pet.poses[p.de] || !pet.poses[p.para] || Object.values(p).some(v => typeof v === 'number' && !Number.isFinite(v))) ruim = `${r.id} em ${t.toFixed(2)}s`;
      }
      const fim = pet.posicao(r.id, r.dura, 9); if (fim.para !== 'sentado' || fim.u < 1 || Math.abs(fim.pulo) > 0.5) ruim ||= `${r.id} não volta para a pose sentada`;
    }
    check(`${pet.id}: cada reação termina sentado, sem conta inválida`, !ruim, ruim);
    const ids = pet.reacoes.map(r => r.id), usadas = [...pet.toques.map(t => t[0]), ...Object.values(pet.situacoes), ...pet.sozinho];
    check(`${pet.id}: toques e situações usam reações que existem`, usadas.every(r => ids.includes(r)), usadas.filter(r => !ids.includes(r)).join(', '));
    const semReacao = falas.filter(f => !pet.situacoes[f]);
    check(`${pet.id}: reage a todas as situações da aula`, falas.length >= 15 && semReacao.length === 0, semReacao.join(', '));
  }

  const browser = await launchBrowser();
  const abre = async (opcoes = {}) => {
    const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 }, ...opcoes })).newPage();
    const kv = baseKvStore(), erros = await mockRoutes(page, kv);
    await page.goto('http://localhost:4173/', { waitUntil: 'domcontentloaded' });
    await page.locator('text=Aluno').first().click();
    await page.locator('input[placeholder="Seu nome completo"]').fill('Aluno Ficticio');
    await page.click('button:has-text("Avançar")');
    await page.click('button:has-text("Escolher meu companheiro")');
    await page.locator('.avatar-pet-grid button:has-text("Gato")').click();
    return { page, kv, erros };
  };
  const { page, erros } = await abre();
  const baixados = new Set(); page.on('requestfinished', q => { const m = q.url().match(/\/pets\/gato\/([\w-]+)\.webp/); if (m) baixados.add(m[1]); });
  check('o gato aparece animado na escolha do companheiro', await page.locator('.avatar-studio-stage .pet-animado-pronto canvas').first().waitFor({ timeout: 15000 }).then(() => true, () => false));
  for (let i = 0; i < 7; i++) { await page.locator('.avatar-studio-pet-toque').click(); await page.waitForTimeout(350); }
  await page.waitForTimeout(400);
  const esperados = ['lambendo', 'espreguica', 'cacando', 'dormindo', 'triste'];
  check('tocar no gato passa por todas as reações', esperados.every(n => baixados.has(n)), [...baixados].join(', '));
  await page.locator('.avatar-pet-grid button:has-text("Cachorro")').click(); await page.waitForTimeout(300);
  check('trocar de pet remove a animação', await page.locator('.avatar-studio-stage .pet-animado').count() === 0 && await page.locator('.avatar-studio-stage .avatar-studio-pet').count() === 1);
  check('nenhum erro de JS na escolha', erros.length === 0, erros.slice(0, 3).join(' | '));

  const calmo = await abre({ reducedMotion: 'reduce' });
  await calmo.page.waitForTimeout(800);
  check('com menos movimento, fica o retrato parado', await calmo.page.locator('.pet-animado canvas').count() === 0 && await calmo.page.locator('.avatar-studio-stage .pet-animado img').isVisible());

  // na aula: aluno que já tem o gato
  const aula = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  const errosAula = await mockRoutes(aula, baseKvStore());
  // o ajudante de login salva o perfil sem escolher pet: antes de salvar, escolhe o gato
  await aula.addInitScript(() => document.addEventListener('click', e => { const b = e.target.closest?.('button'); if (b?.textContent.includes('Salvar meu perfil') && !window.__gato) { window.__gato = true; e.stopImmediatePropagation(); e.preventDefault(); [...document.querySelectorAll('.avatar-pet-grid button')].find(x => x.textContent.includes('Gato')).click(); setTimeout(() => b.click(), 200); } }, true));
  await loginNewStudent(aula, 'Aluno Ficticio');
  const perfil = aula.locator('.student-companion-tabs button:has-text("Meu perfil")');
  if (!await perfil.isVisible()) await aula.locator('button:has-text("Entrar na aula"), button:has-text("Continuar a aula")').first().click();
  await perfil.click();
  check('na aula, "Meu perfil" mostra o gato animado', await aula.locator('.student-profile-stage .pet-animado-pronto canvas').first().waitFor({ timeout: 15000 }).then(() => true, () => false));
  const botao = aula.locator('.pet-vivo button');
  await botao.focus(); await aula.keyboard.press('Enter');
  check('o teclado também faz carinho, e aparece a fala', (await aula.locator('.pet-vivo-fala').textContent()).includes('carinho'));
  if (process.env.FOTO) { await aula.waitForTimeout(1500); await aula.locator('.student-companion-card').screenshot({ path: `${process.env.FOTO}/aula.png` }); await aula.screenshot({ path: `${process.env.FOTO}/tela.png` }); }
  await botao.dblclick();
  check('dois toques mostram a reação especial', (await aula.locator('.pet-vivo-fala').textContent()).includes('reação especial'));
  check('nenhum erro de JS na aula', errosAula.length === 0, errosAula.slice(0, 3).join(' | '));
  if (process.env.FOTO) { await page.locator('.avatar-pet-grid button:has-text("Gato")').click(); await page.waitForTimeout(2600); await page.screenshot({ path: `${process.env.FOTO}/escolha.png` }); }

  await browser.close();
  process.exit(summary('PETS ANIMADOS') ? 0 : 1);
})().catch(e => { console.log('FATAL', e.message, e.stack); process.exit(1); });
