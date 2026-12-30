// API do interpretador de C# da Aula.
//   compileCSharp(files)            -> verifica e prepara o programa (erros no formato do dotnet build)
//   runCSharp(files, host)          -> compila e executa, falando com o "host" (terminal) para saída e entrada
import { parse } from "./parser.js";
import { Compiler, StepLimitError, ExitSignal } from "./interpreter.js";
import { CompileError, UnsupportedError, CsException, EXCEPTION_HINTS } from "./errors.js";

export const ENGINE_VERSION = "1.0";

// Dicas em português para os erros de compilação mais comuns de quem está começando
const COMPILE_HINTS = {
  CS1002: "Faltou o ponto e vírgula ; no fim da linha indicada.",
  CS1513: "Faltou fechar uma chave }. Confira se cada { tem o seu }.",
  CS1514: "Faltou abrir uma chave {.",
  CS1026: "Faltou fechar um parêntese ).",
  CS1010: "Um texto entre aspas não foi fechado: confira se a linha tem as duas aspas \".",
  CS0103: "Esse nome não foi declarado. Confira a escrita (maiúsculas e minúsculas contam) e se a variável foi criada antes.",
  CS0029: "O tipo do valor não combina com o tipo da variável.",
  CS0266: "Para guardar esse valor nesse tipo é preciso converter explicitamente, por exemplo (int)valor.",
  CS0165: "Dê um valor inicial para a variável antes de usá-la, por exemplo: int total = 0;",
  CS0128: "Já existe uma variável com esse nome aqui. Escolha outro nome ou reaproveite a que existe.",
  CS0161: "Todo caminho do método precisa terminar com return valor;.",
  CS0120: "O Main é static: para chamar um método da mesma classe direto do Main, declare o método como static.",
  CS1061: "Esse tipo não tem esse membro. Confira a escrita.",
  CS0117: "Esse tipo não tem esse membro. Confira a escrita.",
  CS0019: "Esse operador não funciona com esses tipos.",
  CS1501: "A quantidade de valores passados na chamada não combina com o método.",
  CS1503: "O tipo de um dos valores passados não combina com o que o método espera.",
  CS0163: "Em C# cada case precisa terminar com break; (ou return).",
  CS8070: "O último case/default também precisa terminar com break;.",
  CS0201: "Essa linha calcula algo mas não faz nada com o resultado. Guarde numa variável ou mostre com Console.WriteLine.",
  CS0246: "Esse tipo não existe. Confira a escrita (string, int, double, bool...) ou se falta um using.",
  CS0122: "Esse membro é private (ou protected): só pode ser usado dentro da própria classe. Em C#, quem não escreve public fica private.",
  CS0272: "O set dessa propriedade é private: só a própria classe pode mudar o valor.",
  CS0271: "O get dessa propriedade é private: só a própria classe pode ler o valor.",
  CS0535: "A classe prometeu uma interface e falta escrever um dos membros dela.",
  CS0737: "Os membros que cumprem uma interface precisam ser public.",
  CS5001: "O programa precisa de um ponto de entrada: static void Main() ou código direto no arquivo.",
};

function hintFor(code) { return COMPILE_HINTS[code] || ""; }

export function compileCSharp(files) {
  const list = (files || []).filter(f => (f.code || "").trim());
  if (!list.length) return { ok: false, kind: "empty" };
  const units = [];
  try {
    for (const f of list) units.push({ file: f.name || "Program.cs", ast: parse(f.code, f.name || "Program.cs") });
    const compiler = new Compiler();
    const program = compiler.compileProgram(units);
    return { ok: true, program, compiler };
  } catch (e) {
    if (e instanceof CompileError) {
      return { ok: false, kind: "compile", error: { file: e.file, line: e.line, col: e.col, code: e.code, message: e.message, text: e.format(), hint: hintFor(e.code) } };
    }
    if (e instanceof UnsupportedError) {
      return { ok: false, kind: "unsupported", error: { file: e.file, line: e.line, col: e.col, what: e.what } };
    }
    return { ok: false, kind: "internal", error: { message: String(e && e.message || e), stack: e && e.stack } };
  }
}

