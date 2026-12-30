// Compilador + interpretador do C# da Aula.
// 1) verifica o programa (nomes, tipos, chamadas) e gera erros no formato do compilador do .NET;
// 2) transforma a árvore em funções JavaScript (síncronas quando possível, geradoras quando o código
//    pode precisar esperar o aluno digitar — Console.ReadLine — ou Thread.Sleep).
import { CompileError, UnsupportedError, CsException } from "./errors.js";
import {
  CsArray, CsList, CsDict, CsSet, CsQueue, CsStack, CsSeq, LazySeq, copyVal, CsStringBuilder, CsKeyValue, CsRandom, CsDateTime, CsTimeSpan,
  CsObject, CsEnumVal, CsFunc, enumValue, wrap, rangeOf, formatNumber, formatWithSpec, formatTimeSpan, formatDate,
  nullRef, indexOut, argOut, divZero, exc, valuesEqual, compareValues, keyOf, dotnetTypeName, typeName, INT_TYPES, FLOAT_TYPES,
  CsDecimal, mkDec, decScale, CsTuple, setObjectComparer, userTypeFullName, CsType, typeObj, decFromString, plainNumber, decRound, decLabelKey,
} from "./runtime.js";
import {
  canImplicit, canExplicit, promote, unaryPromote, elemTypeOf, isEnumerable, isNumeric, isNumLike, isIntegral, isDyn,
  isValueType, sameType, EXC_TYPES, excIsA,
} from "./types.js";
import { Builtins } from "./builtins.js";

export const BRK = 1, CNT = 2, RET = 3;
export const UNASSIGNED = Symbol("unassigned");

export class StepLimitError extends Error {}
export class ExitSignal extends Error { constructor(code) { super("exit"); this.code = code; } }

const PRIMS = new Set(["bool", "byte", "sbyte", "char", "decimal", "double", "float", "int", "uint", "long", "ulong", "short", "ushort", "object", "string", "void"]);
const ALIASES = { Int32: "int", Int64: "long", Int16: "short", Double: "double", Single: "float", Decimal: "decimal", Boolean: "bool", String: "string", Char: "char", Byte: "byte", Object: "object", UInt32: "uint", UInt64: "ulong", SByte: "sbyte", UInt16: "ushort" };
const GENERIC_BUILTINS = new Set(["List", "Dictionary", "HashSet", "Queue", "Stack", "IEnumerable", "ICollection", "IList", "IReadOnlyList", "IReadOnlyCollection", "KeyValuePair", "SortedDictionary", "SortedSet", "SortedList", "IOrderedEnumerable", "Nullable", "IDictionary", "ISet", "IGrouping"]);
const SIMPLE_BUILTINS = new Set(["StringBuilder", "Type", "Random", "DateTime", "TimeSpan", "ConsoleKeyInfo", "Exception", ...EXC_TYPES]);
const KNOWN_UNSUPPORTED_TYPES = new Set(["EventHandler", "EventArgs", "Task", "Thread", "Stopwatch", "File", "StreamReader", "StreamWriter", "StringReader", "StringWriter", "TextReader", "TextWriter", "Stream", "MemoryStream", "FileStream", "BinaryReader", "BinaryWriter", "FileInfo", "DirectoryInfo", "Regex", "Tuple", "ValueTuple", "LinkedList", "BigInteger", "Guid", "HttpClient", "Process", "CultureInfo", "Timer", "Func", "Action", "Predicate", "Comparison", "Lazy", "Span", "Memory", "IComparable", "IComparer", "IEquatable", "IDisposable", "Enum", "Type", "Attribute", "DateOnly", "TimeOnly", "Encoding", "Path", "Directory", "Environment", "Array", "Math", "Console", "Convert"]);

const ZERO_CHAR = "\0";

// ------------------------------------------------------------------ escopos
class FnCtx {
  constructor(parent, opts) {
    this.parent = parent; this.nSlots = 0;
    this.cls = opts.cls || null; this.isStatic = !!opts.isStatic; this.ret = opts.ret || "void";
    this.method = opts.method || null; this.isLambda = !!opts.isLambda; this.lambdaRets = opts.isLambda ? [] : null;
    this.catchSlots = [];
  }
  alloc() { return this.nSlots++; }
}

class Scope {
  constructor(parent, fn) { this.parent = parent; this.fn = fn || parent.fn; this.vars = new Map(); this.funcs = new Map(); }
  lookup(name) {
    let depth = 0;
    for (let s = this; s; s = s.parent) {
      if (s.fn !== this.fnAt(depth, s)) { /* não usado */ }
      const v = s.vars.get(name);
      if (v) return { v, depth: fnDepth(this.fn, s.fn) };
      const f = s.funcs.get(name);
      if (f) return { f, depth: fnDepth(this.fn, s.fn) };
    }
    return null;
  }
  fnAt() { return null; }
  // nome já usado neste método? (C# não deixa repetir nem em blocos internos)
  conflict(name) {
    for (let s = this; s && s.fn === this.fn; s = s.parent) if (s.vars.has(name) || s.funcs.has(name)) return true;
    return false;
  }
}

function fnDepth(from, to) {
  let d = 0;
  for (let f = from; f; f = f.parent) { if (f === to) return d; d++; }
  return 0;
}

const frameAt = (fr, depth) => { while (depth-- > 0) fr = fr.p; return fr; };

// ------------------------------------------------------------------ mensagens
const Q = s => `"${s}"`;
const tq = t => Q(typeName(t));

function levenshtein(a, b) {
  const m = a.length, n = b.length;
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  return d[m][n];
}
export function suggest(name, options) {
  let best = null, bestD = Infinity;
  const lower = name.toLowerCase();
  for (const o of options) {
    if (!o || o === name) continue;
    if (o.toLowerCase() === lower) return o;
    const d = levenshtein(lower, o.toLowerCase());
    if (d < bestD) { bestD = d; best = o; }
  }
  return bestD <= Math.max(1, Math.min(2, Math.floor(name.length / 3))) ? best : null;
}

// ------------------------------------------------------------------ compilador
export class Compiler {
  constructor(opts = {}) {
    this.opts = opts;
    this.classes = new Map();
    this.enums = new Map();
    this.delegates = new Map(); // delegate int Conta(int a);
    this.hasOperators = false;
    this.file = "Program.cs";
    const rt = this.rt = {
      steps: 0, stepLimit: opts.stepLimit || 30_000_000, depth: 0, maxDepth: opts.maxDepth || 900,
      line: 0, file: "Program.cs", out: () => {}, color: null, bg: null, now: () => new Date(),
      tick() { if (++rt.steps > rt.stepLimit) throw new StepLimitError(); },
    };
    this.builtins = new Builtins(this);
    setObjectComparer((a, b) => {
      const m = this.builtins.findCompareTo(a.cls);
      if (!m) throw exc("InvalidOperationException", "Failed to compare two elements in the array.");
      return this.invokeSync(m, a, [b]);
    });
    for (const [name, members] of Object.entries(BUILTIN_ENUMS)) {
      const en = { name, members: new Map(), byValue: new Map(), cache: new Map(), builtin: true };
      members.forEach((m, i) => { en.members.set(m, i); en.byValue.set(i, m); });
      this.enums.set(name, en);
    }
  }

  err(node, code, msg) { throw new CompileError(this.file, node?.line || 1, node?.col || 1, code, msg); }
  unsupported(node, what) { throw new UnsupportedError(this.file, node?.line || 1, node?.col || 1, what); }

  // ================================================================ programa
  compileProgram(units) {
    // 1) registra todos os tipos (classes e enums), inclusive aninhados
    const allTypes = [];
    const register = (decl, file, outer) => {
      if (decl.k === "Delegate") {
        if (this.classes.has(decl.name) || this.delegates.has(decl.name)) { this.file = file; this.err(decl, "CS0101", `O namespace global já contém uma definição para ${Q(decl.name)}`); }
        this.delegates.set(decl.name, { decl, file, outer, type: null });
        return;
      }
      // partial: as partes viram uma classe só
      const dup = this.classes.get(decl.name);
      if (decl.k === "Class" && dup && decl.isPartial && dup.decl.isPartial && (decl.ns || "") === (dup.decl.ns || "")) {
        if (dup.file !== file || dup.kind !== decl.kind) { this.file = file; this.unsupported(decl, "classe partial dividida em vários arquivos"); }
        const bases = [...dup.decl.bases];
        for (const b of decl.bases) if (!bases.some(x => x.name === b.name)) bases.push(b);
        dup.decl = { ...dup.decl, bases, members: [...dup.decl.members, ...decl.members] };
        dup.isStatic ||= decl.isStatic;
        dup.isAbstract ||= decl.isAbstract;
        for (const m of decl.members) if (m.k === "Class" || m.k === "Enum" || m.k === "Delegate") register(m, file, dup);
        return;
      }
      if (this.classes.has(decl.name) || (this.enums.has(decl.name) && !this.enums.get(decl.name).builtin)) {
        this.file = file;
        const prev = this.classes.get(decl.name) || this.enums.get(decl.name);
        const prevNs = prev.decl ? prev.decl.ns || "" : "";
        if ((decl.ns || "") !== prevNs) this.unsupported(decl, "tipos com o mesmo nome em namespaces diferentes");
        this.err(decl, "CS0101", `O namespace global já contém uma definição para ${Q(decl.name)}`);
      }
      if (decl.k === "Enum") {
        const en = { name: decl.name, members: new Map(), byValue: new Map(), cache: new Map(), decl, file, outer };
        this.enums.set(decl.name, en);
        allTypes.push(en);
        return;
      }
      const cls = {
        name: decl.name, kind: decl.kind, decl, file, base: null, baseName: null, ifaceNames: [],
        fields: new Map(), props: new Map(), methods: new Map(), ctors: [], statics: Object.create(null),
        isStatic: decl.isStatic, isAbstract: decl.isAbstract, isRecord: decl.kind === "record", typeParams: decl.typeParams, outer,
        fieldOrder: [],
      };
      this.classes.set(decl.name, cls);
      allTypes.push(cls);
      for (const m of decl.members) if (m.k === "Class" || m.k === "Enum" || m.k === "Delegate") register(m, file, cls);
    };
    for (const u of units) for (const t of u.ast.types) register(t, u.file, null);
    // using static System.Console;  ->  WriteLine(...) sem o "Console."
    this.staticUsings = new Set();
    for (const u of units) {
      for (const d of u.ast.usings) {
        if (!d.isStatic) continue;
        const name = d.name.replace(/^System\./, "");
        if (name !== "Console" && name !== "Math") { this.file = u.file; this.unsupported(d, `using static ${d.name}`); }
        this.staticUsings.add(name);
      }
    }

    // 2) enums: valores
    for (const en of this.enums.values()) {
      if (en.builtin) continue;
      this.file = en.file;
      let next = 0;
      for (const m of en.decl.members) {
        let v = next;
        if (m.value) {
          const c = this.compileExpr(m.value, this.staticScope(null));
          if (c.cv === undefined) this.err(m.value, "CS0133", "O valor do enum precisa ser uma constante");
          v = c.cv instanceof CsEnumVal ? c.cv.value : Number(c.cv);
        }
        en.members.set(m.name, v);
        if (!en.byValue.has(v)) en.byValue.set(v, m.name);
        next = v + 1;
      }
    }

    // 3) classes: herança e assinaturas dos membros
    for (const cls of this.classes.values()) {
      this.file = cls.file;
      for (const b of cls.decl.bases) {
        if (this.classes.has(b.name)) {
          const bc = this.classes.get(b.name);
          if (bc.kind === "interface") cls.ifaceNames.push(b.name);
          else cls.base = bc;
        } else if (EXC_TYPES.has(b.name)) cls.baseName = b.name;
        else if (/^I[A-Z]/.test(b.name)) cls.ifaceNames.push(b.name);
        else this.unsupported(b, `herdar de ${b.name}`);
      }
      if (cls.base) cls.baseName = cls.base.name;
    }
    for (const cls of this.classes.values()) {
      // ciclo de herança
      const seen = new Set();
      for (let c = cls; c; c = c.base) { if (seen.has(c)) { this.file = cls.file; this.err(cls.decl, "CS0146", `Dependência circular de classe base envolvendo ${Q(cls.name)}`); } seen.add(c); }
    }
    for (const cls of this.classes.values()) this.declareMembers(cls);
    for (const cls of this.classes.values()) { this.checkInterfaces(cls); this.checkOperators(cls); this.checkOverrides(cls); }
    // campo/propriedade com o mesmo nome de um da classe base ("new int X") fica com o servidor
    for (const cls of this.classes.values()) {
      for (const name of [...cls.fields.keys(), ...cls.props.keys()]) {
        for (let b = cls.base; b; b = b.base) {
          if (b.fields.has(name) || (b.props.has(name) && !(cls.props.get(name) || {}).isVirtual)) {
            this.file = cls.file;
            this.unsupported((cls.fields.get(name) || cls.props.get(name)).decl, `membro que esconde outro da classe base (${name})`);
          }
        }
      }
    }

    // 4) ponto de entrada
    const withTop = units.filter(u => u.ast.stmts.length);
    if (withTop.length > 1) {
      const u = withTop[1]; this.file = u.file;
      this.err(u.ast.stmts[0], "CS8802", "Somente uma unidade de compilação pode ter instruções de nível superior.");
    }
    let entry;
    if (withTop.length) {
      entry = this.compileTopLevel(withTop[0]);
    } else {
      const mains = [];
      for (const cls of this.classes.values()) for (const m of cls.methods.get("Main") || []) if (m.isStatic) mains.push(m);
      if (!mains.length) {
        const nonStatic = [...this.classes.values()].some(c => (c.methods.get("Main") || []).length);
        throw new CompileError(units[0]?.file || "Program.cs", 1, 1, "CS5001",
          nonStatic ? 'O programa não contém um método "Main" estático adequado para um ponto de entrada (o Main precisa ser static)'
            : 'O programa não contém um método "Main" estático adequado para um ponto de entrada');
      }
      if (mains.length > 1) { this.file = mains[1].cls.file; this.err(mains[1].decl, "CS0017", "O programa tem mais de um ponto de entrada definido (dois métodos Main)."); }
      entry = mains[0];
    }

    // 5) compila os corpos de todos os métodos (erros aparecem antes de rodar, como no dotnet build)
    for (const cls of this.classes.values()) this.compileClassBodies(cls);
    if (entry.decl && !entry.code) this.compileMethodBody(entry);

    const self = this;
    return {
      rt: this.rt,
      *run() {
        // classes são inicializadas no primeiro uso (static C() roda quando C é usada pela primeira vez)
        if (entry.cls) self.ensureStatics(entry.cls);
        const args = entry.params && entry.params.length ? [new CsArray("string", [])] : [];
        return yield* self.invoke(entry, null, args);
      },
    };
  }

