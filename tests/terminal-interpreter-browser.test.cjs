// Terminal com C# rodando no navegador: Console.ReadLine interativo, cores, erro de compilação no
// formato do dotnet, botão Parar num laço infinito, e reserva no servidor (Judge0) só quando o
// programa usa algo que o interpretador ainda não roda.
const { check, summary, launchBrowser, mockRoutes, baseKvStore, loginNewStudent, closeStudentOverlays } = require('./helpers.cjs');

(async () => {
  const kvStore = baseKvStore();
  const browser = await launchBrowser();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 950 } });
  const page = await ctx.newPage();
  const errors = await mockRoutes(page, kvStore);
  const serverCalls = [];
  await page.route('**/api/execute-code', async (route) => {
    serverCalls.push(JSON.parse(route.request().postData() || '{}'));
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, stdout: 'resposta do servidor' }) });
  });

  await loginNewStudent(page, 'Teste Terminal');
  await closeStudentOverlays(page);

  const terminal = page.locator('[data-tour="terminal"]');
  const editor = page.locator('[data-tour="editor"] textarea').first();
  const setCode = async (code) => { await editor.fill(code); await page.waitForTimeout(250); };
  const run = async () => { await terminal.locator('button:has-text("dotnet run")').click(); };
  const text = () => terminal.innerText();

  check('Terminal e editor aparecem', (await terminal.count()) > 0 && (await editor.count()) > 0);
  check('Terminal diz que roda no navegador', (await text()).includes('C# rodando no seu navegador'));

  // 1) programa interativo
  await setCode('Console.Write("Nome: ");\nstring nome = Console.ReadLine();\nConsole.ForegroundColor = ConsoleColor.Green;\nConsole.WriteLine($"Olá, {nome}!");');
  await run();
  const answer = terminal.locator('input[aria-label="Entrada do programa"]');
  await answer.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
  check('Pede a entrada do Console.ReadLine na hora', (await answer.count()) > 0, (await text()).slice(-200));
  check('Status mostra que está esperando o aluno', (await text()).includes('Esperando você digitar'));
  if (await answer.count()) {
    await answer.fill('Ana');
    await answer.press('Enter');
  }
  await page.waitForFunction(() => (document.querySelector('[data-tour="terminal"]')?.innerText || '').includes('fim do programa'), null, { timeout: 15000 }).catch(() => {});
  let out = await text();
  check('Mostra o que o aluno digitou junto do pedido', out.includes('Nome: Ana'), out.slice(-200));
  check('Programa continua depois da resposta', out.includes('Olá, Ana!'), out.slice(-200));
  check('Programa termina', out.includes('fim do programa'));
  const greenColor = await terminal.locator('span', { hasText: 'Olá, Ana!' }).last().evaluate(el => getComputedStyle(el).color).catch(() => '');
  check('Console.ForegroundColor pinta a saída', /rgb\(74, 222, 128\)/.test(greenColor), greenColor);

  // 2) erro de compilação como o dotnet build
  await setCode('int x = 5\nConsole.WriteLine(x);');
  await run();
  await page.waitForFunction(() => (document.querySelector('[data-tour="terminal"]')?.innerText || '').includes('Build FAILED'), null, { timeout: 15000 }).catch(() => {});
  out = await text();
  check('Erro de compilação no formato do dotnet', out.includes('Program.cs(1,10): error CS1002: ; esperado'), out.slice(-300));
  check('Erro vem com dica em português', out.includes('ponto e vírgula'));

  // 3) laço infinito: botão Parar
  await setCode('int i = 0;\nwhile (true) { i++; }');
  await run();
  const stopBtn = terminal.locator('button:has-text("Parar")');
  await stopBtn.waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
  check('Botão Parar aparece enquanto roda', (await stopBtn.count()) > 0);
  await page.waitForTimeout(400);
  const t0 = Date.now();
  if (await stopBtn.count()) await stopBtn.click();
  await page.waitForFunction(() => (document.querySelector('[data-tour="terminal"]')?.innerText || '').includes('Programa interrompido'), null, { timeout: 5000 }).catch(() => {});
  check('Parar interrompe o laço infinito na hora', (await text()).includes('Programa interrompido') && Date.now() - t0 < 5000);
  check('Página continua respondendo depois do laço infinito', await page.evaluate(() => 1 + 1) === 2);

  // 3b) Ctrl+C também para um laço sem Console.ReadLine
  await setCode('long n = 0;\nwhile (true) { n++; }');
  await run();
  await terminal.locator('button:has-text("Parar")').waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(300);
  await page.keyboard.press('Control+c');
  await page.waitForFunction(() => ((document.querySelector('[data-tour="terminal"]')?.innerText || '').match(/Programa interrompido/g) || []).length >= 2, null, { timeout: 5000 }).catch(() => {});
  check('Ctrl+C para o programa mesmo sem ReadLine', (((await text()).match(/Programa interrompido/g)) || []).length >= 2);

  // 4) exceção não tratada
  await setCode('int[] v = new int[3];\nv[5] = 1;');
  await run();
  await page.waitForFunction(() => (document.querySelector('[data-tour="terminal"]')?.innerText || '').includes('IndexOutOfRangeException'), null, { timeout: 15000 }).catch(() => {});
  out = await text();
  check('Exceção aparece como no .NET, com a linha', out.includes('System.IndexOutOfRangeException') && out.includes('Program.cs:line 2'), out.slice(-300));

  check('Nenhum desses programas precisou do servidor', serverCalls.length === 0, String(serverCalls.length));

  // 5) recurso não suportado vai para o compilador do servidor
  await setCode('var par = Tuple.Create(1, 2);\nConsole.WriteLine(par);');
  await run();
  await page.waitForFunction(() => (document.querySelector('[data-tour="terminal"]')?.innerText || '').includes('resposta do servidor'), null, { timeout: 15000 }).catch(() => {});
  out = await text();
  check('Programa com recurso não suportado usa o servidor como reserva', serverCalls.length === 1 && out.includes('resposta do servidor'), out.slice(-300));

  check('Sem erro de JS', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
  summary('Terminal com C# no navegador');
})();
