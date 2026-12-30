// Biblioteca padrão do C# da Aula: Console, Math, Convert, Parse, string, char, List, Dictionary,
// HashSet, Queue, Stack, StringBuilder, Random, DateTime e LINQ.
import { CompileError, CsException } from "./errors.js";
import {
  CsArray, CsList, CsDict, CsSet, CsQueue, CsStack, CsSeq, LazySeq, callSync, copyVal, CsStringBuilder, CsKeyValue, CsRandom, CsDateTime, CsTimeSpan,
  CsGrouping, CsObject, CsEnumVal, CsFunc, enumValue, wrap, rangeOf, formatWithSpec, formatTimeSpan, formatDate,
  nullRef, indexOut, argOut, exc, noElements, overflow, formatExc, valuesEqual, compareValues, compareStrings, keyOf,
  parseIntLike, parseFloatLike, parseBool, roundHalfEven, roundAway, csSplit, isDigit, isLetter, isWhite, isUpper, isLower, isPunct,
  typeName, INT_TYPES, CONSOLE_COLORS, DAY_NAMES,
  CsDecimal, mkDec, decScale, CsTuple, userTypeFullName, CsType, typeObj, decAdd, decSub, decMul, decDiv, decMod, decNeg, decCmp, decFromString, decRound, decAbs, plainNumber,
} from "./runtime.js";
import { canImplicit, promote, elemTypeOf, isNumeric, isNumLike, isIntegral, isDyn, isEnumerable, sameType, EXC_TYPES } from "./types.js";
import { suggest, ExitSignal } from "./interpreter.js";

const Q = s => `"${s}"`;
const tq = t => Q(typeName(t));
const INT_PRIMS = ["int", "long", "short", "byte", "sbyte", "uint", "ulong", "ushort"];
const FLOAT_PRIMS = ["double", "float", "decimal"];
const STATIC_TYPES = new Set(["Console", "Math", "Convert", "string", "char", "bool", "object", ...INT_PRIMS, ...FLOAT_PRIMS, "DateTime", "TimeSpan", "Thread", "Environment", "Array", "Random", "Encoding", "Enum", "Task", "MathF", "Stopwatch", "File", "Regex", "Guid", "Exception", "StringBuilder", "BitConverter", "Enumerable", "Tuple", "CultureInfo", "Path", "Type"]);
const UNSUPPORTED_STATIC = new Set(["Type", "Task", "MathF", "Stopwatch", "File", "Regex", "Guid", "BitConverter", "Tuple", "CultureInfo", "Path", "Enum"]);

// DateTime.Ticks: intervalos de 100 ns desde 01/01/0001, contando o horário "de parede" da data
function dotnetTicks(d) {
  const wall = new Date(0);
  wall.setUTCFullYear(d.getFullYear(), d.getMonth(), d.getDate());
  wall.setUTCHours(d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds());
  const epoch = new Date(0);
  epoch.setUTCFullYear(1, 0, 1);
  epoch.setUTCHours(0, 0, 0, 0);
  return (wall.getTime() - epoch.getTime()) * 10000;
}

// tudo o que existe no .NET nesses tipos (mais os métodos do LINQ): fora daqui é erro de compilação
const SHARED = "Clone|CompareTo|Contains|CopyTo|Equals|GetEnumerator|GetHashCode|GetType|ToString|IndexOf|LastIndexOf|Insert|Remove|Reverse|Aggregate|AggregateBy|All|Any|Append|AsEnumerable|AsParallel|AsQueryable|Average|Cast|Chunk|Concat|Count|CountBy|DefaultIfEmpty|Distinct|DistinctBy|ElementAt|ElementAtOrDefault|Except|ExceptBy|First|FirstOrDefault|GroupBy|GroupJoin|Index|Intersect|IntersectBy|Join|Last|LastOrDefault|LongCount|Max|MaxBy|Min|MinBy|OfType|Order|OrderBy|OrderByDescending|OrderDescending|Prepend|Select|SelectMany|SequenceEqual|Single|SingleOrDefault|Skip|SkipLast|SkipWhile|Sum|Take|TakeLast|TakeWhile|ToArray|ToDictionary|ToHashSet|ToList|ToLookup|TryGetNonEnumeratedCount|Union|UnionBy|Where|Zip|AsSpan|AsMemory";
const REAL_MEMBERS = {
  string: new RegExp(`^(${SHARED}|Length|Chars|EndsWith|EnumerateRunes|GetPinnableReference|GetTypeCode|IndexOfAny|IsNormalized|LastIndexOfAny|Normalize|PadLeft|PadRight|Replace|ReplaceLineEndings|Split|StartsWith|Substring|ToCharArray|ToLower|ToLowerInvariant|ToUpper|ToUpperInvariant|Trim|TrimEnd|TrimStart|TryCopyTo|TryFormat)$`),
  list: new RegExp(`^(${SHARED}|Add|AddRange|AsReadOnly|BinarySearch|Capacity|Clear|ConvertAll|EnsureCapacity|Exists|Find|FindAll|FindIndex|FindLast|FindLastIndex|ForEach|GetRange|GetSlice|InsertRange|RemoveAll|RemoveAt|RemoveRange|Slice|Sort|TrimExcess|TrueForAll)$`),
  array: new RegExp(`^(${SHARED}|Length|LongLength|Rank|IsReadOnly|IsFixedSize|IsSynchronized|SyncRoot|GetLength|GetLongLength|GetUpperBound|GetLowerBound|GetValue|SetValue|Initialize)$`),
};

const isObjArray = t => !!(t && t.arr && (t.arr === "object" || t.arr === "dynamic") && (t.dims || 1) === 1);

export class CsKeyInfo { constructor(ch) { this.keyChar = ch; } }

const lambdaT = (params, ret = "dynamic") => ({ fn: true, params, ret });

export class Builtins {
  constructor(compiler) { this.c = compiler; this.rt = compiler.rt; }

  isStaticType(name) { return STATIC_TYPES.has(name); }

  err(node, code, msg) { this.c.err(node, code, msg); }
  unsupported(node, what) { this.c.unsupported(node, what); }

  // erro de membro inexistente ou recurso que ainda não sabemos executar?
  missing(node, owner, name, known, isStatic) {
    const s = suggest(name, known);
    const caseOnly = s && s.toLowerCase() === name.toLowerCase();
    if (s && (caseOnly || !this.looksReal(name))) {
      const msg = isStatic
        ? `${Q(owner)} não contém uma definição para ${Q(name)}. Você quis dizer ${Q(s)}?${caseOnly ? " (o C# diferencia maiúsculas de minúsculas)" : ""}`
        : `${Q(owner)} não contém uma definição para ${Q(name)} e não foi possível encontrar nenhum método de extensão ${Q(name)} que aceite um primeiro argumento do tipo ${Q(owner)}. Você quis dizer ${Q(s)}?${caseOnly ? " (o C# diferencia maiúsculas de minúsculas)" : ""}`;
      this.err(node, isStatic ? "CS0117" : "CS1061", msg);
    }
    const real = !isStatic && REAL_MEMBERS[owner === "string" ? "string" : /^List</.test(owner) ? "list" : /\[\]$/.test(owner) ? "array" : ""];
    // método de extensão do próprio aluno (static ... F(this string s)): o navegador não roda, mas não é erro
    const extension = real && [...this.c.classes.values()].some(k => (k.methods.get(name) || []).some(m => m.params[0] && m.params[0].mod === "this"));
    if (!/^[A-Z]/.test(name) || (real && !extension && !real.test(name))) {
      this.err(node, isStatic ? "CS0117" : "CS1061", `${Q(owner)} não contém uma definição para ${Q(name)}${s ? `. Você quis dizer ${Q(s)}?` : ""}`);
    }
    this.unsupported(node, `${owner}.${name}`);
  }
  looksReal(name) {
    // nomes que existem no .NET mas não implementamos (não acusar como erro de digitação)
    return /^(Normalize|IndexOfAny|LastIndexOfAny|ToUpperInvariant|ToLowerInvariant|GetEnumerator|CopyTo|Clone|GetTypeCode|EnsureCapacity|TrimExcess|AsReadOnly|BinarySearch|GetRange|Intern|IsNormalized|ReadAllText|CursorLeft|CursorTop|SetCursorPosition|WindowHeight|BufferWidth|Error|Out|In|SetOut|SetIn|OpenStandardInput|Beep|MoveBufferArea)$/.test(name);
  }

  // ------------------------------------------------------------ helpers de compilação
  args(argNodes, sc, expected = []) {
    return argNodes.map((a, i) => {
      if (a.mod === "out" || a.mod === "ref") this.err(a.e, "CS1615", `O argumento ${i + 1} não pode ser passado com a palavra-chave ${Q(a.mod)}`);
      return this.c.compileExpr(a.e, sc, expected[i] || null);
    });
  }
  arity(argNodes, node, owner, name, min, max = min) {
    const n = argNodes.length;
    if (n < min || n > max) this.err(node, "CS1501", `Nenhuma sobrecarga para o método ${Q(name)} usa ${n} argumento${n === 1 ? "" : "s"}`);
  }
  need(c, t, node, i) { return this.c.coerce(c, t, node); }
  // expressão com valores de argumentos já avaliados
  fn(t, cs, f) {
    if (cs.every(c => c.s)) {
      const ss = cs.map(c => c.s);
      switch (ss.length) {
        case 0: return this.c.E(t, () => f());
        case 1: { const a = ss[0]; return this.c.E(t, fr => f(a(fr))); }
        case 2: { const a = ss[0], b = ss[1]; return this.c.E(t, fr => f(a(fr), b(fr))); }
        default: return this.c.E(t, fr => f(...ss.map(s => s(fr))));
      }
    }
    return this.c.E(t, null, function* (fr) {
      const vals = [];
      for (const c of cs) vals.push(c.s ? c.s(fr) : yield* c.g(fr));
      return f(...vals);
    });
  }
  gen(t, cs, gf) {
    return this.c.E(t, null, function* (fr) {
      const vals = [];
      for (const c of cs) vals.push(c.s ? c.s(fr) : yield* c.g(fr));
      return yield* gf(...vals);
    });
  }
  str(v, t) { return this.c.str(v, t); }
  outTarget(a, sc, t) {
    if (a.mod !== "out") this.err(a.e, "CS1620", `O argumento 2 deve ser passado com a palavra-chave "out"`);
    let lv;
    if (a.e.k === "OutDecl") lv = this.c.declareOutVar(a.e, sc, t);
    else {
      lv = this.c.compileLValue(a.e, sc);
      if (!sameType(lv.t, t) && !isDyn(lv.t)) this.err(a.e, "CS1503", `Argumento 2: não é possível converter de ${Q("out " + typeName(lv.t))} para ${Q("out " + typeName(t))}`);
      if (lv.local) lv.local.assigned = true;
    }
    return this.c.refOf(lv, a.e);
  }

  // Enum.GetValues / GetNames / GetName / IsDefined / Parse / TryParse
  enumCall(name, argNodes, sc, at, calleeNode) {
    const c = this.c;
    const enumOf = node => { const t = c.resolveType(node, sc); return t && t.en ? t.en : null; };
    const targs = calleeNode && calleeNode.typeArgs;
    let en = targs && targs.length === 1 ? enumOf(targs[0]) : null;
    let rest = argNodes;
    if (!en && argNodes.length && argNodes[0].e.k === "Typeof") { en = enumOf(argNodes[0].e.type); rest = argNodes.slice(1); }
    if (!en && name === "TryParse" && argNodes.length) { // TryParse(texto, out Cor c)
      const out = argNodes[argNodes.length - 1].e;
      if (out.k === "OutDecl" && out.type.name !== "var") en = enumOf(out.type);
      else if (out.k === "Name") { const r = sc.lookup(out.name); if (r && r.v && r.v.type && r.v.type.en) en = r.v.type.en; }
    }
    if (!en && (name === "GetName" || name === "IsDefined") && argNodes.length === 1) { // GetName(Cor.Azul)
      const t0 = c.compileExpr(argNodes[0].e, sc).t;
      if (t0 && t0.en) en = t0.en;
    }
    if (!en) this.unsupported(at, `Enum.${name} dessa forma`);
    const t = { en };
    const sorted = () => [...en.members.entries()].sort((a, b) => a[1] - b[1]);
    const find = (text, ignoreCase) => {
      if (text === null || text === undefined) return null;
      const x = String(text).trim();
      if (/^[+-]?\d+$/.test(x)) return enumValue(en, Number(x));
      const low = x.toLowerCase();
      for (const [n, v] of en.members) if (ignoreCase ? n.toLowerCase() === low : n === x) return enumValue(en, v);
      return null;
    };
    const flag = node => { const x = c.compileExpr(node.e, sc, "bool"); return c.coerce(x, "bool", node.e); };
    if (name === "GetValues" && !rest.length) return c.E({ arr: t, dims: 1 }, () => new CsArray(t, sorted().map(([, v]) => enumValue(en, v))));
    if (name === "GetNames" && !rest.length) return c.E({ arr: "string", dims: 1 }, () => new CsArray("string", sorted().map(([n]) => n)));
    if ((name === "GetName" || name === "IsDefined") && rest.length === 1) {
      const [v] = this.args(rest, sc);
      const value = x => (x instanceof CsEnumVal ? x.value : x);
      if (name === "GetName") return this.fn("string", [v], x => (en.byValue.has(value(x)) ? en.byValue.get(value(x)) : null));
      return this.fn("bool", [v], x => (typeof x === "string" ? en.members.has(x) : en.byValue.has(value(x))));
    }
    if (name === "Parse" && (rest.length === 1 || rest.length === 2)) {
      const [s] = this.args(rest.slice(0, 1), sc);
      const ic = rest.length === 2 ? flag(rest[1]) : c.E("bool", () => false);
      return this.fn(t, [s, ic], (text, ignoreCase) => {
        const v = find(text, ignoreCase);
        if (v) return v;
        if (text === null || text === undefined) throw exc("ArgumentNullException", "Value cannot be null. (Parameter 'value')");
        throw exc("ArgumentException", `Requested value '${text}' was not found.`);
      });
    }
    if (name === "TryParse" && (rest.length === 2 || rest.length === 3)) {
      const [s] = this.args(rest.slice(0, 1), sc);
      const ic = rest.length === 3 ? flag(rest[1]) : c.E("bool", () => false);
      const ref = this.outTarget(rest[rest.length - 1], sc, t);
      const def = c.defaultValue(t);
      return this.fn("bool", [s, ic, ref], (text, ignoreCase, r) => { const v = find(text, ignoreCase); r.set(v || def); return !!v; });
    }
    this.unsupported(at, `Enum.${name}`);
  }

  // ------------------------------------------------------------ saída
  write(text) { this.rt.out(text); }

  // string.Format / Console.WriteLine("{0} e {1:F2}", a, b)
  composite(fmtStr, vals, types) {
    if (fmtStr === null) throw exc("ArgumentNullException", "Value cannot be null. (Parameter 'format')");
    let out = "";
    for (let i = 0; i < fmtStr.length; i++) {
      const ch = fmtStr[i];
      if (ch === "{") {
        if (fmtStr[i + 1] === "{") { out += "{"; i++; continue; }
        const end = fmtStr.indexOf("}", i);
        if (end < 0) throw exc("FormatException", "Input string was not in a correct format.");
        const m = /^\s*(\d+)\s*(?:,\s*(-?\d+))?\s*(?::(.*))?$/.exec(fmtStr.slice(i + 1, end));
        if (!m) throw exc("FormatException", "Input string was not in a correct format.");
        const idx = Number(m[1]);
        if (idx >= vals.length) throw exc("FormatException", "Index (zero based) must be greater than or equal to zero and less than the size of the argument list.");
        out += this.c.fmt(vals[idx], types[idx], m[3], m[2] ? Number(m[2]) : null);
        i = end;
        continue;
      }
      if (ch === "}") {
        if (fmtStr[i + 1] === "}") { out += "}"; i++; continue; }
        throw exc("FormatException", "Input string was not in a correct format.");
      }
      out += ch;
    }
    return out;
  }

  formatArgs(argNodes, sc, node, name) {
    const cs = this.args(argNodes, sc);
    cs.forEach((c, i) => { if (c.t === "void") this.err(argNodes[i].e, "CS1503", `Argumento ${i + 1}: não é possível converter de "void" para "object" (esse método não devolve valor)`); if (c.methodGroup) this.err(argNodes[i].e, "CS1503", `Argumento ${i + 1}: não é possível converter de "grupo de métodos" para "object". Faltou o () em ${Q(c.methodGroup)}?`); });
    if (cs.length >= 2) {
      if (cs[0].t !== "string" && !isDyn(cs[0].t)) this.err(argNodes[0].e, "CS1503", `Argumento 1: não é possível converter de ${tq(cs[0].t)} para "string"`);
      const types = cs.slice(1).map(c => c.t);
      // Console.WriteLine("{0} {1}", vetorDeObject): o vetor É a lista de argumentos (params object[])
      if (cs.length === 2 && isObjArray(cs[1].t)) return { cs, build: vals => this.composite(vals[0], vals[1] ? vals[1].data : [], vals[1] ? vals[1].data.map(() => "dynamic") : []) };
      return { cs, build: vals => this.composite(vals[0], vals.slice(1), types) };
    }
    if (cs.length === 1) {
      const t = cs[0].t;
      if (t && t.arr === "char") return { cs, build: vals => (vals[0] ? vals[0].data.join("") : "") };
      return { cs, build: vals => this.str(vals[0], t) };
    }
    return { cs, build: () => "" };
  }