  staticScope(cls) {
    const fn = new FnCtx(null, { cls, isStatic: true });
    return new Scope(null, fn);
  }

  // a classe precisa ter, e como public, tudo o que a interface pede
  checkInterfaces(cls) {
    if (cls.kind === "interface") return;
    this.file = cls.file;
    const seen = new Set(), queue = [...cls.ifaceNames];
    const fail = (sig, hidden) => {
      if (!hidden) this.err(cls.decl, "CS0535", `${Q(cls.name)} não implementa membro de interface ${Q(sig)}`);
      this.err(cls.decl, "CS0737", `${Q(cls.name)} não implementa membro de interface ${Q(sig)}. ${Q(hidden)} não pode implementar um membro de interface, pois não é público.`);
    };
    const isPublic = x => !x.access || x.access === "public";
    while (queue.length) {
      const name = queue.shift();
      if (seen.has(name)) continue;
      seen.add(name);
      const it = this.classes.get(name);
      if (!it || it.kind !== "interface") continue;
      queue.push(...it.ifaceNames);
      const generic = (it.typeParams || []).length > 0;
      for (const list of it.methods.values()) for (const m of list) {
        if (!m.isAbstract || m.isStatic) continue;
        const loose = generic || (m.decl.typeParams || []).length > 0; // genérico: compara só nome e quantidade
        let found = null, hidden = null;
        for (let c = cls; c && !found; c = c.base) {
          for (const x of c.methods.get(m.name) || []) {
            if (x.isStatic || (loose ? x.params.length !== m.params.length : x.key !== m.key)) continue;
            if (isPublic(x)) { found = x; break; }
            hidden ||= x;
          }
        }
        const args = "(" + m.params.map(p => typeName(p.type)).join(", ") + ")";
        if (!found) fail(`${name}.${m.name}${args}`, hidden && `${hidden.cls.name}.${m.name}${args}`);
      }
      for (const p of [...it.props.values(), ...[...it.fields.values()].filter(f => f.isEvent)]) {
        if (p.isStatic) continue;
        let impl = null;
        // um campo não implementa uma propriedade da interface
        for (let c = cls; c && !impl; c = c.base) impl = p.isEvent ? c.fields.get(p.name) : c.props.get(p.name);
        if (!impl || !!impl.isEvent !== !!p.isEvent) fail(`${name}.${p.name}`);
        if (!isPublic(impl)) fail(`${name}.${p.name}`, `${impl.cls.name}.${p.name}`);
        if (!p.isEvent && p.hasSetter && !impl.hasSetter && !(impl.decl && impl.decl.recordParams)) fail(`${name}.${p.name}.set`);
      }
    }
  }

  // override só vale para um membro virtual, abstract ou override que existe na classe de base
  checkOverrides(cls) {
    if (cls.kind === "interface" || this.isExceptionClass(cls)) return;
    this.file = cls.file;
    const fromObject = m => (m.name === "ToString" && !m.params.length) || (m.name === "GetHashCode" && !m.params.length) || (m.name === "Equals" && m.params.length === 1);
    const check = (m, find, sig) => {
      if (!m.decl || !m.decl.mods || !m.decl.mods.has("override")) return;
      let found = null;
      for (let c = cls.base; c && !found; c = c.base) found = find(c);
      if (!found) {
        if (m.params && fromObject(m)) return;
        this.err(m.decl, "CS0115", `${Q(cls.name + "." + sig)}: não foi encontrado nenhum método adequado para substituição`);
      }
      if (!found.isVirtual) this.err(m.decl, "CS0506", `${Q(cls.name + "." + sig)}: não é possível substituir o membro herdado ${Q(found.cls.name + "." + sig)} porque ele não está marcado como "virtual", "abstract" ou "override"`);
    };
    for (const list of cls.methods.values()) for (const m of list) {
      const sig = `${m.name}(${m.params.map(p => typeName(p.type)).join(", ")})`;
      check(m, c => (c.methods.get(m.name) || []).find(x => (x.key === m.key || (((c.typeParams || []).length || (m.decl.typeParams || []).length) && x.params.length === m.params.length))), sig);
    }
    for (const p of cls.props.values()) check(p, c => c.props.get(p.name), p.name);
  }

  checkOperators(cls) {
    this.file = cls.file;
    for (const [a, b] of [["==", "!="], ["<", ">"], ["<=", ">="]]) {
      for (const [x, y] of [[a, b], [b, a]]) {
        if (cls.methods.has("op " + x) && !cls.methods.has("op " + y)) this.err(cls.methods.get("op " + x)[0].decl, "CS0216", `O operador ${Q(cls.name + ".operator " + x)} requer que um operador correspondente ${Q(y)} também seja definido`);
      }
    }
  }

  delegateType(d, node) {
    if (d.type) return d.type;
    if (d.resolving) this.unsupported(node, "delegate que usa a si mesmo");
    if (d.decl.params.some(p => p.mod)) this.unsupported(node, "delegate com ref, out, in ou params");
    d.resolving = true;
    const prevFile = this.file;
    this.file = d.file;
    const sc = this.staticScope(d.outer);
    d.type = { fn: true, params: d.decl.params.map(p => this.resolveType(p.type, sc)), ret: this.resolveType(d.decl.ret, sc) };
    this.file = prevFile;
    d.resolving = false;
    return d.type;
  }

  declareMembers(cls) {
    this.file = cls.file;
    // sem nada escrito, membro de classe é private e de interface é public
    const dflt = cls.kind === "interface" ? "public" : "private";
    const accessOf = (mods, other = dflt) => (mods.has("protected") ? (mods.has("internal") ? "protected internal" : "protected")
      : mods.has("public") ? "public" : mods.has("internal") ? "internal" : mods.has("private") ? "private" : other);
    const sc = this.staticScope(cls);
    const addMethod = m => {
      const list = cls.methods.get(m.name) || [];
      const key = m.key;
      if (list.some(o => o.key === key)) this.err(m.decl, "CS0111", `O tipo ${Q(cls.name)} já define um membro chamado ${Q(m.name)} com os mesmos tipos de parâmetro`);
      list.push(m); cls.methods.set(m.name, list);
    };
    if (cls.decl.recordParams) {
      // record Pessoa(string Nome, int Idade): propriedades + construtor
      for (const p of cls.decl.recordParams) {
        cls.props.set(p.name, { name: p.name, type: this.resolveType(p.type, sc), isStatic: false, auto: true, getter: null, setter: null, cls, decl: p, readonly: true, initOnly: !cls.decl.recordStruct, hasSetter: true });
        cls.fieldOrder.push({ prop: p.name });
      }
      const params = cls.decl.recordParams.map(p => ({ name: p.name, type: this.resolveType(p.type, sc), def: p.def, mod: null, decl: p }));
      cls.ctors.push({ name: ".ctor", cls, params, isStatic: false, isCtor: true, recordCtor: true, decl: cls.decl, key: ".ctor(" + params.map(p => typeName(p.type)).join(",") + ")" });
    }
    for (const m of cls.decl.members) {
      if (m.k === "Field") {
        const type = this.resolveType(m.type, sc);
        for (const d of m.decls) {
          if (cls.fields.has(d.name) || cls.props.has(d.name)) this.err(d, "CS0102", `O tipo ${Q(cls.name)} já contém uma definição para ${Q(d.name)}`);
          const f = { name: d.name, type, isStatic: m.isStatic, isConst: m.isConst, init: d.init, decl: d, cls, readonly: m.mods.has("readonly"), access: accessOf(m.mods), isEvent: !!m.isEvent };
          cls.fields.set(d.name, f);
          cls.fieldOrder.push({ field: d.name });
        }
      } else if (m.k === "Prop") {
        if (cls.fields.has(m.name) || cls.props.has(m.name)) this.err(m, "CS0102", `O tipo ${Q(cls.name)} já contém uma definição para ${Q(m.name)}`);
        const type = this.resolveType(m.type, sc);
        const auto = (m.getter === "auto" || !m.getter) && (m.setter === "auto" || !m.setter);
        const p = { name: m.name, type, isStatic: m.isStatic, auto, getterDecl: m.getter, setterDecl: m.setter, init: m.init, decl: m, cls, hasSetter: !!m.setter, isVirtual: m.mods.has("virtual") || m.mods.has("override") || m.mods.has("abstract") || cls.kind === "interface" };
        p.access = accessOf(m.mods);
        // { get; private set; }
        p.getAccess = m.getterMods && m.getterMods.size ? accessOf(m.getterMods) : p.access;
        p.setAccess = m.setterMods && m.setterMods.size ? accessOf(m.setterMods) : p.access;
        p.initOnly = !!m.initOnly;
        cls.props.set(m.name, p);
        cls.fieldOrder.push({ prop: m.name });
      } else if (m.k === "Method") {
        this.methodTypeParams = m.typeParams || null;
        const params = m.params.map(p => ({ name: p.name, type: this.resolveType(p.type, sc), def: p.def, mod: p.mod, decl: p }));
        if (m.isCtor) {
          if (m.isStatic) { cls.staticCtor = { name: ".cctor", cls, params: [], isStatic: true, ret: "void", decl: m, key: ".cctor()" }; continue; }
          const ctor = { name: ".ctor", cls, params, isStatic: false, isCtor: true, decl: m, key: ".ctor(" + params.map(p => typeName(p.type)).join(",") + ")", access: accessOf(m.mods, "private") };
          if (cls.ctors.some(c => c.key === ctor.key)) this.err(m, "CS0111", `O tipo ${Q(cls.name)} já define um construtor com os mesmos tipos de parâmetro`);
          cls.ctors.push(ctor);
          continue;
        }
        if (m.name === cls.name) this.err(m, "CS0542", `${Q(m.name)}: nomes de membros não podem ser iguais ao tipo delimitador (construtores não têm tipo de retorno)`);
        const ret = this.resolveType(m.ret, sc);
        this.methodTypeParams = null;
        if (m.isOperator) this.hasOperators = true;
        addMethod({
          name: m.name, cls, params, ret, isStatic: m.isStatic, decl: m, isAbstract: !m.body, access: accessOf(m.mods),
          isVirtual: m.mods.has("virtual") || m.mods.has("override") || m.mods.has("abstract") || cls.kind === "interface",
          key: m.name + "(" + params.map(p => typeName(p.type)).join(",") + ")",
        });
        if (cls.isStatic && !m.isStatic) this.err(m, "CS0708", `${Q(cls.name + "." + m.name)}: não é possível declarar membros de instância em uma classe estática`);
      }
    }
  }

  compileClassBodies(cls) {
    this.file = cls.file;
    for (const list of cls.methods.values()) for (const m of list) if (!m.code && m.decl.body) this.compileMethodBody(m);
    for (const c of cls.ctors) if (!c.code) this.compileMethodBody(c);
    if (cls.staticCtor) this.compileMethodBody(cls.staticCtor);
    for (const p of cls.props.values()) {
      const sc = this.staticScope(cls);
      sc.fn.isStatic = p.isStatic;
      if (p.getterDecl && p.getterDecl !== "auto") p.getter = this.compileAccessor(p, p.getterDecl, false);
      if (p.setterDecl && p.setterDecl !== "auto") p.setter = this.compileAccessor(p, p.setterDecl, true);
      if (p.init) p.initC = this.compileInit(p.init, p.type, sc, p.decl);
    }
    for (const f of cls.fields.values()) {
      const sc = this.staticScope(cls);
      sc.fn.isStatic = f.isStatic;
      if (f.isConst && f.constVal !== undefined) continue;
      if (f.init) {
        f.initC = this.compileInit(f.init, f.type, sc, f.decl);
        if (f.isConst) {
          if (f.initC.cv === undefined) this.err(f.init, "CS0133", `A expressão atribuída a ${Q(cls.name + "." + f.name)} deve ser constante`);
          f.constVal = f.initC.cv;
        }
      } else if (f.isConst) this.err(f.decl, "CS0145", "Um campo const requer que um valor seja fornecido");
    }
    if (!cls.ctors.length && !cls.isStatic && cls.kind !== "interface") {
      // sem construtor escrito, o da base é chamado sozinho: ele precisa existir sem argumentos e ser visível
      const base = cls.base;
      if (base && base.ctors.length && cls.kind === "class" && !cls.decl.recordParams) {
        const bc = base.ctors.find(c => c.params.every(p => p.def));
        if (!bc) this.err(cls.decl, "CS7036", `Não há nenhum argumento fornecido que corresponde ao parâmetro obrigatório ${Q(base.ctors[0].params[0].name)} de ${Q(base.name + "." + base.name + "(" + base.ctors[0].params.map(p => typeName(p.type)).join(", ") + ")")}`);
        if (!this.canAccess(bc.access, base, this.staticScope(cls), null)) this.err(cls.decl, "CS0122", `${Q(base.name + "." + base.name + "()")} é inacessível devido ao seu nível de proteção`);
      }
      cls.ctors.push({ name: ".ctor", cls, params: [], isStatic: false, isCtor: true, implicit: true, decl: cls.decl, key: ".ctor()", code: null });
    }
    // classe concreta precisa implementar métodos abstratos
    if (!cls.isAbstract && cls.kind === "class") {
      for (let b = cls.base; b; b = b.base) {
        for (const list of b.methods.values()) for (const m of list) {
          if (m.isAbstract && !this.findOverride(cls, m)) this.err(cls.decl, "CS0534", `${Q(cls.name)} não implementa o membro abstrato herdado ${Q(b.name + "." + m.name + "()")}`);
        }
      }
    }
  }

