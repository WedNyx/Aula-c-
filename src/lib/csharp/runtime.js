// Runtime do C# da Aula: representação dos valores, formatação igual à do .NET (cultura invariante,
// a mesma do compilador online usado antes), conversões e coleções.
import { CsException } from "./errors.js";

// ---------------- tipos ----------------
export const INT_TYPES = new Set(["int", "long", "short", "byte", "sbyte", "uint", "ulong", "ushort"]);
export const FLOAT_TYPES = new Set(["double", "float", "decimal"]);
export const NUMERIC = new Set([...INT_TYPES, ...FLOAT_TYPES, "char"]);
export const VALUE_TYPES = new Set([...NUMERIC, "bool"]);

export const DOTNET_NAMES = {
  int: "Int32", long: "Int64", short: "Int16", byte: "Byte", sbyte: "SByte", uint: "UInt32", ulong: "UInt64", ushort: "UInt16",
  double: "Double", float: "Single", decimal: "Decimal", bool: "Boolean", char: "Char", string: "String", object: "Object", void: "Void",
};

// nome do tipo como o compilador mostra nas mensagens
export function typeName(t) {
  if (!t) return "?";
  if (t.tuple) return "(" + t.tuple.map((x, i) => typeName(x) + (t.names && t.names[i] ? " " + t.names[i] : "")).join(", ") + ")";
  if (typeof t === "string") return t === "dynamic" ? "object" : t;
  if (t.arr) return typeName(t.arr) + "[" + ",".repeat((t.dims || 1) - 1) + "]";
  // o tipo do item vem primeiro por dentro; no C# a chave é que vem primeiro
  if (t.gen === "IGrouping") return `IGrouping<${typeName(t.args[1])}, ${typeName(t.args[0])}>`;
  if (t.gen) return `${t.gen}<${t.args.map(typeName).join(", ")}>`;
  if (t.nullable) return typeName(t.nullable) + "?";
  if (t.cls) return t.cls.name;
  if (t.en) return t.en.name;
  if (t.fn) return "delegate";
  if (t.typeRef) return t.typeRef;
  return "?";
}

// nome completo de uma classe/enum do aluno: Namespace.Externa+Interna
export function userTypeFullName(d) {
  if (d.builtin) return "System." + d.name;
  let name = d.name;
  let top = d;
  for (let o = d.outer; o; o = o.outer) { name = o.name + "+" + name; top = o; }
  const ns = top.decl && top.decl.ns;
  return ns ? ns + "." + name : name;
}

// nome completo como o .NET imprime em ToString() de objetos (System.Collections.Generic.List`1[System.Int32])
export function dotnetTypeName(t) {
  if (!t || t === "dynamic") return "System.Object";
  if (t.tuple) return `System.ValueTuple\`${t.tuple.length}[${t.tuple.map(dotnetTypeName).join(",")}]`;
  if (typeof t === "string") return "System." + (DOTNET_NAMES[t] || t);
  if (t.arr) return dotnetTypeName(t.arr) + "[" + ",".repeat((t.dims || 1) - 1) + "]";
  if (t.gen) {
    const ns = ["List", "Dictionary", "HashSet", "Queue", "Stack", "LinkedList", "SortedDictionary", "SortedList", "SortedSet", "KeyValuePair"].includes(t.gen) ? "System.Collections.Generic." : "System.";
    return `${ns}${t.gen}\`${t.args.length}[${t.args.map(dotnetTypeName).join(",")}]`;
  }
  if (t.nullable) return `System.Nullable\`1[${dotnetTypeName(t.nullable)}]`;
  if (t.cls) return userTypeFullName(t.cls);
  if (t.en) return userTypeFullName(t.en);
  return "System.Object";
}

// Type do .NET (typeof(int), x.GetType()): um objeto por tipo, então == compara como referência
const GEN_NS = ["List", "Dictionary", "HashSet", "Queue", "Stack", "LinkedList", "SortedDictionary", "SortedList", "SortedSet", "KeyValuePair"];
export class CsType {
  constructor(full, name, ns) { this.full = full; this.name = name; this.ns = ns; }
}
const TYPE_CACHE = new Map();
function typeParts(t) {
  if (!t || t === "dynamic") return ["Object", "System"];
  if (typeof t === "string") return [DOTNET_NAMES[t] || t, "System"];
  if (t.arr) { const [n, ns] = typeParts(t.arr); return [n + "[" + ",".repeat((t.dims || 1) - 1) + "]", ns]; }
  if (t.tuple) return [`ValueTuple\`${t.tuple.length}`, "System"];
  if (t.gen) return [`${t.gen}\`${t.args.length}`, GEN_NS.includes(t.gen) ? "System.Collections.Generic" : "System"];
  if (t.nullable) return ["Nullable`1", "System"];
  const d = t.cls || t.en;
  if (d && d.builtin) return [d.name, "System"];
  if (d) { let top = d; for (let o = d.outer; o; o = o.outer) top = o; return [d.name, (top.decl && top.decl.ns) || null]; }
  return ["Object", "System"];
}
export function typeObj(t) {
  const full = dotnetTypeName(t);
  let o = TYPE_CACHE.get(full);
  if (!o) { const [name, ns] = typeParts(t); o = new CsType(full, name, ns); TYPE_CACHE.set(full, o); }
  return o;
}