  // ------------------------------------------------------------ membros estáticos
  staticMember(type, name, node, sc) {
    const E = (t, v) => this.c.E(t, () => v, null, { cv: v });
    const rt = this.rt;
    if (UNSUPPORTED_STATIC.has(type)) this.unsupported(node, `${type}.${name}`);
    if (INT_PRIMS.includes(type) || type === "char" || FLOAT_PRIMS.includes(type)) {
      if (name === "MaxValue" || name === "MinValue") {
        if (type === "char") return E("char", name === "MaxValue" ? "￿" : "\0");
        if (type === "double") return E("double", name === "MaxValue" ? Number.MAX_VALUE : -Number.MAX_VALUE);
        if (type === "float") return E("float", name === "MaxValue" ? 3.4028234663852886e38 : -3.4028234663852886e38);
        if (type === "decimal") return E("decimal", decFromString(name === "MaxValue" ? "79228162514264337593543950335" : "-79228162514264337593543950335"));
        const r = rangeOf(type);
        return E(type, name === "MaxValue" ? r[1] : r[0]);
      }
      if (type === "double" || type === "float") {
        const m = { NaN: NaN, PositiveInfinity: Infinity, NegativeInfinity: -Infinity, Epsilon: type === "double" ? 5e-324 : 1.401298464324817e-45, Pi: Math.PI, E: Math.E };
        if (name in m) return E(type, m[name]);
      }
      if (type === "decimal" && (name === "Zero" || name === "One" || name === "MinusOne")) return E("decimal", { Zero: 0, One: 1, MinusOne: -1 }[name]);
    }
    switch (type) {
      case "string":
        if (name === "Empty") return E("string", "");
        break;
      case "bool":
        if (name === "TrueString") return E("string", "True");
        if (name === "FalseString") return E("string", "False");
        break;
      case "Math":
        if (name === "PI") return E("double", Math.PI);
        if (name === "E") return E("double", Math.E);
        if (name === "Tau") return E("double", Math.PI * 2);
        break;
      case "Environment":
        if (name === "NewLine") return E("string", "\n");
        if (name === "TickCount" || name === "TickCount64") return this.c.E("int", () => Math.floor(performance.now()) | 0);
        if (name === "UserName" || name === "MachineName") return E("string", "aluno");
        break;
      case "DateTime":
        if (name === "Now") return this.c.E("DateTime", () => new CsDateTime(rt.now()));
        if (name === "UtcNow") return this.c.E("DateTime", () => { const d = rt.now(); return new CsDateTime(new Date(d.getTime() + d.getTimezoneOffset() * 60000)); });
        if (name === "Today") return this.c.E("DateTime", () => { const d = rt.now(); return new CsDateTime(new Date(d.getFullYear(), d.getMonth(), d.getDate())); });
        if (name === "MinValue") return this.c.E("DateTime", () => { const d = new Date(2000, 0, 1); d.setFullYear(1, 0, 1); return new CsDateTime(d); });
        if (name === "MaxValue") return this.c.E("DateTime", () => new CsDateTime(new Date(9999, 11, 31, 23, 59, 59)));
        break;
      case "TimeSpan":
        if (name === "Zero") return this.c.E("TimeSpan", () => new CsTimeSpan(0));
        break;
      case "Console":
        if (name === "ForegroundColor" || name === "BackgroundColor") {
          const en = this.c.enums.get("ConsoleColor");
          const key = name === "ForegroundColor" ? "color" : "bg";
          return this.c.E({ en }, () => enumValue(en, rt[key] === null ? (key === "color" ? 7 : 0) : CONSOLE_COLORS.indexOf(rt[key])));
        }
        if (name === "WindowWidth" || name === "BufferWidth" || name === "LargestWindowWidth") return E("int", 80);
        if (name === "WindowHeight" || name === "BufferHeight") return E("int", 25);
        if (name === "KeyAvailable") return E("bool", false);
        if (name === "Title") return this.c.E("string", () => rt.title || "");
        if (name === "CursorVisible") return E("bool", true);
        if (name === "OutputEncoding" || name === "InputEncoding") return this.c.E("dynamic", () => "utf-8");
        break;
      case "Encoding":
        if (["UTF8", "Unicode", "ASCII", "Default", "UTF32", "Latin1"].includes(name)) return this.c.E("dynamic", () => name.toLowerCase());
        break;
      case "Random":
        if (name === "Shared") return this.c.E("Random", () => (rt.sharedRandom ||= new CsRandom()));
        break;
      default: break;
    }
    const known = {
      Console: ["WriteLine", "Write", "ReadLine", "ReadKey", "Read", "Clear", "ForegroundColor", "BackgroundColor", "ResetColor", "Title", "CursorVisible", "OutputEncoding", "InputEncoding", "WindowWidth", "KeyAvailable", "Beep"],
      Math: ["PI", "E", "Abs", "Pow", "Sqrt", "Round", "Floor", "Ceiling", "Max", "Min", "Sin", "Cos", "Tan", "Log", "Log10", "Exp", "Sign", "Truncate", "Clamp", "Cbrt"],
      string: ["Empty", "Join", "Concat", "Format", "IsNullOrEmpty", "IsNullOrWhiteSpace", "Compare", "Equals"],
      DateTime: ["Now", "Today", "UtcNow", "MinValue", "MaxValue", "DaysInMonth", "IsLeapYear"],
      Environment: ["NewLine", "Exit", "TickCount"],
    }[type] || ["MaxValue", "MinValue", "Parse", "TryParse"];
    this.missing(node, type === "string" ? "string" : type, name, known, true);
  }

  staticLV(type, name, node) {
    const rt = this.rt;
    if (type === "Console") {
      if (name === "ForegroundColor" || name === "BackgroundColor") {
        const en = this.c.enums.get("ConsoleColor");
        const key = name === "ForegroundColor" ? "color" : "bg";
        return { t: { en }, name, node, prepS: () => null, getS: () => enumValue(en, rt[key] === null ? (key === "color" ? 7 : 0) : CONSOLE_COLORS.indexOf(rt[key])), setS: (o, v) => { rt[key] = v.name; } };
      }
      if (name === "Title") return { t: "string", name, node, prepS: () => null, getS: () => rt.title || "", setS: (o, v) => { rt.title = v; } };
      if (["CursorVisible", "OutputEncoding", "InputEncoding", "TreatControlCAsInput"].includes(name)) return { t: "dynamic", name, node, prepS: () => null, getS: () => null, setS: () => {} };
      if (["CursorLeft", "CursorTop", "WindowWidth", "WindowHeight", "BufferWidth", "BufferHeight"].includes(name)) return { t: "int", name, node, prepS: () => null, getS: () => 0, setS: () => {} };
    }
    this.staticMember(type, name, node);
    this.err(node, "CS0200", `A propriedade ${Q(type + "." + name)} não pode ser atribuída, pois é somente leitura`);
  }

  // ------------------------------------------------------------ chamadas estáticas
  staticCall(type, name, argNodes, sc, node, expected, calleeNode) {
    const c = this.c, rt = this.rt, self = this;
    const n = argNodes.length;
    const at = calleeNode || node;
    if (type === "Enum") return this.enumCall(name, argNodes, sc, at, calleeNode);
    if (UNSUPPORTED_STATIC.has(type)) this.unsupported(at, `${type}.${name}`);
    const parseFamily = INT_PRIMS.includes(type) || FLOAT_PRIMS.includes(type) || type === "bool" || type === "char";
    if (parseFamily && (name === "Parse" || name === "TryParse")) {
      const parser = INT_PRIMS.includes(type) ? s => parseIntLike(s, type)
        : FLOAT_PRIMS.includes(type) ? s => parseFloatLike(s, type)
        : type === "bool" ? parseBool
        : s => { if (s === null) throw exc("ArgumentNullException", "Value cannot be null. (Parameter 's')"); if (s.length !== 1) throw exc("FormatException", "String must be exactly one character long."); return s; };
      if (name === "Parse") {
        if (n < 1 || n > 3) this.arity(argNodes, at, type, name, 1);
        // Parse(texto, NumberStyles/CultureInfo): o formato escolhido pelo aluno manda; vai para o servidor
        if (n > 1) this.unsupported(at, `${type}.Parse com estilo ou cultura`);
        const [s] = this.args(argNodes.slice(0, 1), sc);
        if (s.t !== "string" && !isDyn(s.t)) {
          let hint = "";
          if (isNumLike(s.t)) hint = ` (o valor já é número: não precisa de ${type}.Parse)`;
          this.err(argNodes[0].e, "CS1503", `Argumento 1: não é possível converter de ${tq(s.t)} para "string"${hint}`);
        }
        return this.fn(type, [s], parser);
      }
      if (n !== 2 && n !== 3 && n !== 4) this.arity(argNodes, at, type, name, 2);
      if (n > 2) this.unsupported(at, `${type}.TryParse com estilo ou cultura`);
      const [s] = this.args(argNodes.slice(0, 1), sc);
      if (s.t !== "string" && !isDyn(s.t)) this.err(argNodes[0].e, "CS1503", `Argumento 1: não é possível converter de ${tq(s.t)} para "string"`);
      const ref = this.outTarget(argNodes[n - 1], sc, type);
      const def = c.defaultValue(type);
      const parts = [s, ref];
      return this.fn("bool", parts, (sv, r) => {
        try { r.set(parser(sv)); return true; }
        catch (e) { if (e instanceof CsException) { r.set(def); return false; } throw e; }
      });
    }
    switch (type) {
      case "Console": return this.consoleCall(name, argNodes, sc, at);
      case "Math": return this.mathCall(name, argNodes, sc, at);
      case "Convert": return this.convertCall(name, argNodes, sc, at);
      case "string": return this.stringStatic(name, argNodes, sc, at);
      case "char": return this.charStatic(name, argNodes, sc, at);
      case "Thread":
        if (name === "Sleep") {
          this.arity(argNodes, at, type, name, 1);
          const [ms] = this.args(argNodes, sc, ["int"]);
          return c.E("void", null, function* (fr) { const v = ms.s ? ms.s(fr) : yield* ms.g(fr); yield { type: "sleep", ms: Number(v instanceof CsTimeSpan ? v.ms : v) }; });
        }
        break;
      case "Environment":
        if (name === "Exit") {
          const [code] = this.args(argNodes, sc);
          return this.fn("void", [code], v => { throw new ExitSignal(v); });
        }
        break;
      case "double": case "float":
        if (["IsNaN", "IsInfinity", "IsPositiveInfinity", "IsNegativeInfinity", "IsFinite"].includes(name)) {
          this.arity(argNodes, at, type, name, 1);
          const [x] = this.args(argNodes, sc);
          const f = { IsNaN: Number.isNaN, IsInfinity: v => v === Infinity || v === -Infinity, IsPositiveInfinity: v => v === Infinity, IsNegativeInfinity: v => v === -Infinity, IsFinite: Number.isFinite }[name];
          return this.fn("bool", [x], f);
        }
        break;
      case "DateTime":
        if (name === "DaysInMonth") { const a = this.args(argNodes, sc); return this.fn("int", a, (y, m) => new Date(y, m, 0).getDate()); }
        if (name === "IsLeapYear") { const a = this.args(argNodes, sc); return this.fn("bool", a, y => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0); }
        break;
      case "TimeSpan": {
        const mult = { FromMilliseconds: 1, FromSeconds: 1000, FromMinutes: 60000, FromHours: 3600000, FromDays: 86400000 }[name];
        if (mult) { const a = this.args(argNodes, sc); return this.fn("TimeSpan", a, v => new CsTimeSpan(v * mult)); }
        break;
      }
      case "Array": return this.arrayStatic(name, argNodes, sc, at);
      case "Enumerable": {
        const cs = this.args(argNodes, sc);
        if (name === "Range") {
          this.arity(argNodes, at, type, name, 2);
          return this.fn({ gen: "IEnumerable", args: ["int"] }, cs.map((x, i) => c.coerce(x, "int", argNodes[i].e)), (start, count) => {
            if (count < 0) throw exc("ArgumentOutOfRangeException", "Specified argument was out of the range of valid values. (Parameter 'count')");
            if (count > 10_000_000) throw exc("OutOfMemoryException", "Sequência grande demais para o terminal.");
            return new CsSeq("int", Array.from({ length: count }, (_, i) => start + i));
          });
        }
        if (name === "Repeat") {
          this.arity(argNodes, at, type, name, 2);
          const et = cs[0].t;
          return this.fn({ gen: "IEnumerable", args: [et] }, [cs[0], c.coerce(cs[1], "int", argNodes[1].e)], (v, count) => {
            if (count < 0) throw exc("ArgumentOutOfRangeException", "Specified argument was out of the range of valid values. (Parameter 'count')");
            return new CsSeq(et, new Array(count).fill(v));
          });
        }
        break;
      }
      case "int": case "long": case "double": case "decimal":
        if (name === "Max" || name === "Min" || name === "Abs" || name === "IsEvenInteger" || name === "IsOddInteger") {
          const a = this.args(argNodes, sc);
          if (name === "IsEvenInteger") return this.fn("bool", a, v => v % 2 === 0);
          if (name === "IsOddInteger") return this.fn("bool", a, v => Math.abs(v % 2) === 1);
          return this.mathCall(name, argNodes, sc, at);
        }
        break;
      default: break;
    }
    const known = {
      Console: ["WriteLine", "Write", "ReadLine", "ReadKey", "Read", "Clear", "ResetColor", "Beep"],
      Math: ["Abs", "Pow", "Sqrt", "Round", "Floor", "Ceiling", "Max", "Min", "Sin", "Cos", "Tan", "Log", "Log10", "Log2", "Exp", "Sign", "Truncate", "Clamp", "Cbrt", "Atan", "Atan2", "Asin", "Acos"],
      Convert: ["ToInt32", "ToInt64", "ToInt16", "ToDouble", "ToSingle", "ToDecimal", "ToString", "ToBoolean", "ToChar", "ToByte"],
      string: ["Join", "Concat", "Format", "IsNullOrEmpty", "IsNullOrWhiteSpace", "Compare", "Equals"],
      char: ["IsDigit", "IsLetter", "IsLetterOrDigit", "IsWhiteSpace", "IsUpper", "IsLower", "IsPunctuation", "IsNumber", "ToUpper", "ToLower", "GetNumericValue", "Parse", "TryParse"],
      Thread: ["Sleep"], Environment: ["Exit"],
      Array: ["Sort", "Reverse", "IndexOf", "LastIndexOf", "Resize", "Copy", "Clear", "Fill", "Exists", "Find", "FindIndex", "FindAll", "ForEach", "TrueForAll", "BinarySearch"],
    }[type] || ["Parse", "TryParse"];
    void self;
    this.missing(at, type, name, known, true);
  }

  consoleCall(name, argNodes, sc, at) {
    const c = this.c, rt = this.rt, self = this;
    switch (name) {
      case "WriteLine": case "Write": {
        const nl = name === "WriteLine" ? "\n" : "";
        const { cs, build } = this.formatArgs(argNodes, sc, at, name);
        if (cs.every(x => x.s)) {
          const ss = cs.map(x => x.s);
          if (ss.length === 1) { const a = ss[0]; const t = cs[0].t; if (t === "string") return c.E("void", fr => { const v = a(fr); rt.out((v ?? "") + nl); }); return c.E("void", fr => { rt.out(build([a(fr)]) + nl); }); }
          return c.E("void", fr => { rt.out(build(ss.map(s => s(fr))) + nl); });
        }
        return c.E("void", null, function* (fr) {
          const vals = [];
          for (const x of cs) vals.push(x.s ? x.s(fr) : yield* x.g(fr));
          rt.out(build(vals) + nl);
        });
      }
      case "ReadLine":
        this.arity(argNodes, at, "Console", name, 0);
        return c.E({ nullable: "string", ref: true, t: "string" }.t, null, function* () { const v = yield { type: "read" }; return v; }, { readsInput: true });
      case "ReadKey": {
        if (argNodes.length > 1) this.arity(argNodes, at, "Console", name, 0, 1);
        const a = this.args(argNodes, sc);
        return c.E("ConsoleKeyInfo", null, function* (fr) {
          let hide = false;
          if (a[0]) hide = a[0].s ? a[0].s(fr) : yield* a[0].g(fr);
          const v = yield { type: "readkey", hide };
          return new CsKeyInfo(v || "\r");
        }, { readsInput: true });
      }
      case "Read":
        this.arity(argNodes, at, "Console", name, 0);
        return c.E("int", null, function* () { const v = yield { type: "readkey", hide: false }; return v ? v.charCodeAt(0) : -1; });
      case "Clear":
        this.arity(argNodes, at, "Console", name, 0);
        return c.E("void", () => { rt.out("", { clear: true }); });
      case "ResetColor":
        return c.E("void", () => { rt.color = null; rt.bg = null; });
      case "Beep": case "SetCursorPosition": case "SetWindowSize":
        this.args(argNodes, sc);
        return c.E("void", () => {});
      default: break;
    }
    void self;
    this.missing(at, "Console", name, ["WriteLine", "Write", "ReadLine", "ReadKey", "Read", "Clear", "ResetColor"], true);
  }