  findOverride(cls, m) {
    for (let c = cls; c && c !== m.cls; c = c.base) {
      const found = (c.methods.get(m.name) || []).find(x => x.key === m.key && !x.isAbstract);
      if (found) return found;
    }
    return null;
  }

  compileAccessor(p, decl, isSetter) {
    const fn = new FnCtx(null, { cls: p.cls, isStatic: p.isStatic, ret: isSetter ? "void" : p.type, method: { name: (isSetter ? "set_" : "get_") + p.name, init: isSetter && p.initOnly } });
    const sc = new Scope(null, fn);
    if (isSetter) sc.vars.set("value", { slot: fn.alloc(), type: p.type, assigned: true });
    let body;
    if (decl.expr) {
      const e = this.compileExpr(decl.body, sc, isSetter ? null : p.type);
      if (!isSetter) { const c = this.coerce(e, p.type, decl.body); body = this.mkReturn(c); }
      else body = this.mkExprStmt(e);
    } else {
      body = this.compileBlock(decl.body, sc);
      if (!isSetter && this.canComplete(decl.body)) this.err(p.decl, "CS0161", `${Q(p.cls.name + "." + p.name + ".get")}: nem todos os caminhos de código retornam um valor`);
    }
    return { name: p.name, cls: p.cls, params: isSetter ? [{ name: "value", type: p.type }] : [], isStatic: p.isStatic, code: { body, nSlots: () => fn.nSlots }, ret: isSetter ? "void" : p.type };
  }

  compileInit(init, type, sc, decl) {
    if (init.k === "ArrLit") return this.compileArrLit(init, type, sc);
    const c = this.compileExpr(init, sc, type);
    return this.coerce(c, type, init);
  }

  // ---------------------------------------------------------------- métodos
  compileTopLevel(unit) {
    this.file = unit.file;
    // o código principal fica dentro de "partial class Program": quando o aluno escreve essa classe, enxerga os membros dela
    const program = this.classes.get("Program");
    const fn = new FnCtx(null, { cls: program && program.decl.isPartial ? program : null, isStatic: true, ret: "dynamic", method: { name: "<Main>$" } });
    fn.topLevel = true;
    const sc = new Scope(null, fn);
    sc.vars.set("args", { slot: fn.alloc(), type: { arr: "string", dims: 1 }, assigned: true });
    const body = this.compileStmtList(unit.ast.stmts, sc, unit.ast.stmts[0]);
    const m = { name: "<Main>$", cls: null, params: [{ name: "args", type: { arr: "string", dims: 1 } }], isStatic: true, file: unit.file, code: { body, nSlots: () => fn.nSlots } };
    return m;
  }

  compileMethodBody(m) {
    const prevTP = this.methodTypeParams;
    this.methodTypeParams = (m.decl && m.decl.typeParams) || null;
    try { return this.compileMethodBodyInner(m); } finally { this.methodTypeParams = prevTP; }
  }

  compileMethodBodyInner(m) {
    const prevFile = this.file;
    this.file = m.cls ? m.cls.file : this.file;
    const fn = new FnCtx(null, { cls: m.cls, isStatic: m.isStatic, ret: m.isCtor ? "void" : m.ret, method: m });
    const sc = new Scope(null, fn);
    const prevCtor = this.curCtorCls;
    this.curCtorCls = m.isCtor || m.name === ".cctor" ? m.cls : null;
    for (const p of m.params) {
      if (sc.vars.has(p.name)) this.err(p.decl, "CS0100", `O nome de parâmetro ${Q(p.name)} é uma duplicata`);
      sc.vars.set(p.name, { slot: fn.alloc(), type: p.type, assigned: p.mod !== "out", isRef: p.mod === "ref" || p.mod === "out", isOut: p.mod === "out" });
      if (p.def) { p.defC = this.coerce(this.compileExpr(p.def, sc, p.type), p.type, p.def); }
    }
    const parts = [];
    if (m.isCtor) {
      m.fieldInit = true;
      if (m.recordCtor) {
        parts.push({ s: fr => { for (const p of m.params) fr.self.f[p.name] = fr.v[m.params.indexOf(p)]; return 0; } });
      } else if (m.decl.baseCall) {
        const bc = m.decl.baseCall;
        const target = bc.which === "this" ? m.cls : m.cls.base;
        if (bc.which === "base" && !m.cls.base && m.cls.baseName) {
          // classe que herda de Exception: base(mensagem)
          const args = bc.args.map(a => this.compileExpr(a.e, sc));
          parts.push(this.mkG(function* (fr) {
            const vals = [];
            for (const a of args) vals.push(a.s ? a.s(fr) : yield* a.g(fr));
            fr.self.f.Message = vals[0] ?? `Exception of type '${m.cls.name}' was thrown.`;
            return 0;
          }));
        } else {
          if (!target) this.err(bc, "CS0103", `${Q(m.cls.name)} não tem classe base para chamar base(...)`);
          const visible = target.ctors.filter(c => this.canAccess(c.access, target, sc, null));
          if (target.ctors.length && !visible.length) this.err(bc, "CS0122", `${Q(target.name + "." + target.name + "(" + target.ctors[0].params.map(p => typeName(p.type)).join(", ") + ")")} é inacessível devido ao seu nível de proteção`);
          const call = this.resolveCall(visible, bc.args, sc, bc, target.name);
          const self = this;
          if (bc.which === "this") m.fieldInit = false;
          parts.push(this.mkG(function* (fr) {
            const vals = yield* self.evalArgs(call, fr);
            yield* self.runCtor(call.m, fr.self, vals, bc.which === "base");
            return 0;
          }));
        }
      } else if (m.cls.base) {
        const ctor = m.cls.base.ctors.find(c => c.params.every(p => p.def)) || (m.cls.base.ctors.length ? null : { implicit: true });
        if (ctor && !ctor.implicit && !this.canAccess(ctor.access, m.cls.base, sc, null)) this.err(m.decl, "CS0122", `${Q(m.cls.base.name + "." + m.cls.base.name + "()")} é inacessível devido ao seu nível de proteção`);
        if (!ctor) this.err(m.decl, "CS7036", `Não foi fornecido nenhum argumento que corresponde ao parâmetro formal obrigatório do construtor de ${Q(m.cls.base.name)}: chame base(...)`);
      }
    }
    let body;
    if (!m.decl.body) body = { s: () => 0 };
    else if (m.decl.body.k === "ExprBody") {
      const e = this.compileExpr(m.decl.body.e, sc, m.ret);
      body = !m.isCtor && m.ret !== "void" ? this.mkReturn(this.coerce(e, m.ret, m.decl.body.e)) : this.mkExprStmt(e, m.decl.body.e);
    } else {
      body = this.compileBlock(m.decl.body, sc);
      if (!m.isCtor && m.ret !== "void" && this.canComplete(m.decl.body)) {
        this.err(m.decl, "CS0161", `${Q((m.cls ? m.cls.name + "." : "") + m.name + "(" + m.params.map(p => typeName(p.type)).join(", ") + ")")}: nem todos os caminhos de código retornam um valor`);
      }
    }
    if (parts.length) body = this.seq([...parts, body]);
    m.code = { body, nSlots: () => fn.nSlots };
    this.file = prevFile;
    this.curCtorCls = prevCtor;
  }

  seq(list) {
    if (list.every(x => x.s)) return { s: fr => { for (const x of list) { const r = x.s(fr); if (r) return r; } return 0; } };
    return this.mkG(function* (fr) { for (const x of list) { const r = x.s ? x.s(fr) : yield* x.g(fr); if (r) return r; } return 0; });
  }

  // ---------------------------------------------------------------- execução de métodos
  *invoke(m, self, args, closure) {
    const rt = this.rt;
    if (!m.code) {
      if (m.implicit) return undefined;
      this.compileMethodBody(m);
    }
    if (++rt.depth > rt.maxDepth) { rt.depth = 0; throw new CsException("StackOverflowException", "Stack overflow.", { fatal: true }); }
    const fr = { v: new Array(m.code.nSlots()), p: closure || null, self, ret: undefined };
    for (let i = 0; i < args.length; i++) fr.v[i] = args[i];
    const savedLine = rt.line, savedFile = rt.file;
    let r;
    try {
      const body = m.code.body;
      r = body.s ? body.s(fr) : yield* body.g(fr);
    } catch (e) {
      if (e instanceof CsException && !e.line) { e.line = rt.line; e.file = rt.file; }
      throw e;
    } finally { rt.depth--; }
    rt.line = savedLine; rt.file = savedFile;
    return r === RET ? fr.ret : undefined;
  }

  invokeSync(m, self, args) { // para métodos chamados por código síncrono (ToString em formatação)
    const it = this.invoke(m, self, args);
    const r = it.next();
    if (!r.done) this.unsupported(null, "Console.ReadLine dentro de ToString()");
    return r.value;
  }

  *newObject(cls, ctor, args) {
    const obj = new CsObject(cls);
    this.initFieldDefaults(obj, cls);
    yield* this.runCtor(ctor, obj, args, false);
    return obj;
  }

  initFieldDefaults(obj, cls) {
    for (let c = cls; c; c = c.base) {
      for (const f of c.fields.values()) if (!f.isStatic) obj.f[f.name] = this.defaultValue(f.type);
      for (const p of c.props.values()) if (!p.isStatic && p.auto) obj.f[p.name] = this.defaultValue(p.type);
    }
  }

  *runFieldInits(cls, obj) {
    const fr = { v: [], p: null, self: obj };
    for (const item of cls.fieldOrder) {
      const m = item.field ? cls.fields.get(item.field) : cls.props.get(item.prop);
      if (m.isStatic || !m.initC) continue;
      const v = m.initC.s ? m.initC.s(fr) : yield* m.initC.g(fr);
      obj.f[m.name] = v;
    }
  }

  *runCtor(ctor, obj, args, isBaseCall) {
    const cls = ctor.cls;
    // ordem do C#: inicializadores de campo da classe, depois construtor da base, depois corpo
    if (!ctor.decl?.baseCall || ctor.decl.baseCall.which !== "this") yield* this.runFieldInits(cls, obj);
    if (ctor.implicit || (!ctor.decl?.baseCall && cls.base)) {
      if (cls.base) {
        const bctor = cls.base.ctors.find(c => c.params.every(p => p.def)) || cls.base.ctors[0];
        if (bctor) yield* this.runCtor(bctor, obj, bctor.params.map(p => p.defC ? (p.defC.s ? p.defC.s({ v: [] }) : undefined) : undefined), true);
      } else if (cls.baseName && obj.f.Message === undefined) obj.f.Message = `Exception of type '${cls.name}' was thrown.`;
      if (ctor.implicit) return;
    }
    yield* this.invoke(ctor, obj, args);
  }

  // inicializa os campos static de uma classe na primeira vez que alguém usa a classe
  // (A.X = B.Y funciona mesmo com B declarada depois de A)
  ensureStatics(cls) {
    // 1 = inicializando (ciclo: usa os valores padrão), 2 = pronta, 3 = falhou
    if (cls.staticState === 3) throw cls.staticError; // classe cuja inicialização falhou fica inutilizável, como no .NET
    if (cls.staticState) return;
    cls.staticState = 1;
    let r;
    try {
      r = this.initStatics(cls).next();
    } catch (e) {
      if (!(e instanceof CsException) && !(e instanceof CsObject)) throw e;
      if (e.fatal) throw e; // estouro de pilha continua fatal (não vira TypeInitializationException capturável)
      cls.staticState = 3;
      // guarda a causa: e.InnerException e a mensagem de erro mostram o que falhou de verdade
      const cause = e instanceof CsException ? e : this.toThrowable(e);
      cls.staticError = new CsException("TypeInitializationException", `The type initializer for '${cls.name}' threw an exception.`, { inner: cause, line: cause.line, file: cause.file });
      throw cls.staticError;
    }
    if (!r.done) throw new UnsupportedError(cls.file, this.rt.line, 1, "Console.ReadLine em inicializador static");
    cls.staticState = 2;
  }

  *initStatics(cls) {
    const fr = { v: [], p: null, self: null };
    for (const f of cls.fields.values()) if (f.isStatic) cls.statics[f.name] = f.isConst ? f.constVal : this.defaultValue(f.type);
    for (const p of cls.props.values()) if (p.isStatic && p.auto) cls.statics[p.name] = this.defaultValue(p.type);
    for (const item of cls.fieldOrder) {
      const m = item.field ? cls.fields.get(item.field) : cls.props.get(item.prop);
      if (!m.isStatic || m.isConst || !m.initC) continue;
      this.rt.line = m.decl.line; this.rt.file = cls.file;
      cls.statics[m.name] = m.initC.s ? m.initC.s(fr) : yield* m.initC.g(fr);
    }
    if (cls.staticCtor) yield* this.invoke(cls.staticCtor, null, []);
  }

  defaultValue(t) {
    if (typeof t === "string") {
      if (INT_TYPES.has(t) || FLOAT_TYPES.has(t)) return 0;
      if (t === "bool") return false;
      if (t === "char") return ZERO_CHAR;
      if (t === "DateTime") { const d = new Date(2000, 0, 1); d.setFullYear(1, 0, 1); return new CsDateTime(d); } // ano 1 (new Date(1, ...) daria 1901)
      if (t === "TimeSpan") return new CsTimeSpan(0);
      return null;
    }
    if (t && t.en) return enumValue(t.en, 0);
    if (t && t.cls && t.cls.kind === "struct") { const o = new CsObject(t.cls); this.initFieldDefaults(o, t.cls); return o; }
    if (t && t.gen === "KeyValuePair") return new CsKeyValue(this.defaultValue(t.args[0]), this.defaultValue(t.args[1]), t.args[0], t.args[1]);
    if (t && t.tuple) return new CsTuple(t.tuple.map(x => this.defaultValue(x)), t.tuple.map(x => isValueType(x)), t.tuple);
    return null;
  }

