// Quiz ao vivo de ponta a ponta: o painel já está aberto quando os alunos entram na sala. A atualização
// periódica do painel usa uma ficha resumida do aluno, e ela precisa trazer a entrada e as respostas do
// quiz; sem isso a sala fica vazia e o botão Começar nunca acende.
const { check, summary, launchBrowser, mockRoutes, baseKvStore, loginTeacher, closeStudentOverlays } = require('./helpers.cjs');

const tema = { id: 'tema-teste', title: 'Tema de teste', questions: [{ q: 'Qual comando escreve na tela?', opts: ['Console.WriteLine', 'Console.ReadLine'], correct: 0 }] };

(async () => {
  const kvStore = baseKvStore();
  kvStore.set('quiz:themes', JSON.stringify([tema]));
  for (const name of ['Aluna Certa', 'Aluno Errado']) kvStore.set('student:matutino:' + name, JSON.stringify({
    name, shift: 'matutino', avatar: {}, files: [{ name: 'Program.cs', code: '' }], phase: 'coding', lastSeen: Date.now(), nyxPoints: 0, score: 0,
  }));
  const browser = await launchBrowser(), erros = [];
  const abre = async () => { const p = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage(); erros.push(await mockRoutes(p, kvStore)); return p; };

  const prof = await abre();
  await loginTeacher(prof);
  await prof.locator('button', { hasText: /^\s*Quiz\s*$/ }).first().click();
  await prof.locator('div', { hasText: 'Tema de teste' }).locator('button:has-text("Criar sala")').last().click();
  const sala = await prof.waitForFunction(() => document.body.innerText.match(/\b\d{6}\b/)?.[0], null, { timeout: 10000 });
  const codigo = await sala.jsonValue();

  const entra = async (nome) => {
    const p = await abre();
    await p.goto('http://localhost:4173/', { waitUntil: 'domcontentloaded' });
    await p.waitForTimeout(700);
    await p.click('text=Aluno'); await p.waitForTimeout(400);
    await p.click('text=☀️ Matutino'); await p.click('text=' + nome, { timeout: 15000 });
    await p.waitForTimeout(1200); await closeStudentOverlays(p);
    await p.click('button:has-text("Quiz valendo!")', { timeout: 20000 });
    await p.fill('input[placeholder="000000"]', codigo);
    await p.click('button:has-text("Entrar →")');
    return p;
  };
  const [certa, errado] = await Promise.all([entra('Aluna Certa'), entra('Aluno Errado')]);

  const entraram = await prof.waitForSelector('text=Na sala (2)', { timeout: 9000 }).then(() => true, () => false);
  check('Quem entra com o painel já aberto aparece na sala em poucos segundos', entraram);
  if (entraram) {
    await prof.click('button:has-text("Começar!")');
    await Promise.all([certa.click('button:has-text("Console.WriteLine")', { timeout: 10000 }), errado.click('button:has-text("Console.ReadLine")', { timeout: 10000 })]);
    await Promise.all([certa, errado].map(p => p.waitForSelector('text=Resposta enviada!')));
    // a tela confirma um instante antes de o servidor guardar: espera as duas respostas chegarem lá
    const salvas = () => ['Aluna_Certa', 'Aluno_Errado'].every(n => JSON.parse(kvStore.get('student:matutino:' + n) || '{}').quizAnswers?.[0]);
    for (let i = 0; i < 100 && !salvas(); i++) await prof.waitForTimeout(100);
    check('As duas respostas ficam salvas', salvas());
    // encerra e vai ao pódio na hora, sem esperar a atualização periódica
    await prof.click('button:has-text("Encerrar pergunta")');
    await prof.click('button:has-text("Ver pódio")');
    await prof.waitForSelector('text=Pódio');
    await prof.waitForTimeout(600);
    const podio = await prof.evaluate(() => document.body.innerText);
    check('O pódio mostra a pontuação de quem acertou', /Aluna Certa\s+[1-9]\d* pts/.test(podio) && /Aluno Errado\s+0 pts/.test(podio), podio.slice(podio.indexOf('Pódio'), podio.indexOf('Pódio') + 200));
    check('Quem ficou em 1º recebe os parabéns', await certa.waitForSelector('text=Você ficou em 1º lugar!', { timeout: 9000 }).then(() => true, () => false));
    check('Quem não ficou em 1º só vê que o quiz acabou', await errado.waitForSelector('text=Quiz encerrado!', { timeout: 9000 }).then(() => true, () => false));
  }
  check('SEM erro de JS', erros.flat().length === 0, erros.flat().slice(0, 5).join(' | '));
  await browser.close();
  process.exit(summary('QUIZ AO VIVO: PROFESSOR E ALUNOS JUNTOS') ? 0 : 1);
})().catch(e => { console.log('FATAL', e.message, e.stack); process.exit(1); });