// mensagem igual à do .NET para exceção não tratada
export function describeException(e) {
  const fullType = x => (x.user ? x.csType : `System.${x.csType === "SwitchExpressionException" ? "Runtime.CompilerServices.SwitchExpressionException" : x.csType === "KeyNotFoundException" ? "Collections.Generic.KeyNotFoundException" : x.csType}`);
  const lines = [`Unhandled exception. ${fullType(e)}: ${e.message}`];
  // causa (InnerException), no formato do .NET: " ---> System.FormatException: ..."
  for (let inner = e.inner; inner; inner = inner.inner) lines.push(` ---> ${fullType(inner)}: ${inner.message}`);
  if (e.line) lines.push(`   at Program.Main() in ${e.file || "Program.cs"}:line ${e.line}`);
  const hint = EXCEPTION_HINTS[e.csType];
  return { lines, hint: hint || "" };
}

/**
 * Executa o programa.
 * host: {
 *   write(text, style)      saída do programa (style: { color, bg })
 *   clear()                 Console.Clear()
 *   readLine(): Promise<string|null>
 *   readKey(): Promise<string>
 *   sleep(ms): Promise
 *   stepLimit?, maxDepth?
 * }
 */
export async function runCSharp(files, host = {}) {
  const compiled = compileCSharp(files);
  if (!compiled.ok) return { status: compiled.kind === "compile" ? "compile-error" : compiled.kind, error: compiled.error };
  return runProgram(compiled, host);
}

export async function runProgram(compiled, host = {}) {
  const { program } = compiled;
  const rt = program.rt;
  if (host.stepLimit) rt.stepLimit = host.stepLimit;
  if (host.maxDepth) rt.maxDepth = host.maxDepth;
  if (host.now) rt.now = host.now;
  let outChars = 0;
  const outLimit = host.outputLimit || 2_000_000;
  rt.out = (text, opts) => {
    if (opts && opts.clear) { host.clear && host.clear(); return; }
    outChars += text.length;
    if (outChars > outLimit) throw new OutputLimitError();
    host.write && host.write(text, rt.color || rt.bg ? { color: rt.color, bg: rt.bg } : null);
  };
  const it = program.run();
  let input;
  let readCount = 0;
  for (;;) {
    let r;
    try {
      r = it.next(input);
    } catch (e) {
      return finishWithError(e, rt, readCount);
    }
    if (r.done) return { status: "ok", exitCode: typeof r.value === "number" ? r.value : 0, steps: rt.steps, reads: readCount };
    const req = r.value;
    input = undefined;
    if (req.type === "read") { readCount++; input = host.readLine ? await host.readLine() : null; if (input === undefined) input = null; }
    else if (req.type === "readkey") { readCount++; input = host.readKey ? await host.readKey(req.hide) : "\r"; }
    else if (req.type === "sleep") { if (host.sleep) await host.sleep(Math.max(0, Math.min(req.ms, 10000))); }
  }
}

export class OutputLimitError extends Error {}

function finishWithError(e, rt, reads) {
  if (e instanceof ExitSignal) return { status: "ok", exitCode: e.code | 0, reads };
  if (e instanceof StepLimitError) return { status: "limit", steps: rt.steps, line: rt.line, file: rt.file, reads };
  if (e instanceof OutputLimitError) return { status: "output-limit", line: rt.line, reads };
  if (e instanceof RangeError && /call stack/i.test(e.message)) {
    e = new CsException("StackOverflowException", "Stack overflow.");
  }
  if (e instanceof CsException) {
    if (!e.line) { e.line = rt.line; e.file = rt.file; }
    const d = describeException(e);
    return { status: "exception", exception: { type: e.csType, message: e.message, line: e.line, file: e.file, lines: d.lines, hint: d.hint, fatal: !!e.fatal }, reads };
  }
  if (e instanceof CompileError) {
    return { status: "compile-error", error: { file: e.file, line: e.line, col: e.col, code: e.code, message: e.message, text: e.format(), hint: hintFor(e.code) }, reads };
  }
  if (e instanceof UnsupportedError) return { status: "unsupported", error: { file: e.file, line: e.line, col: e.col, what: e.what }, reads };
  return { status: "internal", error: { message: String(e && e.message || e), stack: e && e.stack, line: rt.line }, reads };
}