  // ---------------------------------------------------------------- tipos
  resolveType(node, sc, allowVar = false) {
    if (!node) return "void";
    if (node.k === "TupleType") {
      const t = { tuple: node.elems.map(x => this.resolveType(x, sc)), names: node.names };
      return node.nullable ? { nullable: t } : t;
    }
    if (node.name === "[]") {
      const el = this.resolveType(node.elem, sc);
      return { arr: el, dims: node.dims || 1 };
    }
    let t;
    const name = node.name;
    if (name === "var") {
      if (!allowVar) this.err(node, "CS0825", "A palavra-chave contextual \"var\" só pode aparecer dentro de uma declaração de variável local");
      return null;
    }
    if (name === "dynamic") return "dynamic";
    if (PRIMS.has(name)) t = name;
    else if (ALIASES[name]) t = ALIASES[name];
    else if (this.classes.has(name)) t = { cls: this.classes.get(name) };
    else if (this.enums.has(name)) t = { en: this.enums.get(name) };
    else if (this.delegates.has(name)) t = this.delegateType(this.delegates.get(name), node);
    else if (sc && this.isTypeParam(name, sc)) t = { typeParam: name };
    else if (GENERIC_BUILTINS.has(name)) {
      const args = node.args.map(a => this.resolveType(a, sc));
      const need = { Dictionary: 2, KeyValuePair: 2, SortedDictionary: 2, SortedList: 2, IDictionary: 2, IGrouping: 2 }[name] || 1;
      if (args.length !== need) this.err(node, "CS0305", `O uso do tipo genérico ${Q(name + "<" + "T".repeat(need).split("").join(", ") + ">")} requer ${need} argumento${need > 1 ? "s" : ""} de tipo`);
      if (name === "Nullable") return { nullable: args[0] };
      if (name === "IGrouping") return { gen: "IGrouping", args: [args[1], args[0]] };
      if (name === "SortedDictionary" || name === "SortedList") return { gen: "Dictionary", args, sorted: true };
      if (name === "SortedSet") return { gen: "HashSet", args, sorted: true };
      if (name === "IDictionary") return { gen: "Dictionary", args, iface: name };
      if (name === "ISet") return { gen: "HashSet", args, iface: name };
      t = { gen: name, args };
    }
    else if (["Func", "Action", "Predicate", "Comparison"].includes(name)) {
      const args = node.args.map(a => this.resolveType(a, sc));
      if (name === "Func") t = { fn: true, params: args.slice(0, -1), ret: args[args.length - 1] || "dynamic" };
      else if (name === "Action") t = { fn: true, params: args, ret: "void" };
      else if (name === "Predicate") t = { fn: true, params: args, ret: "bool" };
      else t = { fn: true, params: [args[0], args[0]], ret: "int" };
    }
    else if (SIMPLE_BUILTINS.has(name)) t = name;
    else if (KNOWN_UNSUPPORTED_TYPES.has(name)) this.unsupported(node, `o tipo ${name}`);
    else {
      const all = [...this.classes.keys(), ...this.enums.keys(), ...PRIMS, ...Object.keys(ALIASES), ...GENERIC_BUILTINS, ...SIMPLE_BUILTINS];
      const s = suggest(name, all);
      this.err(node, "CS0246", `O nome do tipo ou do namespace ${Q(name)} não pode ser encontrado (está faltando uma diretiva using ou uma referência de assembly?)${s ? `. Você quis dizer ${Q(s)}?` : ""}`);
    }
    if (node.nullable && t && isValueType(t)) return { nullable: t };
    return t;
  }

  isTypeParam(name, sc) {
    if (this.methodTypeParams && this.methodTypeParams.includes(name)) return true;
    const cls = sc.fn.cls;
    if (cls && (cls.typeParams || []).includes(name)) return true;
    for (let f = sc.fn; f; f = f.parent) {
      const d = f.method && f.method.decl;
      if (d && d.typeParams && d.typeParams.includes(name)) return true;
    }
    return /^T[A-Z]?\w*$/.test(name) && name.length <= 8 && !!cls?.typeParams?.length;
  }

  // ---------------------------------------------------------------- helpers de geração
  mkG(g) { return { g }; }
  mkS(s) { return { s, g: function* (fr) { return s(fr); } }; }
  E(t, s, g, extra) { // expressão compilada
    const c = { t, ...extra };
    if (s) { c.s = s; c.g = g || function* (fr) { return s(fr); }; }
    else c.g = g;
    return c;
  }

  mkReturn(c) {
    if (c.s) { const s = c.s; return { s: fr => { fr.ret = s(fr); return RET; } }; }
    const g = c.g;
    return this.mkG(function* (fr) { fr.ret = yield* g(fr); return RET; });
  }
  mkExprStmt(c) {
    if (c.s) { const s = c.s; return { s: fr => { s(fr); return 0; } }; }
    const g = c.g;
    return this.mkG(function* (fr) { yield* g(fr); return 0; });
  }

  // aplica conversão implícita, ou dá o erro do compilador
  coerce(c, to, node) {
    if (to === "dynamic") {
      // tupla vira cópia ao ir para dynamic: mudar a original depois não muda o valor guardado
      const ft = c.t && c.t.nullable ? c.t.nullable : c.t;
      return ft && ft.tuple && !c.fresh ? this.copyStruct(c) : c;
    }
    if (!to) return c;
    const from = c.t;
    if (from === "void") this.err(node, "CS0029", `Não é possível converter implicitamente tipo "void" em ${tq(to)} (o método não devolve valor)`);
    if (c.lambda && to.fn) return c;
    if (c.group && c.group.length > 1 && to && to.fn && to.params) {
      // grupo de métodos sobrecarregados: escolhe a versão que combina com o delegate (Func<int,int> -> F(int))
      const m = c.group.find(x => x.params.length === to.params.length && x.params.every((p, i) => sameType(p.type, to.params[i])));
      if (m) {
        const self = this;
        const bind = o => self.makeDelegate(m, m.isStatic ? null : o);
        if (c.recvS) { const rs = c.recvS; return this.E(to, fr => bind(rs(fr))); }
        if (c.recvG) { const rg = c.recvG; return this.E(to, null, function* (fr) { return bind(yield* rg(fr)); }); }
        return this.E(to, fr => bind(fr.self));
      }
    }
    if (!canImplicit(from, to, c.cv)) {
      if (from === "null") this.err(node, "CS0037", `Não é possível converter null em ${tq(to)} porque ele é um tipo de valor não anulável`);
      if (c.methodGroup) this.err(node, "CS0428", `Não é possível converter o grupo de métodos ${Q(c.methodGroup)} no tipo não delegado ${tq(to)}. Você pretendia invocar o método? (faltou o "()")`);
      if (canExplicit(from, to)) {
        this.err(node, "CS0266", `Não é possível converter implicitamente tipo ${tq(from)} em ${tq(to)}. Existe uma conversão explícita (há uma conversão ausente?)`);
      }
      let hint = "";
      if (from === "string" && isNumeric(to)) hint = `. Para transformar texto em número use ${typeName(to)}.Parse(...)`;
      if (isNumLike(from) && to === "string") hint = ". Para transformar em texto use .ToString()";
      if (from === "string" && to === "char") hint = ". Use aspas simples para um caractere: 'a'";
      if (from === "char" && to === "string") hint = ". Use aspas duplas para texto, ou .ToString()";
      this.err(node, "CS0029", `Não é possível converter implicitamente tipo ${tq(from)} em ${tq(to)}${hint}`);
    }
    if (to && to.cls && to.cls.kind === "struct" && !c.fresh) return this.copyStruct(this.convert(c, from, to));
    // tupla também é valor: var q = p; q.Item1 = 9; não muda p
    const toT = to && to.nullable ? to.nullable : to;
    if (((toT && toT.tuple) || (isDyn(to) && from && from.tuple)) && !c.fresh) return this.copyStruct(this.convert(c, from, to));
    // struct guardada em object: o object fica com uma cópia (mudar a original não muda a guardada)
    if (isDyn(to) && from && from.cls && from.cls.kind === "struct" && !c.fresh) return this.copyStruct({ ...c, t: to });
    return this.convert(c, from, to);
  }

  // structs são copiadas ao serem atribuídas ou passadas (tipo de valor)
  copyStruct(c) {
    // cópia profunda só dos campos que também são struct; objetos de classe continuam compartilhados
    const clone = v => {
      if (v instanceof CsTuple) return copyVal(v);
      if (!(v instanceof CsObject)) return v;
      const o = new CsObject(v.cls);
      for (const [k, x] of Object.entries(v.f)) o.f[k] = (x instanceof CsObject && x.cls.kind === "struct") || x instanceof CsTuple ? clone(x) : x;
      return o;
    };
    const s = c.s, g = c.g;
    return this.E(c.t, s ? fr => clone(s(fr)) : null, s ? null : function* (fr) { return clone(yield* g(fr)); });
  }

  // gera a conversão de representação em tempo de execução (char <-> número, float, enum...)
  convFn(from, to, explicit = false) {
    if (!to || sameType(from, to) || to === "dynamic" || to === "object") {
      if ((to === "object" || to === "dynamic") && from === "float") return null;
      return null;
    }
    if (to.nullable && from && from.nullable) {
      // int? -> long?: null continua null, o resto converte normalmente
      const inner = this.convFn(from.nullable, to.nullable, explicit);
      return inner ? v => (v === null || v === undefined ? null : inner(v)) : null;
    }
    if (to.nullable) return this.convFn(from, to.nullable, explicit);
    if (from && from.nullable) {
      const inner = this.convFn(from.nullable, to, explicit);
      return v => { if (v === null) throw exc("InvalidOperationException", "Nullable object must have a value."); return inner ? inner(v) : v; };
    }
    if (isDyn(from)) return v => this.dynConv(v, to, explicit);
    if (from && to && from.tuple && to.tuple) {
      // (char, int) -> (int, int): converte cada elemento
      const fs = from.tuple.map((x, i) => this.convFn(x, to.tuple[i], explicit));
      // mesmo sem conversão de valores, a tupla nova leva os tipos do destino (formato e cópia de struct)
      if (fs.every(f => !f) && from.tuple.every((x, i) => sameType(x, to.tuple[i]))) return null;
      const vt = to.tuple.map(x => isValueType(x));
      // struct que vira object/dynamic ganha uma caixa nova (cópia), que depois continua a mesma
      const box = from.tuple.map((x, i) => isValueType(x) && !vt[i]);
      return v => (v === null || v === undefined ? v : new CsTuple(v.items.map((x, i) => { const y = fs[i] ? fs[i](x) : x; return box[i] && y === x ? copyVal(y) : y; }), vt, to.tuple));
    }
    if (to === "char" && isNumLike(from) && from !== "char") return v => String.fromCharCode(Math.trunc(v) & 0xFFFF);
    if (from === "char" && isNumLike(to) && to !== "char") return v => (typeof v === "string" ? v.charCodeAt(0) : v);
    if (isIntegral(to) && from === "decimal") {
      // (int)0.9999999999999999999999999999m é 0: trunca a mantissa exata; fora do intervalo o .NET dá OverflowException
      const R = { sbyte: [-128, 127, "a signed byte"], byte: [0, 255, "an unsigned byte"], short: [-32768, 32767, "an Int16"], ushort: [0, 65535, "a UInt16"], int: [-2147483648, 2147483647, "an Int32"], uint: [0, 4294967295, "a UInt32"], long: [-(2 ** 63), 2 ** 63 - 1, "an Int64"], ulong: [0, 2 ** 64 - 1, "a UInt64"] }[to];
      return v => {
        const r = +decRound(v, 0, 2);
        if (R && (r < R[0] || r > R[1])) throw exc("OverflowException", `Value was either too large or too small for ${R[2]}.`);
        return r === 0 ? 0 : r;
      };
    }
    if (isIntegral(to) && (from === "double" || from === "float" || from === "decimal")) {
      return v => {
        v = +v;
        if (!Number.isFinite(v)) { if (to === "decimal") throw exc("OverflowException", "Value was either too large or too small for a Decimal."); return to === "int" ? -2147483648 : 0; }
        return wrap(Math.trunc(v), to);
      };
    }
    // double/float -> decimal: o .NET guarda 15 (double) ou 7 (float) dígitos significativos; NaN/infinito estouram
    if (to === "decimal" && (from === "double" || from === "float")) {
      const digits = from === "float" ? 7 : 15;
      return v => {
        if (!Number.isFinite(v) || Math.abs(v) > 7.922816251426434e28) throw exc("OverflowException", "Value was either too large or too small for a Decimal.");
        const r = decFromString(plainNumber(Number(v.toPrecision(digits))));
        return +r === 0 ? 0 : r; // (decimal)1e-30 é 0
      };
    }
    if (INT_TYPES.has(to) && INT_TYPES.has(from) && explicit) return v => wrap(v, to);
    if (to === "float" && from !== "float") return v => Math.fround(v);
    if (from === "decimal" && to === "double") return v => +v; // (double)1.50m é 1.5
    if (to.en && isNumLike(from)) return v => enumValue(to.en, from === "char" ? v.charCodeAt(0) : +v); // +v tira a escala do decimal
    if (from && from.en && isNumLike(to)) return to === "char" ? v => String.fromCharCode(v.value) : v => v.value;
    if (from && from.en && to.en) return v => enumValue(to.en, v.value);
    return null;
  }

