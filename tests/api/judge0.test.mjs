import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const dirname = path.dirname(fileURLToPath(import.meta.url))
process.env.JUDGE0_API_KEY = 'test-secret'
process.env.JUDGE0_API_HOST = 'judge0.test'
process.env.JUDGE0_API_URL = 'https://judge0.test'
delete process.env.SUPABASE_URL
delete process.env.SUPABASE_SERVICE_KEY
delete process.env.KV_REST_API_URL
delete process.env.KV_REST_API_TOKEN

const calls = []
global.fetch = async (url, options = {}) => {
  calls.push({ url: String(url), options })
  if (String(url).endsWith('/languages')) {
    return Response.json([{ id: 51, name: 'C# (Mono 6.6.0.161)' }, { id: 99, name: 'C# (Mono 7.0.0)' }])
  }
  if (options.method === 'POST') return Response.json({ token: 'abc-123' })
  return Response.json({
    stdout: Buffer.from('Olá, Wed!\n').toString('base64'),
    stderr: null,
    compile_output: null,
    message: null,
    status: { id: 3, description: 'Accepted' },
    time: '0.02',
    memory: 4096,
  })
}

function request(body) {
  return { method: 'POST', body, headers: { 'x-forwarded-for': '203.0.113.4' }, socket: {} }
}

function response() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this },
    json(body) { this.body = body; return this },
  }
}

const handlerPath = pathToFileURL(path.join(dirname, '../../api/execute-code.js')).href
const { default: handler } = await import(handlerPath)
const res = response()
await handler(request({
  language: 'csharp',
  mode: 'run',
  stdin: 'Wed',
  files: [
    { name: 'Program.cs', code: 'using System;\nConsole.WriteLine($"Olá, {Console.ReadLine()}!");' },
    { name: 'Pessoa.cs', code: 'using System;\nclass Pessoa {}' },
  ],
}), res)

assert.equal(res.statusCode, 200)
assert.equal(res.body.success, true)
assert.equal(res.body.stdout, 'Olá, Wed!\n')
assert.equal(calls[0].options.headers['X-RapidAPI-Key'], 'test-secret')
assert.equal(calls[0].options.headers['X-RapidAPI-Host'], 'judge0.test')

const submission = calls.find((call) => call.options.method === 'POST')
const submittedBody = JSON.parse(submission.options.body)
assert.equal(submittedBody.language_id, 99)
assert.equal(submittedBody.enable_network, false)
assert.equal(Buffer.from(submittedBody.stdin, 'base64').toString(), 'Wed')
const submittedCode = Buffer.from(submittedBody.source_code, 'base64').toString()
assert.equal((submittedCode.match(/using System;/g) || []).length, 1)
assert.match(submittedCode, /Pessoa\.cs/)