// ---------------- valores ----------------
export class CsArray {
  constructor(elemType, data, dims) { this.elemType = elemType; this.data = data; this.dims = dims || [data.length]; }
  get length() { return this.data.length; }
}
export class CsList {
  constructor(elemType, items = []) { this.elemType = elemType; this.items = items; this.version = 0; }
}
export class CsDict {
  constructor(keyType, valType) { this.keyType = keyType; this.valType = valType; this.map = new Map(); this.version = 0; }
}
export class CsSet {
  // chave (keyOf) -> valor original: record/struct iguais contam uma vez, mas percorrer devolve o objeto
  constructor(elemType, sorted = false) { this.elemType = elemType; this.map = new Map(); this.sorted = sorted; this.version = 0; }
  add(v) { const k = keyOf(v); if (this.map.has(k)) return false; this.map.set(k, v); this.version++; return true; }
  has(v) { return this.map.has(keyOf(v)); }
  del(v) { const r = this.map.delete(keyOf(v)); if (r) this.version++; return r; }
  clear() { if (this.map.size) this.version++; this.map.clear(); }
  get size() { return this.map.size; }
  values() { return [...this.map.values()]; }
}
export class CsQueue { constructor(elemType) { this.elemType = elemType; this.items = []; this.version = 0; } }
export class CsStack { constructor(elemType) { this.elemType = elemType; this.items = []; this.version = 0; } }
export class CsSeq { // resultado de LINQ (IEnumerable<T>)
  constructor(elemType, items) { this.elemType = elemType; this.items = items; }
}
// um grupo do GroupBy: a chave e os itens
export class CsGrouping extends CsSeq {
  constructor(elemType, key) { super(elemType, []); this.key = key; }
}
// consulta LINQ adiada: só roda quando alguém percorre (e roda de novo a cada vez), como no .NET
export class LazySeq extends CsSeq {
  constructor(elemType, producer, iterFn) { super(elemType, null); this.producer = producer; this.iterFn = iterFn || null; }
  // sequência que entrega um elemento por vez (First/Any/Take param antes de avaliar o resto)
  static stream(elemType, iterFn) { return new LazySeq(elemType, null, iterFn); }
  *elements() { if (this.iterFn) yield* this.iterFn(); else yield* this.materialize().items; }
  materialize() {
    if (this.iterFn) return new CsSeq(this.elemType, [...this.iterFn()]);
    const it = this.producer();
    const r = it.next();
    if (!r.done) throw new CsException("NotSupportedException", "Console.ReadLine dentro de uma consulta LINQ não é suportado no terminal do navegador.");
    return r.value;
  }
  get items() { return this.iterFn ? [...this.iterFn()] : this.materialize().items; }
  set items(v) { /* calculado sob demanda */ }
}
// chama um lambda (gerador) de forma síncrona, dentro de uma sequência preguiçosa
// struct é valor: ao copiar para outra coleção/variável, vira um objeto novo (campos struct também)
// tupla (1, "a"): valor (é copiada ao atribuir, como um struct)
export class CsTuple {
  // vt[i]: o elemento i é de tipo valor (struct/tupla) e é copiado junto; object guarda a mesma referência
  // ts: tipos dos elementos (para formatar igual mesmo guardada em object: float continua float)
  constructor(items, vt, ts) { this.items = items; this.vt = vt; this.ts = ts; }
}
// comparação de objetos do aluno dentro de tuplas (CompareTo de IComparable): o compilador registra
let objectComparer = null;
export function setObjectComparer(fn) { objectComparer = fn; }

export function copyVal(v) {
  if (v instanceof CsTuple) return new CsTuple(v.items.map((x, i) => (v.vt && !v.vt[i] ? x : copyVal(x))), v.vt, v.ts);
  if (!(v instanceof CsObject) || v.cls.kind !== "struct") return v;
  const o = new CsObject(v.cls);
  for (const [k, x] of Object.entries(v.f)) o.f[k] = copyVal(x);
  return o;
}

export function callSync(f, args) {
  const it = f.invoke(args);
  const r = it.next();
  if (!r.done) throw new CsException("NotSupportedException", "Console.ReadLine dentro de uma consulta LINQ não é suportado no terminal do navegador.");
  return r.value;
}
export class CsStringBuilder { constructor(s = "") { this.s = s; } }
export class CsKeyValue { constructor(key, value, kt, vt) { this.Key = key; this.Value = value; this.kt = kt; this.vt = vt; } }
export class CsRandom {
  constructor(seed) {
    if (seed === undefined) { this.next = () => Math.random(); return; }
    // gerador previsível quando o aluno passa uma semente: new Random(42)
    let s = (seed | 0) || 1;
    this.next = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 1000000) / 1000000; };
  }
}
export class CsDateTime { constructor(date) { this.d = date; } }
export class CsTimeSpan { constructor(ms) { this.ms = ms; } }
export class CsObject { // instância de classe do aluno
  constructor(cls) { this.cls = cls; this.f = Object.create(null); }
}
export class CsEnumVal {
  constructor(en, value, name) { this.en = en; this.value = value; this.name = name; }
}
export class CsFunc { // lambda / método passado como valor
  constructor(invoke, arity, ret) { this.invoke = invoke; this.arity = arity; this.ret = ret; }
}

export function enumValue(en, value) {
  let v = en.cache.get(value);
  if (!v) {
    const m = en.byValue.get(value);
    v = new CsEnumVal(en, value, m !== undefined ? m : String(value));
    en.cache.set(value, v);
  }
  return v;
}

// ---------------- exceções ----------------
export const exc = (type, msg) => new CsException(type, msg);
export const nullRef = () => exc("NullReferenceException", "Object reference not set to an instance of an object.");
export const indexOut = () => exc("IndexOutOfRangeException", "Index was outside the bounds of the array.");
export const argOut = (param = "index") => exc("ArgumentOutOfRangeException", `Index was out of range. Must be non-negative and less than the size of the collection. (Parameter '${param}')`);
export const formatExc = s => exc("FormatException", s == null ? "Input string was not in a correct format." : `The input string '${s}' was not in a correct format.`);
export const divZero = () => exc("DivideByZeroException", "Attempted to divide by zero.");
export const overflow = t => exc("OverflowException", `Value was either too large or too small for ${/^[aeiouAEIOU]/.test(DOTNET_NAMES[t] || "") ? "an" : "a"} ${DOTNET_NAMES[t] || t}.`);
export const noElements = () => exc("InvalidOperationException", "Sequence contains no elements");

// ---------------- números ----------------
const RANGES = {
  int: [-2147483648, 2147483647], uint: [0, 4294967295], short: [-32768, 32767], ushort: [0, 65535],
  byte: [0, 255], sbyte: [-128, 127], long: [-9223372036854775808, 9223372036854775807], ulong: [0, 18446744073709551615],
};
export const rangeOf = t => RANGES[t];

// operação "unchecked" do C#: o valor dá a volta quando estoura
export function wrap(v, t) {
  switch (t) {
    case "int": return v | 0;
    case "uint": return v >>> 0;
    case "short": return (v << 16) >> 16;
    case "ushort": return v & 0xFFFF;
    case "byte": return v & 0xFF;
    case "sbyte": return (v << 24) >> 24;
    default: return v; // long: precisão de double (suficiente para aula)
  }
}