  dynConv(v, to, explicit) {
    if (v === null || v === undefined) {
      if (isValueType(to) && !to.nullable) throw nullRef();
      return null;
    }
    if (to.nullable) to = to.nullable;
    if (typeof to === "string") {
      if (isNumLike(to)) {
        if (to === "char") { if (typeof v === "number") return String.fromCharCode(v); if (typeof v === "string" && v.length === 1) return v; }
        else {
          if (typeof v === "string" && v.length === 1 && explicit !== "unbox") return v.charCodeAt(0);
          if (v instanceof CsEnumVal) return v.value;
          if (v instanceof CsDecimal) { if (to === "decimal") return v; v = v.v; }
          if (typeof v === "number") return INT_TYPES.has(to) ? wrap(Math.trunc(v), to) : to === "float" ? Math.fround(v) : v;
        }
        throw exc("InvalidCastException", `Unable to cast object of type '${this.runtimeTypeName(v)}' to type '${dotnetTypeName(to)}'.`);
      }
      if (to === "string" && typeof v !== "string") throw exc("InvalidCastException", `Unable to cast object of type '${this.runtimeTypeName(v)}' to type 'System.String'.`);
      if (to === "bool" && typeof v !== "boolean") throw exc("InvalidCastException", `Unable to cast object of type '${this.runtimeTypeName(v)}' to type 'System.Boolean'.`);
      if (to === "Type" && !(v instanceof CsType)) throw exc("InvalidCastException", `Unable to cast object of type '${this.runtimeTypeName(v)}' to type 'System.Type'.`);
      return v;
    }
    if (to.en) return v instanceof CsEnumVal ? v : enumValue(to.en, v);
    if (to.cls && v instanceof CsObject) {
      for (let c = v.cls; c; c = c.base) if (c === to.cls || (c.ifaceNames || []).includes(to.cls.name)) return v;
      throw exc("InvalidCastException", `Unable to cast object of type '${userTypeFullName(v.cls)}' to type '${userTypeFullName(to.cls)}'.`);
    }
    return v;
  }

  convert(c, from, to, explicit = false) {
    const f = this.convFn(from, to, explicit);
    if (!f) return to && !isDyn(to) && !c.lambda && !c.methodGroup ? { ...c, t: to } : c;
    let cv = c.cv;
    if (cv !== undefined) { try { cv = f(cv); } catch { cv = undefined; } }
    const s = c.s, g = c.g;
    return this.E(to, s ? fr => f(s(fr)) : null, s ? null : function* (fr) { return f(yield* g(fr)); }, { cv });
  }

  runtimeTypeName(v) {
    if (v === null || v === undefined) return "null";
    if (typeof v === "string") return v.length === 1 ? "System.Char" : "System.String";
    if (v instanceof CsDecimal) return "System.Decimal";
    if (typeof v === "number") return Number.isInteger(v) ? "System.Int32" : "System.Double";
    if (typeof v === "boolean") return "System.Boolean";
    if (v instanceof CsObject) return userTypeFullName(v.cls);
    if (v instanceof CsList) return dotnetTypeName({ gen: "List", args: [v.elemType] });
    if (v instanceof CsArray) return dotnetTypeName({ arr: v.elemType, dims: v.dims.length });
    return "System.Object";
  }

  // ================================================================ texto de valores
  // ToString() de qualquer valor, como o .NET faria (síncrono)
  str(v, t) {
    if (v === null || v === undefined) return "";
    switch (typeof v) {
      case "string": return v;
      case "boolean": return v ? "True" : "False";
      case "number": return formatNumber(v, typeof t === "string" ? t : (t && t.nullable) || "double");
      default: break;
    }
    if (v instanceof CsDecimal) return formatNumber(v, "decimal");
    if (v instanceof CsTuple) {
      const tt = t && t.nullable ? t.nullable : t;
      return "(" + v.items.map((x, i) => this.str(x, tt && tt.tuple ? tt.tuple[i] : v.ts ? v.ts[i] : undefined)).join(", ") + ")";
    }
    if (v instanceof CsObject) {
      const m = this.findToString(v.cls);
      if (m) return this.str(this.invokeSync(m, v, []), "string");
      if (v.cls.isRecord) return this.recordString(v);
      if (v.cls.baseName && v.f.Message !== undefined) return `${userTypeFullName(v.cls)}: ${v.f.Message}`;
      return userTypeFullName(v.cls);
    }
    if (v instanceof CsEnumVal) return v.name;
    if (v instanceof CsStringBuilder) return v.s;
    if (v instanceof CsType) return v.full;
    if (v instanceof CsKeyValue) return `[${this.str(v.Key, v.kt)}, ${this.str(v.Value, v.vt)}]`;
    if (v instanceof CsDateTime) return formatDate(v.d, "G");
    if (v instanceof CsTimeSpan) return formatTimeSpan(v.ms);
    if (v instanceof CsException) return `System.${v.csType}: ${v.message}`;
    if (v instanceof CsList) return dotnetTypeName({ gen: "List", args: [v.elemType] });
    if (v instanceof CsArray) return dotnetTypeName({ arr: v.elemType, dims: v.dims.length });
    if (v instanceof CsDict) return dotnetTypeName({ gen: "Dictionary", args: [v.keyType, v.valType] });
    if (v instanceof CsSet) return dotnetTypeName({ gen: "HashSet", args: [v.elemType] });
    if (v instanceof CsQueue) return dotnetTypeName({ gen: "Queue", args: [v.elemType] });
    if (v instanceof CsStack) return dotnetTypeName({ gen: "Stack", args: [v.elemType] });
    if (v instanceof CsSeq) return "System.Linq.Enumerable+Iterator`1[" + dotnetTypeName(v.elemType) + "]";
    if (v instanceof CsRandom) return "System.Random";
    if (v instanceof CsFunc) return "System.Func`1[System.Object]";
    if (v && v.keyChar !== undefined) return "System.ConsoleKeyInfo";
    return String(v);
  }

  recordString(v) {
    const parts = [];
    for (const item of v.cls.fieldOrder) {
      const name = item.prop || item.field;
      const p = v.cls.props.get(name);
      if (p && !p.isStatic) parts.push(`${name} = ${this.str(v.f[name], p.type)}`);
    }
    return `${v.cls.name} { ${parts.join(", ")} }`;
  }

  findToString(cls) {
    for (let c = cls; c; c = c.base) {
      const m = (c.methods.get("ToString") || []).find(x => !x.params.length && !x.isStatic);
      if (m) return m;
    }
    return null;
  }

  // versão geradora (permite ToString do aluno que chame métodos que leem do teclado... raro)
  *strG(v, t) {
    if (v instanceof CsObject) {
      const m = this.findToString(v.cls);
      if (m) return this.str(yield* this.invoke(m, v, []), "string");
    }
    return this.str(v, t);
  }

  fmt(v, t, spec, align) {
    let s = null;
    if (spec) {
      if (v instanceof CsEnumVal) s = /^[dD]$/.test(spec) ? String(v.value) : v.name;
      else if (v instanceof CsTimeSpan) s = formatTimeSpan(v.ms);
      else s = formatWithSpec(v, typeof t === "string" ? t : (t && t.nullable) || (Number.isInteger(v) ? "int" : "double"), spec);
    }
    if (s === null) s = this.str(v, t);
    if (align) s = align > 0 ? s.padStart(align) : s.padEnd(-align);
    return s;
  }

  // ================================================================ comandos
  compileBlock(block, sc) {
    const inner = new Scope(sc);
    return this.compileStmtList(block.body, inner, block);
  }

  compileStmtList(stmts, sc, node, nested = false) {
    // funções locais podem ser chamadas antes de declaradas: registra primeiro
    const localFns = [];
    for (const st of nested ? [] : stmts) {
      if (st.k === "LocalFunc") {
        const m = st.method;
        if (sc.conflict(m.name)) this.err(m, "CS0128", `Uma variável local ou função chamada ${Q(m.name)} já está definida neste escopo`);
        const info = this.declareLocalFunc(m, sc);
        sc.funcs.set(m.name, info);
        localFns.push(info);
      }
    }
    const compiled = [];
    for (let i = 0; i < stmts.length; i++) {
      const st = stmts[i];
      if (st.k === "LocalFunc") continue;
      if (st.k === "UsingDecl") {
        // using var x = ...; vale até o fim do bloco: o resto do bloco roda "dentro" do using, no mesmo escopo
        const rest = stmts.slice(i + 1).filter(x => x.k !== "LocalFunc");
        compiled.push(this.compileUsing(st, sc, () => {
          const parts = [];
          for (let k = 0; k < rest.length; k++) {
            if (rest[k].k === "UsingDecl") { parts.push(this.compileStmtList(rest.slice(k), sc, node, true)); break; }
            parts.push(this.compileStmt(rest[k], sc));
          }
          return parts.length === 0 ? { s: () => 0 } : parts.length === 1 ? parts[0] : this.seq(parts);
        }));
        break;
      }
      compiled.push(this.compileStmt(st, sc));
    }
    // corpos depois dos comandos: assim enxergam as variáveis do bloco (int x = 3; int F() => x;)
    for (const lf of localFns) this.compileLocalFunc(lf, sc);
    // cria os "closures" das funções locais na entrada do bloco
    if (localFns.length) {
      compiled.unshift({ s: fr => { for (const lf of localFns) fr.v[lf.slot] = { closure: fr }; return 0; } });
    }
    if (compiled.length === 0) return { s: () => 0 };
    if (compiled.length === 1) return compiled[0];
    return this.seq(compiled);
  }

  declareLocalFunc(m, sc) {
    const slot = sc.fn.alloc();
    this.methodTypeParams = m.typeParams || null;
    const params = m.params.map(p => ({ name: p.name, type: this.resolveType(p.type, sc), def: p.def, mod: p.mod, decl: p }));
    const ret = this.resolveType(m.ret, sc);
    this.methodTypeParams = null;
    return { slot, name: m.name, params, ret, decl: m, isStatic: true, local: true, key: m.name, scope: sc };
  }

  compileLocalFunc(info, sc) {
    const m = info.decl;
    const fn = new FnCtx(sc.fn, { cls: sc.fn.cls, isStatic: sc.fn.isStatic, ret: info.ret, method: info });
    const inner = new Scope(sc, fn);
    for (const p of info.params) {
      inner.vars.set(p.name, { slot: fn.alloc(), type: p.type, assigned: p.mod !== "out", isRef: p.mod === "ref" || p.mod === "out" });
      if (p.def) p.defC = this.coerce(this.compileExpr(p.def, inner, p.type), p.type, p.def);
    }
    let body;
    if (m.body.k === "ExprBody") {
      const e = this.compileExpr(m.body.e, inner, info.ret);
      body = info.ret !== "void" ? this.mkReturn(this.coerce(e, info.ret, m.body.e)) : this.mkExprStmt(e);
    } else {
      body = this.compileBlock(m.body, inner);
      if (info.ret !== "void" && this.canComplete(m.body)) this.err(m, "CS0161", `${Q(m.name + "(" + info.params.map(p => typeName(p.type)).join(", ") + ")")}: nem todos os caminhos de código retornam um valor`);
    }
    info.code = { body, nSlots: () => fn.nSlots };
  }

  stmtWrap(node, c) {
    // guarda a linha atual (para as mensagens de exceção) e conta passos
    const rt = this.rt, line = node.line, file = this.file;
    if (c.s) {
      const s = c.s;
      return { s: fr => { rt.line = line; rt.file = file; return s(fr); } };
    }
    const g = c.g;
    return this.mkG(function* (fr) { rt.line = line; rt.file = file; return yield* g(fr); });
  }

  compileStmt(st, sc) {
    const c = this.compileStmtInner(st, sc);
    if (["Block", "Empty", "If", "While", "For", "Foreach", "DoWhile", "Try", "Switch", "Lock"].includes(st.k)) return c;
    return this.stmtWrap(st, c);
  }

  compileStmtInner(st, sc) {
    switch (st.k) {
      case "Block": {
        if (!st.unchecked) return this.compileBlock(st, sc);
        this.inUnchecked = (this.inUnchecked || 0) + 1;
        try { return this.compileBlock(st, sc); } finally { this.inUnchecked--; }
      }
      case "Empty": return { s: () => 0 };
      case "Var": return this.compileVarDecl(st, sc);
      case "Expr": {
        const c = this.compileExpr(st.e, sc, null, true);
        return this.mkExprStmt(c);
      }
      case "If": {
        const cond = this.compileCond(st.cond, sc);
        const then = this.compileStmt(st.then, new Scope(sc));
        const els = st.els ? this.compileStmt(st.els, new Scope(sc)) : null;
        const rt = this.rt, line = st.line, file = this.file;
        if (cond.s && then.s && (!els || els.s)) {
          const c = cond.s, t = then.s, e = els && els.s;
          return { s: fr => { rt.line = line; rt.file = file; return c(fr) ? t(fr) : e ? e(fr) : 0; } };
        }
        return this.mkG(function* (fr) {
          rt.line = line; rt.file = file;
          const v = cond.s ? cond.s(fr) : yield* cond.g(fr);
          if (v) return then.s ? then.s(fr) : yield* then.g(fr);
          if (els) return els.s ? els.s(fr) : yield* els.g(fr);
          return 0;
        });
      }
      case "While": {
        const cond = this.compileCond(st.cond, sc);
        const body = this.loopBody(st.body, sc);
        return this.mkLoop(st, null, cond, [], body, false);
      }
      case "DoWhile": {
        const body = this.loopBody(st.body, sc);
        const cond = this.compileCond(st.cond, sc);
        return this.mkLoop(st, null, cond, [], body, true);
      }
      case "For": {
        const inner = new Scope(sc);
        const init = st.init.map(s => this.compileStmt(s, inner));
        const cond = st.cond ? this.compileCond(st.cond, inner) : null;
        const iter = st.iter.map(e => this.compileExpr(e, inner, null, true));
        const body = this.loopBody(st.body, inner);
        return this.mkLoop(st, init.length ? this.seq(init) : null, cond, iter, body, false);
      }
      case "Foreach": return this.compileForeach(st, sc);
      case "Break": case "Continue": {
        if (!this.inLoop(st, sc, st.k === "Break")) this.err(st, "CS0139", `Não há nenhum loop delimitador do qual interromper ou continuar`);
        const code = st.k === "Break" ? BRK : CNT;
        return { s: () => code };
      }
      case "Return": return this.compileReturn(st, sc);
      case "Throw": return this.compileThrow(st, sc);
      case "Try": return this.compileTry(st, sc);
      case "Switch": return this.compileSwitch(st, sc);
      case "Using": return this.compileUsing(st, sc);
      case "Lock": { // um programa só, sem tarefas paralelas: é o bloco em si
        const c = this.compileExpr(st.e, sc);
        if (isValueType(c.t)) this.err(st.e, "CS0185", `${tq(c.t)} não é um tipo de referência conforme exigido pela instrução lock`);
        return this.compileStmt(st.body, new Scope(sc));
      }
      case "UsingDecl": this.unsupported(st, "using var dentro de um case do switch");
      case "Deconstruct": return this.compileDeconstruct(st, sc);
      case "LocalFunc": return { s: () => 0 };
      default: this.unsupported(st, `o comando ${st.k}`);
    }
  }

