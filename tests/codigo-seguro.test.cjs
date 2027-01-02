// O código do aluno não some: internet caindo, computador desligando, outro computador, versões
// anteriores (aluno e professor). Usa o api/kv.js DE VERDADE com um banco de mentira, porque quem
// decide qual código vale é o servidor.
const path = require('path');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');
const { check, summary, launchBrowser, mockRoutes, baseKvStore, closeStudentOverlays, loginTeacher, TEACHER_PASSWORD } = require('./helpers.cjs');
const PORTA = '8975', ALUNO = 'Aluno_Ficticio', CHAVE = `student:matutino:${ALUNO}`;
for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'DATABASE_URL', 'DATABASE_PASSWORD', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN']) delete process.env[k];
Object.assign(process.env, { KV_REST_API_URL: `http://localhost:${PORTA}`, KV_REST_API_TOKEN: 'fake', TEACHER_PASSWORD });

(async () => {
  const banco = spawn(process.execPath, [path.join(__dirname, 'api/fake-redis-server.mjs')], { env: { ...process.env, FAKE_REDIS_PORT: PORTA }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(ok => banco.stdout.once('data', ok));
  const browser = await launchBrowser();
  try {
    const { default: handler } = await import(pathToFileURL(path.resolve(__dirname, '../api/kv.js')));
    const api = async (body, ip = '10.0.0.1') => { const res = { code: 200, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, setHeader() {} }; await handler({ method: 'POST', body, headers: {}, socket: { remoteAddress: ip } }, res); return res; };
    const noServidor = async () => JSON.parse((await api({ action: 'get', key: CHAVE })).body.value);
    const codigo = async () => (await noServidor()).files[0].code;
    const inicial = ['using System;', 'int idade = 20;', 'string nome = "Ana";', 'Console.WriteLine(nome);', 'Console.WriteLine(idade);'].join('\n');
    const meta = baseKvStore();
    for (const [key, value] of meta) await api({ action: 'set', key, value, auth: TEACHER_PASSWORD });
    await api({ action: 'set', key: CHAVE, value: JSON.stringify({ name: 'Aluno Ficticio', shift: 'matutino', avatar: { render3d: 'feminino-02', pet: 'gato' }, files: [{ name: 'Program.cs', code: inicial }], phase: 'coding', createdAt: Date.now() - 20 * 86400000, joinedAt: Date.now(), lastSeen: Date.now(), nyxPoints: 30, score: 0 }) });

    const computador = async (rede, largura = 1366) => {
      const ctx = await browser.newContext({ viewport: { width: largura, height: 768 } });
      const abre = async () => {
        const page = await ctx.newPage(), erros = await mockRoutes(page, baseKvStore());
        await page.route('**/api/kv', async route => {
          if (rede.caiu) return route.abort();
          const pedido = JSON.parse(route.request().postData() || '{}');
          if (String(pedido.action).startsWith('lobby_')) return route.fallback(); // a sala de espera tem teste próprio
          const r = await api(pedido, rede.ip);
          await route.fulfill({ status: r.code, contentType: 'application/json', body: JSON.stringify(r.body) }).catch(() => {});
        });
        return { page, erros };
      };
      const entra = async () => {
        const { page, erros } = await abre();
        await page.goto('http://localhost:4173/', { waitUntil: 'domcontentloaded' });
        await page.click('text=Aluno'); await page.click('text=☀️ Matutino');
        await page.locator('text=Aluno Ficticio').first().click();
        await page.waitForTimeout(1200); await closeStudentOverlays(page);
        await page.waitForSelector('textarea', { timeout: 10000 });
        return { page, erros, editor: page.locator('textarea').first() };
      };
      return { ctx, abre, entra };
    };
    const espera = async (fn, ms = 26000) => { const fim = Date.now() + ms; while (Date.now() < fim) { if (await fn()) return true; await new Promise(r => setTimeout(r, 300)); } return false; };

    // 1) internet cai, o aluno APAGA e escreve (fica menor que o do servidor) e a bateria acaba
    const redeA = { caiu: false, ip: '10.0.0.2' }, A = await computador(redeA);
    let a = await A.entra();
    check('o aluno entra com o código dele', await a.editor.inputValue() === inicial);
    check('o editor mostra que o código está salvo', await a.page.locator('.codigo-salvo:not(.pendente)').isVisible());
    check('quem usava um boneco antigo aparece com um personagem novo', await a.page.locator('img[src^="/personagens/menina-02/"]').count() > 0 && await a.page.locator('img[src*="avatar25d"]').count() === 0);
    check('o boneco salvo no perfil não foi alterado', (await noServidor()).avatar.render3d === 'feminino-02');
    redeA.caiu = true;
    await a.editor.fill('int curto = 1;');
    check('sem internet, avisa que está guardado neste computador', await a.page.locator('.codigo-salvo.pendente').waitFor({ timeout: 5000 }).then(() => true, () => false));
    await a.page.waitForTimeout(900);
    await a.page.close(); // desligou na mão: nada chegou ao servidor
    check('o servidor ainda está com o código velho', await codigo() === inicial);
    // passou o fim de semana, e o localStorage não chegou a ir para o disco: só a cópia do IndexedDB
    const p = (await A.abre()).page;
    await p.goto('http://localhost:4173/robots.txt').catch(() => {});
    await p.goto('http://localhost:4173/', { waitUntil: 'domcontentloaded' });
    const mudou = await p.evaluate(() => new Promise(ok => {
      for (const k of Object.keys(localStorage)) if (k.startsWith('nyx_codebackup:')) localStorage.removeItem(k);
      const q = indexedDB.open('nyx-codigo', 1);
      q.onsuccess = () => { const cx = q.result.transaction('codigos', 'readwrite').objectStore('codigos'), c = cx.openCursor(); c.onsuccess = () => { const r = c.result; if (!r) return; r.update({ ...r.value, at: r.value.at - 3 * 86400000 }); ok(r.value.files[0].code); }; };
      setTimeout(() => ok(null), 3000);
    }));
    check('a cópia do disco tem o que ele escreveu sem internet', mudou === 'int curto = 1;', String(mudou));
    await p.close();
    redeA.caiu = false;
    a = await A.entra();
    check('três dias depois, o código volta sozinho, mesmo menor que o do servidor', await a.editor.inputValue() === 'int curto = 1;', await a.editor.inputValue());
    check('e é salvo no servidor', await espera(async () => await codigo() === 'int curto = 1;', 8000));

    // 2) outro computador com código mais novo; o primeiro não passa por cima
    const redeB = { caiu: false, ip: '10.0.0.3' }, B = await computador(redeB);
    const b = await B.entra();
    check('no outro computador abre o código salvo', await b.editor.inputValue() === 'int curto = 1;');
    redeA.caiu = true;
    await a.editor.fill('string velho = "computador A";');
    await a.page.waitForTimeout(1500);
    await b.editor.fill('string novo = "computador B";\nint linhas = 2;');
    check('digitou, a batida leva o código em até 20 segundos', await espera(async () => (await codigo()).includes('computador B')));
    check('os pontos continuam os mesmos', (await noServidor()).nyxPoints === 30);
    redeA.caiu = false;
    check('o computador que ficou sem internet recebe o código mais novo', await espera(async () => (await a.editor.inputValue()).includes('computador B'), 45000));
    check('o código mais novo continua no servidor', (await codigo()).includes('computador B'));

    // 3) versões anteriores: o do computador A e o do começo estão lá
    await a.page.click('button:has-text("Versões anteriores")');
    const janela = a.page.locator('.versoes-janela');
    await janela.locator('li').first().waitFor();
    const textos = [];
    for (let i = 0; i < await janela.locator('li button').count(); i++) { await janela.locator('li button').nth(i).click(); textos.push(await janela.locator('.versoes-codigo').innerText()); }
    check('o código do outro computador está nas versões', textos.some(t => t.includes('computador A')), textos.join(' | '));
    const doComeco = textos.findIndex(t => t.includes('idade'));
    check('o código do começo também', doComeco >= 0);
    await janela.locator('li button').nth(Math.max(0, doComeco)).click();
    await janela.locator('button:has-text("Usar esta versão")').click();
    check('usar uma versão troca o código do editor', await espera(async () => await a.editor.inputValue() === inicial, 4000), await a.editor.inputValue());
    // trocar de aba salva na hora
    await a.page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
    check('ao sair da aba, o código é salvo na hora', await espera(async () => await codigo() === inicial, 4000));
    check('nada passa da largura da tela', await a.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));

    // 4) o professor abre as versões do aluno
    const redeP = { caiu: false, ip: '10.0.0.4' }, P = await computador(redeP, 1400), prof = await P.abre();
    await loginTeacher(prof.page);
    await prof.page.click('text=Monitoramento'); await prof.page.waitForTimeout(600);
    await prof.page.locator('.monitor-topo').locator('xpath=..').hover();
    await prof.page.click('button[aria-label="Abrir opções de Aluno Ficticio"]');
    await prof.page.click('button:has-text("⚙️ Ver detalhes")');
    await prof.page.locator('[data-tour-prof="student-code-editor"] button:has-text("Versões anteriores")').click();
    const jp = prof.page.locator('.versoes-janela'); await jp.locator('li').first().waitFor();
    let achou = false;
    for (let i = 0; i < await jp.locator('li button').count() && !achou; i++) { await jp.locator('li button').nth(i).click(); achou = (await jp.locator('.versoes-codigo').innerText()).includes('computador B'); }
    check('o professor vê as versões do aluno', achou);
    await jp.locator('button:has-text("Usar esta versão")').click();
    await prof.page.click('button:has-text("Salvar no editor do aluno")');
    check('o professor recupera uma versão para o aluno', await espera(async () => (await codigo()).includes('computador B'), 6000));

    for (const [quem, erros] of [['aluno A', a.erros], ['aluno B', b.erros], ['professor', prof.erros]]) check(`nenhum erro de JS (${quem})`, erros.length === 0, erros.slice(0, 2).join(' | '));
  } finally { await browser.close(); banco.kill(); }
  process.exit(summary('CÓDIGO SEGURO') ? 0 : 1);
})().catch(e => { console.log('FATAL', e.message, e.stack); process.exit(1); });