export function isIntType(t) { return INT_TYPES.has(t); }

const pad2 = n => (n < 10 ? "0" : "") + n;

function sci(v, upper = "E") {
  const [m, e] = v.toExponential().split("e");
  const exp = Number(e);
  return `${m}${upper}${exp < 0 ? "-" : "+"}${pad2(Math.abs(exp))}`;
}

// double.ToString() do .NET (menor representação que volta ao mesmo número)
export function formatDouble(v) {
  if (Number.isNaN(v)) return "NaN";
  if (v === Infinity) return "∞";
  if (v === -Infinity) return "-∞";
  if (v === 0) return Object.is(v, -0) ? "-0" : "0";
  const exp = Math.floor(Math.log10(Math.abs(v)));
  const e = Number(v.toExponential().split("e")[1]);
  if (e >= 15 || e < -4) return sci(v);
  return plainNumber(v);
}

export function formatFloat(v) {
  if (!Number.isFinite(v)) return formatDouble(v);
  if (v === 0) return "0";
  let s = String(v);
  for (let p = 1; p <= 9; p++) {
    const c = Number(v.toPrecision(p));
    if (Math.fround(c) === v) { s = String(c); break; }
  }
  const n = Number(s);
  const e = Number(n.toExponential().split("e")[1]);
  if (e >= 7 || e < -4) return sci(n);
  return plainNumber(n);
}

// decimal com escala (quantas casas depois da vírgula ele guarda): 1.50m é 1,50, 1.10m + 2.20m é 3,30.
// Só vira CsDecimal quando a escala difere da escrita mais curta do número; senão continua um número comum.
export class CsDecimal {
  // v: valor aproximado (número do JS) para quem só precisa do número; s: escala;
  // m: mantissa exata (BigInt) quando o valor tem mais dígitos do que um double guarda
  constructor(v, s, m) { this.v = v; this.s = s; if (m !== undefined) this.m = m; }
  valueOf() { return this.v; }
}

// ---- decimal exato: mantissa inteira (até 96 bits) e escala (0 a 28), como o System.Decimal ----
const DEC_MAX = (1n << 96n) - 1n;
const P10 = [1n]; for (let i = 1; i <= 60; i++) P10.push(P10[i - 1] * 10n);
const pow10 = n => (n < P10.length ? P10[n] : 10n ** BigInt(n));
const babs = x => (x < 0n ? -x : x);
const decOverflow = () => exc("OverflowException", "Value was either too large or too small for a Decimal.");
// divide e arredonda para o par mais próximo (banker's), como a aritmética do decimal
function divRoundEven(n, d) {
  let q = n / d; const r = n - q * d;
  if (r === 0n) return q;
  const twice = babs(r) * 2n, ad = babs(d);
  const neg = (n < 0n) !== (d < 0n);
  if (twice > ad || (twice === ad && (q & 1n) !== 0n)) q += neg ? -1n : 1n;
  return q;
}
// texto "-123.4500" -> { m, s }
function partsFromString(t) {
  t = t.trim();
  const neg = t.startsWith("-");
  if (neg || t.startsWith("+")) t = t.slice(1);
  const i = t.indexOf(".");
  const digits = (i < 0 ? t : t.slice(0, i) + t.slice(i + 1)) || "0";
  const m = BigInt(digits);
  return { m: neg ? -m : m, s: i < 0 ? 0 : t.length - i - 1 };
}
// qualquer valor decimal (número comum, CsDecimal antigo ou exato) -> { m, s } exatos
export function decParts(x) {
  if (x instanceof CsDecimal) {
    if (x.m !== undefined) return { m: x.m, s: x.s };
    const p = decParts(x.v);
    if (Number.isNaN(x.s) || x.s <= p.s) return p;
    return { m: p.m * pow10(x.s - p.s), s: x.s };
  }
  const v = +x;
  if (!Number.isFinite(v)) throw decOverflow();
  if (Number.isInteger(v) && Math.abs(v) < 1e21) return { m: BigInt(v), s: 0 };
  return partsFromString(plainNumber(Number(v.toPrecision(15))));
}
function partsToString(m, s) {
  const neg = m < 0n;
  let t = babs(m).toString();
  if (s > 0) { t = t.padStart(s + 1, "0"); t = t.slice(0, t.length - s) + "." + t.slice(t.length - s); }
  return (neg ? "-" : "") + t;
}
// arruma escala/tamanho e devolve um número comum quando ele representa o valor exatamente
export function decMake(m, s) {
  // tira as casas que sobram arredondando uma vez só a partir do valor original (sem arredondar duas vezes)
  if (s > 28 || babs(m) > DEC_MAX) {
    let k = Math.max(0, s - 28), r = k ? divRoundEven(m, pow10(k)) : m;
    while (babs(r) > DEC_MAX && k < s) { k++; r = divRoundEven(m, pow10(k)); }
    m = r; s -= k;
  }
  if (babs(m) > DEC_MAX) throw decOverflow();
  const txt = partsToString(m, s);
  const n = Number(txt);
  if (m === 0n) return s === 0 ? 0 : new CsDecimal(0, s, 0n);
  if (babs(m) <= 999999999999999n && s === shortestScale(n) && formatDecimal(n) === txt) return n;
  return new CsDecimal(n, s, m);
}
export function decFromString(t) { const p = partsFromString(t); return decMake(p.m, p.s); }
function align(a, b) {
  const s = Math.max(a.s, b.s);
  return [a.m * pow10(s - a.s), b.m * pow10(s - b.s), s];
}
export function decAdd(x, y) { const [a, b, s] = align(decParts(x), decParts(y)); return decMake(a + b, s); }
export function decSub(x, y) { const [a, b, s] = align(decParts(x), decParts(y)); return decMake(a - b, s); }
export function decMul(x, y) { const a = decParts(x), b = decParts(y); return decMake(a.m * b.m, a.s + b.s); }
export function decNeg(x) { const a = decParts(x); return decMake(-a.m, a.s); }
export function decMod(x, y) {
  const [a, b, s] = align(decParts(x), decParts(y));
  if (b === 0n) throw divZero();
  return decMake(a % b, s);
}
// Math.Round/Floor/Ceiling/Truncate em decimal: modo 0 par, 1 longe do zero, 2 para zero, 3 para baixo, 4 para cima
export function decRound(x, digits, mode) {
  const a = decParts(x);
  if (a.s <= digits) return x;
  const d = pow10(a.s - digits);
  let q = a.m / d; const r = a.m - q * d;
  if (r !== 0n) {
    const neg = a.m < 0n, twice = babs(r) * 2n;
    const up = mode === 1 ? twice >= d : mode === 2 ? false : mode === 3 ? neg : mode === 4 ? !neg : twice > d || (twice === d && (q & 1n) !== 0n);
    if (up) q += neg ? -1n : 1n;
  }
  return decMake(q, digits);
}
export function decAbs(x) { const a = decParts(x); return decMake(babs(a.m), a.s); }
export function decCmp(x, y) { const [a, b] = align(decParts(x), decParts(y)); return a < b ? -1 : a > b ? 1 : 0; }
// divisão: o resultado exato com a menor escala possível (a partir de escala(a) - escala(b));
// se não for exato, o máximo de dígitos que cabe (até 28 casas), arredondado para o par
export function decDiv(x, y) {
  const a = decParts(x), b = decParts(y);
  if (b.m === 0n) throw divZero();
  const pref = Math.max(0, a.s - b.s);
  for (let s = 28; s >= 0; s--) {
    // a / b com escala s: (ma / 10^sa) / (mb / 10^sb) * 10^s
    const e = s - a.s + b.s;
    const num = e >= 0 ? a.m * pow10(e) : a.m, den = e >= 0 ? b.m : b.m * pow10(-e);
    let q = divRoundEven(num, den);
    if (babs(q) > DEC_MAX) continue;
    const exact = num % den === 0n;
    if (exact) { while (s > pref && q % 10n === 0n) { q /= 10n; s--; } }
    return decMake(q, s);
  }
  throw decOverflow();
}
// casas decimais da escrita mais curta (2.5 -> 1, 3 -> 0)
export function shortestScale(v) {
  const t = plainNumber(Number(Math.abs(v).toPrecision(15)));
  const i = t.indexOf(".");
  return i < 0 ? 0 : t.length - i - 1;
}
// NaN = escala desconhecida (resultado de divisão não exata, como 1m / 3m): o valor não é arredondado
export function decScale(x) {
  if (x instanceof CsDecimal) return x.s;
  const v = Math.abs(+x);
  return Number(v.toPrecision(15)) === v ? shortestScale(v) : NaN;
}
export function mkDec(v, s) {
  if (Number.isNaN(s)) return Number(v);
  s = Math.max(0, Math.min(28, s));
  const r = s <= 20 ? Number(Number(v).toFixed(s)) : Number(v);
  if (Object.is(r, -0)) return mkDec(0, s);
  return s === shortestScale(r) ? r : new CsDecimal(r, s);
}