  loopBody(body, sc) {
    // com lambda no corpo, as variáveis declaradas dentro dele são novas a cada volta
    // ({ int j = i; fs.Add(() => j); } lembra 0, 1, 2): o corpo roda num frame próprio por iteração
    if (containsLambda(body)) {
      const pf = sc.fn;
      const iterFn = new FnCtx(pf, { cls: pf.cls, isStatic: pf.isStatic, ret: pf.ret, method: pf.method, isLambda: pf.isLambda });
      iterFn.topLevel = pf.topLevel;
      if (pf.isLambda) iterFn.lambdaRets = pf.lambdaRets;
      iterFn.loopDepth = 1; iterFn.switchDepth = 0;
      const b = this.compileStmt(body, new Scope(new Scope(sc, iterFn)));
      return this.perIterationBody(b, iterFn, false);
    }
    sc.fn.loopDepth = (sc.fn.loopDepth || 0) + 1;
    const saved = sc.fn.switchDepth; sc.fn.switchDepth = 0;
    try { return this.compileStmt(body, new Scope(sc)); }
    finally { sc.fn.loopDepth--; sc.fn.switchDepth = saved; }
  }

  inLoop(st, sc) { return (sc.fn.loopDepth || 0) > 0 || (sc.fn.switchDepth || 0) > 0 && st.k === "Break"; }

  compileCond(e, sc) {
    const c = this.compileExpr(e, sc, "bool");
    if (c.t !== "bool" && !isDyn(c.t) && !(c.t && c.t.nullable === "bool")) {
      if (e.k === "Assign" && e.op === "=") this.err(e, "CS0029", `Não é possível converter implicitamente tipo ${tq(c.t)} em "bool". Para comparar use == (dois sinais de igual)`);
      this.err(e, "CS0029", `Não é possível converter implicitamente tipo ${tq(c.t)} em "bool"`);
    }
    return c;
  }

  mkLoop(st, init, cond, iter, body, isDo) {
    const rt = this.rt, line = st.line, file = this.file;
    const allSync = (!init || init.s) && (!cond || cond.s) && iter.every(i => i.s) && body.s;
    if (allSync) {
      const ini = init && init.s, cd = cond && cond.s, it = iter.map(i => i.s), b = body.s;
      const nIt = it.length;
      return {
        s: fr => {
          rt.line = line; rt.file = file;
          if (ini) ini(fr);
          let first = isDo;
          for (;;) {
            if (!first && cd && !cd(fr)) break;
            first = false;
            if (++rt.steps > rt.stepLimit) throw new StepLimitError();
            const r = b(fr);
            if (r === BRK) break;
            if (r === RET) return RET;
            for (let i = 0; i < nIt; i++) it[i](fr);
            rt.line = line;
          }
          return 0;
        },
      };
    }
    return this.mkG(function* (fr) {
      rt.line = line; rt.file = file;
      if (init) { if (init.s) init.s(fr); else yield* init.g(fr); }
      let first = isDo;
      for (;;) {
        if (!first && cond) {
          const v = cond.s ? cond.s(fr) : yield* cond.g(fr);
          if (!v) break;
        }
        first = false;
        if (++rt.steps > rt.stepLimit) throw new StepLimitError();
        const r = body.s ? body.s(fr) : yield* body.g(fr);
        if (r === BRK) break;
        if (r === RET) return RET;
        for (const i of iter) { if (i.s) i.s(fr); else yield* i.g(fr); }
        rt.line = line;
      }
      return 0;
    });
  }

  compileVarDecl(st, sc) {
    const declType = this.resolveType(st.type, sc, true);
    const parts = [];
    if (declType === null && st.decls.length > 1) this.err(st, "CS0819", "Variáveis de tipo implícito (var) não podem ter vários declaradores");
    for (const d of st.decls) {
      if (sc.conflict(d.name)) this.err(d, "CS0128", `Uma variável local ou função chamada ${Q(d.name)} já está definida neste escopo`);
      if (this.shadowsOuter(d.name, sc)) this.err(d, "CS0136", `Uma variável local chamada ${Q(d.name)} não pode ser declarada neste escopo porque esse nome é usado em um escopo delimitador`);
      let type = declType;
      let init = null;
      if (d.init) {
        if (d.init.k === "CollExpr" && !type) this.err(d.init, "CS9176", "Não há tipo de destino para a expressão de coleção (escreva o tipo, como int[] ou List<int>, em vez de var)");
        if (d.init.k === "ArrLit") {
          if (!type) this.err(d.init, "CS0820", "Não é possível atribuir um inicializador de matriz a uma variável de tipo implícito (use new[] { ... })");
          init = this.compileArrLit(d.init, type, sc);
        } else {
          const tmp = { slot: -1, type: type || "dynamic", assigned: false, declaring: d.name };
          sc.vars.set(d.name, tmp); // C# já conhece o nome (int x = x + 1 dá erro de não atribuída)
          const c = this.compileExpr(d.init, sc, type);
          sc.vars.delete(d.name);
          if (!type) {
            if (c.t === "null") this.err(d.init, "CS0815", `Não é possível atribuir <null> a uma variável de tipo implícito`);
            if (c.t === "void") this.err(d.init, "CS0815", `Não é possível atribuir void a uma variável de tipo implícito`);
            if (c.lambda) this.err(d.init, "CS8917", "Não foi possível inferir o tipo do delegado (declare como Func<...>)");
            if (c.methodGroup) this.err(d.init, "CS8917", "Não foi possível inferir o tipo do delegado");
            type = c.t === "float" ? "float" : c.t;
          }
          init = this.coerce(c, type, d.init);
          if (st.isConst) {
            if (init.cv === undefined) this.err(d.init, "CS0133", `A expressão atribuída a ${Q(d.name)} deve ser constante`);
          }
        }
      } else if (!type) this.err(d, "CS0818", "Variáveis de tipo implícito (var) devem ser inicializadas");
      else if (st.isConst) this.err(d, "CS0145", "Um campo const requer que um valor seja fornecido");
      const slot = sc.fn.alloc();
      const info = { slot, type, assigned: !!init, isConst: st.isConst, constVal: st.isConst ? init.cv : undefined, decl: d };
      sc.vars.set(d.name, info);
      if (init) {
        if (init.s) { const s = init.s; parts.push({ s: fr => { fr.v[slot] = s(fr); return 0; } }); }
        else { const g = init.g; parts.push(this.mkG(function* (fr) { fr.v[slot] = yield* g(fr); return 0; })); }
      } else {
        parts.push({ s: fr => { fr.v[slot] = UNASSIGNED; return 0; } });
      }
    }
    return parts.length === 1 ? parts[0] : this.seq(parts);
  }

  shadowsOuter(name, sc) {
    // nome igual a variável de um bloco externo do mesmo método já é pego por conflict();
    // aqui: variável declarada depois num bloco externo não se aplica (simplificação)
    return false;
  }

  compileArrLit(lit, type, sc) {
    if (!type || !type.arr) {
      this.err(lit, "CS0622", "Só é possível usar uma expressão inicializadora de matriz para atribuir a um tipo de matriz. Tente usar uma expressão new");
    }
    if (type.dims > 1) {
      // int[,] m = { {1,2}, {3,4} };
      const rows = lit.items;
      const flat = [];
      const dims = [rows.length];
      let cols = null;
      for (const r of rows) {
        if (r.k !== "ArrLit") this.err(r, "CS0846", "Um inicializador de matriz aninhado é esperado");
        if (cols === null) cols = r.items.length;
        else if (cols !== r.items.length) this.err(r, "CS0847", `Um inicializador de matriz de comprimento ${cols} é esperado`);
        for (const it of r.items) flat.push(this.coerce(this.compileExpr(it, sc, type.arr), type.arr, it));
      }
      dims.push(cols || 0);
      return this.buildArray(type.arr, flat, dims, type);
    }
    const items = lit.items.map(it => it.k === "ArrLit" ? this.compileArrLit(it, type.arr, sc) : this.coerce(this.compileExpr(it, sc, type.arr), type.arr, it));
    return this.buildArray(type.arr, items, null, type);
  }

  buildArray(elemT, items, dims, type) {
    if (items.every(i => i.s)) {
      const ss = items.map(i => i.s);
      return this.E(type, fr => new CsArray(elemT, ss.map(s => s(fr)), dims ? dims.slice() : undefined));
    }
    return this.E(type, null, function* (fr) {
      const data = [];
      for (const i of items) data.push(i.s ? i.s(fr) : yield* i.g(fr));
      return new CsArray(elemT, data, dims ? dims.slice() : undefined);
    });
  }

  compileForeach(st, sc) {
    const coll = this.compileExpr(st.coll, sc);
    if (!isEnumerable(coll.t) && !(coll.t && coll.t.keysOf)) {
      this.err(st.coll, "CS1579", `A instrução foreach não pode operar em variáveis do tipo ${tq(coll.t)} porque ${tq(coll.t)} não contém uma definição de instância pública para "GetEnumerator"`);
    }
    const elemT = elemTypeOf(coll.t);
    const inner = new Scope(sc);
    let varT = this.resolveType(st.type, sc, true);
    if (varT === null) varT = elemT;
    else if (!canExplicit(elemT, varT)) this.err(st.type, "CS0030", `Não é possível converter tipo ${tq(elemT)} em ${tq(varT)}`);
    const conv0 = this.convFn(elemT, varT, true);
    const vT = varT && varT.nullable ? varT.nullable : varT;
    const isStructVar = vT && ((vT.cls && vT.cls.kind === "struct") || vT.tuple);
    const conv = isStructVar ? (conv0 ? v => copyVal(conv0(v)) : copyVal) : conv0; // a variável do foreach é uma cópia da struct
    if (sc.conflict(st.name)) this.err({ line: st.nameLine, col: st.nameCol }, "CS0136", `Uma variável local chamada ${Q(st.name)} não pode ser declarada neste escopo porque esse nome é usado em um escopo delimitador`);
    // com lambda no corpo, cada volta precisa da própria variável (() => i lembra o i daquela volta):
    // o corpo roda num frame novo por iteração
    const perIter = containsLambda(st.body);
    let bodyScope = inner, iterFn = null;
    if (perIter) {
      const pf = inner.fn;
      iterFn = new FnCtx(pf, { cls: pf.cls, isStatic: pf.isStatic, ret: pf.ret, method: pf.method, isLambda: pf.isLambda });
      iterFn.topLevel = pf.topLevel;
      if (pf.isLambda) iterFn.lambdaRets = pf.lambdaRets;
      bodyScope = new Scope(inner, iterFn);
    }
    const slot = bodyScope.fn.alloc();
    bodyScope.vars.set(st.name, { slot, type: varT, assigned: true, readonly: "foreach" });
    bodyScope.fn.loopDepth = (bodyScope.fn.loopDepth || 0) + 1;
    const body0 = this.compileStmt(st.body, new Scope(bodyScope));
    bodyScope.fn.loopDepth--;
    const body = perIter ? this.perIterationBody(body0, iterFn) : body0;
    const frameOf = perIter ? null : undefined;
    void frameOf;
    const rt = this.rt, line = st.line, file = this.file, self = this;
    const run = function* (fr) {
      rt.line = line; rt.file = file;
      const src = coll.s ? coll.s(fr) : yield* coll.g(fr);
      if (src === null || src === undefined) throw nullRef();
      const { items, check } = self.iterateForeach(src);
      for (const v of items) {
        if (check) check();
        if (++rt.steps > rt.stepLimit) throw new StepLimitError();
        const cv = conv ? conv(v) : v;
        if (perIter) fr.__iterVal = cv; else fr.v[slot] = cv;
        const r = body.s ? body.s(fr) : yield* body.g(fr);
        if (r === BRK) return 0; // break não avança o enumerador: sem verificação final
        if (r === RET) return RET;
        rt.line = line;
      }
      if (check) check();
      return 0;
    };
    if (coll.s && body.s) {
      const cs = coll.s, bs = body.s;
      return {
        s: fr => {
          rt.line = line; rt.file = file;
          const src = cs(fr);
          if (src === null || src === undefined) throw nullRef();
          const { items, check } = self.iterateForeach(src);
          let any = false;
          for (const v of items) {
            any = true;
            if (check) check();
            if (++rt.steps > rt.stepLimit) throw new StepLimitError();
            const cv = conv ? conv(v) : v;
            if (perIter) fr.__iterVal = cv; else fr.v[slot] = cv;
            const r = bs(fr);
            if (r === BRK) return 0;
            if (r === RET) return RET;
            rt.line = line;
          }
          if (check && any) check();
          return 0;
        },
      };
    }
    return this.mkG(run);
  }

  // corpo de foreach num frame próprio por iteração (variável do laço em fr.__iterVal, slot 0 do frame)
  perIterationBody(body, fn, withIterVal = true) {
    const mk = fr => { const f = { v: new Array(fn.nSlots), p: fr, self: fr.self, ret: undefined }; if (withIterVal) f.v[0] = fr.__iterVal; return f; };
    if (body.s) {
      const bs = body.s;
      return { s: fr => { const f = mk(fr); const r = bs(f); if (r === RET) fr.ret = f.ret; return r; } };
    }
    const bg = body.g;
    return this.mkG(function* (fr) { const f = mk(fr); const r = yield* bg(f); if (r === RET) fr.ret = f.ret; return r; });
  }

