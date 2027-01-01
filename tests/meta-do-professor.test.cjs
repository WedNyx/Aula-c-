// Painel do professor: rede que cai na abertura não apaga as configurações, e música posta por aluno fica.
const { check, summary, launchBrowser, mockRoutes, baseKvStore, loginTeacher } = require('./helpers.cjs');
const CHAVE = 'teachermeta:main';

(async () => {
  const browser = await launchBrowser();
  const novo = async () => {
    const kv = baseKvStore();
    const meta = JSON.parse(kv.get(CHAVE));
    const turma = { enabled: true, studentsCanAdd: true, tracks: [{ id: 'youtube:a', provider: 'youtube', externalId: 'a', title: 'Primeira', artist: '', url: 'https://www.youtube.com/watch?v=videoDaAula' }] };
    kv.set(CHAVE, JSON.stringify({ ...meta, city: 'Cidade Guardada', musicSettings: { matutino: turma } }));
    const page = await (await browser.newContext({ viewport: { width: 1366, height: 800 } })).newPage();
    page.setDefaultTimeout(12000);
    const erros = await mockRoutes(page, kv);
    return { kv, page, erros, turma, salvo: () => JSON.parse(kv.get(CHAVE)) };
  };
  const adicionarSite = async page => {
    await page.click('.dashboard-sidebar-item:has-text("Sites da turma")');
    await page.getByLabel('Nome do site').fill('Documentação');
    await page.getByLabel('Endereço').fill('https://exemplo.com/doc');
    await page.click('button:has-text("Adicionar site")');
    await page.waitForSelector('text=Site liberado para a turma');
  };

  const musica = async () => {
    const { kv, page, erros, turma, salvo } = await novo();
    await loginTeacher(page); await page.waitForTimeout(800);
    // o aluno põe uma música direto no servidor, com o painel aberto
    const nova = { ...turma.tracks[0], id: 'youtube:b', externalId: 'videoDoLiaB', url: 'https://www.youtube.com/watch?v=videoDoLiaB', title: 'Do aluno', addedBy: 'Lia' };
    kv.set(CHAVE, JSON.stringify({ ...salvo(), musicSettings: { matutino: { ...turma, tracks: [...turma.tracks, nova] } } }));
    await adicionarSite(page);
    check('Salvar um site não apaga a música do aluno', salvo().musicSettings.matutino.tracks.length === 2 && salvo().resourceLinks.matutino.length === 1, JSON.stringify(salvo()));
    await page.click('.dashboard-sidebar-item:has-text("Música da turma")');
    check('A página de música mostra a música que o aluno pôs', await page.waitForSelector('text=Do aluno').then(() => true, () => false));
    check('Música: sem erro de JS', erros.length === 0, erros.join(' | '));
  };

  const queda = async () => {
    const { page, erros, salvo } = await novo();
    let caido = true;
    await page.route('**/api/kv', async r => (caido && (r.request().postData() || '').includes(CHAVE) ? r.abort() : r.fallback()));
    await loginTeacher(page); await page.waitForTimeout(1500);
    caido = false;
    await page.click('.dashboard-sidebar-item:has-text("Calendário")');
    check('Quando a rede volta, a cidade guardada aparece', await page.waitForFunction(() => [...document.querySelectorAll('input')].some(i => i.value === 'Cidade Guardada')).then(() => true, () => false));
    await adicionarSite(page);
    check('Nada foi apagado pela abertura sem rede', salvo().city === 'Cidade Guardada' && salvo().musicSettings.matutino.tracks.length === 1 && salvo().resourceLinks.matutino.length === 1, JSON.stringify(salvo()));
    check('Queda: sem erro de JS', erros.filter(e => !/ERR_FAILED|Failed to fetch|Failed to load/.test(e)).length === 0, erros.join(' | '));
  };

  await Promise.all([musica(), queda()]);
  await browser.close();
  process.exit(summary('CONFIGURAÇÕES DO PROFESSOR SEM PERDA') ? 0 : 1);
})().catch(e => { console.log('FATAL', e.message); process.exit(1); });