// cultura pt-BR no servidor: entra logo depois do { do Main, na mesma linha (numeração das linhas igual)
const { withBrazilianCulture } = await import(handlerPath)
const withMain = 'using System;\nclass Program\n{\n    static void Main(string[] args)\n    {\n        Console.WriteLine(3.5);\n    }\n}'
const cultured = withBrazilianCulture(withMain)
assert.match(cultured, /class Program\n\{static readonly object __aulaCultura = global::System\.Globalization\.CultureInfo\.DefaultThreadCurrentCulture \?\? \(global::System\.Globalization\.CultureInfo\.DefaultThreadCurrentCulture = .*new global::System\.Globalization\.CultureInfo\("pt-BR"\)\); \n/)
assert.match(cultured, /static void Main\(string\[\] args\)\n    \{global::System\.GC\.KeepAlive\(__aulaCultura\); \n        Console\.WriteLine\(3\.5\);/)
assert.equal(cultured.split('\n').length, withMain.split('\n').length)
// sem Main (comandos de nível superior): a troca entra no começo do primeiro comando, depois dos using
const topLevel = 'using System;\nusing System.Linq;\n\n// ===== Program.cs =====\nConsole.WriteLine(3.5);\nConsole.WriteLine(1);'
const topOut = withBrazilianCulture(topLevel)
assert.equal(topOut.split('\n').length, topLevel.split('\n').length)
assert.match(topOut, /\nglobal::System\.Globalization\.CultureInfo\.DefaultThreadCurrentCulture = .*\("pt-BR"\); Console\.WriteLine\(3\.5\);\n/)
assert.match(topOut, /^using System;\nusing System\.Linq;\n\n\/\/ ===== Program\.cs =====\n/)
// using e comando na mesma linha: a troca entra depois do using
const sameLine = withBrazilianCulture('using System; Console.WriteLine(3.5);')
assert.match(sameLine, /^using System; global::System\.Globalization\.CultureInfo\.DefaultThreadCurrentCulture = .*\("pt-BR"\); Console\.WriteLine\(3\.5\);$/)
// Main dentro de #if false: o Main ativo também recebe a troca
const ifFalse = withBrazilianCulture('using System;\n#if false\nclass Velho { static void Main() { } }\n#endif\nclass Program\n{\n    static void Main()\n    {\n    }\n}')
assert.match(ifFalse, /class Program\n\{static readonly object __aulaCultura = .*\n    static void Main\(\)\n    \{global::System\.GC\.KeepAlive\(__aulaCultura\); /)
assert.equal(ifFalse.split('\n').length, 10)
// construtor static e campos static da classe do Main rodam depois da troca (o campo da cultura vem primeiro)
const withStatic = withBrazilianCulture('class Program {\n  static double x = double.Parse("1,5");\n  static Program() { }\n  static void Main() { System.Console.WriteLine(x); }\n}')
assert.match(withStatic, /^class Program \{static readonly object __aulaCultura = global::System\.Globalization\.CultureInfo\.DefaultThreadCurrentCulture \?\? \(global::System\.Globalization\.CultureInfo\.DefaultThreadCurrentCulture = /)
assert.equal((withStatic.match(/__aulaCultura/g) || []).length, 2) // o campo e o KeepAlive no Main
// o Main não troca a cultura de novo: a escolha do construtor static (InvariantCulture...) é mantida
assert.doesNotMatch(withStatic.split('\n')[3], /CultureInfo/)
// classe aninhada: o campo vai na classe que contém o Main
const nested = withBrazilianCulture('namespace App {\n  class Program {\n    static void Main() { }\n  }\n}')
assert.match(nested, /^namespace App \{\n  class Program \{static readonly object __aulaCultura/)
// Main com => vira um bloco na mesma linha
assert.equal(withBrazilianCulture('class Program { static void Main() => Console.WriteLine(3.5); }'),
  'class Program {static readonly object __aulaCultura = global::System.Globalization.CultureInfo.DefaultThreadCurrentCulture ?? (global::System.Globalization.CultureInfo.DefaultThreadCurrentCulture = global::System.Threading.Thread.CurrentThread.CurrentCulture = new global::System.Globalization.CultureInfo("pt-BR"));  static void Main() { global::System.GC.KeepAlive(__aulaCultura);  Console.WriteLine(3.5); } }')
assert.match(withBrazilianCulture('class P { static int Main() => F(x => { return 1; }); }'), /static int Main\(\) \{ global::System\.GC\.KeepAlive\(__aulaCultura\); return +F\(x => \{ return 1; \}\); \}/)
// comando que começa com texto: a troca entra antes do texto
assert.match(withBrazilianCulture('"oi".ToString();'), /^global::System\.Globalization.*\("pt-BR"\); "oi"\.ToString\(\);$/)
// comentário de várias linhas que termina na linha do primeiro comando: a troca fica depois do */
assert.match(withBrazilianCulture('/* título\n */ Console.WriteLine(3.5);'), /^\/\* título\n \*\/ global::System\.Globalization.*\("pt-BR"\); Console\.WriteLine\(3\.5\);$/)
// Main com => throw: vira "throw", não "return throw"
assert.match(withBrazilianCulture('class P { static Task<int> Main() => throw new System.Exception(); }'), /\{ global::System\.GC\.KeepAlive\(__aulaCultura\); +throw new System\.Exception\(\); \}/)
// comandos soltos + uma classe com um Main que não é o ponto de entrada: os comandos também recebem a troca
const mixed = withBrazilianCulture('Console.WriteLine(3.5);\nclass Helper { static void Main() { } }')
assert.match(mixed, /^global::System\.Globalization.*\("pt-BR"\); Console\.WriteLine\(3\.5\);\nclass Helper \{static readonly object __aulaCultura/)
// Task escrito com o nome completo também é reconhecido
assert.match(withBrazilianCulture('class P { static async System.Threading.Tasks.Task Main() { } }'), /Task Main\(\) \{global::System\.GC\.KeepAlive\(__aulaCultura\); /)
// using quebrado em duas linhas: a troca entra depois dele
assert.match(withBrazilianCulture('using\nSystem;\nConsole.WriteLine(3.5);'), /^using\nSystem;\nglobal::System\.Globalization.*\("pt-BR"\); Console\.WriteLine\(3\.5\);$/)
// alias com global:: também é um using
assert.match(withBrazilianCulture('using C = global::System.Console; C.WriteLine(1);'), /^using C = global::System\.Console; global::System\.Globalization.*\("pt-BR"\); C\.WriteLine\(1\);$/)
// programa que começa com uma função local static: a troca entra antes dela
assert.match(withBrazilianCulture('static void Print() { Console.WriteLine(1); }\nPrint();'), /^global::System\.Globalization.*\("pt-BR"\); static void Print\(\)/)
assert.equal(withBrazilianCulture('static class Util { }'), 'static class Util { }')
// atributo [assembly: ...] antes dos comandos: a troca entra depois dele
assert.match(withBrazilianCulture('using System; [assembly: System.CLSCompliant(true)] Console.WriteLine(3.5);'), /\[assembly: System\.CLSCompliant\(true\)\] global::System\.Globalization.*Console\.WriteLine\(3\.5\);$/)
// "]" dentro de um texto do atributo não fecha o atributo
assert.match(withBrazilianCulture('[assembly: System.Reflection.AssemblyTitle("Demo [C#]")]\nConsole.WriteLine(3.5);'), /^\[assembly: System\.Reflection\.AssemblyTitle\("Demo \[C#\]"\)\]\nglobal::System\.Globalization.*Console\.WriteLine\(3\.5\);$/)
// o campo só troca a cultura se ninguém trocou antes (classe auxiliar com um "Main" não desfaz a escolha do programa)
assert.match(withBrazilianCulture('class Helper { public static void Main(int n) { } }'), /__aulaCultura = global::System\.Globalization\.CultureInfo\.DefaultThreadCurrentCulture \?\? \(/)
// comando dentro de #if false não recebe a troca; o primeiro comando ativo recebe
assert.match(withBrazilianCulture('#if false\nConsole.WriteLine(0);\n#endif\nConsole.WriteLine(3.5);'), /^#if false\nConsole\.WriteLine\(0\);\n#endif\nglobal::System\.Globalization.*\("pt-BR"\); Console\.WriteLine\(3\.5\);$/)
assert.match(withBrazilianCulture('#define LIGADO\n#if LIGADO\nConsole.WriteLine(1);\n#endif'), /\n#if LIGADO\nglobal::System\.Globalization.*Console\.WriteLine\(1\);/)
// muitos Main não deixam a troca lenta (uma passada só)
const many = 'class P { ' + 'static void Main() { } '.repeat(5000) + '}'
const t0 = Date.now()
withBrazilianCulture(many)
assert.ok(Date.now() - t0 < 1000, 'troca de cultura lenta demais')
// só declarações (sem comandos soltos e sem Main): nada muda
assert.equal(withBrazilianCulture('using System;\nclass Pessoa { }'), 'using System;\nclass Pessoa { }')
// "static void Main() {" dentro de comentário ou texto não é o Main de verdade
const tricky = '// exemplo: static void Main() { }\nclass Program {\n  static string s = "static void Main() {";\n  static void Main() {\n    Console.WriteLine(s);\n  }\n}'
const trickyOut = withBrazilianCulture(tricky)
assert.match(trickyOut, /\n  static void Main\(\) \{global::System\.GC\.KeepAlive\(__aulaCultura\); /)
assert.equal((trickyOut.match(/CultureInfo\("pt-BR"\)/g) || []).length, 1) // só o campo da classe (nada no comentário nem no texto)
assert.match(trickyOut, /^\/\/ exemplo: static void Main\(\) \{ \}\n/)
assert.match(trickyOut, /"static void Main\(\) \{";/)

const invalid = response()
await handler(request({ language: 'python', sourceCode: 'print(1)' }), invalid)
assert.equal(invalid.statusCode, 400)
assert.equal(invalid.body.error, 'language_not_allowed')

const health = response()
await handler({ method: 'GET', headers: {}, socket: {} }, health)
assert.equal(health.body.configured, true)
assert.equal(health.body.available, true)
assert.equal(health.body.language.id, 99)

console.log('✅ Judge0: execução, segurança, C# e health check validados')