export function formatDecimal(v) {
  if (v instanceof CsDecimal && v.m !== undefined) return partsToString(v.m, v.s);
  if (v instanceof CsDecimal) {
    // parte da escrita mais curta (sem o "lixo" binário de 0.1) e completa com zeros até a escala
    let t = v.v === 0 ? "0" : plainNumber(Number(v.v.toPrecision(15)));
    const i = t.indexOf("."), f = i < 0 ? 0 : t.length - i - 1;
    if (f > v.s) t = Number(t).toFixed(v.s);
    else if (f < v.s) t += (i < 0 ? "." : "") + "0".repeat(v.s - f);
    return t;
  }
  if (v === 0) return "0";
  if (Number.isSafeInteger(v)) return String(v); // inteiro vindo de long (1000000000000001) é exato
  const r = Number(v.toPrecision(15));
  return plainNumber(r);
}

export function plainNumber(v) {
  let s = String(v);
  if (!/e/i.test(s)) return s;
  // JS usou notação científica; expande
  const neg = v < 0;
  const [m, e] = Math.abs(v).toExponential().split("e");
  const exp = Number(e);
  const digits = m.replace(".", "");
  if (exp >= 0) s = digits.padEnd(exp + 1, "0").slice(0, Math.max(exp + 1, 0)) + (digits.length > exp + 1 ? "." + digits.slice(exp + 1) : "");
  else s = "0." + "0".repeat(-exp - 1) + digits;
  return (neg ? "-" : "") + s;
}

// Cultura pt-BR: o terminal mostra os números como um "dotnet run" num computador em português
// (3,5 · 1.234,56 · R$ 10,50 · 05/12/2026). Programas com CultureInfo vão para o servidor.
export const CULTURE = {
  dec: ",", group: ".",
  currencyPos: n => "R$\u00A0" + n, currencyNeg: n => "-R$\u00A0" + n,
  percent: n => n + "%",
  months: ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"],
  monthsShort: ["jan.", "fev.", "mar.", "abr.", "mai.", "jun.", "jul.", "ago.", "set.", "out.", "nov.", "dez."],
  days: ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"],
  daysShort: ["dom.", "seg.", "ter.", "qua.", "qui.", "sex.", "sáb."],
  dates: { d: "dd/MM/yyyy", D: "dddd, d 'de' MMMM 'de' yyyy", t: "HH:mm", T: "HH:mm:ss", g: "dd/MM/yyyy HH:mm", G: "dd/MM/yyyy HH:mm:ss", f: "dddd, d 'de' MMMM 'de' yyyy HH:mm", F: "dddd, d 'de' MMMM 'de' yyyy HH:mm:ss", m: "d 'de' MMMM", M: "d 'de' MMMM", y: "MMMM 'de' yyyy", Y: "MMMM 'de' yyyy" },
};
// número no formato invariante (1,234.5) -> formato da cultura (1.234,5)
const loc = s => s.replace(/[.,]/g, c => (c === "." ? CULTURE.dec : CULTURE.group));

export function formatNumber(v, t) {
  if (t === "float") return loc(formatFloat(v));
  if (t === "decimal") return loc(formatDecimal(v));
  if (INT_TYPES.has(t)) {
    if (Math.abs(v) >= 9007199254740992) { // long além da precisão do double
      if (v >= 9223372036854775807) return t === "ulong" ? String(BigInt(v)) : "9223372036854775807";
      if (v <= -9223372036854775808) return "-9223372036854775808";
      return BigInt(Math.trunc(v)).toString();
    }
    return String(v);
  }
  return loc(formatDouble(v));
}

