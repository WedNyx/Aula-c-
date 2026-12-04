const { launchBrowser, check, summary, mockRoutes, baseKvStore, loginTeacher } = require('./helpers.cjs');

// O professor costuma abrir o painel ANTES da turma chegar. O dia de hoje tem que ser marcado como
// aula assim que o primeiro aluno aparece online — e não só se ele já estivesse online na hora em
// que o painel abriu (bug: a marcação só rodava na carga completa, feita uma vez por abertura).
(async () => {
  const kvStore = baseKvStore({ city: 'Sobradinho', classDays: [] });
  const browser = await launchBrowser();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 950 } });
  const page = await ctx.newPage();
  const jsErrors = await mockRoutes(page, kvStore);

  const d = new Date();
  const todayKey = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  const classDaysOf = () => {
    const meta = JSON.parse(kvStore.get('teachermeta:main'));
    return [...(meta.classDays || []), ...(meta.byTurma?.matutino?.classDays || [])];
  };

  await loginTeacher(page);
  await page.waitForTimeout(1500);
  check('Painel aberto sem ninguém online: hoje ainda NÃO é dia de aula', !classDaysOf().includes(todayKey), JSON.stringify(classDaysOf()));

  // um aluno entra depois que o painel já está aberto
  kvStore.set('student:matutino:Chegou', JSON.stringify({
    name: 'Chegou', shift: 'matutino', avatar: {}, files: [{ name: 'Program.cs', code: 'x' }],
    phase: 'coding', lastSeen: Date.now(), score: 0,
  }));
  await page.waitForTimeout(11500); // a atualização leve do painel roda a cada 10s

  check('Aluno entrou depois: hoje passa a ser dia de aula na turma dele', classDaysOf().includes(todayKey), JSON.stringify(classDaysOf()));
  check('SEM erro de JS', jsErrors.length === 0, jsErrors.slice(0, 3).join(' | '));

  await ctx.close();
  await browser.close();
  process.exit(summary('CALENDÁRIO: DIA DE AULA MARCADO QUANDO O ALUNO CHEGA DEPOIS DO PROFESSOR') ? 0 : 1);
})().catch(e => { console.log('FATAL', e.message, e.stack); process.exit(1); });