  // foreach: consulta LINQ é percorrida um elemento por volta (break para antes de calcular o resto)
  iterateForeach(src) {
    if (src instanceof LazySeq) return { items: src.elements() };
    return this.iterate(src);
  }

  // devolve os itens de uma coleção + verificação de "coleção modificada durante o foreach"
  iterate(src) {
    if (typeof src === "string") return { items: src.split("") }; // char do C# = unidade UTF-16 (emoji conta 2)
    if (src instanceof CsArray) return { items: src.data }; // vetor: lê ao vivo (pode mudar elementos durante o foreach)
    if (src instanceof CsList) {
      const ver = src.version;
      return { items: src.items.slice(), check: () => { if (src.version !== ver) throw exc("InvalidOperationException", "Collection was modified; enumeration operation may not execute."); } };
    }
    if (src instanceof CsDict) {
      const ver = src.version;
      const entries = [...src.map.values()].map(e => new CsKeyValue(e.k, e.v, src.keyType, src.valType));
      if (src.sorted) entries.sort((a, b) => compareValues(a.Key, b.Key));
      return { items: entries, check: () => { if (src.version !== ver) throw exc("InvalidOperationException", "Collection was modified; enumeration operation may not execute."); } };
    }
    // HashSet/Queue/Stack: mudar a coleção dentro do foreach dá erro na volta seguinte, como no .NET
    const versionCheck = c => { const ver = c.version; return () => { if (c.version !== ver) throw exc("InvalidOperationException", "Collection was modified; enumeration operation may not execute."); }; };
    if (src instanceof CsSet) { const items = src.values(); if (src.sorted) items.sort(compareValues); return { items, check: versionCheck(src) }; }
    if (src instanceof CsQueue) return { items: src.items.slice(), check: versionCheck(src) };
    if (src instanceof CsStack) return { items: src.items.slice().reverse(), check: versionCheck(src) };
    if (src instanceof CsSeq) return { items: src.items.slice() };
    throw exc("InvalidOperationException", "Esse valor não pode ser percorrido com foreach.");
  }

  compileReturn(st, sc) {
    const fn = sc.fn;
    if (fn.isLambda) {
      if (!st.e) return { s: () => RET };
      const c = this.compileExpr(st.e, sc, fn.ret !== "dynamic" ? fn.ret : null);
      fn.lambdaRets.push(c.t);
      return this.mkReturn(fn.ret && fn.ret !== "dynamic" ? this.coerce(c, fn.ret, st.e) : c);
    }
    const ret = fn.ret;
    if (fn.topLevel) {
      if (!st.e) return { s: () => RET };
      const c = this.compileExpr(st.e, sc);
      return this.mkReturn(c);
    }
    if (ret === "void") {
      if (st.e) this.err(st, "CS0127", `Como ${Q(this.methodLabel(fn))} retorna void, uma palavra-chave return não deve ser seguida por uma expressão de objeto`);
      return { s: () => RET };
    }
    if (!st.e) this.err(st, "CS0126", `Um objeto de um tipo conversível em ${tq(ret)} é obrigatório`);
    const c = this.compileExpr(st.e, sc, ret);
    return this.mkReturn(this.coerce(c, ret, st.e));
  }

  methodLabel(fn) {
    const m = fn.method;
    if (!m) return "Main";
    return (m.cls ? m.cls.name + "." : "") + m.name + "(" + (m.params || []).map(p => typeName(p.type)).join(", ") + ")";
  }

  compileThrow(st, sc) {
    const self = this;
    if (!st.e) {
      const slot = sc.fn.catchSlots[sc.fn.catchSlots.length - 1];
      if (slot === undefined) this.err(st, "CS0156", "Uma instrução throw sem argumentos não é permitida fora de uma cláusula catch");
      return { s: fr => { throw fr.v[slot]; } };
    }
    const c = this.compileExpr(st.e, sc);
    if (!(typeof c.t === "string" && EXC_TYPES.has(c.t)) && !(c.t && c.t.cls && this.isExceptionClass(c.t.cls)) && !isDyn(c.t)) {
      this.err(st.e, "CS0029", `Não é possível converter implicitamente tipo ${tq(c.t)} em "System.Exception" (só é possível lançar exceções: throw new Exception("..."))`);
    }
    return this.mkG(function* (fr) {
      const v = c.s ? c.s(fr) : yield* c.g(fr);
      throw self.toThrowable(v);
    });
  }

  isExceptionClass(cls) {
    for (let c = cls; c; c = c.base) if (c.baseName && EXC_TYPES.has(c.baseName)) return true;
    return false;
  }

  toThrowable(v) {
    if (v === null || v === undefined) return nullRef();
    if (v instanceof CsException) { v.line = this.rt.line; v.file = this.rt.file; return v; }
    if (v instanceof CsObject) {
      const e = new CsException(v.cls.name, v.f.Message ?? `Exception of type '${v.cls.name}' was thrown.`, { obj: v, user: true });
      e.line = this.rt.line; e.file = this.rt.file;
      return e;
    }
    return exc("Exception", String(v));
  }

  compileTry(st, sc) {
    // catch ... when: o C# avalia o filtro ANTES de rodar os finally internos; aqui o finally interno
    // roda primeiro. Se o bloco tiver finally/using por dentro, o filtro pode ver o estado errado: vai para o servidor
    if (st.catches.some(cl => cl.when) && hasCleanup(st.block)) this.unsupported(st, "catch ... when com finally/using dentro do try");
    const block = this.compileBlock(st.block, sc);
    const catches = st.catches.map(cl => {
      const inner = new Scope(sc);
      let typeName_ = "Exception";
      if (cl.type) {
        const t = this.resolveType(cl.type, sc);
        if (typeof t === "string" && EXC_TYPES.has(t)) typeName_ = t;
        else if (t && t.cls && this.isExceptionClass(t.cls)) typeName_ = t.cls.name;
        else this.err(cl.type, "CS0155", "O tipo capturado ou lançado deve ser derivado de System.Exception");
      }
      const slot = inner.fn.alloc();
      if (cl.name) inner.vars.set(cl.name, { slot, type: typeName_ === "Exception" || EXC_TYPES.has(typeName_) ? typeName_ : { cls: this.classes.get(typeName_) }, assigned: true });
      inner.fn.catchSlots.push(slot);
      const when = cl.when ? this.compileCond(cl.when, inner) : null;
      const body = this.compileBlock(cl.block, inner);
      inner.fn.catchSlots.pop();
      return { typeName: typeName_, slot, when, body, hasName: !!cl.name };
    });
    // catch (Exception) antes de um mais específico: erro CS0160
    for (let i = 0; i < st.catches.length; i++) for (let j = 0; j < i; j++) {
      if (st.catches[j].when) continue; // catch com when não cobre tudo: os seguintes ainda podem pegar
      if (excIsA(catches[i].typeName, catches[j].typeName, this.classes)) {
        this.err(st.catches[i], "CS0160", `Uma cláusula catch anterior já captura todas as exceções deste tipo ou de um tipo superior (${Q(catches[j].typeName)})`);
      }
    }
    const fin = st.fin ? this.compileBlock(st.fin, sc) : null;
    const self = this;
    return this.mkG(function* (fr) {
      let r = 0;
      try {
        r = block.s ? block.s(fr) : yield* block.g(fr);
      } catch (e) {
        const ex = self.asCsException(e);
        if (!ex || ex.fatal) throw e;
        let handled = false;
        for (const c of catches) {
          if (!excIsA(ex.csType, c.typeName, self.classes)) continue;
          fr.v[c.slot] = ex.obj || ex;
          if (c.when) {
            // exceção dentro do "when" conta como falso (o .NET segue procurando outro catch)
            let ok = false;
            try { ok = c.when.s ? c.when.s(fr) : yield* c.when.g(fr); }
            catch (fe) { if (!(fe instanceof CsException) || fe.fatal) throw fe; ok = false; }
            if (!ok) continue;
          }
          handled = true;
          r = c.body.s ? c.body.s(fr) : yield* c.body.g(fr);
          break;
        }
        if (!handled) throw e;
      } finally {
        if (fin) {
          const r2 = fin.s ? fin.s(fr) : yield* fin.g(fr);
          if (r2) r = r2;
        }
      }
      return r;
    });
  }

  // using (var r = ...) { }  ==  try { } finally { r?.Dispose(); }
  // partes de um valor que pode ser desconstruído: tupla (Item1, Item2...) ou KeyValuePair (Key, Value)
  deconParts(c, n, node) {
    const t = c.t && c.t.nullable ? null : c.t;
    let types, get;
    if (t && t.tuple) { types = t.tuple; get = (v, i) => v.items[i]; }
    else if (t && t.gen === "KeyValuePair") { types = t.args; get = (v, i) => (i === 0 ? v.Key : v.Value); }
    else if (isDyn(t)) this.unsupported(node, "desconstrução de valor dynamic");
    else if (t && t.cls) this.unsupported(node, `desconstrução de ${typeName(t)} (método Deconstruct)`);
    else this.err(node, "CS8129", `Nenhuma instância adequada ou método de extensão "Deconstruct" foi encontrado para o tipo ${tq(t)}, com ${n} parâmetros out`);
    if (types.length !== n) this.err(node, "CS8132", `Não é possível desconstruir uma tupla de ${types.length} elementos em ${n} variáveis`);
    return { types, get };
  }

  // var (a, b) = tupla;  /  (int x, string y) = (1, "a");
  compileDeconstruct(st, sc) {
    const n = st.targets.length;
    // tipos conhecidos ajudam o lado direito ((string x, var y) = (null, 1)); var e _ ficam com o tipo natural
    const expected = { tuple: st.targets.map(tg => (tg.type && tg.name !== "_" ? this.resolveType(tg.type, sc) : null)), names: st.targets.map(() => null) };
    const c = this.compileExpr(st.init, sc, expected);
    const { types, get } = this.deconParts(c, n, st.init);
    const slot = sc.fn.alloc();
    const parts = [c.s ? { s: fr => { fr.v[slot] = c.s(fr); return 0; } } : this.mkG(function* (fr) { fr.v[slot] = yield* c.g(fr); return 0; })];
    st.targets.forEach((tg, i) => {
      if (tg.name === "_") return; // descarte
      const init = { k: "__compiled", c: this.E(types[i], isValueType(types[i]) ? fr => copyVal(get(fr.v[slot], i)) : fr => get(fr.v[slot], i)), line: tg.line, col: tg.col };
      const vt = tg.type || { k: "Type", name: "var", args: [], line: tg.line, col: tg.col };
      parts.push(this.compileStmt({ k: "Var", type: vt, decls: [{ name: tg.name, init, line: tg.line, col: tg.col }], isConst: false, line: tg.line, col: tg.col }, sc));
    });
    return this.seq(parts);
  }

  compileUsing(st, sc, restOfBlock = null) {
    const inner = restOfBlock ? sc : new Scope(sc);
    const slot = inner.fn.alloc();
    let init;
    const resources = [];
    if (st.decl) {
      const d = this.compileVarDecl(st.decl, inner);
      init = d;
      for (const dd of st.decl.decls) resources.push(inner.vars.get(dd.name));
    } else {
      const c = this.compileExpr(st.e, inner);
      init = c.s ? { s: fr => { fr.v[slot] = c.s(fr); return 0; } } : this.mkG(function* (fr) { fr.v[slot] = yield* c.g(fr); return 0; });
      resources.push({ slot, type: c.t });
    }
    for (const r of resources) {
      const t = r.type;
      const ok = isDyn(t) || (t && t.cls && (this.findMethods(t.cls, "Dispose").some(m => !m.params.length)));
      if (!ok) {
        if (t && t.cls) this.err(st, "CS1674", `${tq(t)}: o tipo usado em uma instrução using deve implementar "System.IDisposable"`);
        this.unsupported(st, `using com ${typeName(t)}`);
      }
    }
    const body = restOfBlock ? restOfBlock() : this.compileStmt(st.body, new Scope(inner));
    const self = this;
    return this.mkG(function* (fr) {
      // using (R a = ..., b = ...): se o b falhar ao ser criado, o a já criado ainda é descartado
      for (const r of resources) fr.v[r.slot] = null;
      try {
        if (init.s) init.s(fr); else yield* init.g(fr);
        return body.s ? body.s(fr) : yield* body.g(fr);
      } finally {
        // descarta do último para o primeiro; se um Dispose lançar erro, os anteriores ainda são descartados
        const disposeFrom = function* (i) {
          if (i < 0) return;
          try {
            const o = fr.v[resources[i].slot];
            if (o instanceof CsObject) {
              const m = self.findMethods(o.cls, "Dispose").find(x => !x.params.length);
              if (m) yield* self.invoke(self.dispatch(o, m), o, []);
            }
          } finally { yield* disposeFrom(i - 1); }
        };
        yield* disposeFrom(resources.length - 1);
      }
    });
  }

  asCsException(e) {
    if (e instanceof CsException) return e;
    if (e instanceof RangeError && /call stack/i.test(e.message)) {
      return new CsException("StackOverflowException", "Stack overflow.", { fatal: true });
    }
    return null;
  }