  mathCall(name, argNodes, sc, at) {
    const c = this.c;
    const cs = this.args(argNodes, sc);
    cs.forEach((x, i) => { if (!isNumLike(x.t) && !isDyn(x.t) && !(name === "Round" && x.t && x.t.en)) this.err(argNodes[i].e, "CS1503", `Argumento ${i + 1}: não é possível converter de ${tq(x.t)} para "double"`); });
    const D = x => c.convert(x, x.t, "double");
    const one = (t, f) => { this.arity(argNodes, at, "Math", name, 1); return this.fn(t, [t === "double" ? D(cs[0]) : cs[0]], f); };
    const asNum = x => (x.t === "char" ? c.convert(x, "char", "int") : x);
    switch (name) {
      case "Sqrt": return one("double", Math.sqrt);
      case "Cbrt": return one("double", Math.cbrt);
      case "Sin": return one("double", Math.sin);
      case "Cos": return one("double", Math.cos);
      case "Tan": return one("double", Math.tan);
      case "Asin": return one("double", Math.asin);
      case "Acos": return one("double", Math.acos);
      case "Atan": return one("double", Math.atan);
      case "Exp": return one("double", Math.exp);
      case "Log10": return one("double", Math.log10);
      case "Log2": return one("double", Math.log2);
      case "Log":
        if (cs.length === 2) return this.fn("double", cs.map(D), (a, b) => Math.log(a) / Math.log(b));
        return one("double", Math.log);
      case "Atan2": this.arity(argNodes, at, "Math", name, 2); return this.fn("double", cs.map(D), Math.atan2);
      case "Pow": this.arity(argNodes, at, "Math", name, 2); return this.fn("double", cs.map(D), Math.pow);
      case "Abs": {
        this.arity(argNodes, at, "Math", name, 1);
        const x = asNum(cs[0]);
        const t = ["byte", "short", "sbyte", "ushort"].includes(x.t) ? "int" : x.t;
        return this.fn(t, [x], v => { if (t === "int" && v === -2147483648) throw exc("OverflowException", "Negating the minimum value of a twos complement number is invalid."); return v instanceof CsDecimal ? decAbs(v) : Math.abs(v); });
      }
      case "Max": case "Min": {
        this.arity(argNodes, at, "Math", name, 2);
        const t = isDyn(cs[0].t) || isDyn(cs[1].t) ? "dynamic" : promote(cs[0].t, cs[1].t);
        if (!t) this.err(at, "CS0121", `A chamada é ambígua entre os métodos Math.${name} para ${tq(cs[0].t)} e ${tq(cs[1].t)}`);
        const a = c.convert(cs[0], cs[0].t, t), b = c.convert(cs[1], cs[1].t, t);
        if (t === "decimal") return this.fn(t, [a, b], name === "Max" ? (x, y) => (decCmp(y, x) > 0 ? y : x) : (x, y) => (decCmp(y, x) < 0 ? y : x)); // devolve o próprio valor (com as casas dele)
        return this.fn(t, [a, b], name === "Max" ? (x, y) => (Number.isNaN(x) || Number.isNaN(y) ? NaN : Math.max(x, y)) : (x, y) => (Number.isNaN(x) || Number.isNaN(y) ? NaN : Math.min(x, y)));
      }
      case "Clamp": {
        this.arity(argNodes, at, "Math", name, 3);
        let t = promote(promote(cs[0].t, cs[1].t) || "double", cs[2].t) || "double";
        if (t === "decimal") return this.fn(t, cs.map(x => c.convert(x, x.t, t)), (v, lo, hi) => { if (decCmp(lo, hi) > 0) throw exc("ArgumentException", `'${c.str(lo, "decimal")}' cannot be greater than ${c.str(hi, "decimal")}.`); return decCmp(v, lo) < 0 ? lo : decCmp(v, hi) > 0 ? hi : v; });
        return this.fn(t, cs.map(x => c.convert(x, x.t, t)), (v, lo, hi) => { if (lo > hi) throw exc("ArgumentException", `'${lo}' cannot be greater than ${hi}.`); return Math.min(Math.max(v, lo), hi); });
      }
      case "Sign": this.arity(argNodes, at, "Math", name, 1); return this.fn("int", [asNum(cs[0])], v => { if (Number.isNaN(v)) throw exc("ArithmeticException", "Function does not accept floating point Not-a-Number values."); return Math.sign(v); });
      case "Floor": case "Ceiling": case "Truncate": {
        this.arity(argNodes, at, "Math", name, 1);
        const t = cs[0].t === "decimal" ? "decimal" : "double";
        const f = name === "Floor" ? Math.floor : name === "Ceiling" ? Math.ceil : Math.trunc;
        if (t === "decimal") { const mode = name === "Floor" ? 3 : name === "Ceiling" ? 4 : 2; return this.fn(t, [cs[0]], v => decRound(v, 0, mode)); }
        return this.fn(t, [t === "double" ? D(cs[0]) : cs[0]], v => { const r = f(v); return r === 0 ? 0 : r; });
      }
      case "Round": {
        if (cs.length < 1 || cs.length > 3) this.arity(argNodes, at, "Math", name, 1, 3);
        const t = cs[0].t === "decimal" ? "decimal" : "double";
        const vals = [t === "double" ? D(cs[0]) : cs[0], ...cs.slice(1)];
        return this.fn(t, vals, (v, a, b) => {
          const v0 = v;
          v = +v;
          let digits = 0, mode = 0;
          if (a instanceof CsEnumVal) mode = a.value; else if (a !== undefined) digits = a;
          if (b instanceof CsEnumVal) mode = b.value;
          if (digits < 0 || digits > 15) throw exc("ArgumentOutOfRangeException", "Rounding digits must be between 0 and 15, inclusive. (Parameter 'digits')");
          let r;
          if (mode === 1) r = roundAway(v, digits);
          else if (mode === 2) r = Math.trunc(v * 10 ** digits) / 10 ** digits;
          else if (mode === 3) r = Math.floor(v * 10 ** digits) / 10 ** digits;
          else if (mode === 4) r = Math.ceil(v * 10 ** digits) / 10 ** digits;
          else r = roundHalfEven(v, digits);
          if (t === "decimal") return decRound(v0, digits, mode); // Math.Round(2.567m, 2) = 2,57
          return r === 0 ? 0 : r;
        });
      }
      default: break;
    }
    this.missing(at, "Math", name, ["Abs", "Pow", "Sqrt", "Round", "Floor", "Ceiling", "Max", "Min", "Sin", "Cos", "Tan", "Log", "Log10", "Exp", "Sign", "Truncate", "Clamp", "Cbrt"], true);
  }

  convertCall(name, argNodes, sc, at) {
    const c = this.c, self = this;
    const target = { ToInt32: "int", ToInt64: "long", ToInt16: "short", ToByte: "byte", ToSByte: "sbyte", ToUInt32: "uint", ToUInt64: "ulong", ToUInt16: "ushort", ToDouble: "double", ToSingle: "float", ToDecimal: "decimal", ToBoolean: "bool", ToChar: "char", ToString: "string" }[name];
    if (!target) this.missing(at, "Convert", name, ["ToInt32", "ToInt64", "ToDouble", "ToDecimal", "ToString", "ToBoolean", "ToChar", "ToSingle", "ToByte"], true);
    if (argNodes.length < 1 || argNodes.length > 2) this.arity(argNodes, at, "Convert", name, 1);
    const cs = this.args(argNodes, sc);
    const from = cs[0].t;
    if (target === "string") {
      if (cs.length === 2 && isIntegral(from)) return this.fn("string", cs, (v, base) => (v < 0 && base !== 10 ? (v >>> 0) : v).toString(base));
      return this.fn("string", [cs[0]], v => self.str(v, from));
    }
    const isInt = INT_TYPES.has(target);
    const conv = v => {
      if (v === null || v === undefined) return target === "char" ? "\0" : target === "bool" ? false : 0;
      if (typeof v === "string" && (from === "string" || (isDyn(from) && v.length !== 1))) {
        if (target === "bool") return parseBool(v);
        if (target === "char") { if (v.length !== 1) throw exc("FormatException", "String must be exactly one character long."); return v; }
        return isInt ? parseIntLike(v, target) : parseFloatLike(v, target);
      }
      if (typeof v === "boolean") { if (target === "char") throw exc("InvalidCastException", "Invalid cast from 'Boolean' to 'Char'."); return target === "bool" ? v : v ? 1 : 0; }
      if (typeof v === "string") { // char
        if (target === "bool" || FLOAT_PRIMS.includes(target)) throw exc("InvalidCastException", `Invalid cast from 'Char' to '${{ bool: "Boolean", double: "Double", float: "Single", decimal: "Decimal" }[target]}'.`);
        if (target === "char") return v;
        return v.charCodeAt(0);
      }
      if (v instanceof CsEnumVal) v = v.value;
      if (v instanceof CsDecimal) { if (target === "decimal") return v; v = isInt ? +decRound(v, 0, 0) : v.v; } // Convert.ToInt32(2.5000000000000000000000000001m) é 3
      if (target === "decimal" && typeof v === "number" && (from === "double" || from === "float")) { // Convert.ToDecimal(double): 15 dígitos (float: 7), como o (decimal)
        if (!Number.isFinite(v)) throw exc("OverflowException", "Value was either too large or too small for a Decimal.");
        const r = decFromString(plainNumber(Number(v.toPrecision(from === "float" ? 7 : 15))));
        return +r === 0 ? 0 : r;
      }
      if (target === "bool") return v !== 0;
      if (target === "char") { if (v < 0 || v > 65535 || !Number.isInteger(v)) throw overflow("char"); return String.fromCharCode(v); }
      if (isInt) {
        const r = Number.isInteger(v) ? v : roundHalfEven(v);
        const range = rangeOf(target);
        if (!Number.isFinite(r) || r < range[0] || r > range[1]) throw overflow(target);
        return r;
      }
      return target === "float" ? Math.fround(v) : v;
    };
    if (cs.length === 2 && isInt && from === "string") {
      const bits = { sbyte: 8, byte: 8, short: 16, ushort: 16, int: 32, uint: 32, long: 64, ulong: 64 }[target];
      const signed = ["sbyte", "short", "int", "long"].includes(target);
      return this.fn(target, cs, (v, base) => {
        if (v === null) return 0;
        if (![2, 8, 10, 16].includes(base)) throw exc("ArgumentException", "Invalid Base. (Parameter 'fromBase')");
        let txt = v.trim();
        if (base === 16) txt = txt.replace(/^0x/i, "");
        const digits = { 2: /^[01]+$/, 8: /^[0-7]+$/, 10: /^-?\d+$/, 16: /^[0-9a-f]+$/i }[base];
        if (!digits.test(txt)) throw formatExc(v);
        if (base === 10) return parseIntLike(txt, target);
        // bases 2/8/16: o texto é o padrão de bits do tipo (FFFFFFFF em int = -1)
        let r = BigInt((base === 16 ? "0x" : base === 8 ? "0o" : "0b") + txt);
        if (r >= 1n << BigInt(bits)) throw overflow(target);
        if (signed) r = BigInt.asIntN(bits, r);
        return Number(r);
      });
    }
    return this.fn(target, [cs[0]], conv);
  }

  stringStatic(name, argNodes, sc, at) {
    const c = this.c, self = this;
    switch (name) {
      case "IsNullOrEmpty": case "IsNullOrWhiteSpace": {
        this.arity(argNodes, at, "string", name, 1);
        const cs = this.args(argNodes, sc);
        if (cs[0].t !== "string" && !isDyn(cs[0].t) && cs[0].t !== "null") this.err(argNodes[0].e, "CS1503", `Argumento 1: não é possível converter de ${tq(cs[0].t)} para "string"`);
        return this.fn("bool", cs, name === "IsNullOrEmpty" ? v => v === null || v === "" : v => v === null || /^\s*$/.test(v));
      }
      case "Join": {
        if (argNodes.length < 2) this.arity(argNodes, at, "string", name, 2);
        const cs = this.args(argNodes, sc);
        const sepT = cs[0].t;
        if (cs.length === 2 && isEnumerable(cs[1].t) && cs[1].t !== "string") {
          const et = elemTypeOf(cs[1].t);
          return this.fn("string", cs, (sep, coll) => { if (coll === null) throw exc("ArgumentNullException", "Value cannot be null. (Parameter 'values')"); return c.iterate(coll).items.map(v => self.str(v, et)).join(self.str(sep, sepT)); });
        }
        const types = cs.slice(1).map(x => x.t);
        return this.fn("string", cs, (sep, ...vals) => vals.map((v, i) => self.str(v, types[i])).join(self.str(sep, sepT)));
      }
      case "Concat": {
        const cs = this.args(argNodes, sc);
        if (cs.length === 1 && isEnumerable(cs[0].t) && cs[0].t !== "string") {
          const et = elemTypeOf(cs[0].t);
          return this.fn("string", cs, coll => c.iterate(coll).items.map(v => self.str(v, et)).join(""));
        }
        const types = cs.map(x => x.t);
        return this.fn("string", cs, (...vals) => vals.map((v, i) => self.str(v, types[i])).join(""));
      }
      case "Format": {
        if (argNodes.length < 1) this.arity(argNodes, at, "string", name, 1);
        const cs = this.args(argNodes, sc);
        const types = cs.slice(1).map(x => x.t);
        if (cs.length === 2 && isObjArray(cs[1].t)) return this.fn("string", cs, (f, arr) => self.composite(f, arr ? arr.data : [], arr ? arr.data.map(() => "dynamic") : []));
        return this.fn("string", cs, (f, ...vals) => self.composite(f, vals, types));
      }
      case "Compare": {
        if (argNodes.length < 2 || argNodes.length > 3) this.arity(argNodes, at, "string", name, 2);
        const cs = this.args(argNodes, sc);
        return this.fn("int", cs, (a, b, ic) => {
          const ignore = ic === true || (ic instanceof CsEnumVal && ic.name.endsWith("IgnoreCase"));
          if (ic instanceof CsEnumVal && ic.name.startsWith("Ordinal")) { const x = ignore ? a?.toUpperCase() : a, y = ignore ? b?.toUpperCase() : b; return x === y ? 0 : x < y ? -1 : 1; }
          return ignore ? compareStrings(a?.toLowerCase() ?? null, b?.toLowerCase() ?? null) : compareStrings(a, b);
        });
      }
      case "Equals": {
        const cs = this.args(argNodes, sc);
        return this.fn("bool", cs, (a, b, mode) => (mode instanceof CsEnumVal && mode.name.endsWith("IgnoreCase") ? a?.toLowerCase() === b?.toLowerCase() : a === b));
      }
      default: break;
    }
    this.missing(at, "string", name, ["Join", "Concat", "Format", "IsNullOrEmpty", "IsNullOrWhiteSpace", "Compare", "Equals", "Empty"], true);
  }

  charStatic(name, argNodes, sc, at) {
    const tests = { IsDigit: isDigit, IsNumber: isDigit, IsLetter: isLetter, IsLetterOrDigit: ch => isLetter(ch) || isDigit(ch), IsWhiteSpace: isWhite, IsUpper: isUpper, IsLower: isLower, IsPunctuation: isPunct, IsSymbol: ch => /^[\p{S}]$/u.test(ch), IsControl: ch => ch.charCodeAt(0) < 32 };
    const cs = this.args(argNodes, sc);
    if (tests[name]) {
      if (cs.length === 2) return this.fn("bool", cs, (s, i) => { if (i < 0 || i >= s.length) throw argOut(); return tests[name](s[i]); });
      this.arity(argNodes, at, "char", name, 1);
      if (cs[0].t !== "char" && !isDyn(cs[0].t)) this.err(argNodes[0].e, "CS1503", `Argumento 1: não é possível converter de ${tq(cs[0].t)} para "char"${cs[0].t === "string" ? " (use aspas simples: 'a', ou pegue uma letra com texto[0])" : ""}`);
      return this.fn("bool", cs, tests[name]);
    }
    if (name === "ToUpper" || name === "ToLower" || name === "ToUpperInvariant" || name === "ToLowerInvariant") {
      this.arity(argNodes, at, "char", name, 1);
      if (cs[0].t !== "char" && !isDyn(cs[0].t)) this.err(argNodes[0].e, "CS1503", `Argumento 1: não é possível converter de ${tq(cs[0].t)} para "char"`);
      return this.fn("char", cs, name.startsWith("ToUpper") ? ch => ch.toUpperCase() : ch => ch.toLowerCase());
    }
    if (name === "GetNumericValue") return this.fn("double", cs, ch => (isDigit(ch) ? Number(ch) : -1));
    if (name === "ToString") return this.fn("string", cs, ch => ch);
    if (name === "IsAsciiDigit") return this.fn("bool", cs, isDigit);
    this.missing(at, "char", name, Object.keys(tests).concat(["ToUpper", "ToLower", "GetNumericValue", "Parse", "TryParse"]), true);
  }