// arredondamento "longe do zero" usado pelas formatações (F2, N2...)
function toFixedAway(v, d) {
  if (v instanceof CsDecimal) { // decimal exato: arredonda longe do zero e completa as casas (sem limite de tamanho: é só texto)
    let { m, s } = decParts(v);
    const neg = m < 0n; m = babs(m);
    if (s > d) { const q = pow10(s - d); const r = m % q; m = m / q + (r * 2n >= q ? 1n : 0n); s = d; }
    const [ip, fp = ""] = partsToString(m, s).split(".");
    return (neg && m !== 0n ? "-" : "") + ip + (d > 0 ? "." + fp.padEnd(d, "0") : "");
  }
  if (!Number.isFinite(v)) return formatDouble(v);
  if (Math.abs(v) >= 1e21) return plainNumber(Math.round(v)) + (d > 0 ? "." + "0".repeat(d) : "");
  return v.toFixed(Math.min(d, 100));
}

// F, N, C, P e E de double seguem o .NET: usam o valor exato do número e, no empate exato
// (2.25 com 1 casa), ficam no algarismo par (2.2)
function toFixedNet(v, d) {
  if (v instanceof CsDecimal || !Number.isFinite(v) || Math.abs(v) >= 1e21 || d >= 90) return toFixedAway(v, d);
  const [ip, fp = ""] = v.toFixed(100).split(".");
  if (/^50*$/.test(fp.slice(d))) { // empate exato
    const down = d ? `${ip}.${fp.slice(0, d)}` : ip;
    if (Number(down[down.length - 1]) % 2 === 0) return down;
  }
  return v.toFixed(d);
}

// formato personalizado (0.00, 0.##) de double: o .NET considera 15 dígitos e arredonda para longe do zero
function toFixedCustom(v, d) {
  if (v instanceof CsDecimal || !Number.isFinite(v)) return toFixedAway(v, d);
  const [ip, fp = ""] = plainNumber(Number(Math.abs(v).toPrecision(15))).split(".");
  let n = BigInt(ip + fp.slice(0, d).padEnd(d, "0"));
  if (fp[d] >= "5") n++;
  const s = String(n).padStart(d + 1, "0");
  return (v < 0 && n !== 0n ? "-" : "") + (d ? `${s.slice(0, -d)}.${s.slice(-d)}` : s);
}

// mesmo cuidado do empate exato, na notação científica (E)
function toExponentialNet(v, d) {
  const out = v.toExponential(d);
  if (!Number.isFinite(v) || d >= 90) return out;
  const [m, e] = v.toExponential(100).split("e");
  const [ip, fp] = m.split(".");
  if (!/^50*$/.test(fp.slice(d))) return out;
  const down = d ? `${ip}.${fp.slice(0, d)}` : ip;
  return Number(down[down.length - 1]) % 2 === 0 ? `${down}e${e}` : out;
}

// porcentagem: arredonda o número original e só depois anda a vírgula duas casas
function percentText(v, d) {
  const [ip, fp] = toFixedNet(v, d + 2).split(".");
  const int = (ip + fp.slice(0, 2)).replace(/^0+(?=\d)/, "");
  return fp.length > 2 ? `${int}.${fp.slice(2)}` : int;
}