  compileSwitch(st, sc) {
    const val = this.compileExpr(st.e, sc);
    const inner = new Scope(sc);
    inner.fn.switchDepth = (inner.fn.switchDepth || 0) + 1;
    const seen = new Set();
    const sections = st.sections.map((sec, si) => {
      const labels = sec.labels.map(l => {
        if (l.def) { if (seen.has("default")) this.err(l, "CS0152", 'O rótulo "default:" já ocorre nesta instrução switch'); seen.add("default"); return { def: true }; }
        const m = this.compilePattern(l.pat, val.t, inner);
        if (m.cv !== undefined) {
          const key = m.cv instanceof CsEnumVal ? "e" + m.cv.value : m.cv instanceof CsDecimal ? decLabelKey(m.cv) : typeof m.cv + ":" + m.cv; // case 1.50m e case 1.5m são o mesmo rótulo
          if (seen.has(key)) this.err(l, "CS0152", `O rótulo "case ${this.str(m.cv)}:" já ocorre nesta instrução switch`);
          seen.add(key);
        }
        const when = l.when ? this.compileCond(l.when, inner) : null;
        return { m, when };
      });
      const body = this.compileStmtList(sec.body, new Scope(inner), sec);
      // C# não deixa "cair" de um case para o outro
      if (this.canCompleteList(sec.body)) {
        const lab = sec.labels[sec.labels.length - 1];
        const labText = lab.def ? "default:" : `case ${this.patternText(lab.pat)}:`;
        if (si < st.sections.length - 1) this.err(lab, "CS0163", `O controle não pode passar de um rótulo de caso (${Q(labText)}) para outro. Faltou o break?`);
        this.err(lab, "CS8070", `O controle não pode sair da instrução switch a partir do rótulo do caso final (${Q(labText)}). Faltou o break?`);
      }
      return { labels, body };
    });
    inner.fn.switchDepth--;
    const rt = this.rt, line = st.line, file = this.file;
    const pick = function* (fr, v) {
      let def = -1;
      for (let i = 0; i < sections.length; i++) {
        for (const l of sections[i].labels) {
          if (l.def) { def = i; continue; }
          if (l.m.match(v, fr) && (!l.when || (l.when.s ? l.when.s(fr) : yield* l.when.g(fr)))) return i;
        }
      }
      return def;
    };
    return this.mkG(function* (fr) {
      rt.line = line; rt.file = file;
      const v = val.s ? val.s(fr) : yield* val.g(fr);
      const i = yield* pick(fr, v);
      if (i < 0) return 0;
      const b = sections[i].body;
      const r = b.s ? b.s(fr) : yield* b.g(fr);
      return r === BRK ? 0 : r;
    });
  }

  patternText(p) {
    if (!p) return "";
    if (p.k === "PConst") {
      const e = p.e;
      if (e.k === "Lit") return e.t === "string" ? `"${e.v}"` : e.t === "char" ? `'${e.v}'` : String(e.v);
      if (e.k === "Member") return (e.obj.name || "") + "." + e.name;
      if (e.k === "Name") return e.name;
    }
    return "...";
  }

  // padrões: devolvem { match(v, fr) -> bool, cv? }
  compilePattern(p, valT, sc) {
    switch (p.k) {
      case "PDiscard": return { match: () => true };
      case "PConst": {
        // "x is ArgumentException" / "case Pessoa:" — nome de tipo sem variável
        if (p.e.k === "Name" && !sc.lookup(p.e.name) && !(sc.fn.cls && this.lookupMember(sc.fn.cls, p.e.name))) {
          const nm = p.e.name;
          if (this.classes.has(nm) || EXC_TYPES.has(nm) || ["StringBuilder", "Random", "DateTime", "Type"].includes(nm)) {
            return this.compilePattern({ k: "PType", type: { k: "Type", name: nm, args: [], line: p.line, col: p.col }, name: null, line: p.line, col: p.col }, valT, sc);
          }
        }
        const c = this.compileExpr(p.e, sc, valT);
        if (c.cv === undefined && c.t !== "null") this.err(p.e, "CS0150", "Um valor constante é esperado");
        if (c.t !== "null" && !isDyn(valT) && valT && !canImplicit(c.t, valT, c.cv) && !(c.t && valT.nullable && canImplicit(c.t, valT.nullable, c.cv))) {
          this.err(p.e, "CS0029", `Não é possível converter implicitamente tipo ${tq(c.t)} em ${tq(valT)}`);
        }
        const conv = this.convFn(c.t, valT && valT.nullable ? valT.nullable : valT);
        let cv = c.cv;
        if (conv && cv !== null && cv !== undefined) cv = conv(cv);
        return { cv, match: v => valuesEqual(v, cv) || (v === null && cv === null) };
      }
      case "PRel": {
        const c = this.compileExpr(p.e, sc);
        if (c.cv === undefined) this.err(p.e, "CS0150", "Um valor constante é esperado");
        let cv = c.cv;
        const toNum = x => (typeof x === "string" && x.length === 1 ? x.charCodeAt(0) : x instanceof CsEnumVal ? x.value : x);
        cv = toNum(cv);
        const op = p.op;
        return {
          match: v => {
            if (v === null || v === undefined) return false;
            const x = toNum(v);
            // decimal compara exato (1m/3m is < 0.3333333333333333333333333334m)
            if ((x instanceof CsDecimal || cv instanceof CsDecimal) && typeof x !== "string" && typeof cv !== "string" && Number.isFinite(+x) && Number.isFinite(+cv)) {
              const r = compareValues(x, cv);
              return op === "<" ? r < 0 : op === "<=" ? r <= 0 : op === ">" ? r > 0 : r >= 0;
            }
            return op === "<" ? x < cv : op === "<=" ? x <= cv : op === ">" ? x > cv : x >= cv;
          },
        };
      }
      case "PAnd": { const a = this.compilePattern(p.l, valT, sc), b = this.compilePattern(p.r, valT, sc); return { match: (v, fr) => a.match(v, fr) && b.match(v, fr) }; }
      case "POr": { const a = this.compilePattern(p.l, valT, sc), b = this.compilePattern(p.r, valT, sc); return { match: (v, fr) => a.match(v, fr) || b.match(v, fr) }; }
      case "PNot": { const a = this.compilePattern(p.p, valT, sc); return { match: (v, fr) => !a.match(v, fr) }; }
      case "PType": {
        const t = p.type ? this.resolveType(p.type, sc) : valT;
        if (p.type) this.checkBoxedTest(valT, t, p);
        let slot = -1;
        if (p.name) {
          if (sc.conflict(p.name)) this.err(p, "CS0128", `Uma variável local ou função chamada ${Q(p.name)} já está definida neste escopo`);
          slot = sc.fn.alloc();
          sc.vars.set(p.name, { slot, type: t, assigned: true });
        }
        const test = p.type ? this.typeTest(t) : v => true;
        return { match: (v, fr) => { if (!test(v)) return false; if (slot >= 0) fr.v[slot] = v; return true; } };
      }
      default: this.unsupported(p, "esse tipo de padrão");
    }
  }

  // object guarda número/char sem o tipo original (1.0 e 1 ficam iguais, "x" e 'x' também);
  // testar ou converter esses tipos a partir de object fica com o compilador do servidor
  checkBoxedTest(fromT, toT, node) {
    const inner = toT && toT.nullable ? toT.nullable : toT;
    // tupla guardada em object: os tipos dos elementos não dá para conferir aqui
    if (inner && inner.tuple && !(fromT && (fromT.tuple || (fromT.nullable && fromT.nullable.tuple)))) this.unsupported(node, `teste de tipo ${typeName(inner)}`);
    if (isDyn(fromT) && typeof inner === "string" && (isNumLike(inner) || inner === "string")) {
      this.unsupported(node, `teste de tipo ${typeName(inner)} em valor do tipo object`);
    }
  }

  // teste de tipo em tempo de execução (is / as / padrão)
  typeTest(t) {
    if (t === "object" || t === "dynamic") return v => v !== null && v !== undefined;
    if (typeof t === "string") {
      switch (t) {
        case "string": return v => typeof v === "string" && !(v.length === 1 && false);
        case "int": case "long": case "short": case "byte": return v => typeof v === "number" && Number.isInteger(v);
        case "double": case "float": return v => typeof v === "number";
      case "decimal": return v => typeof v === "number" || v instanceof CsDecimal;
        case "bool": return v => typeof v === "boolean";
        case "char": return v => typeof v === "string" && v.length === 1;
        case "Type": return v => v instanceof CsType;
        case "StringBuilder": return v => v instanceof CsStringBuilder;
        case "Random": return v => v instanceof CsRandom;
        case "DateTime": return v => v instanceof CsDateTime;
        case "TimeSpan": return v => v instanceof CsTimeSpan;
        default:
          if (EXC_TYPES.has(t)) return v => (v instanceof CsException && excIsA(v.csType, t, this.classes)) || (v instanceof CsObject && this.isExceptionClass(v.cls) && excIsA(v.cls.name, t, this.classes));
          return v => v !== null && v !== undefined;
      }
    }
    if (t.cls) return v => { if (!(v instanceof CsObject)) return false; for (let c = v.cls; c; c = c.base) if (c === t.cls || (c.ifaceNames || []).includes(t.cls.name)) return true; return false; };
    if (t.en) return v => v instanceof CsEnumVal && v.en === t.en;
    // coleções: confere também o tipo dos itens (List<int> não é List<string>; string[] é object[])
    const elemOk = (have, want) => sameType(have, want) || isDyn(want) && !isValueType(have) || (!isValueType(have) && !isValueType(want) && canImplicit(have, want));
    if (t.arr) return v => v instanceof CsArray && (v.dims ? v.dims.length : 1) === (t.dims || 1) && elemOk(v.elemType, t.arr);
    if (t.gen === "List") return v => v instanceof CsList && sameType(v.elemType, t.args[0]);
    if (t.gen === "Dictionary") return v => v instanceof CsDict && sameType(v.keyType, t.args[0]) && sameType(v.valType, t.args[1]);
    if (t.gen === "HashSet") return v => v instanceof CsSet && sameType(v.elemType, t.args[0]);
    if (t.gen === "Queue") return v => v instanceof CsQueue && sameType(v.elemType, t.args[0]);
    if (t.gen === "Stack") return v => v instanceof CsStack && sameType(v.elemType, t.args[0]);
    if (t.nullable) return this.typeTest(t.nullable);
    return v => v !== null && v !== undefined;
  }

  // ---------------------------------------------------------------- alcance do fim (CS0161)
  canComplete(s) {
    if (!s) return true;
    switch (s.k) {
      case "Return": case "Throw": case "Break": case "Continue": return false;
      case "Block": return this.canCompleteList(s.body);
      case "Using": case "Lock": return this.canComplete(s.body);
      case "If": return !s.els || this.canComplete(s.then) || this.canComplete(s.els);
      case "While": return !(this.isTrueLit(s.cond) && !this.hasBreak(s.body));
      case "DoWhile": return !(this.isTrueLit(s.cond) && !this.hasBreak(s.body)) && (this.canComplete(s.body) || this.hasContinue(s.body) || this.hasBreak(s.body) || !this.isTrueLit(s.cond));
      case "For": return !((!s.cond || this.isTrueLit(s.cond)) && !this.hasBreak(s.body));
      case "Switch": {
        const hasDefault = s.sections.some(sec => sec.labels.some(l => l.def || (l.pat && l.pat.k === "PDiscard")));
        if (!hasDefault) return true;
        return s.sections.some(sec => sec.body.some(x => this.hasBreak(x, true)));
      }
      case "Try": {
        if (s.fin && !this.canComplete(s.fin)) return false;
        return this.canComplete(s.block) || s.catches.some(c => this.canComplete(c.block));
      }
      case "Expr": return !(s.e.k === "Call" && s.e.callee.k === "Member" && s.e.callee.name === "Exit" && s.e.callee.obj.name === "Environment") && s.e.k !== "ThrowExpr";
      default: return true;
    }
  }
  canCompleteList(list) {
    for (const st of list) if (!this.canComplete(st)) return false;
    return true;
  }
  isTrueLit(e) { return e && e.k === "Lit" && e.v === true; }
  hasBreak(s, inSwitch = false) {
    if (!s) return false;
    switch (s.k) {
      case "Break": return true;
      case "Block": return s.body.some(x => this.hasBreak(x, inSwitch));
      case "Using": case "Lock": return this.hasBreak(s.body, inSwitch);
      case "If": return this.hasBreak(s.then, inSwitch) || this.hasBreak(s.els, inSwitch);
      case "Try": return this.hasBreak(s.block, inSwitch) || s.catches.some(c => this.hasBreak(c.block, inSwitch)) || this.hasBreak(s.fin, inSwitch);
      case "Switch": return false; // break dentro do switch interno pertence a ele
      default: return false; // loops internos têm seus próprios breaks
    }
  }
  hasContinue(s) {
    if (!s) return false;
    if (s.k === "Continue") return true;
    if (s.k === "Block") return s.body.some(x => this.hasContinue(x));
    if (s.k === "Using" || s.k === "Lock") return this.hasContinue(s.body);
    if (s.k === "If") return this.hasContinue(s.then) || this.hasContinue(s.els);
    return false;
  }
}

function hasCleanup(node) {
  if (!node || typeof node !== "object") return false;
  if (Array.isArray(node)) return node.some(hasCleanup);
  if ((node.k === "Try" && node.fin) || node.k === "Using" || node.k === "UsingDecl") return true;
  if (node.k === "Lambda" || node.k === "LocalFunc") return false;
  for (const k in node) { const v = node[k]; if (v && typeof v === "object" && hasCleanup(v)) return true; }
  return false;
}

function containsLambda(node) {
  if (!node || typeof node !== "object") return false;
  if (Array.isArray(node)) return node.some(containsLambda);
  if (node.k === "Lambda" || node.k === "LocalFunc") return true;
  for (const k in node) { const v = node[k]; if (v && typeof v === "object" && containsLambda(v)) return true; }
  return false;
}

// enums da biblioteca usados em aula
export const BUILTIN_ENUMS = {
  ConsoleColor: ["Black", "DarkBlue", "DarkGreen", "DarkCyan", "DarkRed", "DarkMagenta", "DarkYellow", "Gray", "DarkGray", "Blue", "Green", "Cyan", "Red", "Magenta", "Yellow", "White"],
  DayOfWeek: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  StringSplitOptions: ["None", "RemoveEmptyEntries", "TrimEntries"],
  MidpointRounding: ["ToEven", "AwayFromZero", "ToZero", "ToNegativeInfinity", "ToPositiveInfinity"],
  StringComparison: ["CurrentCulture", "CurrentCultureIgnoreCase", "InvariantCulture", "InvariantCultureIgnoreCase", "Ordinal", "OrdinalIgnoreCase"],
  ConsoleKey: [],
};

// expressões ficam em outro arquivo para o tamanho ficar administrável
import { installExpressions } from "./expressions.js";
installExpressions(Compiler);