  arrayStatic(name, argNodes, sc, at) {
    const c = this.c, self = this;
    const first = argNodes[0] && argNodes[0].mod !== "ref" ? this.c.compileExpr(argNodes[0].e, sc) : null;
    const et = first ? elemTypeOf(first.t) : "dynamic";
    const rest = (from, exp = []) => argNodes.slice(from).map((a, i) => c.compileExpr(a.e, sc, exp[i] || null));
    const chkArr = a => { if (a === null || a === undefined) throw exc("ArgumentNullException", "Value cannot be null. (Parameter 'array')"); return a; };
    switch (name) {
      case "Sort": {
        if (argNodes.length === 2) {
          const [cmp] = rest(1, [lambdaT([et, et], "int")]);
          return this.gen("void", [first, cmp], function* (arr, f) { chkArr(arr); arr.data = yield* self.sortGen(arr.data, function* (a, b) { return yield* f.invoke([a, b]); }); });
        }
        if (argNodes.length === 3) {
          const [i0, n0] = rest(1, ["int", "int"]);
          return this.fn("void", [first, i0, n0], (arr, i, n) => {
            chkArr(arr);
            if (i < 0 || n < 0) throw exc("ArgumentOutOfRangeException", "Non-negative number required. (Parameter 'index')");
            if (i + n > arr.data.length) throw exc("ArgumentException", "Offset and length were out of bounds for the array or count is greater than the number of elements from index to the end of the source collection.");
            const part = arr.data.slice(i, i + n);
            self.sortSync(part, et);
            arr.data.splice(i, n, ...part);
          });
        }
        if (argNodes.length !== 1) this.unsupported(at, "essa forma de Array.Sort");
        return this.fn("void", [first], arr => { chkArr(arr); self.sortSync(arr.data, et); });
      }
      case "Reverse": return this.fn("void", [first, ...rest(1)], (arr, i, n) => { chkArr(arr); if (i === undefined) arr.data.reverse(); else { const part = arr.data.slice(i, i + n).reverse(); arr.data.splice(i, n, ...part); } });
      // IndexOf/LastIndexOf com início (e quantidade) procuram só no trecho pedido
      case "IndexOf": return this.fn("int", [first, ...rest(1)], (arr, v, i, n) => {
        const d = chkArr(arr).data, len = d.length;
        const st = i ?? 0;
        if (st < 0 || st > len) throw exc("ArgumentOutOfRangeException", "Index was out of range. Must be non-negative and less than or equal to the size of the collection. (Parameter 'startIndex')");
        const end = n === undefined ? len : st + n;
        if (n !== undefined && (n < 0 || end > len)) throw exc("ArgumentOutOfRangeException", "Count must be positive and count must refer to a location within the string/array/collection. (Parameter 'count')");
        for (let k = st; k < end; k++) if (valuesEqual(d[k], v)) return k;
        return -1;
      });
      case "LastIndexOf": return this.fn("int", [first, ...rest(1)], (arr, v, i, n) => {
        const d = chkArr(arr).data, len = d.length;
        if (len === 0) return -1;
        const st = i ?? len - 1;
        if (st < 0 || st >= len) throw exc("ArgumentOutOfRangeException", "Index was out of range. Must be non-negative and less than the size of the collection. (Parameter 'startIndex')");
        const low = n === undefined ? 0 : st - n + 1;
        if (n !== undefined && (n < 0 || low < 0)) throw exc("ArgumentOutOfRangeException", "Count must be positive and count must refer to a location within the string/array/collection. (Parameter 'count')");
        for (let k = st; k >= low; k--) if (valuesEqual(d[k], v)) return k;
        return -1;
      });
      case "Clear": return this.fn("void", [first, ...rest(1)], (arr, i = 0, n) => { chkArr(arr); const def = c.defaultValue(et); const end = n === undefined ? arr.data.length : i + n; for (let k = i; k < end; k++) arr.data[k] = def; });
      case "Fill": return this.fn("void", [first, ...rest(1)], (arr, v, i, k) => {
        chkArr(arr);
        if (i === undefined) { i = 0; k = arr.data.length; }
        if (i < 0 || i > arr.data.length) throw exc("ArgumentOutOfRangeException", "Index was out of range. Must be non-negative and less than or equal to the size of the collection. (Parameter 'startIndex')");
        if (k < 0 || i + k > arr.data.length) throw exc("ArgumentOutOfRangeException", "Count must be positive and count must refer to a location within the string/array/collection. (Parameter 'count')");
        for (let j = i; j < i + k; j++) arr.data[j] = copyVal(v); // struct: cada posição recebe a própria cópia
      });
      case "Copy": {
        const r = rest(1);
        return this.fn("void", [first, ...r], (src, a, b, d, e) => {
          chkArr(src);
          // copia a partir de uma foto da origem: funciona mesmo quando origem e destino se sobrepõem
          if (r.length === 2) { const dst = a, len = b; if (len > src.data.length || len > dst.data.length) throw exc("ArgumentException", "Source array was not long enough. Check the source index, length, and the array's lower bounds. (Parameter 'sourceArray')"); const snap = src.data.slice(0, len); for (let i = 0; i < len; i++) dst.data[i] = snap[i]; }
          else {
            const si = a, dst = b, di = d, len = e;
            if (si < 0 || di < 0 || len < 0) throw exc("ArgumentOutOfRangeException", "Non-negative number required.");
            if (si + len > src.data.length) throw exc("ArgumentException", "Source array was not long enough. Check the source index, length, and the array's lower bounds. (Parameter 'sourceArray')");
            if (di + len > dst.data.length) throw exc("ArgumentException", "Destination array was not long enough. Check the destination index, length, and the array's lower bounds. (Parameter 'destinationArray')");
            const snap = src.data.slice(si, si + len);
            for (let i = 0; i < len; i++) dst.data[di + i] = snap[i];
          }
        });
      }
      case "Resize": {
        const a = argNodes[0];
        if (a.mod !== "ref") this.err(a.e, "CS1620", 'O argumento 1 deve ser passado com a palavra-chave "ref"');
        const lv = c.compileLValue(a.e, sc);
        const ref = c.refOf(lv, a.e);
        const elemT = lv.t && lv.t.arr ? lv.t.arr : "dynamic";
        const [size] = rest(1, ["int"]);
        return this.fn("void", [ref, size], (r, n) => {
          if (n < 0) throw exc("ArgumentOutOfRangeException", "Non-negative number required. (Parameter 'newSize')");
          const old = r.get();
          const data = Array.from({ length: n }, () => c.defaultValue(elemT)); // struct: cada posição com o seu valor
          if (old) for (let i = 0; i < Math.min(n, old.data.length); i++) data[i] = old.data[i];
          r.set(new CsArray(elemT, data));
        });
      }
      case "Exists": case "Find": case "FindIndex": case "FindAll": case "TrueForAll": case "FindLast": case "FindLastIndex": {
        const [pred] = rest(1, [lambdaT([et], "bool")]);
        const rett = { Exists: "bool", TrueForAll: "bool", Find: et, FindLast: et, FindIndex: "int", FindLastIndex: "int", FindAll: { arr: et, dims: 1 } }[name];
        return this.gen(rett, [first, pred], function* (arr, f) {
          chkArr(arr);
          const items = arr.data;
          const test = function* (v) { return yield* f.invoke([v]); };
          switch (name) {
            case "Exists": for (const v of items) if (yield* test(v)) return true; return false;
            case "TrueForAll": for (const v of items) if (!(yield* test(v))) return false; return true;
            case "Find": for (const v of items) if (yield* test(v)) return v; return c.defaultValue(et);
            case "FindLast": for (let i = items.length - 1; i >= 0; i--) if (yield* test(items[i])) return items[i]; return c.defaultValue(et);
            case "FindIndex": for (let i = 0; i < items.length; i++) if (yield* test(items[i])) return i; return -1;
            case "FindLastIndex": for (let i = items.length - 1; i >= 0; i--) if (yield* test(items[i])) return i; return -1;
            default: { const out = []; for (const v of items) if (yield* test(v)) out.push(v); return new CsArray(et, out); }
          }
        });
      }
      case "ForEach": {
        const [act] = rest(1, [lambdaT([et], "void")]);
        return this.gen("void", [first, act], function* (arr, f) { for (const v of chkArr(arr).data.slice()) yield* f.invoke([v]); });
      }
      case "BinarySearch": return this.fn("int", [first, ...rest(1)], (arr, v) => {
        let lo = 0, hi = chkArr(arr).data.length - 1;
        while (lo <= hi) { const mid = (lo + hi) >> 1; const cmp = compareValues(arr.data[mid], v); if (cmp === 0) return mid; if (cmp < 0) lo = mid + 1; else hi = mid - 1; }
        return ~lo;
      });
      case "Empty": return this.fn({ arr: "dynamic", dims: 1 }, [], () => new CsArray("dynamic", []));
      default: break;
    }
    this.missing(at, "Array", name, ["Sort", "Reverse", "IndexOf", "LastIndexOf", "Resize", "Copy", "Clear", "Fill", "Exists", "Find", "FindIndex", "FindAll", "ForEach", "TrueForAll", "BinarySearch"], true);
  }

  // ordenação estável do .NET para List.Sort/Array.Sort de tipos simples
  sortSync(data, et) {
    const cmp = (a, b) => compareValues(a, b);
    if (data.some(v => v instanceof CsObject)) {
      const cm = data.find(v => v instanceof CsObject);
      const m = this.findCompareTo(cm.cls);
      if (!m) throw exc("InvalidOperationException", "Failed to compare two elements in the array.");
      data.sort((a, b) => this.c.invokeSync(m, a, [b]));
      return;
    }
    void et;
    data.sort(cmp);
  }
  findCompareTo(cls) {
    for (let c = cls; c; c = c.base) { const m = (c.methods.get("CompareTo") || [])[0]; if (m) return m; }
    return null;
  }
  *sortGen(data, cmpGen) {
    // merge sort com comparação que pode chamar código do aluno
    if (data.length < 2) return data.slice();
    const mid = data.length >> 1;
    const a = yield* this.sortGen(data.slice(0, mid), cmpGen), b = yield* this.sortGen(data.slice(mid), cmpGen);
    const out = [];
    let i = 0, j = 0;
    while (i < a.length && j < b.length) { if ((yield* cmpGen(a[i], b[j])) <= 0) out.push(a[i++]); else out.push(b[j++]); }
    while (i < a.length) out.push(a[i++]);
    while (j < b.length) out.push(b[j++]);
    return out;
  }

  // ------------------------------------------------------------ new
  newBuiltin(t, argNodes, sc, node) {
    const c = this.c, self = this;
    const n = argNodes.length;
    const cs = () => this.args(argNodes, sc);
    if (t && t.gen) {
      const [a0, a1] = t.args;
      switch (t.gen) {
        case "List": {
          const args = cs();
          if (n === 1 && isEnumerable(args[0].t) && !isNumLike(args[0].t)) return this.fn(t, args, src => new CsList(a0, Array.from(c.iterate(src).items, copyVal))); // cópia: a lista nova não mexe na origem
          if (n === 1) return this.fn(t, [c.coerce(args[0], "int", argNodes[0].e)], cap => { if (cap < 0) throw exc("ArgumentOutOfRangeException", "Non-negative number required. (Parameter 'capacity')"); return new CsList(a0); });
          this.arity(argNodes, node, "List", "List", 0, 1);
          return c.E(t, () => new CsList(a0));
        }
        case "Dictionary": {
          const args = cs();
          const sorted = !!t.sorted;
          return this.fn(t, args, src => {
            const d = new CsDict(a0, a1); d.sorted = sorted;
            if (src instanceof CsDict) for (const [k, e] of src.map) d.map.set(k, { k: e.k, v: e.v });
            return d;
          });
        }
        case "HashSet": {
          const args = cs();
          const sorted = !!t.sorted;
          if (n === 1 && isEnumerable(args[0].t)) return this.fn(t, args, src => { const s = new CsSet(a0, sorted); for (const v of c.iterate(src).items) s.add(v); return s; });
          return c.E(t, () => new CsSet(a0, sorted));
        }
        case "Queue": case "Stack": {
          const args = cs();
          const K = t.gen === "Queue" ? CsQueue : CsStack;
          if (n === 1 && isEnumerable(args[0].t)) return this.fn(t, args, src => { const q = new K(a0); q.items = Array.from(c.iterate(src).items, copyVal); return q; });
          return c.E(t, () => new K(a0));
        }
        case "KeyValuePair": {
          const args = cs();
          return this.fn(t, args, (k, v) => new CsKeyValue(k, v, a0, a1));
        }
        default: this.unsupported(node, `new ${typeName(t)}`);
      }
    }
    switch (t) {
      case "StringBuilder": { const args = cs(); return this.fn(t, args.slice(0, 1), s => new CsStringBuilder(typeof s === "string" ? s : "")); }
      case "Random": { const args = cs(); return this.fn(t, args, seed => new CsRandom(seed)); }
      case "DateTime": {
        const args = cs();
        if (args.length !== 0 && args.length !== 3 && args.length !== 6 && args.length !== 7) this.unsupported(node, "essa forma de new DateTime");
        return this.fn(t, args, (y = 1, mo = 1, d = 1, h = 0, mi = 0, s = 0, ms = 0) => {
          if (y < 1 || y > 9999 || mo < 1 || mo > 12 || d < 1 || d > new Date(2000 + (y % 400), mo, 0).getDate()) throw exc("ArgumentOutOfRangeException", "Year, Month, and Day parameters describe an un-representable DateTime.");
          if (h < 0 || h > 23 || mi < 0 || mi > 59 || s < 0 || s > 59) throw exc("ArgumentOutOfRangeException", "Hour, Minute, and Second parameters describe an un-representable DateTime.");
          if (ms < 0 || ms > 999) throw exc("ArgumentOutOfRangeException", "Valid values are between 0 and 999, inclusive. (Parameter 'millisecond')");
          // milissegundos incluídos (new DateTime(2024,1,2,3,4,5,678).Millisecond é 678)
          const dt = new Date(2000, 0, 1); dt.setFullYear(y, mo - 1, d); dt.setHours(h, mi, s, ms); return new CsDateTime(dt);
        });
      }
      case "TimeSpan": {
        const args = cs();
        return this.fn(t, args, (...v) => {
          if (v.length === 3) return new CsTimeSpan(((v[0] * 60 + v[1]) * 60 + v[2]) * 1000);
          if (v.length === 4) return new CsTimeSpan((((v[0] * 24 + v[1]) * 60 + v[2]) * 60 + v[3]) * 1000);
          if (v.length === 5) return new CsTimeSpan((((v[0] * 24 + v[1]) * 60 + v[2]) * 60 + v[3]) * 1000 + v[4]);
          return new CsTimeSpan((v[0] || 0) / 10000);
        });
      }
      case "string": {
        const args = cs();
        if (n === 2) return this.fn("string", args, (ch, k) => { if (k < 0) throw exc("ArgumentOutOfRangeException", "Non-negative number required. (Parameter 'count')"); return ch.repeat(k); });
        if (n === 1) return this.fn("string", args, arr => (arr ? arr.data.join("") : ""));
        if (n === 3) return this.fn("string", args, (arr, i, k) => arr.data.slice(i, i + k).join(""));
        this.arity(argNodes, node, "string", "string", 1, 3);
        break;
      }
      case "object": return c.E("object", () => new CsObject({ name: "System.Object", fields: new Map(), props: new Map(), methods: new Map(), fieldOrder: [] }));
      default: break;
    }
    if (typeof t === "string" && EXC_TYPES.has(t)) {
      const args = cs();
      const def = { Exception: "Exception of type 'System.Exception' was thrown.", FormatException: "One of the identified items was in an invalid format.", InvalidOperationException: "Operation is not valid due to the current state of the object.", ArgumentException: "Value does not fall within the expected range.", NotImplementedException: "The method or operation is not implemented.", DivideByZeroException: "Attempted to divide by zero.", ArgumentNullException: "Value cannot be null.", ArgumentOutOfRangeException: "Specified argument was out of the range of valid values.", IndexOutOfRangeException: "Index was outside the bounds of the array.", OverflowException: "Arithmetic operation resulted in an overflow.", KeyNotFoundException: "The given key was not present in the dictionary." }[t] || `Exception of type 'System.${t}' was thrown.`;
      return this.fn(t, args, (msg, inner) => {
        let m = msg ?? def;
        if ((t === "ArgumentException" || t === "ArgumentOutOfRangeException" || t === "ArgumentNullException") && args.length === 2 && typeof inner === "string") m = `${msg} (Parameter '${inner}')`;
        if (t === "ArgumentNullException" && args.length === 1) m = `Value cannot be null. (Parameter '${msg}')`;
        return new CsException(t, m);
      });
    }
    if (typeof t === "string" && isNumLike(t) || t === "bool") { this.arity(argNodes, node, typeName(t), typeName(t), 0); const v = c.defaultValue(t); return c.E(t, () => v); }
    if (t && t.arr) this.err(node, "CS1586", "A criação de matriz deve ter o tamanho da matriz ou o inicializador de matriz");
    this.unsupported(node, t && t.typeParam ? "new T() dentro de um tipo genérico" : `new ${typeName(t)}`);
  }

  // ------------------------------------------------------------ membros de instância
  kindOf(t) {
    if (!t) return null;
    if (t === "string") return "string";
    if (t === "char") return "char";
    if (t === "bool") return "bool";
    if (typeof t === "string" && isNumeric(t)) return "num";
    if (t.arr) return "array";
    if (t.tuple) return "tuple";
    if (t.gen) return { List: "list", Dictionary: "dict", HashSet: "set", Queue: "queue", Stack: "stack", KeyValuePair: "kv" }[t.gen] || "seq";
    if (t.nullable) return "nullable";
    if (t.en) return "enum";
    if (t.cls) return "object";
    if (t.fn) return "fn";
    if (t === "StringBuilder") return "sb";
    if (t === "Type") return "type";
    if (t === "Random") return "random";
    if (t === "DateTime") return "datetime";
    if (t === "TimeSpan") return "timespan";
    if (t === "ConsoleKeyInfo") return "keyinfo";
    if (typeof t === "string" && EXC_TYPES.has(t)) return "exception";
    return null;
  }
  kindOfValue(v) {
    if (typeof v === "string") return v.length === 1 ? "char" : "string";
    if (typeof v === "number" || v instanceof CsDecimal) return "num";
    if (v instanceof CsTuple) return "tuple";
    if (typeof v === "boolean") return "bool";
    if (v instanceof CsArray) return "array";
    if (v instanceof CsList) return "list";
    if (v instanceof CsDict) return "dict";
    if (v instanceof CsSet) return "set";
    if (v instanceof CsQueue) return "queue";
    if (v instanceof CsStack) return "stack";
    if (v instanceof CsSeq) return "seq";
    if (v instanceof CsKeyValue) return "kv";
    if (v instanceof CsStringBuilder) return "sb";
    if (v instanceof CsRandom) return "random";
    if (v instanceof CsDateTime) return "datetime";
    if (v instanceof CsTimeSpan) return "timespan";
    if (v instanceof CsEnumVal) return "enum";
    if (v instanceof CsException) return "exception";
    if (v instanceof CsKeyInfo) return "keyinfo";
    if (v instanceof CsType) return "type";
    if (v instanceof CsObject) return "object";
    return null;
  }
  ownerName(t) { return typeName(t); }

