const assert = require('node:assert/strict');
const { build } = require('esbuild');

(async () => {
  const output = await build({ entryPoints:['src/lib/utils.js'], bundle:true, write:false, platform:'node', format:'cjs' });
  const mod = { exports:{} };
  new Function('module','exports','require',output.outputFiles[0].text)(mod,mod.exports,require);
  const { quickCheck } = mod.exports;

  assert.equal(quickCheck('Console.WriteLine("Oi");'), null);
  assert.match(quickCheck('Console.WriteLine("Oi")').message, /Linha 1.*ponto e vírgula/);
  assert.equal(quickCheck('Console.WriteLine("Oi")').missing[0], ';');
  assert.match(quickCheck('console.writeline("Oi");').message, /Console.*diferente/);
  assert.equal(quickCheck('console.writeline("Oi");').example, 'Console.WriteLine("Oi");');
  assert.match(quickCheck('if (true] { }').message, /fora de ordem/);
  assert.equal(quickCheck('if (true] { }').line, 1);
  assert.match(quickCheck('int idade = 10').example, /;$/);
  assert.equal(quickCheck('// Console.WriteLine("sem ponto")'), null);

  // uma instrução pode continuar na linha de baixo, como no C#
  for (const code of [
    'Console.WriteLine(\n    "Oi"\n);',
    'Console.WriteLine("Nome: " +\n    "Ana");',
    'Console.WriteLine("Nome: "\n    + "Ana"\n    + "!");',
    'int total = 1\n    + 2;',
    'string s =\n    "a";',
    'var l = new List<int>\n{\n    1,\n    2\n};',
    'var x = new[] { 3, 1 }\n    .Where(n => n > 0)\n    .OrderBy(n => n)\n    .ToList();',
    'Console.WriteLine(@"linha um\nlinha dois");',
    'Console.WriteLine("""\n    três aspas\n    """);',
    '// use " nas falas\nConsole.WriteLine("Oi");',
    'Console.WriteLine("console.writeline");',
  ]) assert.equal(quickCheck(code), null, code);
  assert.equal(quickCheck('Console.WriteLine(\n    "Oi"\n)').line, 3);
  assert.equal(quickCheck('int a = 1\nint b = 2;').line, 1);
  assert.equal(quickCheck('/* um\ndois */\nint a = 1\nint b = 2;').line, 3);
  assert.match(quickCheck('Console.WriteLine("Oi\n  tudo bem");').message, /aspa aberta/);
  // o “;” só é sugerido onde ele realmente falta
  assert.equal(quickCheck('for (int i = 0, i < 10, i++) { }'), null);
  assert.equal(quickCheck('int minha idade = 5;'), null);
  assert.equal(quickCheck('int a = 1 // idade').example, 'int a = 1; // idade');
  // tudo numa linha só: continua com o Nyx, que explica melhor
  assert.equal(quickCheck('class P { static void Main() { Console.WriteLine("oi") } }'), null);

  console.log('Detector local explica linha, correção e exemplo sem depender de IA.');
})().catch(error => { console.error(error); process.exitCode=1; });