function groupThousands(intStr) {
  return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

// valor.ToString("F2"), $"{x:N1}", string.Format("{0:C}", x)...
export function formatWithSpec(v, t, spec) {
  if (spec == null || spec === "") return null;
  // decimal com mais dígitos do que um double guarda: F, N e C usam o valor exato
  const dm = v instanceof CsDecimal || (t === "decimal" && typeof v === "number") ? /^([FfNnCc])(\d{0,2})$/.exec(spec) : null;
  if (dm) {
    const p = dm[2] === "" ? 2 : Number(dm[2]);
    const r = decParts(decRound(v, p, 1));
    let txt = partsToString(r.m < 0n ? -r.m : r.m, r.s);
    let [ip, fp = ""] = txt.split(".");
    fp = fp.padEnd(p, "0");
    const neg = r.m < 0n;
    const up = dm[1].toUpperCase();
    const body = up === "F" ? ip + (p ? "." + fp : "") : groupThousands(ip) + (p ? "." + fp : "");
    const out = loc(body);
    if (up === "C") return neg ? CULTURE.currencyNeg(out) : CULTURE.currencyPos(out);
    return (neg ? "-" : "") + out;
  }
  const isDec = v instanceof CsDecimal || (t === "decimal" && typeof v === "number");
  if (isDec && /^[GgRr]$/.test(spec)) return formatNumber(v, "decimal"); // "G" de decimal mostra todos os dígitos
  if (isDec && !/^[A-Za-z]\d{0,2}$/.test(spec)) return customNumberFormat(v, spec, true);
  if (v instanceof CsDecimal) v = v.v; // F2, N2, C... definem as casas; a escala do decimal não importa aqui
  if (v instanceof CsDateTime) return formatDate(v.d, spec);
  if (typeof v === "string" && t === "char") return v;
  if (typeof v !== "number") return null;
  const m = /^([A-Za-z])(\d{0,2})$/.exec(spec);
  const isInt = INT_TYPES.has(t);
  if (m) {
    const f = m[1], up = f.toUpperCase();
    const p = m[2] === "" ? null : Number(m[2]);
    switch (up) {
      case "F": return loc(toFixedNet(v, p ?? 2));
      case "N": {
        const s = toFixedNet(Math.abs(v), p ?? 2);
        const [ip, fp] = s.split(".");
        const out = loc(groupThousands(ip) + (fp ? "." + fp : ""));
        return (v < 0 && Number(s) !== 0 ? "-" : "") + out;
      }
      case "C": {
        const s = toFixedNet(Math.abs(v), p ?? 2);
        const [ip, fp] = s.split(".");
        const out = loc(groupThousands(ip) + (fp ? "." + fp : ""));
        return v < 0 && Number(s) !== 0 ? CULTURE.currencyNeg(out) : CULTURE.currencyPos(out);
      }
      case "P": {
        const s = isInt ? toFixedAway(Math.abs(v * 100), p ?? 2) : percentText(Math.abs(v), p ?? 2);
        const [ip, fp] = s.split(".");
        const out = CULTURE.percent(loc(groupThousands(ip) + (fp ? "." + fp : "")));
        return v < 0 && Number(s) !== 0 ? "-" + out : out;
      }
      case "D": {
        if (!isInt) throw formatExc();
        const s = String(Math.abs(v)).padStart(p ?? 0, "0");
        return (v < 0 ? "-" : "") + s;
      }
      case "X": {
        if (!isInt) throw formatExc();
        let n = v;
        if (n < 0) n = t === "long" ? n + 2 ** 64 : n >>> 0;
        const s = n.toString(16).padStart(p ?? 0, "0");
        return f === "X" ? s.toUpperCase() : s;
      }
      case "E": {
        const d = p ?? 6;
        const [mm, ee] = toExponentialNet(v, d).split("e");
        const exp = Number(ee);
        return `${loc(mm)}${f}${exp < 0 ? "-" : "+"}${String(Math.abs(exp)).padStart(3, "0")}`;
      }
      case "G": case "R": return p ? loc(String(Number(v.toPrecision(p)))) : formatNumber(v, t);
      default: break;
    }
  }
  return customNumberFormat(v, spec, false, isInt);
}

// formatos personalizados: "0.00", "#,##0.00", "000", "#.##", "0%", "R$ #,##0.00"
function customNumberFormat(v, spec, isDec = false, isInt = false) {
  // decimal: as contas (sinal, %, valor absoluto) ficam exatas
  if (isDec && !(v instanceof CsDecimal)) { const p = decParts(v); v = new CsDecimal(+v, p.s, p.m); }
  // sinal e valor absoluto sem passar pelo limite do decimal (depois do % o texto pode ser maior)
  const rawDec = (x, f) => { const p = decParts(x); return new CsDecimal(f(+x), p.s, p.m < 0n ? (f === Math.abs ? -p.m : -p.m) : (f === Math.abs ? p.m : -p.m)); };
  const neg_ = x => (isDec ? rawDec(x, y => -y) : -x), abs_ = x => (isDec ? rawDec(x, Math.abs) : Math.abs(x));
  const sections = spec.split(";");
  let fmt = sections[0];
  if (v < 0 && sections[1]) { fmt = sections[1]; v = neg_(v); }
  else if (+v === 0 && sections[2]) fmt = sections[2]; // +v: decimal (CsDecimal) também conta como zero
  const first = fmt.search(/[0#]/);
  if (first < 0) return fmt;
  let last = -1;
  for (let i = fmt.length - 1; i >= 0; i--) if (/[0#]/.test(fmt[i])) { last = i; break; }
  const prefix = fmt.slice(0, first).replace(/["']/g, "");
  let suffix = fmt.slice(last + 1).replace(/["']/g, "");
  const body = fmt.slice(first, last + 1);
  const percent = fmt.includes("%");
  // % no decimal: só desloca a vírgula (o texto pode passar do maior decimal)
  if (percent) { if (isDec) { const p = decParts(v); v = p.s >= 2 ? new CsDecimal(+v * 100, p.s - 2, p.m) : new CsDecimal(+v * 100, 0, p.m * pow10(2 - p.s)); } else v = v * 100; }
  if (isDec && !(v instanceof CsDecimal)) { const p = decParts(v); v = new CsDecimal(+v, p.s, p.m); }
  const dot = body.indexOf(".");
  const intPart = dot >= 0 ? body.slice(0, dot) : body;
  const fracPart = dot >= 0 ? body.slice(dot + 1) : "";
  const minFrac = (fracPart.match(/0/g) || []).length;
  const maxFrac = (fracPart.match(/[0#]/g) || []).length;
  const minInt = (intPart.match(/0/g) || []).length;
  const grouping = intPart.includes(",");
  let a = abs_(v);
  if (isDec && !(a instanceof CsDecimal)) { const p = decParts(a); a = new CsDecimal(+a, p.s, p.m); }
  // inteiro (int, long) é exato: a regra dos 15 dígitos vale só para double
  let s = isInt ? toFixedAway(a, maxFrac) : toFixedCustom(a, maxFrac);
  let [ip, fp = ""] = s.split(".");
  while (fp.length > minFrac && fp.endsWith("0")) fp = fp.slice(0, -1);
  if (ip === "0" && minInt === 0) ip = "";
  ip = ip.padStart(minInt, "0");
  if (grouping) ip = groupThousands(ip);
  const neg = v < 0 && Number(s) !== 0 && !(sections[1] && v < 0);
  // no formato personalizado, "." e "," do molde são o separador decimal e o de milhar da cultura
  return (neg ? "-" : "") + prefix + loc(ip + (fp ? "." + fp : "")) + suffix;
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const DAY_NAMES = DAYS;
export function formatDate(d, spec) {
  const p = (n, l = 2) => String(n).padStart(l, "0");
  if (!spec) spec = "G";
  if (CULTURE.dates[spec]) spec = CULTURE.dates[spec];
  // 'texto' entre aspas simples sai como está (o "de" de "5 de dezembro")
  return spec.replace(/'[^']*'|"[^"]*"|dddd|ddd|dd|d|MMMM|MMM|MM|M|yyyy|yy|HH|H|hh|h|mm|m|ss|s|tt|fff/g, tok => {
    if (tok[0] === "'" || tok[0] === '"') return tok.slice(1, -1);
    switch (tok) {
      case "dddd": return CULTURE.days[d.getDay()];
      case "ddd": return CULTURE.daysShort[d.getDay()];
      case "dd": return p(d.getDate());
      case "d": return String(d.getDate());
      case "MMMM": return CULTURE.months[d.getMonth()];
      case "MMM": return CULTURE.monthsShort[d.getMonth()];
      case "MM": return p(d.getMonth() + 1);
      case "M": return String(d.getMonth() + 1);
      case "yyyy": return String(d.getFullYear());
      case "yy": return p(d.getFullYear() % 100);
      case "HH": return p(d.getHours());
      case "H": return String(d.getHours());
      case "hh": return p(d.getHours() % 12 || 12);
      case "h": return String(d.getHours() % 12 || 12);
      case "mm": return p(d.getMinutes());
      case "m": return String(d.getMinutes());
      case "ss": return p(d.getSeconds());
      case "s": return String(d.getSeconds());
      case "tt": return d.getHours() < 12 ? "AM" : "PM";
      case "fff": return p(d.getMilliseconds(), 3);
      default: return tok;
    }
  });
}

export function formatTimeSpan(ms) {
  const neg = ms < 0; ms = Math.abs(ms);
  const days = Math.floor(ms / 86400000);
  const h = Math.floor(ms / 3600000) % 24, mi = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60;
  const frac = Math.round((ms % 1000) * 10000);
  const p = n => String(n).padStart(2, "0");
  return (neg ? "-" : "") + (days ? days + "." : "") + `${p(h)}:${p(mi)}:${p(s)}` + (frac ? "." + String(frac).padStart(7, "0") : "");
}

// ---------------- parse ----------------
const INT_RE = /^\s*[+-]?\d+\s*$/;
export function parseIntLike(s, t = "int") {
  if (s === null || s === undefined) throw exc("ArgumentNullException", "Value cannot be null. (Parameter 's')");
  if (!INT_RE.test(s)) throw formatExc(s);
  const n = Number(s.trim());
  const r = RANGES[t];
  if (r && (n < r[0] || n > r[1])) throw overflow(t);
  return n;
}
// cultura pt-BR: vírgula é decimal e ponto é separador de milhar ("3,5" é 3.5; "3.5" vira 35, como no .NET em português)
const FLOAT_RE = /^\s*[+-]?(\d[\d.]*)?(,\d*)?([eE][+-]?\d+)?\s*$/;
export function parseFloatLike(s, t = "double") {
  if (s === null || s === undefined) throw exc("ArgumentNullException", "Value cannot be null. (Parameter 's')");
  const trimmed = s.trim();
  if (t === "decimal") {
    // decimal.Parse do .NET (NumberStyles.Number) não aceita expoente nem ∞/NaN; o valor é exato ("1,50" -> 1,50)
    if (!FLOAT_RE.test(s) || !/\d/.test(s) || /[eE∞]|Infinity|NaN/.test(trimmed)) throw formatExc(s);
    return decFromString(trimmed.replace(/\./g, "").replace(",", "."));
  }
  if (/^[+-]?(∞|Infinity)$/.test(trimmed)) return trimmed.startsWith("-") ? -Infinity : Infinity;
  if (trimmed === "NaN") return NaN;
  if (!FLOAT_RE.test(s) || !/\d/.test(s)) throw formatExc(s);
  const n = Number(trimmed.replace(/\./g, "").replace(",", "."));
  if (Number.isNaN(n)) throw formatExc(s);
  if (t === "decimal") {
    if (/[eE]/.test(trimmed)) throw formatExc(s); // decimal.Parse do .NET (NumberStyles.Number) não aceita expoente
    const m = trimmed.match(/,(\d+)/); return mkDec(n, m ? m[1].length : 0); // "1,50" -> 1,50
  }
  return t === "float" ? Math.fround(n) : n;
}
export function parseBool(s) {
  if (s === null || s === undefined) throw exc("ArgumentNullException", "Value cannot be null. (Parameter 'value')");
  const v = s.trim().toLowerCase();
  if (v === "true") return true;
  if (v === "false") return false;
  throw exc("FormatException", `String '${s}' was not recognized as a valid Boolean.`);
}

// Math.Round do C# usa o "arredondamento bancário" (para o par mais próximo)
export function roundHalfEven(v, digits = 0) {
  if (!Number.isFinite(v)) return v;
  const f = 10 ** digits;
  const x = v * f;
  const fl = Math.floor(x);
  const r = x - fl === 0.5 ? (fl % 2 === 0 ? fl : fl + 1) : Math.round(x);
  return r / f;
}
export function roundAway(v, digits = 0) {
  const f = 10 ** digits;
  return Math.sign(v) * Math.round(Math.abs(v) * f) / f;
}

// ---------------- strings ----------------
export function charCode(c) { return typeof c === "string" ? c.charCodeAt(0) : c; }
export const isDigit = c => /^[0-9]$/.test(c);
export const isLetter = c => /^\p{L}$/u.test(c);
export const isWhite = c => /^\s$/.test(c);
export const isUpper = c => /^\p{Lu}$/u.test(c);
export const isLower = c => /^\p{Ll}$/u.test(c);
export const isPunct = c => /^\p{P}$/u.test(c);

export function csSplit(s, seps, opts, count = Infinity) {
  // percorre o texto da esquerda para a direita como o .NET: ao chegar em count-1 partes,
  // o resto do texto vira a última parte, intacto (com os separadores originais)
  const re = seps.length ? new RegExp(seps.map(x => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "g") : /\s/g;
  const parts = [];
  const add = p => { if (opts & 2) p = p.trim(); if (!(opts & 1) || p !== "") parts.push(p); };
  if (count <= 0) return parts;
  let pos = 0;
  for (;;) {
    if (parts.length === count - 1) { add(s.slice(pos)); break; }
    re.lastIndex = pos;
    const m = re.exec(s);
    if (!m) { add(s.slice(pos)); break; }
    add(s.slice(pos, m.index));
    pos = m.index + m[0].length;
  }
  return parts;
}

// comparação de textos igual ao string.Compare / CompareTo (cultura invariante: ignora maiúscula primeiro)
export function compareStrings(a, b) {
  if (a === b) return 0;
  if (a === null) return -1;
  if (b === null) return 1;
  const r = a.localeCompare(b, "en", { sensitivity: "variant" });
  return r < 0 ? -1 : r > 0 ? 1 : 0;
}

export function compareValues(a, b) {
  if (decPair(a, b)) return decCmp(a, b);
  if (a instanceof CsDecimal) a = a.v;
  if (b instanceof CsDecimal) b = b.v;
  if (a === b) return 0;
  if (a === null || a === undefined) return -1;
  if (b === null || b === undefined) return 1;
  if (typeof a === "string" && typeof b === "string") {
    if (a.length === 1 && b.length === 1) return a < b ? -1 : 1; // char
    return compareStrings(a, b);
  }
  if (a instanceof CsEnumVal) return compareValues(a.value, b.value);
  if (a instanceof CsDateTime) return compareValues(a.d.getTime(), b.d.getTime());
  if (a instanceof CsTimeSpan && b instanceof CsTimeSpan) return compareValues(a.ms, b.ms);
  if (a instanceof CsTuple && b instanceof CsTuple) {
    for (let i = 0; i < a.items.length; i++) {
      const x = a.items[i], y = b.items[i];
      // texto de 1 letra continua sendo texto ("a" vs "B" usa a ordem de string, não de char)
      const isStr = a.ts && a.ts[i] === "string" && typeof x === "string" && typeof y === "string";
      const r = x instanceof CsObject && objectComparer ? (y === null || y === undefined ? 1 : objectComparer(x, y)) : isStr ? compareStrings(x, y) : compareValues(x, y);
      if (r) return r;
    }
    return 0;
  }
  if (typeof a === "boolean") return a === b ? 0 : a ? 1 : -1;
  if (typeof a === "number" && typeof b === "number") return a < b ? -1 : a > b ? 1 : 0;
  return 0;
}

// número comum só entra na comparação exata quando ele mesmo é um decimal curto (1.5, não 1.5000000000000002)
const finiteOrDec = x => x instanceof CsDecimal || (typeof x === "number" && Number.isFinite(x) && (Number.isSafeInteger(x) || Number(x.toPrecision(15)) === x));
const decPair = (a, b) => (a instanceof CsDecimal || b instanceof CsDecimal) && finiteOrDec(a) && finiteOrDec(b);
export function valuesEqual(a, b) {
  if (decPair(a, b)) return decCmp(a, b) === 0;
  if (a instanceof CsDecimal) a = a.v; // 1.50m == 1.5m (a escala não conta na comparação)
  if (b instanceof CsDecimal) b = b.v;
  if (a === b) return true;
  if (typeof a === "number" && typeof b === "number") return a === b || (Number.isNaN(a) && Number.isNaN(b));
  if (a instanceof CsDateTime && b instanceof CsDateTime) return a.d.getTime() === b.d.getTime();
  if (a instanceof CsTimeSpan && b instanceof CsTimeSpan) return a.ms === b.ms;
  if (a instanceof CsKeyValue && b instanceof CsKeyValue) return valuesEqual(a.Key, b.Key) && valuesEqual(a.Value, b.Value);
  if (a instanceof CsTuple && b instanceof CsTuple) return a.items.length === b.items.length && a.items.every((x, i) => valuesEqual(x, b.items[i]));
  // record e struct: iguais quando os campos são iguais; classe comum compara pela referência
  if (a && b && a.cls && b.cls && a.cls === b.cls && (a.cls.isRecord || a.cls.kind === "struct")) {
    return Object.keys(a.f).every(k => valuesEqual(a.f[k], b.f[k]));
  }
  return false;
}

// chave para Dictionary/HashSet: tipos primitivos viram string única, objetos usam a referência
// chave de decimal: o número comum quando ele é exato (1,50m e 1,5 são a mesma chave);
// senão o texto exato sem zeros à direita (1m/3m e 0,3333333333333333333333333334m são chaves diferentes)
// devolve { n } quando um número do JS representa o valor exatamente, ou { t } com o texto exato normalizado
function decCanon(v) {
  if (v.m === undefined) return { n: v.v };
  let t = partsToString(v.m, v.s);
  if (t.includes(".")) t = t.replace(/0+$/, "").replace(/\.$/, "");
  const n = Number(t);
  if (!t.includes(".") ? BigInt(n) === BigInt(t) : formatDecimal(n) === t) return { n: n === 0 ? 0 : n };
  return { t };
}
// Symbol.for: o mesmo texto dá a mesma chave, e nunca colide com uma string do aluno
// rótulo de case: 1.50m e 1.5m são o mesmo; 1m/3m e 0,333...334m não
export function decLabelKey(v) { const c = decCanon(v); return "n" in c ? "number:" + c.n : "decimal:" + c.t; }
function decKey(v) { const c = decCanon(v); return "n" in c ? c.n : Symbol.for("decimal:" + c.t); }
export function keyOf(v) {
  if (v instanceof CsDecimal) return decKey(v);
  if (v instanceof CsEnumVal) return v;
  if (v instanceof CsDateTime) return "dt:" + v.d.getTime();
  if (v instanceof CsTimeSpan) return "ts:" + v.ms;
  // record e struct comparam pelo valor dos campos (new P(1) é a mesma chave que outro new P(1))
  if (v instanceof CsObject && (v.cls.isRecord || v.cls.kind === "struct")) return "obj:" + structuralKey(v);
  if (v instanceof CsKeyValue) return "kv:" + structuralKey(v.Key) + "|" + structuralKey(v.Value);
  if (v instanceof CsTuple) return "tup:" + structuralKey(v);
  return v;
}
function structuralKey(v) {
  if (v === null || v === undefined) return "null";
  if (v instanceof CsDecimal) { const c = decCanon(v); if ("t" in c) return "d" + c.t; v = c.n; }
  if (typeof v === "string") return "s" + JSON.stringify(v);
  if (typeof v === "number" || typeof v === "boolean") return (typeof v)[0] + String(v);
  if (v instanceof CsEnumVal) return "e" + v.en.name + v.value;
  if (v instanceof CsTuple) return "(" + v.items.map(structuralKey).join(",") + ")";
  if (v instanceof CsDateTime) return "dt" + v.d.getTime();
  if (v instanceof CsTimeSpan) return "ts" + v.ms;
  if (v instanceof CsObject && (v.cls.isRecord || v.cls.kind === "struct")) {
    return v.cls.name + "{" + Object.keys(v.f).sort().map(k => k + "=" + structuralKey(v.f[k])).join(",") + "}";
  }
  // objeto de classe comum: identidade (cada objeto ganha um número)
  if (typeof v === "object") { if (!refIds.has(v)) refIds.set(v, ++refCounter); return "#" + refIds.get(v); }
  return String(v);
}
const refIds = new WeakMap();
let refCounter = 0;

// ---------------- console ----------------
export const CONSOLE_COLORS = ["Black", "DarkBlue", "DarkGreen", "DarkCyan", "DarkRed", "DarkMagenta", "DarkYellow", "Gray", "DarkGray", "Blue", "Green", "Cyan", "Red", "Magenta", "Yellow", "White"];