  // propriedades de instância: { t, get(v) }
  propOf(kind, t, name) {
    const et = elemTypeOf(t);
    const self = this;
    switch (kind) {
      case "tuple": {
        // tupla guardada em dynamic: t.Item1, t.Item2...
        const m = /^Item([1-9][0-9]*)$/.exec(name);
        if (m) { const i = +m[1] - 1; return { t: "dynamic", get: v => { if (i >= v.items.length) throw exc("InvalidOperationException", `'${name}' não existe nesta tupla`); return v.items[i]; } }; }
        break;
      }
      case "string": if (name === "Length") return { t: "int", get: v => v.length }; break;
      case "array":
        if (name === "Length") return { t: "int", get: v => v.data.length };
        if (name === "Rank") return { t: "int", get: v => v.dims.length };
        if (name === "LongLength") return { t: "long", get: v => v.data.length };
        break;
      case "list":
        if (name === "Count") return { t: "int", get: v => v.items.length };
        if (name === "Capacity") return { t: "int", get: v => Math.max(4, v.items.length) };
        break;
      case "dict":
        if (name === "Count") return { t: "int", get: v => v.map.size };
        // Keys/Values são "janelas" do dicionário: guardadas numa variável, mostram o conteúdo atual
        if (name === "Keys" || name === "Values") {
          const isK = name === "Keys";
          return {
            t: { gen: "IEnumerable", args: [t.args[isK ? 0 : 1]], dictView: true },
            get: v => { const q = LazySeq.stream(isK ? v.keyType : v.valType, () => self.dictEntries(v).map(e => (isK ? e.k : e.v))); q.viewOf = v; return q; },
          };
        }
        break;
      case "seq":
        if (t && t.gen === "IGrouping" && name === "Key") return { t: t.args[1], get: v => v.key };
        if (t && t.dictView && name === "Count") return { t: "int", get: v => (v.viewOf ? v.viewOf.map.size : v.items.length) };
        break;
      case "set": case "queue": case "stack":
        if (name === "Count") return { t: "int", get: v => (v instanceof CsSet ? v.size : v.items.length) };
        break;
      case "kv":
        if (name === "Key") return { t: t.args ? t.args[0] : "dynamic", get: v => v.Key };
        if (name === "Value") return { t: t.args ? t.args[1] : "dynamic", get: v => v.Value };
        break;
      case "nullable":
        if (name === "HasValue") return { t: "bool", get: v => v !== null && v !== undefined, nullOk: true };
        if (name === "Value") return { t: t.nullable, get: v => { if (v === null || v === undefined) throw exc("InvalidOperationException", "Nullable object must have a value."); return v; }, nullOk: true };
        break;
      case "sb": if (name === "Length") return { t: "int", get: v => v.s.length }; break;
      case "datetime": {
        const g = { Year: d => d.getFullYear(), Month: d => d.getMonth() + 1, Day: d => d.getDate(), Hour: d => d.getHours(), Minute: d => d.getMinutes(), Second: d => d.getSeconds(), Millisecond: d => d.getMilliseconds(), DayOfYear: d => Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 86400000) }[name];
        if (g) return { t: "int", get: v => g(v.d) };
        if (name === "DayOfWeek") { const en = this.c.enums.get("DayOfWeek"); return { t: { en }, get: v => enumValue(en, v.d.getDay()) }; }
        if (name === "Date") return { t: "DateTime", get: v => new CsDateTime(new Date(v.d.getFullYear(), v.d.getMonth(), v.d.getDate())) };
        if (name === "Ticks") return { t: "long", get: v => dotnetTicks(v.d) };
        break;
      }
      case "timespan": {
        const g = { TotalMilliseconds: ms => ms, TotalSeconds: ms => ms / 1000, TotalMinutes: ms => ms / 60000, TotalHours: ms => ms / 3600000, TotalDays: ms => ms / 86400000 }[name];
        if (g) return { t: "double", get: v => g(v.ms) };
        const h = { Days: ms => Math.trunc(ms / 86400000), Hours: ms => Math.trunc(ms / 3600000) % 24, Minutes: ms => Math.trunc(ms / 60000) % 60, Seconds: ms => Math.trunc(ms / 1000) % 60, Milliseconds: ms => Math.trunc(ms) % 1000 }[name];
        if (h) return { t: "int", get: v => h(v.ms) };
        break;
      }
      case "exception":
        if (name === "Message") return { t: "string", get: v => (v instanceof CsObject ? v.f.Message : v.message) };
        if (name === "StackTrace") return { t: "string", get: v => `   at Program.Main() in ${v.file || "Program.cs"}:line ${v.line || 0}` };
        if (name === "InnerException") return { t: "Exception", get: v => (v instanceof CsObject ? v.f.InnerException ?? null : v.inner ? v.inner.obj || v.inner : null) };
        if (name === "Source") return { t: "string", get: () => "Aula" };
        break;
      case "type":
        if (name === "Name") return { t: "string", get: v => v.name };
        if (name === "Namespace") return { t: "string", get: v => v.ns };
        break;
      case "keyinfo":
        if (name === "KeyChar") return { t: "char", get: v => v.keyChar };
        if (name === "Key") return { t: "dynamic", get: v => v.keyChar };
        break;
      default: break;
    }
    return null;
  }

  instanceMember(obj, name, node) {
    const c = this.c;
    let kind = this.kindOf(obj.t);
    if (kind === null && isDyn(obj.t)) {
      // tipo desconhecido: resolve em tempo de execução
      const self = this;
      return c.mapE(obj, "dynamic", v => {
        if (v === null || v === undefined) throw nullRef();
        if (v instanceof CsObject) { if (name in v.f) return v.f[name]; throw exc("InvalidOperationException", `Membro ${name} não encontrado.`); }
        const k = self.kindOfValue(v);
        const p = self.propOf(k, null, name);
        if (!p) throw exc("InvalidOperationException", `Membro ${name} não encontrado em ${c.runtimeTypeName(v)}.`);
        return p.get(v);
      });
    }
    // FullName de tipos genéricos tem o nome do assembly: só o servidor reproduz
    if (kind === "type" && name === "FullName") this.unsupported(node, "Type.FullName");
    const p = this.propOf(kind, obj.t, name);
    if (p) {
      const get = p.get, nullOk = p.nullOk;
      return c.mapE(obj, p.t, v => { if (!nullOk && (v === null || v === undefined)) throw nullRef(); return get(v); });
    }
    const methods = this.methodNames(kind);
    if (methods.includes(name)) this.err(node, "CS0428", `Não é possível converter o grupo de métodos ${Q(name)} no tipo não delegado. Você pretendia invocar o método? (faltou o "()")`);
    const known = [...this.propNames(kind), ...methods];
    if (name === "Lenght" || name === "lenght" || name === "Lengh") this.err(node, "CS1061", `${tq(obj.t)} não contém uma definição para ${Q(name)}. Você quis dizer "Length"?`);
    if (kind === "array" && name === "Count") this.err(node, "CS0428", `Para vetores use .Length (ou .Count() com LINQ). ${tq(obj.t)} não tem a propriedade "Count"`);
    if (kind === "list" && name === "Length") this.err(node, "CS1061", `${tq(obj.t)} não contém uma definição para "Length". Em listas use .Count`);
    if (kind === "string" && name === "Count") this.err(node, "CS0428", `Para textos use .Length. "string" não tem a propriedade "Count"`);
    this.missing(node, typeName(obj.t), name, known, false);
  }

  propNames(kind) {
    return {
      string: ["Length"], array: ["Length", "Rank"], list: ["Count", "Capacity"], dict: ["Count", "Keys", "Values"], set: ["Count"], queue: ["Count"], stack: ["Count"],
      kv: ["Key", "Value"], nullable: ["HasValue", "Value"], sb: ["Length"], datetime: ["Year", "Month", "Day", "Hour", "Minute", "Second", "DayOfWeek", "Date"],
      timespan: ["TotalSeconds", "TotalMinutes", "TotalHours", "TotalDays", "TotalMilliseconds", "Days", "Hours", "Minutes", "Seconds", "Milliseconds"], exception: ["Message", "StackTrace"], keyinfo: ["KeyChar", "Key"], type: ["Name", "Namespace"],
    }[kind] || [];
  }
  methodNames(kind) {
    const linq = ["Where", "Select", "OrderBy", "OrderByDescending", "ThenBy", "ThenByDescending", "First", "FirstOrDefault", "Last", "LastOrDefault", "Single", "SingleOrDefault", "Any", "All", "Count", "Sum", "Average", "Min", "Max", "Contains", "Distinct", "Reverse", "Take", "Skip", "TakeWhile", "SkipWhile", "ToList", "ToArray", "ToDictionary", "ToHashSet", "Concat", "Aggregate", "ElementAt", "ElementAtOrDefault", "SequenceEqual", "Append", "Prepend", "Union", "Intersect", "Except", "MinBy", "MaxBy", "DistinctBy", "Chunk", "GroupBy", "SelectMany", "Zip", "DefaultIfEmpty", "LongCount", "Order", "OrderDescending"];
    const m = {
      string: ["ToUpper", "ToLower", "ToUpperInvariant", "ToLowerInvariant", "Trim", "TrimStart", "TrimEnd", "Contains", "StartsWith", "EndsWith", "IndexOf", "LastIndexOf", "Substring", "Replace", "Split", "Insert", "Remove", "PadLeft", "PadRight", "ToCharArray", "Equals", "CompareTo", "ToString", "IndexOfAny", "Count", "Reverse", "Any", "All", "Where", "Select", "First", "Last", "Distinct", "ToList", "ToArray", "OrderBy", "Concat", "Sum", "Max", "Min", "Take", "Skip", "GetHashCode", "Clone", "ElementAt"],
      list: ["Add", "AddRange", "Insert", "InsertRange", "Remove", "RemoveAt", "RemoveAll", "RemoveRange", "Clear", "Contains", "IndexOf", "LastIndexOf", "Sort", "Reverse", "ToArray", "Find", "FindAll", "FindIndex", "FindLast", "FindLastIndex", "Exists", "TrueForAll", "ForEach", "ConvertAll", "GetRange", "CopyTo", "BinarySearch", ...linq],
      array: ["GetLength", "GetUpperBound", "GetLowerBound", "Clone", "CopyTo", ...linq],
      dict: ["Add", "Remove", "ContainsKey", "ContainsValue", "TryGetValue", "Clear", "TryAdd", "GetValueOrDefault", ...linq],
      set: ["Add", "Remove", "Contains", "Clear", "UnionWith", "IntersectWith", "ExceptWith", "SymmetricExceptWith", "IsSubsetOf", "IsSupersetOf", "Overlaps", "SetEquals", ...linq],
      queue: ["Enqueue", "Dequeue", "Peek", "TryDequeue", "TryPeek", "Contains", "Clear", ...linq],
      stack: ["Push", "Pop", "Peek", "TryPop", "TryPeek", "Contains", "Clear", ...linq],
      seq: linq,
      sb: ["Append", "AppendLine", "AppendFormat", "Insert", "Remove", "Replace", "Clear", "ToString"],
      random: ["Next", "NextDouble", "NextInt64", "Shuffle", "GetItems"],
      datetime: ["AddDays", "AddHours", "AddMinutes", "AddSeconds", "AddMonths", "AddYears", "AddMilliseconds", "ToString", "ToShortDateString", "ToLongDateString", "ToShortTimeString", "ToLongTimeString", "Subtract", "CompareTo", "Equals"],
      timespan: ["ToString", "Add", "Subtract"],
      num: ["ToString", "CompareTo", "Equals", "GetHashCode"],
      tuple: ["ToString", "CompareTo", "Equals", "GetHashCode"],
      char: ["ToString", "CompareTo", "Equals", "GetHashCode"],
      bool: ["ToString", "CompareTo", "Equals", "GetHashCode"],
      enum: ["ToString", "HasFlag", "CompareTo", "Equals", "GetHashCode"],
      nullable: ["GetValueOrDefault", "ToString", "Equals"],
      exception: ["ToString", "GetType"],
      object: ["ToString", "Equals", "GetHashCode", "GetType"],
      kv: ["ToString", "Deconstruct"],
      keyinfo: [],
      type: ["ToString", "Equals", "GetHashCode"],
    }[kind] || [];
    return m;
  }

  instanceLV(obj, name, node) {
    const kind = this.kindOf(obj.t);
    if (kind === "sb" && name === "Length") {
      const os = obj.s, og = obj.g;
      const lv = { t: "int", name, node, getS: o => o.s.length, setS: (o, v) => { o.s = v < o.s.length ? o.s.slice(0, v) : o.s.padEnd(v, "\0"); } };
      if (os) lv.prepS = os; else lv.prepG = og;
      return lv;
    }
    if (kind === "list" && name === "Capacity") {
      const os = obj.s;
      return { t: "int", name, node, prepS: os || (() => null), getS: o => o.items.length, setS: () => {} };
    }
    const p = this.propOf(kind, obj.t, name);
    if (p) this.err(node, "CS0200", `A propriedade ou o indexador ${Q(typeName(obj.t) + "." + name)} não pode ser atribuído, pois é somente leitura`);
    this.instanceMember(obj, name, node);
  }

  dictEntries(d) {
    const entries = [...d.map.values()];
    if (d.sorted) entries.sort((a, b) => compareValues(a.k, b.k));
    return entries;
  }

  // ------------------------------------------------------------ chamadas de instância
  instanceCall(obj, name, argNodes, sc, node, expected) {
    const c = this.c;
    let kind = this.kindOf(obj.t);
    const t = obj.t;
    if (kind === null) {
      if (isDyn(t)) return this.dynamicCall(obj, name, argNodes, sc, node);
      this.err(node, "CS1061", `${tq(t)} não contém uma definição para ${Q(name)}`);
    }
    // métodos de object em todos os tipos
    if (name === "ToString" && !["num", "datetime", "sb", "enum", "nullable", "timespan"].includes(kind)) {
      if (argNodes.length) { if (kind === "char" || kind === "string") { this.args(argNodes, sc); } else this.arity(argNodes, node, typeName(t), name, 0); }
      const self = this;
      return c.mapE(obj, "string", v => { if (v === null || v === undefined) throw nullRef(); return self.str(v, t); });
    }
    if (name === "GetType") {
      this.arity(argNodes, node, typeName(t), name, 0);
      return c.getTypeOf(obj, node);
    }
    if (name === "GetHashCode") return c.mapE(obj, "int", v => (v instanceof CsDecimal ? v.v | 0 : typeof v === "number" ? v | 0 : typeof v === "string" ? [...v].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 0) : 0));
    if (name === "Equals" && ["object", "tuple", "num", "char", "bool", "enum", "kv", "datetime", "timespan", "array", "list", "dict", "set", "exception", "keyinfo", "random", "sb", "type"].includes(kind)) {
      this.arity(argNodes, node, typeName(t), name, 1);
      const [a] = this.args(argNodes, sc);
      // ('a', 1).Equals(("a", 1)) é false: (char, int) e (string, int) são tipos diferentes
      if (kind === "tuple" && a.t && a.t.tuple && !sameType(t, a.t)) return this.fn("bool", [obj, a], () => false);
      // elemento com Equals próprio (classe/struct do aluno): o navegador não chama esse Equals aqui
      if (kind === "tuple") {
        const hasEq = tt => tt && (tt.tuple ? tt.tuple.some(hasEq) : tt.cls ? !!this.findEquals(tt.cls) : false);
        if (hasEq(t)) this.unsupported(node, "Equals de tupla com elemento que tem Equals próprio");
      }
      if (kind === "object") {
        const m = this.findEquals(t.cls);
        if (m) return c.callUserMethods([m], obj, { args: argNodes, line: node.line, col: node.col }, sc, "Equals", {});
      }
      const conv = isNumLike(t) && isNumLike(a.t) ? (x => (typeof x === "string" && x.length === 1 && t !== "char" ? x.charCodeAt(0) : x)) : x => x;
      return this.fn("bool", [obj, a], (v, w) => { if (v === null || v === undefined) throw nullRef(); return valuesEqual(v, conv(w)); });
    }
    if (name === "CompareTo" && ["num", "char", "bool", "enum", "datetime", "timespan", "string", "tuple"].includes(kind)) {
      this.arity(argNodes, node, typeName(t), name, 1);
      const [a] = this.args(argNodes, sc);
      return this.fn("int", [obj, a], (v, w) => (kind === "string" ? compareStrings(v, w) : compareValues(v, w)));
    }
    const LINQ_KINDS = ["array", "list", "dict", "set", "queue", "stack", "seq", "string"];
    switch (kind) {
      case "string": { const r = this.stringCall(obj, name, argNodes, sc, node); if (r) return r; break; }
      case "list": { const r = this.listCall(obj, name, argNodes, sc, node); if (r) return r; break; }
      case "array": { const r = this.arrayCall(obj, name, argNodes, sc, node); if (r) return r; break; }
      case "dict": { const r = this.dictCall(obj, name, argNodes, sc, node); if (r) return r; break; }
      case "set": case "queue": case "stack": { const r = this.collCall(kind, obj, name, argNodes, sc, node); if (r) return r; break; }
      case "sb": { const r = this.sbCall(obj, name, argNodes, sc, node); if (r) return r; break; }
      case "random": { const r = this.randomCall(obj, name, argNodes, sc, node); if (r) return r; break; }
      case "datetime": case "timespan": { const r = this.dateCall(kind, obj, name, argNodes, sc, node); if (r) return r; break; }
      case "num": case "enum": case "nullable": {
        const r = this.valueCall(kind, obj, name, argNodes, sc, node); if (r) return r; break;
      }
      case "fn":
        if (name === "Invoke") return c.callDelegate(obj, { callee: node.callee, args: argNodes, line: node.line, col: node.col }, sc, "delegate");
        break;
      default: break;
    }
    if (LINQ_KINDS.includes(kind)) { const r = this.linqCall(obj, name, argNodes, sc, node, expected); if (r) return r; }
    const known = this.methodNames(kind);
    if (kind === "array" && (name === "Add" || name === "Remove")) this.err(node.callee || node, "CS1061", `${tq(t)} não contém uma definição para ${Q(name)}: vetores têm tamanho fixo. Use List<${typeName(t.arr)}> para adicionar e remover`);
    if (kind === "string" && name === "Length") this.err(node.callee || node, "CS1955", `O membro não invocável "string.Length" não pode ser usado como um método (tire os parênteses: .Length)`);
    if ((kind === "list" || kind === "array") && (name === "Count" && kind === "list")) this.err(node.callee || node, "CS1955", `O membro não invocável "Count" não pode ser usado como um método (tire os parênteses: .Count)`);
    if (this.propNames(kind).includes(name)) this.err(node.callee || node, "CS1955", `O membro não invocável ${Q(typeName(t) + "." + name)} não pode ser usado como um método (tire os parênteses)`);
    this.missing(node.callee || node, typeName(t), name, known, false);
  }

  findEquals(cls) {
    for (let c = cls; c; c = c.base) { const m = (c.methods.get("Equals") || []).find(x => x.params.length === 1); if (m) return m; }
    return null;
  }

  dynamicCall(obj, name, argNodes, sc, node) {
    const self = this, c = this.c;
    const cs = this.args(argNodes, sc);
    if (name === "ToString") return this.fn("string", [obj, ...cs], (v, f) => { if (v === null || v === undefined) throw nullRef(); return f !== undefined ? c.fmt(v, Number.isInteger(v) ? "int" : "double", f) : self.str(v); });
    if (name === "Equals") return this.fn("bool", [obj, ...cs], (v, w) => valuesEqual(v, w));
    if (name === "GetHashCode") return this.fn("int", [obj], () => 0);
    if (name === "GetType") this.unsupported(node, "GetType() em dynamic/object");
    if (name === "CompareTo") return this.fn("int", [obj, ...cs], (v, w) => compareValues(v, w));
    return c.E("dynamic", null, function* (fr) {
      const v = obj.s ? obj.s(fr) : yield* obj.g(fr);
      if (v === null || v === undefined) throw nullRef();
      if (v instanceof CsObject) {
        const ms = c.findMethods(v.cls, name).filter(m => m.params.length === cs.length);
        if (!ms.length) throw exc("InvalidOperationException", `Método ${name} não encontrado em ${v.cls.name}.`);
        const vals = [];
        for (const a of cs) vals.push(a.s ? a.s(fr) : yield* a.g(fr));
        return yield* c.invoke(c.dispatch(v, ms[0]), v, vals);
      }
      throw exc("InvalidOperationException", `Chamada ${name} em valor do tipo object não suportada: converta para o tipo certo primeiro, ex.: ((int)x).`);
    });
  }

  stringCall(obj, name, argNodes, sc, node) {
    const c = this.c, self = this;
    const n = argNodes.length;
    const S = (t, cs, f) => this.fn(t, [obj, ...cs], (s, ...a) => { if (s === null || s === undefined) throw nullRef(); return f(s, ...a); });
    const A = (exp) => this.args(argNodes, sc, exp);
    const cmpMode = v => v instanceof CsEnumVal && v.name.endsWith("IgnoreCase");
    const chkStr = (cs, idx = 0) => { const x = cs[idx]; if (x && x.t !== "string" && x.t !== "char" && !isDyn(x.t) && x.t !== "null") this.err(argNodes[idx].e, "CS1503", `Argumento ${idx + 1}: não é possível converter de ${tq(x.t)} para "string"`); };
    switch (name) {
      case "ToUpper": case "ToUpperInvariant": return S("string", A(), s => s.toUpperCase());
      case "ToLower": case "ToLowerInvariant": return S("string", A(), s => s.toLowerCase());
      case "Trim": case "TrimStart": case "TrimEnd": {
        const cs = A();
        return S("string", cs, (s, ...chars) => {
          const set = chars.length ? chars.flatMap(x => (x instanceof CsArray ? x.data : [x])) : null;
          const isTrim = ch => (set ? set.includes(ch) : /\s/.test(ch));
          let a = 0, b = s.length;
          if (name !== "TrimEnd") while (a < b && isTrim(s[a])) a++;
          if (name !== "TrimStart") while (b > a && isTrim(s[b - 1])) b--;
          return s.slice(a, b);
        });
      }
      case "Contains": {
        this.arity(argNodes, node, "string", name, 1, 2);
        const cs = A(); chkStr(cs);
        return S("bool", cs, (s, x, mode) => { if (x === null) throw exc("ArgumentNullException", "Value cannot be null. (Parameter 'value')"); return cmpMode(mode) ? s.toLowerCase().includes(x.toLowerCase()) : s.includes(x); });
      }
      case "StartsWith": case "EndsWith": {
        this.arity(argNodes, node, "string", name, 1, 2);
        const cs = A(); chkStr(cs);
        const f = name === "StartsWith" ? (s, x) => s.startsWith(x) : (s, x) => s.endsWith(x);
        return S("bool", cs, (s, x, mode) => (cmpMode(mode) ? f(s.toLowerCase(), x.toLowerCase()) : f(s, x)));
      }
      case "IndexOf": case "LastIndexOf": {
        this.arity(argNodes, node, "string", name, 1, 3);
        const cs = A();
        return S("int", cs, (s, x, start, count) => {
          if (start instanceof CsEnumVal) { const ic = cmpMode(start); s = ic ? s.toLowerCase() : s; x = ic ? x.toLowerCase() : x; start = undefined; }
          if (start !== undefined && (start < 0 || start > s.length)) throw exc("ArgumentOutOfRangeException", "Index was out of range. Must be non-negative and less than or equal to the size of the collection. (Parameter 'startIndex')");
          if (count instanceof CsEnumVal) { const ic = cmpMode(count); s = ic ? s.toLowerCase() : s; x = ic ? x.toLowerCase() : x; count = undefined; }
          if (name === "IndexOf") {
            const st = start ?? 0;
            if (count === undefined) return s.indexOf(x, st);
            if (count < 0 || st + count > s.length) throw exc("ArgumentOutOfRangeException", "Count must be positive and count must refer to a location within the string/array/collection. (Parameter 'count')");
            // a palavra inteira precisa caber no trecho [start, start+count)
            return s.slice(0, st + count).indexOf(x, st);
          }
          return start === undefined ? s.lastIndexOf(x) : s.lastIndexOf(x, start);
        });
      }
      case "IndexOfAny": {
        const cs = A();
        return S("int", cs, (s, arr) => { for (let i = 0; i < s.length; i++) if (arr.data.includes(s[i])) return i; return -1; });
      }
      case "Substring": {
        this.arity(argNodes, node, "string", name, 1, 2);
        const cs = A(["int", "int"]).map((x, i) => c.coerce(x, "int", argNodes[i].e));
        return S("string", cs, (s, start, len) => {
          if (start < 0 || start > s.length) throw exc("ArgumentOutOfRangeException", "startIndex cannot be larger than length of string. (Parameter 'startIndex')");
          if (len === undefined) return s.slice(start);
          if (len < 0 || start + len > s.length) throw exc("ArgumentOutOfRangeException", "Index and length must refer to a location within the string. (Parameter 'length')");
          return s.substr(start, len);
        });
      }
      case "Replace": {
        this.arity(argNodes, node, "string", name, 2, 3);
        const cs = A();
        if (cs[0].t !== cs[1].t && !isDyn(cs[0].t) && !isDyn(cs[1].t) && cs[1].t !== "null") this.err(argNodes[1].e, "CS1503", `Argumento 2: não é possível converter de ${tq(cs[1].t)} para ${tq(cs[0].t)}`);
        return S("string", cs, (s, a, b, mode) => {
          if (a === "") throw exc("ArgumentException", "String cannot be of zero length. (Parameter 'oldValue')");
          if (cmpMode(mode)) return s.replace(new RegExp(a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), () => b ?? "");
          return s.split(a).join(b ?? "");
        });
      }
      case "Split": {
        const cs = A();
        return S({ arr: "string", dims: 1 }, cs, (s, ...a) => {
          let opts = 0;
          if (a.length && a[a.length - 1] instanceof CsEnumVal) opts = a.pop().value;
          let count = Infinity;
          if (a.length >= 2 && typeof a[a.length - 1] === "number") count = a.pop();
          const seps = a.flatMap(x => (x instanceof CsArray ? x.data : x === null ? [] : [x])).filter(x => x !== "");
          if (count < 0) throw exc("ArgumentOutOfRangeException", "Count cannot be less than zero. (Parameter 'count')");
          return new CsArray("string", csSplit(s, seps, opts, count));
        });
      }
      case "Insert": { const cs = A(); return S("string", cs, (s, i, x) => { if (i < 0 || i > s.length) throw exc("ArgumentOutOfRangeException", "Index was out of range. (Parameter 'startIndex')"); return s.slice(0, i) + x + s.slice(i); }); }
      case "Remove": {
        const cs = A();
        return S("string", cs, (s, i, k) => {
          if (i < 0 || i > s.length || (k === undefined && i >= s.length && i !== s.length)) throw exc("ArgumentOutOfRangeException", "startIndex must be less than length of string. (Parameter 'startIndex')");
          if (k === undefined) return s.slice(0, i);
          if (k < 0 || i + k > s.length) throw exc("ArgumentOutOfRangeException", "Index and count must refer to a location within the string. (Parameter 'count')");
          return s.slice(0, i) + s.slice(i + k);
        });
      }
      case "PadLeft": case "PadRight": {
        this.arity(argNodes, node, "string", name, 1, 2);
        const cs = A();
        return S("string", cs, (s, w, ch = " ") => { if (w < 0) throw exc("ArgumentOutOfRangeException", "Non-negative number required. (Parameter 'totalWidth')"); return name === "PadLeft" ? s.padStart(w, ch) : s.padEnd(w, ch); });
      }
      case "ToCharArray": { const cs = A(); return S({ arr: "char", dims: 1 }, cs, (s, i, k) => new CsArray("char", (i === undefined ? s : s.substr(i, k)).split(""))); }
      case "Equals": {
        this.arity(argNodes, node, "string", name, 1, 2);
        const cs = A();
        return S("bool", cs, (s, x, mode) => (cmpMode(mode) ? typeof x === "string" && s.toLowerCase() === x.toLowerCase() : s === x));
      }
      case "Clone": return S("string", [], s => s);
      default: return null;
    }
  }

  listCall(obj, name, argNodes, sc, node) {
    const c = this.c, self = this;
    const t = obj.t, et = t.args[0];
    const L = (rt, cs, f) => this.fn(rt, [obj, ...cs], (l, ...a) => { if (l === null || l === undefined) throw nullRef(); return f(l, ...a); });
    const LG = (rt, cs, gf) => this.gen(rt, [obj, ...cs], function* (l, ...a) { if (l === null || l === undefined) throw nullRef(); return yield* gf(l, ...a); });
    const arg = (i, exp) => c.coerce(c.compileExpr(argNodes[i].e, sc, exp), exp, argNodes[i].e);
    const raw = i => c.compileExpr(argNodes[i].e, sc);
    const n = argNodes.length;
    const mod = l => { l.version++; };
    const pred = i => c.compileExpr(argNodes[i].e, sc, lambdaT([et], "bool"));
    switch (name) {
      case "Add": this.arity(argNodes, node, "List", name, 1); return L("void", [arg(0, et)], (l, v) => { l.items.push(v); mod(l); });
      case "AddRange": this.arity(argNodes, node, "List", name, 1); return L("void", [raw(0)], (l, src) => { if (src === null) throw exc("ArgumentNullException", "Value cannot be null. (Parameter 'collection')"); l.items.push(...c.iterate(src).items); mod(l); });
      case "Insert": this.arity(argNodes, node, "List", name, 2); return L("void", [arg(0, "int"), arg(1, et)], (l, i, v) => { if (i < 0 || i > l.items.length) throw exc("ArgumentOutOfRangeException", "Index must be within the bounds of the List. (Parameter 'index')"); l.items.splice(i, 0, v); mod(l); });
      case "InsertRange": return L("void", [arg(0, "int"), raw(1)], (l, i, src) => { l.items.splice(i, 0, ...c.iterate(src).items); mod(l); });
      case "Remove": this.arity(argNodes, node, "List", name, 1); return L("bool", [arg(0, et)], (l, v) => { const i = l.items.findIndex(x => valuesEqual(x, v)); if (i < 0) return false; l.items.splice(i, 1); mod(l); return true; });
      case "RemoveAt": this.arity(argNodes, node, "List", name, 1); return L("void", [arg(0, "int")], (l, i) => { if (i < 0 || i >= l.items.length) throw argOut(); l.items.splice(i, 1); mod(l); });
      case "RemoveRange": return L("void", [arg(0, "int"), arg(1, "int")], (l, i, k) => { if (i < 0 || k < 0 || i + k > l.items.length) throw exc("ArgumentException", "Offset and length were out of bounds for the array or count is greater than the number of elements from index to the end of the source collection."); l.items.splice(i, k); mod(l); });
      case "RemoveAll": return LG("int", [pred(0)], function* (l, f) { const keep = []; let removed = 0; for (const v of l.items) { if (yield* f.invoke([v])) removed++; else keep.push(v); } l.items = keep; if (removed) mod(l); return removed; });
      case "Clear": return L("void", [], l => { l.items = []; mod(l); });
      case "Contains": this.arity(argNodes, node, "List", name, 1); return L("bool", [arg(0, et)], (l, v) => l.items.some(x => valuesEqual(x, v)));
      case "IndexOf": return L("int", [arg(0, et), ...argNodes.slice(1).map((_, i) => arg(i + 1, "int"))], (l, v, start = 0) => { for (let i = start; i < l.items.length; i++) if (valuesEqual(l.items[i], v)) return i; return -1; });
      case "LastIndexOf": return L("int", [arg(0, et)], (l, v) => { for (let i = l.items.length - 1; i >= 0; i--) if (valuesEqual(l.items[i], v)) return i; return -1; });
      case "Sort": {
        if (n === 0) return L("void", [], l => { self.sortSync(l.items, et); mod(l); });
        const cmp = c.compileExpr(argNodes[0].e, sc, lambdaT([et, et], "int"));
        return LG("void", [cmp], function* (l, f) { l.items = yield* self.sortGen(l.items, function* (a, b) { return yield* f.invoke([a, b]); }); mod(l); });
      }
      case "Reverse": if (n === 0) return L("void", [], l => { l.items.reverse(); mod(l); }); return L("void", [arg(0, "int"), arg(1, "int")], (l, i, k) => { const p = l.items.slice(i, i + k).reverse(); l.items.splice(i, k, ...p); mod(l); });
      case "ToArray": return L({ arr: et, dims: 1 }, [], l => new CsArray(et, l.items.map(copyVal)));
      case "GetRange": return L(t, [arg(0, "int"), arg(1, "int")], (l, i, k) => { if (i < 0 || k < 0 || i + k > l.items.length) throw exc("ArgumentException", "Offset and length were out of bounds for the array or count is greater than the number of elements from index to the end of the source collection."); return new CsList(et, l.items.slice(i, i + k)); });
      case "Find": case "FindLast": case "FindIndex": case "FindLastIndex": case "FindAll": case "Exists": case "TrueForAll": {
        const rett = { Find: et, FindLast: et, FindIndex: "int", FindLastIndex: "int", FindAll: t, Exists: "bool", TrueForAll: "bool" }[name];
        return LG(rett, [pred(0)], function* (l, f) {
          const items = l.items;
          switch (name) {
            case "Exists": for (const v of items) if (yield* f.invoke([v])) return true; return false;
            case "TrueForAll": for (const v of items) if (!(yield* f.invoke([v]))) return false; return true;
            case "Find": for (const v of items) if (yield* f.invoke([v])) return v; return c.defaultValue(et);
            case "FindLast": for (let i = items.length - 1; i >= 0; i--) if (yield* f.invoke([items[i]])) return items[i]; return c.defaultValue(et);
            case "FindIndex": for (let i = 0; i < items.length; i++) if (yield* f.invoke([items[i]])) return i; return -1;
            case "FindLastIndex": for (let i = items.length - 1; i >= 0; i--) if (yield* f.invoke([items[i]])) return i; return -1;
            default: { const out = []; for (const v of items) if (yield* f.invoke([v])) out.push(v); return new CsList(et, out); }
          }
        });
      }
      case "ForEach": {
        const act = c.compileExpr(argNodes[0].e, sc, lambdaT([et], "void"));
        return LG("void", [act], function* (l, f) {
          const ver = l.version;
          for (const v of l.items.slice()) { yield* f.invoke([v]); if (l.version !== ver) throw exc("InvalidOperationException", "Collection was modified; enumeration operation may not execute."); }
        });
      }
      case "ConvertAll": {
        const conv = c.compileExpr(argNodes[0].e, sc, lambdaT([et]));
        const rt = conv.t && conv.t.ret ? conv.t.ret : "dynamic";
        return LG({ gen: "List", args: [rt] }, [conv], function* (l, f) { const out = []; for (const v of l.items) out.push(yield* f.invoke([v])); return new CsList(rt, out); });
      }
      case "CopyTo": return L("void", argNodes.map((_, i) => raw(i)), (l, arr, at = 0) => {
        if (arr === null || arr === undefined) throw exc("ArgumentNullException", "Value cannot be null. (Parameter 'array')");
        if (at < 0) throw exc("ArgumentOutOfRangeException", "Non-negative number required. (Parameter 'arrayIndex')");
        if (at + l.items.length > arr.data.length) throw exc("ArgumentException", "Destination array was not long enough. Check the destination index, length, and the array's lower bounds. (Parameter 'destinationArray')");
        for (let i = 0; i < l.items.length; i++) arr.data[at + i] = l.items[i];
      });
      case "BinarySearch": return L("int", [arg(0, et)], (l, v) => { let lo = 0, hi = l.items.length - 1; while (lo <= hi) { const m = (lo + hi) >> 1; const r = compareValues(l.items[m], v); if (r === 0) return m; if (r < 0) lo = m + 1; else hi = m - 1; } return ~lo; });
      default: return null;
    }
  }

  arrayCall(obj, name, argNodes, sc, node) {
    const c = this.c;
    const A = (rt, cs, f) => this.fn(rt, [obj, ...cs], (a, ...x) => { if (a === null || a === undefined) throw nullRef(); return f(a, ...x); });
    switch (name) {
      case "GetLength": case "GetUpperBound": case "GetLowerBound": {
        this.arity(argNodes, node, "Array", name, 1);
        const [d] = this.args(argNodes, sc);
        return A("int", [d], (a, i) => { if (i < 0 || i >= a.dims.length) throw indexOut(); return name === "GetLength" ? a.dims[i] : name === "GetUpperBound" ? a.dims[i] - 1 : 0; });
      }
      case "Clone": return A(obj.t, [], a => new CsArray(a.elemType, a.data.slice(), a.dims.slice()));
      case "CopyTo": {
        const cs = this.args(argNodes, sc);
        return A("void", cs, (a, dst, at = 0) => {
          if (dst === null || dst === undefined) throw exc("ArgumentNullException", "Value cannot be null. (Parameter 'destinationArray')");
          if (at < 0 || at + a.data.length > dst.data.length) throw exc("ArgumentException", "Destination array was not long enough. Check the destination index, length, and the array's lower bounds. (Parameter 'destinationArray')");
          for (let i = 0; i < a.data.length; i++) dst.data[at + i] = a.data[i];
        });
      }
      default: void c; return null;
    }
  }

  dictCall(obj, name, argNodes, sc, node) {
    const c = this.c, self = this;
    const [kt, vt] = obj.t.args;
    const D = (rt, cs, f) => this.fn(rt, [obj, ...cs], (d, ...a) => { if (d === null || d === undefined) throw nullRef(); return f(d, ...a); });
    const arg = (i, exp) => c.coerce(c.compileExpr(argNodes[i].e, sc, exp), exp, argNodes[i].e);
    const nullKey = k => { if (k === null || k === undefined) throw exc("ArgumentNullException", "Value cannot be null. (Parameter 'key')"); };
    switch (name) {
      case "Add":
        this.arity(argNodes, node, "Dictionary", name, 2);
        return D("void", [arg(0, kt), arg(1, vt)], (d, k, v) => {
          nullKey(k);
          const key = keyOf(k);
          if (d.map.has(key)) throw exc("ArgumentException", `An item with the same key has already been added. Key: ${self.str(k, kt)}`);
          d.map.set(key, { k, v }); d.version++;
        });
      case "TryAdd": return D("bool", [arg(0, kt), arg(1, vt)], (d, k, v) => { nullKey(k); const key = keyOf(k); if (d.map.has(key)) return false; d.map.set(key, { k, v }); d.version++; return true; });
      case "Remove": this.arity(argNodes, node, "Dictionary", name, 1); return D("bool", [arg(0, kt)], (d, k) => { nullKey(k); const r = d.map.delete(keyOf(k)); if (r) d.version++; return r; });
      case "ContainsKey": this.arity(argNodes, node, "Dictionary", name, 1); return D("bool", [arg(0, kt)], (d, k) => { nullKey(k); return d.map.has(keyOf(k)); });
      case "ContainsValue": return D("bool", [arg(0, vt)], (d, v) => [...d.map.values()].some(e => valuesEqual(e.v, v)));
      case "Clear": return D("void", [], d => { d.map.clear(); d.version++; });
      case "GetValueOrDefault": {
        const cs = [arg(0, kt), ...(argNodes[1] ? [arg(1, vt)] : [])];
        const def = c.defaultValue(vt);
        return D(vt, cs, (d, k, dv) => { nullKey(k); const e = d.map.get(keyOf(k)); return e ? e.v : dv !== undefined ? dv : def; });
      }
      case "TryGetValue": {
        this.arity(argNodes, node, "Dictionary", name, 2);
        const key = arg(0, kt);
        const ref = this.outTarget(argNodes[1], sc, vt);
        const def = c.defaultValue(vt);
        return D("bool", [key, ref], (d, k, r) => { nullKey(k); const e = d.map.get(keyOf(k)); r.set(e ? e.v : def); return !!e; });
      }
      default: return null;
    }
  }

  collCall(kind, obj, name, argNodes, sc, node) {
    const c = this.c;
    const et = obj.t.args[0];
    const F = (rt, cs, f) => this.fn(rt, [obj, ...cs], (q, ...a) => { if (q === null || q === undefined) throw nullRef(); return f(q, ...a); });
    const arg = (i, exp) => c.coerce(c.compileExpr(argNodes[i].e, sc, exp), exp, argNodes[i].e);
    const raw = i => c.compileExpr(argNodes[i].e, sc);
    if (kind === "set") {
      switch (name) {
        case "Add": return F("bool", [arg(0, et)], (s, v) => s.add(v));
        case "Remove": return F("bool", [arg(0, et)], (s, v) => s.del(v));
        case "Contains": return F("bool", [arg(0, et)], (s, v) => s.has(v));
        case "Clear": return F("void", [], s => s.clear());
        case "UnionWith": return F("void", [raw(0)], (s, o) => { for (const v of c.iterate(o).items) s.add(v); });
        case "IntersectWith": return F("void", [raw(0)], (s, o) => { const keep = new Set(c.iterate(o).items.map(keyOf)); for (const v of s.values()) if (!keep.has(keyOf(v))) s.del(v); });
        case "ExceptWith": return F("void", [raw(0)], (s, o) => { for (const v of c.iterate(o).items) s.del(v); });
        case "SymmetricExceptWith": return F("void", [raw(0)], (s, o) => {
          const seen = new Set();
          for (const v of c.iterate(o).items) { const k = keyOf(v); if (seen.has(k)) continue; seen.add(k); if (s.has(v)) s.del(v); else s.add(v); }
        });
        case "IsSubsetOf": return F("bool", [raw(0)], (s, o) => { const os = new Set(c.iterate(o).items.map(keyOf)); return s.values().every(v => os.has(keyOf(v))); });
        case "IsSupersetOf": return F("bool", [raw(0)], (s, o) => c.iterate(o).items.every(v => s.has(v)));
        case "Overlaps": return F("bool", [raw(0)], (s, o) => c.iterate(o).items.some(v => s.has(v)));
        case "SetEquals": return F("bool", [raw(0)], (s, o) => { const os = new Set(c.iterate(o).items.map(keyOf)); return os.size === s.size && s.values().every(v => os.has(keyOf(v))); });
        default: return null;
      }
    }
    const isQ = kind === "queue";
    const empty = () => exc("InvalidOperationException", isQ ? "Queue empty." : "Stack empty.");
    switch (name) {
      case "Enqueue": case "Push":
        if ((name === "Enqueue") !== isQ) return null;
        return F("void", [arg(0, et)], (q, v) => { q.items.push(v); q.version++; });
      case "Dequeue": case "Pop":
        if ((name === "Dequeue") !== isQ) return null;
        return F(et, [], q => { if (!q.items.length) throw empty(); q.version++; return isQ ? q.items.shift() : q.items.pop(); });
      case "Peek": return F(et, [], q => { if (!q.items.length) throw empty(); return isQ ? q.items[0] : q.items[q.items.length - 1]; });
      case "TryDequeue": case "TryPop": case "TryPeek": {
        const ref = this.outTarget(argNodes[0], sc, et);
        const def = c.defaultValue(et);
        return F("bool", [ref], (q, r) => {
          if (!q.items.length) { r.set(def); return false; }
          if (name !== "TryPeek") q.version++;
          r.set(name === "TryPeek" ? (isQ ? q.items[0] : q.items[q.items.length - 1]) : isQ ? q.items.shift() : q.items.pop());
          return true;
        });
      }
      case "Contains": return F("bool", [arg(0, et)], (q, v) => q.items.some(x => valuesEqual(x, v)));
      case "Clear": return F("void", [], q => { q.items = []; q.version++; });
      case "ToArray": return F({ arr: et, dims: 1 }, [], q => new CsArray(et, (isQ ? q.items.slice() : q.items.slice().reverse()).map(copyVal)));
      default: return null;
    }
  }

  sbCall(obj, name, argNodes, sc, node) {
    const c = this.c, self = this;
    const cs = this.args(argNodes, sc);
    const types = cs.map(x => x.t);
    const B = (rt, f) => this.fn(rt, [obj, ...cs], (b, ...a) => { if (!b) throw nullRef(); return f(b, ...a); });
    switch (name) {
      case "Append": return B("StringBuilder", (b, v, k, n) => {
        if (types[0] === "char" && k !== undefined) { if (k < 0) throw argOut(); b.s += v.repeat(k); return b; }
        if (n !== undefined) {
          // Append(texto, início, quantidade) / Append(char[], início, quantidade): só o trecho pedido
          const src = v === null ? "" : typeof v === "string" ? v : v instanceof CsArray ? v.data.join("") : self.str(v, types[0]);
          if (k < 0 || n < 0 || k + n > src.length) throw argOut();
          b.s += src.substr(k, n); return b;
        }
        b.s += self.str(v, types[0]); return b;
      });
      case "AppendLine": return B("StringBuilder", (b, v) => { b.s += (v === undefined ? "" : self.str(v, types[0])) + "\n"; return b; });
      case "AppendFormat": return B("StringBuilder", (b, f, ...vals) => { b.s += self.composite(f, vals, types.slice(1)); return b; });
      case "Insert": return B("StringBuilder", (b, i, v) => { if (i < 0 || i > b.s.length) throw argOut(); b.s = b.s.slice(0, i) + self.str(v, types[1]) + b.s.slice(i); return b; });
      case "Remove": return B("StringBuilder", (b, i, k) => { if (i < 0 || k < 0 || i + k > b.s.length) throw argOut(); b.s = b.s.slice(0, i) + b.s.slice(i + k); return b; });
      case "Replace": return B("StringBuilder", (b, x, y) => { b.s = b.s.split(x).join(y ?? ""); return b; });
      case "Clear": return B("StringBuilder", b => { b.s = ""; return b; });
      case "ToString": return B("string", (b, i, k) => (i === undefined ? b.s : b.s.substr(i, k)));
      default: void c; void node; return null;
    }
  }

  randomCall(obj, name, argNodes, sc, node) {
    const cs = this.args(argNodes, sc);
    const R = (rt, f) => this.fn(rt, [obj, ...cs], (r, ...a) => { if (!r) throw nullRef(); return f(r, ...a); });
    switch (name) {
      case "Next":
        if (cs.length > 2) this.arity(argNodes, node, "Random", name, 0, 2);
        return R("int", (r, a, b) => {
          if (a === undefined) return Math.floor(r.next() * 2147483647);
          if (b === undefined) { if (a < 0) throw exc("ArgumentOutOfRangeException", `'maxValue' must be greater than or equal to 0. (Parameter 'maxValue')`); return Math.floor(r.next() * a); }
          if (a > b) throw exc("ArgumentOutOfRangeException", `'minValue' cannot be greater than maxValue. (Parameter 'minValue')`);
          return a + Math.floor(r.next() * (b - a));
        });
      case "NextInt64": return R("long", (r, a, b) => (b === undefined ? Math.floor(r.next() * (a ?? 2 ** 53)) : a + Math.floor(r.next() * (b - a))));
      case "NextDouble": return R("double", r => r.next());
      default: return null;
    }
  }

  dateCall(kind, obj, name, argNodes, sc, node) {
    const cs = this.args(argNodes, sc);
    const F = (rt, f) => this.fn(rt, [obj, ...cs], (v, ...a) => f(v, ...a));
    if (kind === "timespan") {
      if (name === "ToString") return F("string", (v, f) => (f ? formatTimeSpan(v.ms) : formatTimeSpan(v.ms)));
      if (name === "Add") return F("TimeSpan", (v, o) => new CsTimeSpan(v.ms + o.ms));
      if (name === "Subtract") return F("TimeSpan", (v, o) => new CsTimeSpan(v.ms - o.ms));
      return null;
    }
    const add = (unit) => F("DateTime", (v, n) => {
      const d = new Date(v.d.getTime());
      if (unit === "months") { d.setMonth(d.getMonth() + n); if (d.getDate() !== v.d.getDate()) d.setDate(0); }
      else if (unit === "years") { d.setFullYear(d.getFullYear() + n); if (d.getDate() !== v.d.getDate()) d.setDate(0); } // 29/02 -> 28/02
      else d.setTime(d.getTime() + n * unit);
      return new CsDateTime(d);
    });
    switch (name) {
      case "AddDays": return add(86400000);
      case "AddHours": return add(3600000);
      case "AddMinutes": return add(60000);
      case "AddSeconds": return add(1000);
      case "AddMilliseconds": return add(1);
      case "AddMonths": return add("months");
      case "AddYears": return add("years");
      case "ToString": return F("string", (v, f) => formatDate(v.d, f || "G"));
      case "ToShortDateString": return F("string", v => formatDate(v.d, "d"));
      case "ToLongDateString": return F("string", v => formatDate(v.d, "D"));
      case "ToShortTimeString": return F("string", v => formatDate(v.d, "t"));
      case "ToLongTimeString": return F("string", v => formatDate(v.d, "T"));
      case "Subtract": return F(cs[0] && cs[0].t === "TimeSpan" ? "DateTime" : "TimeSpan", (v, o) => (o instanceof CsTimeSpan ? new CsDateTime(new Date(v.d.getTime() - o.ms)) : new CsTimeSpan(v.d - o.d)));
      default: void node; return null;
    }
  }

  valueCall(kind, obj, name, argNodes, sc, node) {
    const c = this.c, self = this;
    const t = obj.t;
    if (kind === "nullable") {
      if (name === "GetValueOrDefault") { const cs = this.args(argNodes, sc); const def = c.defaultValue(t.nullable); return this.fn(t.nullable, [obj, ...cs], (v, d) => (v === null || v === undefined ? (d !== undefined ? d : def) : v)); }
      if (name === "ToString") return c.mapE(obj, "string", v => (v === null || v === undefined ? "" : self.str(v, t.nullable)));
      return null;
    }
    if (name === "ToString") {
      if (argNodes.length > 2) this.arity(argNodes, node, typeName(t), name, 0, 1);
      const cs = this.args(argNodes, sc);
      if (cs[0] && cs[0].t !== "string" && !isDyn(cs[0].t)) {
        if (kind === "num" && (cs[0].t === "int" || isNumLike(cs[0].t))) this.err(argNodes[0].e, "CS1503", `Argumento 1: não é possível converter de ${tq(cs[0].t)} para "string" (para formatar use um texto como "F2" ou "N2")`);
      }
      return this.fn("string", [obj, ...cs.slice(0, 1)], (v, f) => (f === undefined || f === null ? self.str(v, t) : c.fmt(v, t, f)));
    }
    if (kind === "enum" && name === "HasFlag") { const cs = this.args(argNodes, sc); return this.fn("bool", [obj, ...cs], (v, f) => (v.value & f.value) === f.value); }
    return null;
  }

  // ------------------------------------------------------------ LINQ
  linqCall(obj, name, argNodes, sc, node, expected) {
    const c = this.c, self = this;
    const t = obj.t;
    const et = elemTypeOf(t);
    const n = argNodes.length;
    const lam = (i, params, ret) => c.compileExpr(argNodes[i].e, sc, lambdaT(params, ret));
    const raw = i => c.compileExpr(argNodes[i].e, sc);
    const items = v => { if (v === null || v === undefined) throw exc("ArgumentNullException", "Value cannot be null. (Parameter 'source')"); return c.iterate(v).items; };
    const seqT = x => ({ gen: "IEnumerable", args: [x] });
    const G = (rt, cs, gf) => this.gen(rt, [obj, ...cs], function* (src, ...a) { return yield* gf(items(src), ...a); });
    const F = (rt, cs, f) => this.fn(rt, [obj, ...cs], (src, ...a) => f(items(src), ...a));
    const chkSrc = v => { if (v === null || v === undefined) throw exc("ArgumentNullException", "Value cannot be null. (Parameter 'source')"); };
    // versões adiadas: devolvem uma sequência que só calcula quando for percorrida
    const GD = (rt, cs, gf) => this.fn(rt, [obj, ...cs], (src, ...a) => { chkSrc(src); return new LazySeq(elemTypeOf(rt), function* () { return yield* gf(items(src), ...a); }); });
    const FD = (rt, cs, f) => this.fn(rt, [obj, ...cs], (src, ...a) => { chkSrc(src); return new LazySeq(elemTypeOf(rt), function* () { return f(items(src), ...a); }); });
    // fluxo: elemento por elemento a partir da origem
    // lista/coleção alterada no meio de um foreach sobre xs.Where(...) dá erro na volta seguinte, como no .NET
    const checkedItems = function* (src) {
      if (src === null || src === undefined) throw exc("ArgumentNullException", "Value cannot be null. (Parameter 'source')");
      const it = c.iterate(src);
      if (!it.check) { yield* it.items; return; }
      for (let i = 0; i < it.items.length; i++) { it.check(); yield it.items[i]; }
      it.check();
    };
    const stream = src => (src instanceof LazySeq ? src.elements() : checkedItems(src));
    // como G, mas consome a origem um elemento por vez (efeitos do seletor e do acumulador se intercalam)
    const GS = (rt, cs, gf) => this.gen(rt, [obj, ...cs], function* (src, ...a) { return yield* gf(stream(src), ...a); });
    const SD = (rt, cs, mk) => this.fn(rt, [obj, ...cs], (src, ...a) => { chkSrc(src); return LazySeq.stream(elemTypeOf(rt), () => mk(src, ...a)); });
    const call = function* (f, args) { return yield* f.invoke(args); };
    const numT = x => (["int", "long", "double", "float", "decimal"].includes(x) ? x : ["short", "byte", "char", "sbyte", "ushort"].includes(x) ? "int" : x);
    const selRet = s => (s.t && s.t.ret ? s.t.ret : "dynamic");
    const keyCmp = (a, b) => compareValues(a, b);
    switch (name) {
      case "Where": {
        const withIndex = argNodes[0].e.params && argNodes[0].e.params.length === 2;
        const p = lam(0, withIndex ? [et, "int"] : [et], "bool");
        return SD(seqT(et), [p], function* (src, f) { let i = 0; for (const v of stream(src)) if (callSync(f, [v, i++])) yield v; });
      }
      case "Select": {
        const s = lam(0, [et, "int"].slice(0, argNodes[0].e.params ? argNodes[0].e.params.length : 1));
        const rt = selRet(s);
        return SD(seqT(rt), [s], function* (src, f) { let i = 0; for (const v of stream(src)) yield callSync(f, [v, i++]); });
      }
      case "SelectMany": {
        const s = lam(0, [et]);
        const innerT = elemTypeOf(selRet(s));
        if (n === 2) {
          // SelectMany(coleção, (externo, interno) => resultado)
          const r = lam(1, [et, innerT]);
          const rt = selRet(r);
          return SD(seqT(rt), [s, r], function* (src, f, g) {
            for (const v of stream(src)) {
              const inner = callSync(f, [v]);
              for (const w of (inner instanceof LazySeq ? inner.elements() : c.iterate(inner).items)) yield callSync(g, [v, w]);
            }
          });
        }
        return SD(seqT(innerT), [s], function* (src, f) { for (const v of stream(src)) { const inner = callSync(f, [v]); yield* (inner instanceof LazySeq ? inner.elements() : c.iterate(inner).items); } });
      }
      case "OrderBy": case "OrderByDescending": case "ThenBy": case "ThenByDescending": {
        const s = lam(0, [et]);
        const desc = name.endsWith("Descending");
        const then = name.startsWith("Then");
        // o resultado guarda as chaves de cada nível; ThenBy só desempata dentro das chaves anteriores
        return this.fn({ gen: "IOrderedEnumerable", args: [et] }, [obj, s], (src0, f) => { chkSrc(src0); return new LazySeq(et, function* () {
          const src = src0 instanceof LazySeq ? src0.materialize() : src0;
          const xs = items(src);
          const prev = then && src instanceof CsSeq && src.sortKeys ? src.sortKeys : null;
          const levels = prev ? src.sortLevels : [];
          const rows = [];
          for (let i = 0; i < xs.length; i++) rows.push({ v: xs[i], keys: [...(prev ? prev[i] : []), yield* call(f, [xs[i]])], i });
          const descs = [...levels, desc];
          rows.sort((a, b) => {
            for (let k = 0; k < descs.length; k++) { const r = keyCmp(a.keys[k], b.keys[k]); if (r) return descs[k] ? -r : r; }
            return a.i - b.i;
          });
          const out = new CsSeq(et, rows.map(r => r.v));
          out.sortKeys = rows.map(r => r.keys);
          out.sortLevels = descs;
          return out;
        }); });
      }
      case "Order": case "OrderDescending": return FD(seqT(et), [], xs => { const r = xs.slice().sort(keyCmp); if (name === "OrderDescending") r.reverse(); return new CsSeq(et, r); });
      case "First": case "Last": case "Single": case "FirstOrDefault": case "LastOrDefault": case "SingleOrDefault": {
        const p = n ? lam(0, [et], "bool") : null;
        const orDef = name.endsWith("OrDefault");
        const def = c.defaultValue(et);
        const base = name.replace("OrDefault", "");
        return this.gen(et, p ? [obj, p] : [obj], function* (src, f) {
          chkSrc(src);
          let found = null, count = 0;
          for (const v of stream(src)) {
            if (f && !(yield* call(f, [v]))) continue;
            count++;
            if (base === "First") return v; // para no primeiro, como no .NET
            if (base === "Single" && count > 1) throw exc("InvalidOperationException", f ? "Sequence contains more than one matching element" : "Sequence contains more than one element");
            found = v;
          }
          if (!count) { if (orDef) return def; throw f ? exc("InvalidOperationException", "Sequence contains no matching element") : noElements(); }
          return found;
        });
      }
      case "Any": case "All": {
        if (!n && name === "Any") return this.fn("bool", [obj], src => { chkSrc(src); for (const v of stream(src)) { void v; return true; } return false; });
        const p = lam(0, [et], "bool");
        return this.gen("bool", [obj, p], function* (src, f) { chkSrc(src); for (const v of stream(src)) { const r = yield* call(f, [v]); if (name === "Any" && r) return true; if (name === "All" && !r) return false; } return name === "All"; });
      }
      case "Count": case "LongCount": {
        if (!n) return F(name === "Count" ? "int" : "long", [], xs => xs.length);
        const p = lam(0, [et], "bool");
        return G("int", [p], function* (xs, f) { let k = 0; for (const v of xs) if (yield* call(f, [v])) k++; return k; });
      }
      case "Sum": case "Average": case "Min": case "Max": {
        const s = n ? lam(0, [et]) : null;
        let vt = s ? selRet(s) : et;
        // int?/double?: os null são ignorados; Average/Min/Max de nada dá null, Sum dá 0
        const nullableT = vt && vt.nullable ? vt.nullable : null;
        if (nullableT) vt = nullableT;
        if (!s && !isNumLike(vt) && !isDyn(vt) && (name === "Sum" || name === "Average")) this.err(node.callee || node, "CS1929", `${tq(t)} não contém uma definição para ${Q(name)} que aceite números (os itens são ${tq(vt)})`);
        let rt = name === "Average" ? (vt === "decimal" ? "decimal" : vt === "float" ? "float" : "double") : (name === "Sum" ? numT(vt) : vt);
        if (nullableT) rt = { nullable: rt };
        return G(rt, s ? [s] : [], function* (xs, f) {
          let vals = [];
          for (const v of xs) vals.push(f ? yield* call(f, [v]) : v);
          if (nullableT) {
            vals = vals.filter(v => v !== null && v !== undefined);
            if (!vals.length) return name === "Sum" ? 0 : null;
          }
          const nums = vals.map(v => (typeof v === "string" && v.length === 1 && vt === "char" && name !== "Min" && name !== "Max" ? v.charCodeAt(0) : v));
          if (name === "Sum") {
            // Sum de int/long confere estouro a cada soma (2147483647 + 1 - 1 já estoura no meio)
            const ovf = () => exc("OverflowException", "Arithmetic operation resulted in an overflow.");
            const st = rt && rt.nullable ? rt.nullable : rt;
            if (st === "int") { let sum = 0; for (const v of nums) { sum += v; if (sum > 2147483647 || sum < -2147483648) throw ovf(); } return sum; }
            if (st === "long") {
              const MAX = 2n ** 63n - 1n, MIN = -(2n ** 63n);
              const B = v => (v >= 2 ** 63 ? MAX : v <= -(2 ** 63) ? MIN : BigInt(Math.trunc(v)));
              let sum = 0n; for (const v of nums) { sum += B(v); if (sum > MAX || sum < MIN) throw ovf(); }
              return sum === MAX ? 2 ** 63 : Number(sum);
            }
            if (st === "decimal") { let sum = 0; for (const v of nums) sum = decAdd(sum, v); return sum; }
            let sum = 0; for (const v of nums) sum += v; return sum;
          }
          if (!nums.length) throw noElements();
          if (name === "Average" && rt === "decimal" || (name === "Average" && rt && rt.nullable === "decimal")) { let sum = 0; for (const v of nums) sum = decAdd(sum, v); return decDiv(sum, nums.length); }
          if (name === "Average") return nums.reduce((a, b) => a + +b, 0) / nums.length;
          let best = nums[0];
          for (const v of nums.slice(1)) { const r = compareValues(v, best); if (name === "Max" ? r > 0 : r < 0) best = v; }
          return best;
        });
      }
      case "MinBy": case "MaxBy": {
        const s = lam(0, [et]);
        return G(et, [s], function* (xs, f) {
          if (!xs.length) throw noElements();
          let best = xs[0], bk = yield* call(f, [xs[0]]);
          for (const v of xs.slice(1)) { const k = yield* call(f, [v]); const r = compareValues(k, bk); if (name === "MaxBy" ? r > 0 : r < 0) { best = v; bk = k; } }
          return best;
        });
      }
      case "Contains": { const x = c.coerce(c.compileExpr(argNodes[0].e, sc, et), et, argNodes[0].e); return this.fn("bool", [obj, x], (src, v) => { chkSrc(src); for (const y of stream(src)) if (valuesEqual(y, v)) return true; return false; }); }
      // Distinct/DistinctBy entregam um por vez (First depois de Distinct não calcula o resto)
      case "Distinct": return SD(seqT(et), [], function* (src) { const seen = new Set(); for (const v of stream(src)) { const k = keyOf(v); if (!seen.has(k)) { seen.add(k); yield v; } } });
      case "DistinctBy": { const s = lam(0, [et]); return SD(seqT(et), [s], function* (src, f) { const seen = new Set(); for (const v of stream(src)) { const k = keyOf(callSync(f, [v])); if (!seen.has(k)) { seen.add(k); yield v; } } }); }
      case "Reverse": return FD(seqT(et), [], xs => new CsSeq(et, xs.slice().reverse()));
      case "Take": case "Skip": {
        const k = c.coerce(raw(0), "int", argNodes[0].e);
        return SD(seqT(et), [k], function* (src, m) {
          let i = 0;
          if (name === "Take") { if (m <= 0) return; for (const v of stream(src)) { yield v; if (++i >= m) return; } }
          else for (const v of stream(src)) if (i++ >= m) yield v;
        });
      }
      case "TakeLast": case "SkipLast": { const k = c.coerce(raw(0), "int", argNodes[0].e); return FD(seqT(et), [k], (xs, m) => new CsSeq(et, name === "TakeLast" ? xs.slice(Math.max(0, xs.length - m)) : xs.slice(0, Math.max(0, xs.length - m)))); }
      case "TakeWhile": case "SkipWhile": {
        const p = lam(0, [et], "bool");
        return SD(seqT(et), [p], function* (src, f) {
          let skipping = true;
          for (const v of stream(src)) {
            if (name === "TakeWhile") { if (!callSync(f, [v])) return; yield v; }
            else { if (skipping && callSync(f, [v])) continue; skipping = false; yield v; }
          }
        });
      }
      case "ToList": return F({ gen: "List", args: [et] }, [], xs => new CsList(et, xs.map(copyVal)));
      case "ToArray": return F({ arr: et, dims: 1 }, [], xs => new CsArray(et, xs.map(copyVal)));
      case "ToHashSet": return F({ gen: "HashSet", args: [et] }, [], xs => { const s = new CsSet(et); for (const v of xs) s.add(v); return s; });
      case "ToDictionary": {
        const ks = lam(0, [et]);
        const vs = n > 1 ? lam(1, [et]) : null;
        const kt = selRet(ks), vt = vs ? selRet(vs) : et;
        return G({ gen: "Dictionary", args: [kt, vt] }, vs ? [ks, vs] : [ks], function* (xs, fk, fv) {
          const d = new CsDict(kt, vt);
          for (const v of xs) {
            const k = yield* call(fk, [v]);
            const key = keyOf(k);
            if (d.map.has(key)) throw exc("ArgumentException", `An item with the same key has already been added. Key: ${self.str(k, kt)}`);
            d.map.set(key, { k, v: fv ? yield* call(fv, [v]) : v });
          }
          return d;
        });
      }
      case "Concat": { const o = raw(0); return SD(seqT(et), [o], function* (src, other) { yield* stream(src); yield* stream(other); }); }
      case "Union": case "Intersect": case "Except": {
        const o = raw(0);
        return FD(seqT(et), [o], (xs, other) => {
          const ys = items(other);
          if (name === "Concat") return new CsSeq(et, xs.concat(ys));
          const uniq = arr => { const seen = new Set(); return arr.filter(v => { const k = keyOf(v); if (seen.has(k)) return false; seen.add(k); return true; }); };
          if (name === "Union") return new CsSeq(et, uniq(xs.concat(ys)));
          const ks = new Set(ys.map(keyOf));
          return new CsSeq(et, uniq(xs.filter(v => (name === "Intersect" ? ks.has(keyOf(v)) : !ks.has(keyOf(v))))));
        });
      }
      case "Append": case "Prepend": { const x = c.coerce(c.compileExpr(argNodes[0].e, sc, et), et, argNodes[0].e); return SD(seqT(et), [x], function* (src, v) { if (name === "Prepend") yield v; yield* stream(src); if (name === "Append") yield v; }); }
      case "SequenceEqual": { const o = raw(0); return F("bool", [o], (xs, other) => { const ys = items(other); return xs.length === ys.length && xs.every((v, i) => valuesEqual(v, ys[i])); }); }
      case "ElementAt": case "ElementAtOrDefault": {
        const k = c.coerce(raw(0), "int", argNodes[0].e);
        const def = c.defaultValue(et);
        return this.fn(et, [obj, k], (src, idx) => {
          chkSrc(src);
          if (idx >= 0) { let i = 0; for (const v of stream(src)) if (i++ === idx) return v; }
          if (name === "ElementAtOrDefault") return def;
          throw exc("ArgumentOutOfRangeException", "Index was out of range. Must be non-negative and less than the size of the collection. (Parameter 'index')");
        });
      }
      case "DefaultIfEmpty": {
        const dv = n ? [c.coerce(c.compileExpr(argNodes[0].e, sc, et), et, argNodes[0].e)] : [];
        const def = c.defaultValue(et);
        return FD(seqT(et), dv, (xs, v) => new CsSeq(et, xs.length ? xs : [n ? v : def]));
      }
      case "Aggregate": {
        if (n === 1) { const f = lam(0, [et, et]); return GS(et, [f], function* (xs, fn) { let first = true, acc; for (const v of xs) { if (first) { acc = v; first = false; } else acc = yield* call(fn, [acc, v]); } if (first) throw noElements(); return acc; }); }
        const seed = raw(0);
        const f = lam(1, [seed.t, et]);
        if (n === 3) {
          const sel = lam(2, [seed.t]);
          return GS(selRet(sel), [seed, f, sel], function* (xs, s, fn, g) { let acc = s; for (const v of xs) acc = yield* call(fn, [acc, v]); return yield* call(g, [acc]); });
        }
        return GS(seed.t, [seed, f], function* (xs, s, fn) { let acc = s; for (const v of xs) acc = yield* call(fn, [acc, v]); return acc; });
      }
      case "Chunk": { const k = c.coerce(raw(0), "int", argNodes[0].e); return F(seqT({ arr: et, dims: 1 }), [k], (xs, m) => {
        if (m < 1) throw exc("ArgumentOutOfRangeException", `size ('${m}') must be greater than or equal to '1'. (Parameter 'size')`); const out = []; for (let i = 0; i < xs.length; i += m) out.push(new CsArray(et, xs.slice(i, i + m))); return new CsSeq({ arr: et, dims: 1 }, out); }); }
      case "Zip": this.unsupported(node.callee || node, "Zip"); break;
      case "GroupBy": {
        if (n < 1 || n > 2 || (n === 2 && !(argNodes[1].e.k === "Lambda" && argNodes[1].e.params.length === 1))) this.unsupported(node.callee || node, "GroupBy com resultado personalizado ou comparador");
        const ks = lam(0, [et]);
        const vs = n === 2 ? lam(1, [et]) : null;
        const kt = selRet(ks), vt = vs ? selRet(vs) : et;
        return SD(seqT({ gen: "IGrouping", args: [vt, kt] }), vs ? [ks, vs] : [ks], function* (src, fk, fv) {
          const groups = new Map(); // na ordem em que cada chave aparece
          for (const v of stream(src)) {
            const k = callSync(fk, [v]);
            const id = keyOf(k);
            let g = groups.get(id);
            if (!g) groups.set(id, (g = new CsGrouping(vt, k)));
            g.items.push(fv ? callSync(fv, [v]) : v);
          }
          yield* groups.values();
        });
      }
      default: return null;
    }
    void expected;
    return null;
  }
}

void CompileError; void canImplicit; void wrap; void CsFunc; void DAY_NAMES;
