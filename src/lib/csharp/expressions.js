// Compilação de expressões (parte do Compiler): nomes, membros, chamadas, operadores, lambdas,
// atribuições, new, casts, padrões e interpolação.
import { CompileError, CsException } from "./errors.js";
import {
  CsArray, CsList, CsDict, CsStringBuilder, CsObject, CsEnumVal, CsFunc, CsDateTime, CsTimeSpan, enumValue, wrap,
  nullRef, indexOut, argOut, divZero, exc, valuesEqual, compareValues, keyOf, typeName, INT_TYPES,
  CsDecimal, mkDec, decScale, CsSet, CsTuple, copyVal, userTypeFullName, CsType, typeObj, DOTNET_NAMES, decAdd, decSub, decMul, decDiv, decMod, decNeg, decCmp, decFromString,
} from "./runtime.js";
import {
  canImplicit, canExplicit, promote, unaryPromote, elemTypeOf, isNumeric, isNumLike, isIntegral, isDyn, isValueType, sameType, EXC_TYPES,
} from "./types.js";
import { RET, UNASSIGNED, suggest } from "./interpreter.js";

const Q = s => `"${s}"`;
const tq = t => Q(typeName(t));
const NAMESPACES = new Set(["System", "Collections", "Generic", "Linq", "Text", "IO", "Threading", "Tasks", "Globalization", "Diagnostics"]);
const frameAt = (fr, depth) => { while (depth-- > 0) fr = fr.p; return fr; };
// long que passa de 64 bits dá a volta (dentro da precisão do double)
const BigIntWrap = r => (Number.isSafeInteger(r) ? r : Number(BigInt.asIntN(64, BigInt(Math.trunc(r)))));
const codeOf = v => (typeof v === "string" ? v.charCodeAt(0) : v instanceof CsEnumVal ? v.value : v instanceof CsDecimal ? v.v : v);

// Console.WriteLine, int.Parse... passados como valor (Action<string> d = Console.WriteLine)
const METHOD_REFS = /^(Console\.(WriteLine|Write|ReadLine)|(int|long|double|float|decimal|bool|char)\.Parse|Math\.(?!PI$|E$|Tau$)\w+|Convert\.To\w+|string\.(IsNullOrEmpty|IsNullOrWhiteSpace)|char\.(IsDigit|IsLetter|IsLetterOrDigit|IsWhiteSpace|IsUpper|IsLower|IsPunctuation|IsNumber|ToUpper|ToLower))$/;

const USING_STATIC = {
  Console: /^(WriteLine|Write|ReadLine|ReadKey|Read|Clear|ResetColor|ForegroundColor|BackgroundColor|Title)$/,
  Math: /^(Abs|Pow|Sqrt|Round|Floor|Ceiling|Max|Min|PI|E|Sin|Cos|Tan|Log|Log10|Exp|Sign|Truncate|Clamp|Cbrt)$/,
};

const OPERATORS = new Set(["+", "-", "*", "/", "%", "==", "!=", "<", ">", "<=", ">="]);

// delegates somados (+=): chama todos na ordem; vale o retorno do último
const partsOf = f => f.list || [f];
const sameDelegate = (a, b) => a === b || !!(a.key && b.key && a.key[0] === b.key[0] && a.key[1] === b.key[1]);
function multicast(list) {
  if (!list.length) return null;
  if (list.length === 1) return list[0];
  const f = new CsFunc(function* (args) { let r; for (const x of list) r = yield* x.invoke(args); return r; }, list[0].arity, list[0].ret);
  f.list = list;
  return f;
}
const addDelegate = (a, b) => (!a ? b : !b ? a : multicast([...partsOf(a), ...partsOf(b)]));
function removeDelegate(a, b) {
  if (!a || !b) return a;
  const list = partsOf(a), sub = partsOf(b);
  for (let i = list.length - sub.length; i >= 0; i--) {
    if (sub.every((x, j) => sameDelegate(list[i + j], x))) return multicast([...list.slice(0, i), ...list.slice(i + sub.length)]);
  }
  return a;
}

export function installExpressions(Compiler) {
  const P = Compiler.prototype;

  // ============================================================ entrada
  P.compileExpr = function (e, sc, expected = null, asStatement = false) {
    switch (e.k) {
      case "NullCond": return this.compileNullCond(e, sc);
      case "NCHole": return this.holes.get(e);
      case "__compiled": return e.c;
      case "__compiledObj": return e.c;
      case "Lit": return this.compileLit(e, expected);
      case "Interp": return this.compileInterp(e, sc);
      case "Name": return this.compileName(e, sc);
      case "Member": return expected && expected.fn && this.isBuiltinMethodRef(e, sc) ? this.methodRefLambda(e, sc, expected) : this.compileMember(e, sc);
      case "Call": return this.compileCall(e, sc, expected);
      case "Index": { const lv = this.compileLValue(e, sc); return this.readLV(lv); }
      case "Paren": {
        if (e.unchecked) this.inUnchecked = (this.inUnchecked || 0) + 1;
        try { const c = this.compileExpr(e.e, sc, expected); return { ...c, methodGroup: undefined }; }
        finally { if (e.unchecked) this.inUnchecked--; }
      }
      case "Unary": return this.compileUnary(e, sc);
      case "Update": return this.compileUpdate(e, sc);
      case "Bin": return this.compileBinary(e, sc);
      case "Assign": return this.compileAssign(e, sc);
      case "Cond": return this.compileCondExpr(e, sc, expected);
      case "Cast": return this.compileCast(e, sc);
      case "New": return this.compileNew(e, sc, expected);
      case "With": return this.compileWith(e, sc);
      case "NewArr": return this.compileNewArr(e, sc, expected);
      case "ArrLit":
        if (expected && expected.arr) return this.compileArrLit(e, expected, sc);
        this.err(e, "CS0622", "Só é possível usar uma expressão inicializadora de matriz para atribuir a um tipo de matriz. Tente usar uma expressão new");
        break;
      case "CollExpr": return this.compileCollExpr(e, sc, expected);
      case "Tuple": return this.compileTuple(e, sc, expected);
      case "Lambda": return this.compileLambda(e, sc, expected);
      case "This":
        if (sc.fn.isStatic || !sc.fn.cls) this.err(e, "CS0026", 'A palavra-chave "this" não é válida em um método, propriedade ou inicializador de campo estático');
        return this.E({ cls: sc.fn.cls }, fr => fr.self);
      case "Is": return this.compileIs(e, sc);
      case "As": {
        const c = this.compileExpr(e.e, sc);
        const t = this.resolveType(e.type, sc);
        if (isValueType(t) && !t.nullable) this.err(e, "CS0077", `O operador as deve ser usado com um tipo de referência ou tipo que permite valor nulo (${tq(t)} é um tipo de valor)`);
        this.checkBoxedTest(c.t, t, e);
        const test = this.typeTest(t);
        return this.mapE(c, t, v => (test(v) ? v : null));
      }
      case "Default": {
        const t = e.type ? this.resolveType(e.type, sc) : expected;
        if (!t) this.err(e, "CS8716", 'Não há nenhum tipo de destino para o literal "default"');
        const v = this.defaultValue(t);
        return this.E(t, () => v, null, { cv: typeof v === "object" && v !== null ? undefined : v });
      }
      case "SwitchExpr": return this.compileSwitchExpr(e, sc, expected);
      case "ThrowExpr": {
        const st = this.compileThrow({ e: e.e, line: e.line, col: e.col }, sc);
        return this.E("dynamic", null, function* (fr) { yield* st.g(fr); });
      }
      case "Typeof": {
        // typeof(int) é System.Int32: um objeto Type por tipo, então == funciona
        // tipo que o navegador não conhece (System.Uri, BindingFlags...): o servidor resolve
        let T;
        try { T = this.resolveType(e.type, sc); } catch (err) { if (err instanceof CompileError && err.code === "CS0246") this.unsupported(e, "typeof de tipo do .NET"); throw err; }
        if (!this.typeNameKnown(T, true)) this.unsupported(e, `typeof(${typeName(T)})`);
        const ty = typeObj(T);
        return this.E("Type", () => ty);
      }
      case "Base": this.err(e, "CS0175", 'Uso da palavra-chave "base" não é válido neste contexto (use base.Metodo())');
      case "OutDecl": this.err(e, "CS1525", "Declaração out só pode aparecer como argumento");
      default: this.unsupported(e, `a expressão ${e.k}`);
    }
  };

  // expressão síncrona derivada: aplica f ao valor
  P.mapE = function (c, t, f) {
    const s = c.s, g = c.g;
    if (s) return this.E(t, fr => f(s(fr)));
    return this.E(t, null, function* (fr) { return f(yield* g(fr)); });
  };

  // ============================================================ literais
  P.compileLit = function (e, expected) {
    let v = e.v, t = e.t;
    if (t === "float") v = Math.fround(v);
    if (t === "int" && expected === "float") { /* int literal em float: conversão normal */ }
    if (t === "null") return this.E("null", () => null, null, { cv: null });
    // 1.50m guarda as duas casas (escala 2), como no .NET
    if (t === "decimal" && typeof v === "number" && e.raw && /[eE]/.test(e.raw)) {
      // 1.234567890123456789e0m: aplica o expoente no texto, sem passar pelo double
      const mm = /^([0-9_]*\.?[0-9_]*)[eE]([+-]?\d+)/.exec(e.raw.replace(/_/g, ""));
      if (mm) {
        const [ip, fp = ""] = mm[1].split(".");
        let digits = ((ip || "0") + fp).replace(/^0+(?=\d)/, ""), scale = fp.length - Number(mm[2]);
        // decide antes de montar o texto: muito grande é erro; muito pequeno vira 0 (1e-1000000000m)
        if (/^0+$/.test(digits) || scale > digits.length + 30) { digits = "0"; scale = 0; }
        else if (digits.length - scale > 29) this.err(e, "CS0594", `A constante de ponto flutuante está fora do intervalo do tipo "decimal"`);
        if (scale < 0) { digits += "0".repeat(-scale); scale = 0; }
        if (scale > 0) digits = digits.padStart(scale + 1, "0");
        const txt = (v < 0 || Object.is(v, -0) ? "-" : "") + (scale > 0 ? digits.slice(0, digits.length - scale) + "." + digits.slice(digits.length - scale) : digits);
        try { v = decFromString(txt); }
        catch (ex) { if (ex instanceof CsException) this.err(e, "CS0594", `A constante de ponto flutuante está fora do intervalo do tipo "decimal"`); throw ex; }
      }
    }
    if (t === "decimal" && typeof v === "number" && e.raw && !/[eE]/.test(e.raw)) {
      const digits = e.raw.replace(/_/g, "");
      const i = digits.indexOf(".");
      // valor exato a partir do texto (79228162514264337593543950335m não perde dígitos); o parser já aplicou o sinal
      try { v = decFromString((v < 0 || Object.is(v, -0) ? "-" : "") + digits.replace(/^[-+]/, "").replace(/[mM]$/, "")); }
      catch (ex) { if (ex instanceof CsException) this.err(e, "CS0594", `A constante de ponto flutuante está fora do intervalo do tipo "decimal"`); throw ex; }
    }
    return this.E(t, () => v, null, { cv: v });
  };

  P.compileInterp = function (e, sc) {
    const parts = e.parts.map(p => {
      if (typeof p === "string") return p;
      const c = this.compileExpr(p.e, sc);
      if (c.t === "void") this.err(p.e, "CS0029", 'Não é possível converter implicitamente tipo "void" em "object"');
      return { c, fmt: p.fmt, align: p.align };
    });
    const self = this;
    const build = vals => {
      let s = "", j = 0;
      for (const p of parts) {
        if (typeof p === "string") s += p;
        else { s += self.fmt(vals[j], p.c.t, p.fmt, p.align); j++; }
      }
      return s;
    };
    const exprs = parts.filter(p => typeof p !== "string");
    if (exprs.every(p => p.c.s)) {
      const ss = exprs.map(p => p.c.s);
      return this.E("string", fr => build(ss.map(s => s(fr))));
    }
    return this.E("string", null, function* (fr) {
      const vals = [];
      for (const p of exprs) vals.push(p.c.s ? p.c.s(fr) : yield* p.c.g(fr));
      return build(vals);
    });
  };

  // ============================================================ public / private / protected
  const derives = (a, b) => { for (let c = a; c; c = c.base) if (c === b) return true; return false; };
  // quem pede é a classe do código que está sendo compilado (no código principal, nenhuma)
  P.canAccess = function (access, owner, sc, recvCls) {
    if (!owner || !access || access === "public" || access === "internal" || access === "protected internal") return true;
    for (let from = sc.fn.cls; from; from = from.outer) {
      if (access === "private" ? from === owner : derives(from, owner) && (!recvCls || derives(recvCls, from))) return true;
    }
    return false;
  };
  P.accessError = function (node, access, owner, sc, what, recvCls) {
    // protected usado por meio de um objeto da classe base: outra mensagem no C#
    if (access === "protected" && recvCls && this.canAccess(access, owner, sc, null)) {
      this.err(node, "CS1540", `Não é possível acessar o membro protegido ${Q(what)} por meio de um qualificador do tipo ${Q(recvCls.name)}; o qualificador deve ser do tipo ${Q(sc.fn.cls.name)} (ou derivado dele)`);
    }
    this.err(node, "CS0122", `${Q(what)} é inacessível devido ao seu nível de proteção`);
  };
  P.accessibleMethods = function (ms, node, sc, recvCls) {
    const ok = ms.filter(m => this.canAccess(m.access, m.cls, sc, m.isStatic ? null : recvCls));
    if (ok.length || !ms.length) return ok;
    const m = ms[0];
    this.accessError(node, m.access, m.cls, sc, `${m.cls.name}.${m.name}(${m.params.map(p => typeName(p.type)).join(", ")})`, recvCls);
  };
  // fora da classe que declarou, um evento só aceita += e -=
  P.eventError = function (lv, node) {
    const owner = lv.member.cls.name;
    this.err(node, "CS0070", `O evento ${Q(owner + "." + lv.name)} só pode aparecer do lado esquerdo de += ou -= (exceto quando usado dentro do tipo ${Q(owner)})`);
  };

  // nome solto que vem de "using static": devolve o acesso completo (Console.WriteLine)
  P.fromStaticUsing = function (e) {
    for (const type of this.staticUsings || []) {
      if (USING_STATIC[type].test(e.name)) return { k: "Member", obj: { k: "Name", name: type, line: e.line, col: e.col }, name: e.name, line: e.line, col: e.col };
    }
    return null;
  };

  P.isBuiltinMethodRef = function (e, sc) {
    const o = e.obj;
    if (e.k !== "Member" || !o || o.k !== "Name" || e.nullCond || !METHOD_REFS.test(`${o.name}.${e.name}`)) return false;
    return !sc.lookup(o.name) && !this.classes.has(o.name) && !(sc.fn.cls && this.lookupMember(sc.fn.cls, o.name));
  };
  // vira uma lambda que chama o método: a escolha da sobrecarga fica igual à de uma chamada normal
  P.methodRefLambda = function (e, sc, expected) {
    const names = (expected.params || []).map((_, i) => `<a${i}>`);
    const at = { line: e.line, col: e.col };
    const call = { k: "Call", callee: e, args: names.map(name => ({ e: { k: "Name", name, ...at } })), ...at };
    return this.compileLambda({ k: "Lambda", params: names.map(name => ({ name })), body: call, ...at }, sc, expected);
  };

  // ============================================================ nomes
  // onde procurar um membro: a classe e as bases; numa interface, também as interfaces que ela estende
  P.memberOwners = function (cls) {
    const out = [];
    for (let c = cls; c; c = c.base) out.push(c);
    if (cls.kind === "interface") {
      for (let i = 0; i < out.length; i++) {
        for (const name of out[i].ifaceNames) { const p = this.classes.get(name); if (p && !out.includes(p)) out.push(p); }
      }
    }
    return out;
  };
  P.findField = function (cls, name) {
    for (const c of this.memberOwners(cls)) {
      if (c.fields.has(name)) return { kind: "field", m: c.fields.get(name) };
      if (c.props.has(name)) return { kind: "prop", m: c.props.get(name) };
    }
    return null;
  };
  P.findMethods = function (cls, name) {
    const out = [];
    const keys = new Set();
    for (const c of this.memberOwners(cls)) {
      for (const m of c.methods.get(name) || []) if (!keys.has(m.key)) { keys.add(m.key); out.push(m); }
    }
    return out;
  };
  // classes aninhadas enxergam membros estáticos da classe de fora
  P.lookupMember = function (cls, name) {
    for (let c = cls; c; c = c.outer) {
      const f = this.findField(c, name);
      if (f) return { ...f, owner: c, outer: c !== cls };
      const ms = this.findMethods(c, name);
      if (ms.length) return { kind: "methods", ms, owner: c, outer: c !== cls };
    }
    return null;
  };

  P.typeRefOf = function (name) {
    if (this.classes.has(name)) return { typeRef: name, cls: this.classes.get(name) };
    if (this.enums.has(name)) return { typeRef: name, en: this.enums.get(name) };
    if (this.builtins.isStaticType(name)) return { typeRef: name, builtin: true };
    return null;
  };

  P.compileName = function (e, sc) {
    const name = e.name;
    if (e.predefined) {
      const tr = this.typeRefOf(name);
      if (tr) return { t: tr, typeOnly: true };
    }
    const r = sc.lookup(name);
    if (r && r.v) return this.readLV(this.localLV(r, e, name));
    if (r && r.f) return this.methodGroupValue(r.f, r.depth, e);
    const cls = sc.fn.cls;
    if (cls) {
      const mem = this.lookupMember(cls, name);
      if (mem) {
        if (mem.kind === "methods") {
          return this.methodGroupFromClass(mem.ms, sc, e, null);
        }
        return this.readLV(this.memberLV(mem, null, sc, e));
      }
    }
    const tr = this.typeRefOf(name);
    if (tr) return { t: tr, typeOnly: true };
    if (NAMESPACES.has(name)) return { t: { ns: name }, typeOnly: true };
    const full = this.fromStaticUsing(e);
    if (full) return this.compileMember(full, sc);
    // erro: nome não existe
    const opts = [];
    for (let s = sc; s; s = s.parent) { opts.push(...s.vars.keys(), ...s.funcs.keys()); }
    if (cls) for (let c = cls; c; c = c.base) opts.push(...c.fields.keys(), ...c.props.keys(), ...c.methods.keys());
    opts.push(...this.classes.keys(), ...this.enums.keys(), "Console", "Math", "Convert", "string", "int", "double");
    const s = suggest(name, opts);
    let extra = s ? `. Você quis dizer ${Q(s)}?` : "";
    if (!s && /^(writeline|write|readline)$/i.test(name)) extra = `. Use Console.${name[0].toUpperCase() + name.slice(1)}`;
    if (!s && name === "print") extra = ". Em C# use Console.WriteLine(...)";
    if (!s && (name === "True" || name === "False")) extra = `. Em C# é ${name.toLowerCase()} (minúsculo)`;
    this.err(e, "CS0103", `O nome ${Q(name)} não existe no contexto atual${extra}`);
  };

  P.methodGroupValue = function (info, depth, e) {
    const self = this;
    const slot = info.slot;
    const t = { fn: true, params: info.params.map(p => p.type), ret: info.ret };
    return this.E(t, fr => {
      const clo = frameAt(fr, depth).v[slot].closure;
      const f = new CsFunc(function* (args) { return yield* self.invoke(info, clo.self, args, clo); }, info.params.length, info.ret);
      f.key = [info, clo];
      return f;
    }, null, { methodGroup: info.name });
  };

  P.methodGroupFromClass = function (ms, sc, e, recvC) {
    const self = this;
    ms = this.accessibleMethods(ms, e, sc, recvC && recvC.t && e.obj && e.obj.k !== "This" && e.obj.k !== "Base" ? recvC.t.cls : null);
    if (ms.length > 1) {
      // várias sobrecargas: escolhe pelo tipo de delegate esperado quando possível (feito em coerce); liga ao objeto certo
      const m0 = ms[0];
      const t0 = { fn: true, params: m0.params.map(p => p.type), ret: m0.ret, group: ms };
      if (recvC && (recvC.s || recvC.g) && !recvC.static) {
        const rs = recvC.s, rg = recvC.g;
        const bindAll = o => { if (o === null || o === undefined) throw nullRef(); return o; };
        const make = (o, m) => self.makeDelegate(m, o);
        if (rs) return { t: t0, methodGroup: m0.name, group: ms, recvS: fr => bindAll(rs(fr)), s: fr => make(bindAll(rs(fr)), m0), g: function* (fr) { return make(bindAll(rs(fr)), m0); } };
        return { t: t0, methodGroup: m0.name, group: ms, recvG: rg, g: function* (fr) { return make(bindAll(yield* rg(fr)), m0); } };
      }
      return { t: t0, methodGroup: m0.name, s: fr => self.makeDelegate(m0, fr.self), g: function* (fr) { return self.makeDelegate(m0, fr.self); }, group: ms };
    }
    const m = ms[0];
    if (!m.isStatic && sc.fn.isStatic && !recvC) this.staticErr(e, m);
    const t = { fn: true, params: m.params.map(p => p.type), ret: m.ret };
    if (!m.isStatic && recvC && (recvC.s || recvC.g)) {
      // a.Metodo como delegate: liga ao objeto "a", não ao this atual
      const rs = recvC.s, rg = recvC.g;
      const bind = o => { if (o === null || o === undefined) throw nullRef(); return self.makeDelegate(m, o); };
      if (rs) return this.E(t, fr => bind(rs(fr)), null, { methodGroup: m.name, group: ms });
      return this.E(t, null, function* (fr) { return bind(yield* rg(fr)); }, { methodGroup: m.name, group: ms });
    }
    return this.E(t, fr => self.makeDelegate(m, m.isStatic ? null : fr.self), null, { methodGroup: m.name, group: ms });
  };

  P.makeDelegate = function (m, self_) {
    const self = this;
    const f = new CsFunc(function* (args) {
      let target = m;
      if (m.isVirtual && self_) target = self.dispatch(self_, m);
      return yield* self.invoke(target, self_, args);
    }, m.params.length, m.ret);
    f.key = [m, self_]; // o mesmo método do mesmo objeto: -= consegue tirar
    return f;
  };

  P.staticErr = function (e, m) {
    const owner = m.cls ? m.cls.name + "." : "";
    const what = m.params ? `${owner}${m.name}(${m.params.map(p => typeName(p.type)).join(", ")})` : owner + m.name;
    this.err(e, "CS0120", `Uma referência de objeto é necessária para o campo, método ou propriedade ${Q(what)} não estático. Dica: no Main (que é static), marque também esse membro como static`);
  };

  // ============================================================ "lvalues" (coisas que podem receber valor)
  // formato: { t, prepS?/prepG, getS?/getG, setS?/setG, info? }
  P.localLV = function (r, e, name) {
    const { v: info, depth } = r;
    const slot = info.slot;
    const self = this;
    const lv = { t: info.type, local: info, depth, name, node: e };
    if (info.declaring) {
      this.err(e, "CS0165", `Uso de variável local não atribuída ${Q(name)}`);
    }
    if (info.isRef) {
      lv.prepS = fr => frameAt(fr, depth);
      lv.getS = f => f.v[slot].get();
      lv.setS = (f, v) => f.v[slot].set(v);
    } else {
      lv.prepS = depth === 0 ? fr => fr : fr => frameAt(fr, depth);
      lv.getS = f => {
        const v = f.v[slot];
        if (v === UNASSIGNED) throw new CompileError(self.file, e.line, e.col, "CS0165", `Uso de variável local não atribuída ${Q(name)}`);
        return v;
      };
      lv.setS = (f, v) => { f.v[slot] = v; };
      lv.fast = { depth, slot };
    }
    if (info.isConst) lv.cv = info.constVal;
    return lv;
  };

  P.memberLV = function (mem, recvC, sc, e) {
    const { kind, m } = mem;
    const self = this;
    const isStatic = m.isStatic || m.isConst;
    if (!isStatic && !recvC && (sc.fn.isStatic || mem.outer)) this.staticErr(e, m);
    const owner = m.cls;
    const recvCls = !isStatic && recvC && !recvC.isBase && recvC.t ? recvC.t.cls : null;
    if (!this.canAccess(m.access, owner, sc, recvCls)) this.accessError(e, m.access, owner, sc, `${owner.name}.${m.name}`, recvCls);
    const lv = { t: m.type, member: m, node: e, name: m.name };
    if (kind === "prop") {
      if (!this.canAccess(m.getAccess, owner, sc, recvCls)) lv.getBlocked = true;
      if (!this.canAccess(m.setAccess, owner, sc, recvCls)) lv.setBlocked = true;
      if (m.initOnly) { // init: só no inicializador { }, no construtor (this) ou em outro init
        const viaThis = !e.obj || e.obj.k === "This" || e.obj.k === "Base";
        const inside = this.curCtorCls || (sc.fn.method && sc.fn.method.init ? sc.fn.cls : null);
        lv.initBlocked = !(viaThis && inside && derives(inside, owner));
      }
    }
    if (m.isEvent) {
      let inside = false;
      for (let from = sc.fn.cls; from; from = from.outer) if (from === owner) inside = true;
      if (!inside) lv.eventOutside = true;
    }
    if (m.isConst) { this.ensureConst(m); lv.cv = m.constVal; lv.readonlyConst = true; }
    // como obter o "dono" do campo
    if (isStatic) {
      const cls = m.cls;
      lv.prepS = () => { if (cls.staticState !== 2) self.ensureStatics(cls); return cls.statics; };
    } else if (recvC) {
      const rs = recvC.s, rg = recvC.g;
      if (rs) lv.prepS = fr => { const o = rs(fr); if (o === null || o === undefined) throw nullRef(); return o.f; };
      else lv.prepG = function* (fr) { const o = yield* rg(fr); if (o === null || o === undefined) throw nullRef(); return o.f; };
      if (kind === "prop" && !m.auto) {
        if (rs) lv.prepS = fr => { const o = rs(fr); if (o === null || o === undefined) throw nullRef(); return o; };
        else lv.prepG = function* (fr) { const o = yield* rg(fr); if (o === null || o === undefined) throw nullRef(); return o; };
      }
    } else {
      lv.prepS = kind === "prop" && !m.auto ? fr => fr.self : fr => fr.self.f;
    }
    if (kind === "field" || m.auto) {
      const name = m.name;
      if (m.isConst) { const cv = m.constVal; lv.getS = () => cv; }
      else lv.getS = o => o[name];
      lv.setS = (o, v) => { o[name] = v; };
      if (m.auto && m.isVirtual && !isStatic && !(recvC && recvC.isBase)) {
        // propriedade virtual sobrescrita com get/set próprios na classe filha
        lv.getS = null; lv.setS = null;
        lv.prepS = lv.prepS && (recvC ? (recvC.s ? fr => { const o = recvC.s(fr); if (o == null) throw nullRef(); return o; } : null) : fr => fr.self);
        if (!lv.prepS) lv.prepG = function* (fr) { const o = yield* recvC.g(fr); if (o == null) throw nullRef(); return o; };
        lv.getG = function* (o) { const p = self.dispatchProp(o, m); if (p.auto) return o.f[name]; return yield* self.invoke(p.getter, o, []); };
        lv.setG = function* (o, v) { const p = self.dispatchProp(o, m); if (p.auto) { o.f[name] = v; return; } yield* self.invoke(p.setter, o, [v]); };
      }
      if (m.readonly && kind === "field") lv.readonlyField = true;
      if (m.readonly && kind === "prop") lv.readonlyProp = true;
      if (kind === "prop" && m.setterDecl === null && m.auto) lv.noSetter = true;
      return lv;
    }
    // propriedade com corpo
    const getter = () => m.getter, setter = () => m.setter;
    lv.noSetter = !m.setterDecl;
    lv.noGetter = !m.getterDecl;
    // base.P chama a versão da classe base, sem despacho virtual (senão a filha chama a si mesma)
    const noVirt = !!(recvC && recvC.isBase);
    lv.getG = function* (o) {
      const target = m.isVirtual && !noVirt && o instanceof CsObject ? self.dispatchProp(o, m) : m;
      if (target.auto) return o.f[m.name];
      return yield* self.invoke(target.getter || getter(), isStatic ? null : o, []);
    };
    lv.setG = function* (o, v) {
      const target = m.isVirtual && !noVirt && o instanceof CsObject ? self.dispatchProp(o, m) : m;
      if (target.auto) { o.f[m.name] = v; return; }
      yield* self.invoke(target.setter || setter(), isStatic ? null : o, [v]);
    };
    if (isStatic) lv.prepS = () => { if (m.cls.staticState !== 2) self.ensureStatics(m.cls); return null; };
    return lv;
  };

  // constante de classe usada antes do corpo da classe ser compilado
  P.ensureConst = function (f) {
    if (f.constVal !== undefined || !f.init) return;
    if (f.resolving) this.err(f.decl, "CS0110", `A avaliação do valor da constante ${Q(f.cls.name + "." + f.name)} envolve uma definição circular`);
    f.resolving = true;
    const prevFile = this.file;
    this.file = f.cls.file;
    const sc = this.staticScope(f.cls);
    const c = this.compileInit(f.init, f.type, sc, f.decl);
    this.file = prevFile;
    f.resolving = false;
    if (c.cv === undefined) this.err(f.init, "CS0133", `A expressão atribuída a ${Q(f.cls.name + "." + f.name)} deve ser constante`);
    f.initC = c; f.constVal = c.cv;
  };

  P.dispatchProp = function (o, m) {
    for (let c = o.cls; c; c = c.base) { const p = c.props.get(m.name); if (p) return p; }
    return m;
  };

  P.readLV = function (lv) {
    const t = lv.t;
    if (lv.getBlocked) this.err(lv.node, "CS0271", `A propriedade ou o indexador ${Q(lv.member.cls.name + "." + lv.name)} não pode ser usado neste contexto porque o acessador get é inacessível`);
    if (lv.eventOutside) this.eventError(lv, lv.node);
    if (lv.noGetter) this.err(lv.node, "CS0154", `A propriedade ou o indexador ${Q(lv.name)} não pode ser usado neste contexto porque não tem o acessador get`);
    if (lv.cv !== undefined && lv.getS && !lv.prepG) { const cv = lv.cv; return this.E(t, () => cv, null, { cv }); }
    if (lv.fast && lv.fast.depth === 0) {
      const slot = lv.fast.slot, get = lv.getS;
      return this.E(t, fr => get(fr), null, { lv });
    }
    if (lv.prepS && lv.getS) { const p = lv.prepS, g = lv.getS; return this.E(t, fr => g(p(fr)), null, { lv }); }
    const prepS = lv.prepS, prepG = lv.prepG, getS = lv.getS, getG = lv.getG;
    return this.E(t, null, function* (fr) {
      const o = prepS ? prepS(fr) : yield* prepG(fr);
      return getS ? getS(o) : yield* getG(o);
    }, { lv });
  };

  P.checkWritable = function (lv, e) {
    if (lv.setBlocked) this.err(e, "CS0272", `A propriedade ou o indexador ${Q(lv.member.cls.name + "." + lv.name)} não pode ser usado neste contexto porque o acessador set é inacessível`);
    if (lv.initBlocked) this.err(e, "CS8852", `A propriedade somente de inicialização ou o indexador ${Q(lv.member.cls.name + "." + lv.name)} só pode ser atribuído em um inicializador de objeto, em 'this' ou 'base' em um construtor de instância ou em um acessador 'init'.`);
    if (lv.eventOutside) this.eventError(lv, e);
    if (lv.local && lv.local.readonly === "foreach") this.err(e, "CS1656", `Não é possível atribuir a ${Q(lv.name)} porque ele é uma "variável de iteração foreach"`);
    if (lv.local && lv.local.isConst) this.err(e, "CS0131", `O lado esquerdo de uma atribuição deve ser uma variável, propriedade ou indexador (${Q(lv.name)} é uma constante)`);
    if (lv.readonlyConst) this.err(e, "CS0131", `O lado esquerdo de uma atribuição deve ser uma variável, propriedade ou indexador (${Q(lv.name)} é uma constante)`);
    if (lv.readOnlyIndexer) this.err(e, "CS0200", `A propriedade ou o indexador ${Q(lv.readOnlyIndexer)} não pode ser atribuído, pois é somente leitura${lv.readOnlyIndexer === "string.this[int]" ? " (textos não mudam: monte um novo texto)" : ""}`);
    if (lv.noSetter && !this.inCtorOf(lv)) this.err(e, "CS0200", `A propriedade ou o indexador ${Q((lv.member && lv.member.cls ? lv.member.cls.name + "." : "") + lv.name)} não pode ser atribuído, pois é somente leitura`);
    if (lv.readonlyField && !this.inCtorOf(lv)) this.err(e, "CS0191", `Um campo somente leitura ${Q(lv.name)} não pode ser atribuído (exceto em um construtor ou inicializador)`);
    if (lv.cantModify) this.err(e, "CS1612", "Não é possível modificar o valor retornado, pois ele não é uma variável (guarde a tupla numa variável antes de alterar)");
    if (!lv.setS && !lv.setG) this.err(e, "CS0131", "O lado esquerdo de uma atribuição deve ser uma variável, propriedade ou indexador");
  };
  P.inCtorOf = function (lv) { return this.curCtorCls && lv.member && lv.member.cls === this.curCtorCls; };

  P.compileLValue = function (e, sc) {
    switch (e.k) {
      case "Name": {
        const r = sc.lookup(e.name);
        if (r && r.v) return this.localLV(r, e, e.name);
        if (r && r.f) this.err(e, "CS1656", `Não é possível atribuir a ${Q(e.name)} porque ele é um "grupo de métodos"`);
        const cls = sc.fn.cls;
        if (cls) {
          const mem = this.lookupMember(cls, e.name);
          if (mem && mem.kind !== "methods") return this.memberLV(mem, null, sc, e);
          if (mem) this.err(e, "CS1656", `Não é possível atribuir a ${Q(e.name)} porque ele é um "grupo de métodos"`);
        }
        const full = this.fromStaticUsing(e);
        if (full) return this.memberAccessLV(full, sc);
        this.compileName(e, sc); // gera o erro CS0103 adequado
        break;
      }
      case "Member": return this.memberAccessLV(e, sc);
      case "Index": return this.indexLV(e, sc);
      case "Paren": return this.compileLValue(e.e, sc);
      default: break;
    }
    this.err(e, "CS0131", "O lado esquerdo de uma atribuição deve ser uma variável, propriedade ou indexador");
  };

  // ============================================================ membros
  P.compileTarget = function (objNode, sc) {
    // obj pode ser tipo (Console), namespace (System) ou valor
    if (objNode.k === "Name") return this.compileName(objNode, sc);
    if (objNode.k === "Member") {
      const inner = this.compileTarget(objNode.obj, sc);
      if (inner.t && inner.t.ns) {
        const tr = this.typeRefOf(objNode.name);
        if (tr) return { t: tr, typeOnly: true };
        if (NAMESPACES.has(objNode.name)) return { t: { ns: objNode.name }, typeOnly: true };
        this.unsupported(objNode, `o namespace ${inner.t.ns}.${objNode.name}`);
      }
      return this.compileMemberOn(inner, objNode, sc);
    }
    if (objNode.k === "Base") {
      const cls = sc.fn.cls;
      if (!cls || !cls.base) this.err(objNode, "CS0175", 'Uso da palavra-chave "base" não é válido neste contexto');
      if (sc.fn.isStatic) this.err(objNode, "CS1511", 'A palavra-chave "base" não está disponível em um método estático');
      return { t: { cls: cls.base }, s: fr => fr.self, g: function* (fr) { return fr.self; }, isBase: true };
    }
    return this.compileExpr(objNode, sc);
  };

  P.compileMember = function (e, sc) {
    const obj = this.compileTarget(e.obj, sc);
    return this.compileMemberOn(obj, e, sc);
  };

  P.compileMemberOn = function (obj, e, sc) {
    const name = e.name;
    const t = obj.t;
    if (t && t.tuple && !["ToString", "Equals", "GetHashCode", "CompareTo"].includes(name)) return this.readLV(this.tupleMemberLV(obj, e));
    if (t && t.ns) {
      const tr = this.typeRefOf(name);
      if (tr) return { t: tr, typeOnly: true };
      if (NAMESPACES.has(name)) return { t: { ns: name }, typeOnly: true };
      this.unsupported(e, `${t.ns}.${name}`);
    }
    if (t && t.typeRef) {
      if (t.cls) {
        const mem = this.findField(t.cls, name);
        if (mem) {
          if (!mem.m.isStatic && !mem.m.isConst) this.err(e, "CS0120", `Uma referência de objeto é necessária para o campo, método ou propriedade ${Q(t.cls.name + "." + name)} não estático`);
          return this.readLV(this.memberLV(mem, null, sc, e));
        }
        const ms = this.findMethods(t.cls, name).filter(m => m.isStatic);
        if (ms.length) return this.methodGroupFromClass(ms, sc, e, { static: true });
        // tipo declarado dentro da classe (Outer.Inner, Outer.Cor): também nas classes base
        const nested = this.classes.get(name) || this.enums.get(name);
        if (nested) { for (let c = t.cls; c; c = c.base) if (nested.outer === c) return { t: this.typeRefOf(name), typeOnly: true }; }
        const opts = [...t.cls.fields.keys(), ...t.cls.props.keys(), ...t.cls.methods.keys()];
        const s = suggest(name, opts);
        this.err(e, "CS0117", `${Q(t.cls.name)} não contém uma definição para ${Q(name)}${s ? `. Você quis dizer ${Q(s)}?` : ""}`);
      }
      if (t.en) {
        if (!t.en.members.has(name)) {
          const s = suggest(name, [...t.en.members.keys()]);
          this.err(e, "CS0117", `${Q(t.en.name)} não contém uma definição para ${Q(name)}${s ? `. Você quis dizer ${Q(s)}?` : ""}`);
        }
        const v = enumValue(t.en, t.en.members.get(name));
        return this.E({ en: t.en }, () => v, null, { cv: v });
      }
      return this.builtins.staticMember(t.typeRef, name, e, sc);
    }
    if (obj.typeOnly) this.err(e, "CS0119", `${Q(typeName(t))} é um tipo, que não é válido no contexto fornecido`);
    if (t === "void") this.err(e, "CS0023", `O operador "." não pode ser aplicado ao operando do tipo "void"`);
    if (e.nullCond) return this.nullCondWrap(obj, o => this.compileMemberOn(o, { ...e, nullCond: false }, sc));
    if (t && t.cls) {
      const mem = this.findField(t.cls, name);
      if (mem) return this.readLV(this.memberLV(mem, obj, sc, e));
      const ms = this.findMethods(t.cls, name);
      if (ms.length) return this.methodGroupFromClass(ms.filter(m => !m.isStatic), sc, e, obj);
      if (t.cls.baseName && name === "Message") return this.mapE(obj, "string", o => { if (!o) throw nullRef(); return o.f.Message; });
      const opts = [];
      for (let c = t.cls; c; c = c.base) opts.push(...c.fields.keys(), ...c.props.keys(), ...c.methods.keys());
      const s = suggest(name, opts);
      this.err(e, "CS1061", `${Q(t.cls.name)} não contém uma definição para ${Q(name)} e não foi possível encontrar nenhum método de extensão ${Q(name)} que aceite um primeiro argumento do tipo ${Q(t.cls.name)}${s ? `. Você quis dizer ${Q(s)}?` : ""}`);
    }
    return this.builtins.instanceMember(obj, name, e, sc);
  };

  P.compileNullCond = function (e, sc) {
    const target = this.compileExpr(e.target, sc);
    if (isValueType(target.t) && !(target.t && target.t.nullable)) this.err(e, "CS0023", `O operador "?" não pode ser aplicado ao operando do tipo ${tq(target.t)}`);
    const inner = target.t && target.t.nullable ? target.t.nullable : target.t;
    this.holes ||= new Map();
    return this.nullCondWrap({ ...target, t: inner }, o => {
      this.holes.set(e.hole, o);
      try { return this.compileExpr(e.body, sc); } finally { this.holes.delete(e.hole); }
    });
  };

  // obj?.Membro
  P.nullCondWrap = function (obj, build) {
    const key = Symbol("nc"); // valor do alvo guardado no frame (seguro com recursão)
    const inner = build({ t: obj.t, s: fr => fr[key], g: function* (fr) { return fr[key]; } });
    let t = inner.t;
    if (isValueType(t) && !(t && t.nullable)) t = { nullable: t };
    if (t === "void") t = "void";
    const os = obj.s, og = obj.g, is = inner.s, ig = inner.g;
    if (os && is) return this.E(t, fr => { const o = os(fr); if (o === null || o === undefined) return null; fr[key] = o; return is(fr); });
    return this.E(t, null, function* (fr) {
      const o = os ? os(fr) : yield* og(fr);
      if (o === null || o === undefined) return null;
      fr[key] = o;
      return is ? is(fr) : yield* ig(fr);
    });
  };

  P.memberAccessLV = function (e, sc) {
    const obj = this.compileTarget(e.obj, sc);
    const t = obj.t;
    if (t && t.tuple) {
      // t.Item1 = ...: altera a tupla que estiver na variável/campo/posição na hora de gravar
      // (t.Item1 = (t = (3, 4)).Item2 grava na tupla nova, como no C#)
      const target = e.obj.k === "Paren" ? e.obj.e : e.obj;
      if (["Name", "Member", "Index"].includes(target.k)) {
        const base = this.tupleMemberLV(obj, e);
        if (base.cantModify) return base;
        const inner = this.compileLValue(target, sc);
        const i = base.index;
        const lv = { node: e, name: e.name, t: base.t };
        let cur = null;
        if (inner.fast && inner.getS && !inner.prepS && !inner.prepG) { lv.prepS = fr => fr; cur = o => inner.getS(o); }
        else if (inner.getS && (inner.prepS || inner.prepG)) { lv.prepS = inner.prepS; lv.prepG = inner.prepG; cur = o => inner.getS(o); }
        if (cur) {
          lv.getS = o => cur(o).items[i];
          lv.setS = (o, v) => { cur(o).items[i] = v; };
          return lv;
        }
        return base;
      }
      return this.tupleMemberLV(obj, e);
    }
    if (t && t.typeRef) {
      if (t.cls) {
        const mem = this.findField(t.cls, e.name);
        if (mem) return this.memberLV(mem, null, sc, e);
        this.err(e, "CS0117", `${Q(t.cls.name)} não contém uma definição para ${Q(e.name)}`);
      }
      if (t.builtin) return this.builtins.staticLV(t.typeRef, e.name, e, sc);
      this.err(e, "CS0131", "O lado esquerdo de uma atribuição deve ser uma variável, propriedade ou indexador");
    }
    if (t && t.cls) {
      const mem = this.findField(t.cls, e.name);
      if (mem) return this.memberLV(mem, obj, sc, e);
      if (this.findMethods(t.cls, e.name).length) this.err(e, "CS1656", `Não é possível atribuir a ${Q(e.name)} porque ele é um "grupo de métodos"`);
      this.err(e, "CS1061", `${Q(t.cls.name)} não contém uma definição para ${Q(e.name)}`);
    }
    return this.builtins.instanceLV(obj, e.name, e, sc);
  };

  // ============================================================ indexadores
  // o navegador só mostra o nome .NET de tipos que ele conhece por inteiro
  const TYPE_GEN_OK = ["List", "Dictionary", "HashSet", "Queue", "Stack", "KeyValuePair"];
  const TYPE_SIMPLE_OK = ["DateTime", "TimeSpan", "Random"];
  P.typeNameKnown = function (t, isTypeof) {
    if (!t) return false;
    if (typeof t === "string") return t === "dynamic" ? false : (t in DOTNET_NAMES && t !== "void") || TYPE_SIMPLE_OK.includes(t) || (isTypeof && ["Type", "Exception", "void"].includes(t));
    // int[][,]: o parser guarda as dimensões em outra ordem; vetor misto fica com o servidor
    if (t.arr) return !(t.arr.arr && ((t.dims || 1) > 1 || (t.arr.dims || 1) > 1)) && this.typeNameKnown(t.arr, isTypeof);
    if (t.tuple) return t.tuple.length <= 7 && t.tuple.every(x => this.typeNameKnown(x, isTypeof));
    if (t.gen) return TYPE_GEN_OK.includes(t.gen) && !t.sorted && !t.iface && t.args.every(x => x === "dynamic" || this.typeNameKnown(x, isTypeof));
    if (t.nullable) return this.typeNameKnown(t.nullable, isTypeof);
    if (t.en) return !genericChain(t.en);
    if (t.cls) return !genericChain(t.cls);
    return false;
  };
  // classe genérica ou dentro de uma classe genérica (Outer<T>.Inner): o nome leva os argumentos
  const genericChain = cls => { for (let o = cls; o; o = o.outer) if (o.typeParams && o.typeParams.length) return true; return false; };

  // x.GetType(): o tipo exato do valor
  P.getTypeOf = function (obj, node) {
    const t = obj.t;
    if (t && t.cls && !genericChain(t.cls) && t.cls.kind !== "interface") {
      // classe: o objeto pode ser de uma classe filha, então o tipo vem do valor
      const cls = t.cls;
      for (const k of this.classes.values()) {
        if (!genericChain(k)) continue;
        for (let b = k.base; b; b = b.base) if (b === cls) this.unsupported(node, "GetType() com classe genérica filha");
      }
      return this.mapE(obj, "Type", v => { if (v === null || v === undefined) throw nullRef(); return typeObj(v instanceof CsObject ? { cls: v.cls } : t); });
    }
    // object[] pode guardar um string[] (covariância): só quando o item não tem tipos filhos
    const exactElem = x => (x && x.arr ? exactElem(x.arr) : x === "string" || (isValueType(x) && !(x && x.cls && x.cls.kind !== "struct")));
    if (t && t.arr && !exactElem(t.arr)) this.unsupported(node, "GetType() em vetor de tipos de referência");
    const st = t && t.nullable ? t.nullable : t;
    if (st !== "object" && !(st && st.cls) && this.typeNameKnown(st, false)) {
      const ty = typeObj(st);
      return this.mapE(obj, "Type", v => { if (v === null || v === undefined) throw nullRef(); return ty; });
    }
    this.unsupported(node, `GetType() em ${typeName(t)}`);
  };

  P.indexLV = function (e, sc) {
    if (e.args.some(a => a.k === "Range")) return this.rangeLV(e, sc);
    const obj = this.compileExpr(e.obj, sc);
    const t = obj.t;
    const self = this;
    // a[^1]: a posição é contada do fim (Length - 1)
    const fromEnd = e.args.map(a => a.k === "FromEnd");
    const idx = e.args.map(a => this.compileExpr(a.k === "FromEnd" ? a.e : a, sc));
    const lv = { node: e, name: "this[]" };
    const intIdx = () => {
      for (let i = 0; i < idx.length; i++) {
        if (!isIntegral(idx[i].t) && !isDyn(idx[i].t)) this.err(e.args[i], "CS0029", `Não é possível converter implicitamente tipo ${tq(idx[i].t)} em "int" (a posição precisa ser um número inteiro)`);
      }
      return idx.map(c => this.convert(c, c.t, "int"));
    };
    let get, set, args;
    if (t === "string") {
      args = intIdx();
      lv.t = "char";
      get = (o, [i]) => { if (o === null) throw nullRef(); if (i < 0 || i >= o.length) throw indexOut(); return o[i]; };
      lv.readOnlyIndexer = "string.this[int]";
    } else if (t && t.arr) {
      args = intIdx();
      if (args.length !== t.dims) this.err(e, "CS0022", `Número incorreto de índices dentro de []; esperava-se ${t.dims}`);
      lv.t = t.arr;
      lv.isArrayElem = true;
      const flat = (o, ix) => {
        if (o === null || o === undefined) throw nullRef();
        if (ix.length === 1) { const i = ix[0]; if (i < 0 || i >= o.data.length) throw indexOut(); return i; }
        let p = 0;
        for (let k = 0; k < ix.length; k++) { if (ix[k] < 0 || ix[k] >= o.dims[k]) throw indexOut(); p = p * o.dims[k] + ix[k]; }
        return p;
      };
      get = (o, ix) => o.data[flat(o, ix)];
      const staticElem = t.arr;
      set = (o, ix, v) => {
        const p = flat(o, ix);
        // object[] a = new string[1]; a[0] = 42; -> o vetor de verdade é de string
        if (v !== null && v !== undefined && o.elemType !== staticElem && !sameType(o.elemType, staticElem) && !self.typeTest(o.elemType)(v)) {
          throw exc("ArrayTypeMismatchException", "Attempted to access an element as a type incompatible with the array.");
        }
        o.data[p] = v;
      };
    } else if (t && t.gen === "List") {
      args = intIdx();
      lv.t = t.args[0];
      const chk = (o, i) => { if (o === null) throw nullRef(); if (i < 0 || i >= o.items.length) throw argOut(); };
      get = (o, [i]) => { chk(o, i); return o.items[i]; };
      set = (o, [i], v) => { chk(o, i); o.items[i] = v; o.version++; };
    } else if (t && t.gen === "Dictionary") {
      args = [this.coerce(idx[0], t.args[0], e.args[0])];
      lv.t = t.args[1];
      get = (o, [k]) => {
        if (o === null) throw nullRef();
        if (k === null || k === undefined) throw exc("ArgumentNullException", "Value cannot be null. (Parameter 'key')");
        const en = o.map.get(keyOf(k));
        if (!en) throw exc("KeyNotFoundException", `The given key '${self.str(k, t.args[0])}' was not present in the dictionary.`);
        return en.v;
      };
      set = (o, [k], v) => {
        if (o === null) throw nullRef();
        if (k === null || k === undefined) throw exc("ArgumentNullException", "Value cannot be null. (Parameter 'key')");
        const key = keyOf(k);
        const en = o.map.get(key);
        if (en) en.v = v; else { o.map.set(key, { k, v }); o.version++; }
      };
    } else if (t === "StringBuilder") {
      args = intIdx();
      lv.t = "char";
      get = (o, [i]) => { if (i < 0 || i >= o.s.length) throw argOut(); return o.s[i]; };
      set = (o, [i], v) => { if (i < 0 || i >= o.s.length) throw argOut(); o.s = o.s.slice(0, i) + v + o.s.slice(i + 1); };
    } else if (isDyn(t)) {
      args = idx;
      lv.t = "dynamic";
      get = (o, ix) => {
        if (o instanceof CsArray) { const i = ix[0]; if (i < 0 || i >= o.data.length) throw indexOut(); return o.data[i]; }
        if (o instanceof CsList) { const i = ix[0]; if (i < 0 || i >= o.items.length) throw argOut(); return o.items[i]; }
        if (typeof o === "string") return o[ix[0]];
        if (o instanceof CsDict) { const en = o.map.get(keyOf(ix[0])); if (!en) throw exc("KeyNotFoundException", "The given key was not present in the dictionary."); return en.v; }
        throw nullRef();
      };
    } else if (t && t.cls) {
      this.unsupported(e, "indexadores em classes (this[...])");
    } else if (t && ["IList", "IReadOnlyList"].includes(t.gen)) {
      this.unsupported(e, `indexação em ${typeName(t)}`);
    } else {
      this.err(e, "CS0021", `Não é possível aplicar a indexação com [] a uma expressão do tipo ${tq(t)}`);
    }
    if (fromEnd.some(Boolean)) {
      let lenOf;
      if (t === "string") lenOf = o => o.length;
      else if (t && t.arr && t.dims === 1) lenOf = o => o.data.length;
      else if (t && t.gen === "List") lenOf = o => o.items.length;
      else if (t === "StringBuilder") lenOf = o => o.s.length;
      else if (isDyn(t) || (t && (t.arr || t.cls))) this.unsupported(e, "^ nesse tipo de valor");
      else this.err(e.args[fromEnd.indexOf(true)], "CS1503", `Argumento 1: não é possível converter de "System.Index" para ${tq(t && t.gen === "Dictionary" ? t.args[0] : "int")} (^ só funciona em textos, vetores e listas)`);
      // a posição é resolvida uma vez, antes do lado direito: a[^1] = F(a) usa o tamanho de antes de F mudar a lista
      lv.fixEnd = (o, ix) => { if (o === null || o === undefined) throw nullRef(); const n = lenOf(o); return ix.map((v, k) => (fromEnd[k] ? n - v : v)); };
    }
    const os = obj.s, og = obj.g;
    const allS = os && args.every(a => a.s);
    if (allS) {
      const as = args.map(a => a.s);
      lv.prepS = fr => [os(fr), as.map(a => a(fr))];
    } else {
      lv.prepG = function* (fr) {
        const o = os ? os(fr) : yield* og(fr);
        const ix = [];
        for (const a of args) ix.push(a.s ? a.s(fr) : yield* a.g(fr));
        return [o, ix];
      };
    }
    if (lv.fixEnd) {
      const fixEnd = lv.fixEnd;
      if (lv.prepS) { const p0 = lv.prepS; lv.prepS = fr => { const [o, ix] = p0(fr); return [o, fixEnd(o, ix)]; }; }
      else { const p0 = lv.prepG; lv.prepG = function* (fr) { const [o, ix] = yield* p0(fr); return [o, fixEnd(o, ix)]; }; }
    }
    lv.getS = ([o, ix]) => get(o, ix);
    if (set) lv.setS = ([o, ix], v) => set(o, ix, v);
    return lv;
  };

  // [1, 2, ..outra]: o tipo vem de onde a coleção vai (int[], List<int>, HashSet<int>...)
  P.compileCollExpr = function (e, sc, expected) {
    const T = expected && expected.nullable ? expected.nullable : expected;
    if (!T || isDyn(T) || T === "object") {
      if (!T) this.unsupported(e, "expressão de coleção sem tipo de destino");
      this.err(e, "CS9174", `Não é possível inicializar o tipo ${tq(T)} com uma expressão de coleção`);
    }
    let elemT, make;
    if (T.arr && T.dims === 1) { elemT = T.arr; make = xs => new CsArray(elemT, xs); }
    else if (T.gen && ["List", "IList", "ICollection", "IEnumerable", "IReadOnlyList", "IReadOnlyCollection"].includes(T.gen)) { elemT = T.args[0]; make = xs => new CsList(elemT, xs); }
    else if (T.gen === "HashSet" || T.gen === "ISet") { elemT = T.args[0]; make = xs => { const st = new CsSet(elemT, !!T.sorted); for (const x of xs) st.add(x); return st; }; }
    else if (T.gen && /Dictionary$/.test(T.gen) && e.items.length === 0) {
      // Dictionary<K, V> d = []; cria um dicionário vazio
      const sorted = !!T.sorted;
      return this.E(T, () => { const d = new CsDict(T.args[0], T.args[1]); d.sorted = sorted; return d; });
    }
    else if (T.gen || T.cls) this.unsupported(e, `expressão de coleção para ${typeName(T)}`);
    else this.err(e, "CS9174", `Não é possível inicializar o tipo ${tq(T)} com uma expressão de coleção`);
    const self = this;
    const parts = e.items.map(it => {
      if (!it.spread) { const c0 = this.compileExpr(it.e, sc, elemT); return { c: this.coerce(c0, elemT, it.e), vt: isValueType(c0.t) || isValueType(elemT) }; }
      const c = this.compileExpr(it.e, sc);
      const et = elemTypeOf(c.t);
      if (c.t && c.t.cls) this.unsupported(it.e, "espalhar (..) um objeto de classe própria");
      if (!(c.t === "string" || c.t.arr || c.t.gen || isDyn(c.t))) this.err(it.e, "CS1579", `A instrução de espalhamento (..) não pode operar em variáveis do tipo ${tq(c.t)}`);
      if (!isDyn(et) && !canImplicit(et, elemT)) this.err(it.e, "CS0029", `Não é possível converter implicitamente tipo ${tq(et)} em ${tq(elemT)}`);
      const conv = this.convFn(isDyn(et) ? "dynamic" : et, elemT); // [..dinamicos] também converte cada item
      return { c, spread: true, conv, vt: isValueType(et) || isValueType(elemT) };
    });
    // struct entra como cópia (mudar o item novo não muda o original); uma caixa que já existe (object/dynamic) continua a mesma
    const add = (out, p, v) => {
      const cp = p.vt ? copyVal : x => x;
      if (!p.spread) { out.push(cp(v)); return; }
      if (v === null || v === undefined) throw nullRef();
      for (const x of self.iterate(v).items) out.push(cp(p.conv ? p.conv(x) : x));
    };
    if (parts.every(p => p.c.s)) return this.E(T, fr => { const out = []; for (const p of parts) add(out, p, p.c.s(fr)); return make(out); });
    return this.E(T, null, function* (fr) { const out = []; for (const p of parts) add(out, p, p.c.s ? p.c.s(fr) : yield* p.c.g(fr)); return make(out); });
  };

  // texto[1..3], vetor[..^1]: devolve um pedaço novo (só leitura)
  P.rangeLV = function (e, sc) {
    if (e.args.length !== 1) this.err(e, "CS0022", "Número incorreto de índices dentro de []");
    const r = e.args[0];
    const obj = this.compileExpr(e.obj, sc);
    const t = obj.t;
    let lenOf, slice;
    if (t === "string") { lenOf = o => o.length; slice = (o, a, b) => o.slice(a, b); }
    else if (t && t.arr && t.dims === 1) { lenOf = o => o.data.length; const cp = isValueType(t.arr) ? copyVal : x => x; slice = (o, a, b) => new CsArray(o.elemType, o.data.slice(a, b).map(cp)); }
    else if (isDyn(t) || (t && t.cls)) this.unsupported(e, "intervalo (..) nesse tipo de valor");
    else if (t && t.gen === "List") this.err(r, "CS1503", 'Argumento 1: não é possível converter de "System.Range" para "int" (em listas use GetRange(início, quantidade))');
    else this.err(r, "CS0021", `Não é possível aplicar o intervalo [..] a uma expressão do tipo ${tq(t)}`);
    const part = p => {
      if (!p) return null;
      const end = p.k === "FromEnd";
      const c = this.compileExpr(end ? p.e : p, sc);
      if (!isIntegral(c.t) && !isDyn(c.t)) this.err(p, "CS0029", `Não é possível converter implicitamente tipo ${tq(c.t)} em "int" (as pontas do intervalo precisam ser números inteiros)`);
      return { c: this.convert(c, c.t, "int"), end };
    };
    const from = part(r.from), to = part(r.to);
    const args = [from && from.c, to && to.c].filter(Boolean);
    const run = (o, fv, tv) => {
      if (o === null || o === undefined) throw nullRef();
      const n = lenOf(o);
      const a = from ? (from.end ? n - fv : fv) : 0;
      const b = to ? (to.end ? n - tv : tv) : n;
      if (a < 0 || b > n || a > b) throw exc("ArgumentOutOfRangeException", "Specified argument was out of the range of valid values. (Parameter 'length')");
      return slice(o, a, b);
    };
    const lv = { node: e, name: "this[..]", t };
    const os = obj.s, og = obj.g;
    if (os && args.every(a => a.s)) {
      const as = args.map(a => a.s);
      lv.prepS = fr => [os(fr), as.map(a => a(fr))];
    } else {
      lv.prepG = function* (fr) {
        const o = os ? os(fr) : yield* og(fr);
        const vs = [];
        for (const a of args) vs.push(a.s ? a.s(fr) : yield* a.g(fr));
        return [o, vs];
      };
    }
    lv.getS = ([o, vs]) => { let k = 0; const fv = from ? vs[k++] : 0; const tv = to ? vs[k++] : 0; return run(o, fv, tv); };
    return lv;
  };

  // ============================================================ chamadas
  P.compileCall = function (e, sc, expected) {
    const callee = e.callee;
    if (callee.k === "Name") {
      const name = callee.name;
      const r = sc.lookup(name);
      if (r && r.f) return this.callLocalFunc(r.f, r.depth, e, sc);
      if (r && r.v) return this.callDelegate(this.readLV(this.localLV(r, callee, name)), e, sc, name);
      const cls = sc.fn.cls;
      if (cls) {
        const mem = this.lookupMember(cls, name);
        if (mem && mem.kind === "methods") return this.callUserMethods(mem.ms, null, e, sc, name, { implicitThis: true, outer: mem.outer });
        if (mem) return this.callDelegate(this.readLV(this.memberLV(mem, null, sc, callee)), e, sc, name);
      }
      if (name === "nameof") return this.E("string", () => "");
      // GetType() / ToString() sem "this." dentro de um método de instância
      if (cls && !sc.fn.isStatic && ["GetType", "ToString", "GetHashCode", "Equals"].includes(name)) {
        const thisNode = { k: "This", line: callee.line, col: callee.col };
        return this.compileCall({ ...e, callee: { ...callee, k: "Member", obj: thisNode, name } }, sc, expected);
      }
      const full = this.fromStaticUsing(callee);
      if (full) return this.compileCall({ ...e, callee: full }, sc, expected);
      // nome desconhecido
      this.compileName(callee, sc);
    }
    if (callee.k === "Member") {
      if (callee.obj.k === "Base") {
        const cls = sc.fn.cls;
        if (!cls || !cls.base) this.err(callee.obj, "CS0175", 'Uso da palavra-chave "base" não é válido neste contexto');
        const ms = this.findMethods(cls.base, callee.name);
        if (!ms.length && callee.name === "ToString") return this.E("string", fr => cls.base.name);
        if (!ms.length) this.err(callee, "CS0117", `${Q(cls.base.name)} não contém uma definição para ${Q(callee.name)}`);
        return this.callUserMethods(ms, { t: { cls: cls.base }, s: fr => fr.self }, e, sc, callee.name, { nonVirtual: true });
      }
      const obj = this.compileTarget(callee.obj, sc);
      const t = obj.t;
      if (t && t.ns) this.unsupported(callee, `${t.ns}.${callee.name}`);
      if (t && t.typeRef) {
        if (t.cls) {
          const ms = this.findMethods(t.cls, callee.name);
          if (ms.length) {
            const statics = ms.filter(m => m.isStatic);
            if (!statics.length) this.err(callee, "CS0120", `Uma referência de objeto é necessária para o campo, método ou propriedade ${Q(t.cls.name + "." + callee.name)} não estático`);
            return this.callUserMethods(statics, null, e, sc, callee.name, {});
          }
          const f = this.findField(t.cls, callee.name);
          if (f) return this.callDelegate(this.readLV(this.memberLV(f, null, sc, callee)), e, sc, callee.name);
          const opts = [...t.cls.methods.keys(), ...t.cls.fields.keys()];
          const s = suggest(callee.name, opts);
          this.err(callee, "CS0117", `${Q(t.cls.name)} não contém uma definição para ${Q(callee.name)}${s ? `. Você quis dizer ${Q(s)}?` : ""}`);
        }
        if (t.en) this.unsupported(callee, `métodos do enum ${t.en.name}`);
        return this.builtins.staticCall(t.typeRef, callee.name, e.args, sc, e, expected, callee);
      }
      if (obj.typeOnly) this.err(callee, "CS0119", `${Q(typeName(t))} é um tipo, que não é válido no contexto fornecido`);
      if (callee.nullCond) return this.nullCondWrap(obj, o => this.compileCall({ ...e, callee: { ...callee, nullCond: false, obj: { k: "__compiled", c: o } } }, sc, expected));
      if (t && t.cls) {
        const ms = this.findMethods(t.cls, callee.name).filter(m => !m.isStatic);
        if (ms.length) return this.callUserMethods(ms, obj, e, sc, callee.name, {});
        const f = this.findField(t.cls, callee.name);
        if (f && f.m.type && f.m.type.fn) return this.callDelegate(this.readLV(this.memberLV(f, obj, sc, callee)), e, sc, callee.name);
        if (["ToString", "Equals", "GetHashCode", "GetType"].includes(callee.name)) return this.builtins.instanceCall(obj, callee.name, e.args, sc, e, expected);
        if (t.cls.baseName && callee.name === "ToString") return this.builtins.instanceCall(obj, callee.name, e.args, sc, e, expected);
        const opts = [];
        for (let c = t.cls; c; c = c.base) opts.push(...c.methods.keys(), ...c.fields.keys(), ...c.props.keys());
        const s = suggest(callee.name, opts);
        if (this.findMethods(t.cls, callee.name).length) this.err(callee, "CS0176", `O membro ${Q(t.cls.name + "." + callee.name)} não pode ser acessado com uma referência de instância; qualifique-o com o nome do tipo`);
        this.err(callee, "CS1061", `${Q(t.cls.name)} não contém uma definição para ${Q(callee.name)} e não foi possível encontrar nenhum método de extensão ${Q(callee.name)} que aceite um primeiro argumento do tipo ${Q(t.cls.name)}${s ? `. Você quis dizer ${Q(s)}?` : ""}`);
      }
      if (t && t.fn) {
        if (callee.name === "Invoke") return this.callDelegate(obj, e, sc, "Invoke");
        this.unsupported(callee, `membros de delegates`);
      }
      return this.builtins.instanceCall(obj, callee.name, e.args, sc, e, expected);
    }
    if (callee.k === "__compiled") return callee.c;
    const c = this.compileExpr(callee, sc);
    return this.callDelegate(c, e, sc, "delegate");
  };

  // ref/out: cria um "endereço" para a variável
  P.refOf = function (lv, node) {
    if (!lv.setS || !lv.getS) this.unsupported(node, "ref/out em propriedades");
    const { prepS, prepG, getS, setS } = lv;
    if (prepS) return { s: fr => { const o = prepS(fr); return { get: () => getS(o), set: v => setS(o, v) }; } };
    return { g: function* (fr) { const o = yield* prepG(fr); return { get: () => getS(o), set: v => setS(o, v) }; } };
  };

  // escolhe a sobrecarga e compila os argumentos
  P.resolveCall = function (candidates, argNodes, sc, node, name) {
    if (argNodes.some(a => a.name)) {
      // argumentos nomeados: Sub(b: 2, a: 5) -> reordena pela posição dos parâmetros
      const named = argNodes.filter(a => a.name);
      const firstNamed = argNodes.findIndex(a => a.name);
      if (argNodes.slice(firstNamed).some(a => !a.name)) this.unsupported(node, "argumento posicional depois de um argumento nomeado");
      const fit = candidates.filter(m => named.every(a => m.params.some(p => p.name === a.name)) && firstNamed <= m.params.length);
      if (!fit.length) {
        const bad = named.find(a => !candidates.some(m => m.params.some(p => p.name === a.name)));
        const label = candidates[0].name === ".ctor" ? candidates[0].cls.name : name;
        this.err(bad ? bad.e : node, "CS1739", `A melhor sobrecarga para ${Q(label)} não tem um parâmetro chamado ${Q(bad ? bad.name : "?")}`);
      }
      if (fit.length > 1) this.unsupported(node, "argumentos nomeados com várias sobrecargas");
      const m = fit[0];
      const slots = new Array(m.params.length).fill(undefined);
      argNodes.slice(0, firstNamed).forEach((a, i) => { slots[i] = a; });
      for (const a of named) {
        const idx = m.params.findIndex(p => p.name === a.name);
        if (slots[idx]) this.err(a.e, "CS1744", `O parâmetro nomeado ${Q(a.name)} especifica um parâmetro para o qual um argumento posicional já foi fornecido`);
        slots[idx] = { ...a, name: null };
      }
      let last = slots.length - 1;
      while (last >= 0 && !slots[last]) last--;
      const reordered = slots.slice(0, last + 1).map((a, i) => a || { skip: true, e: node, line: node.line, col: node.col, pname: m.params[i].name });
      const miss = reordered.find((a, i) => a.skip && !m.params[i].def);
      if (miss) this.err(node, "CS7036", `Não há nenhum argumento fornecido que corresponde ao parâmetro obrigatório ${Q(miss.pname)}`);
      const call = this.resolveCall([m], reordered, sc, node, name);
      // os valores são calculados na ordem em que foram escritos (F(b: i++, a: i++) -> b primeiro)
      const srcOrder = argNodes.map(a => (a.name ? m.params.findIndex(p => p.name === a.name) : argNodes.indexOf(a)));
      const rest = call.args.map((_, i) => i).filter(i => !srcOrder.includes(i));
      call.order = [...srcOrder, ...rest];
      return call;
    }
    const n = argNodes.length;
    const fits = m => {
      const ps = m.params;
      const hasParams = ps.length && ps[ps.length - 1].mod === "params";
      const required = ps.filter(p => !p.def && p.mod !== "params").length;
      if (n < required) return false;
      if (n > ps.length && !hasParams) return false;
      return true;
    };
    let cands = candidates.filter(fits);
    if (!cands.length) {
      const m0 = candidates[0];
      const label = m0.name === ".ctor" ? m0.cls.name : name;
      if (candidates.length === 1 && n < m0.params.length) {
        const miss = m0.params.find((p, i) => i >= n && !p.def && p.mod !== "params");
        this.err(node, "CS7036", `Não há nenhum argumento fornecido que corresponde ao parâmetro obrigatório ${Q(miss ? miss.name : "?")} de ${Q(label + "(" + m0.params.map(p => typeName(p.type)).join(", ") + ")")}`);
      }
      this.err(node, "CS1501", `Nenhuma sobrecarga para o método ${Q(label)} usa ${n} argumento${n === 1 ? "" : "s"}`);
    }
    // compila argumentos "simples" uma vez (sem tipo esperado) para pontuar as sobrecargas
    // tupla literal e [1, 2] são compilados com o tipo do parâmetro: F((1, 2)) serve para (byte, byte)
    // [ ... out var n ... ] ou (… out var n …) seguido de outro argumento: a ordem das declarações fica com o servidor
    const declares = node => { if (!node || typeof node !== "object") return false; if (node.k === "OutDecl" || node.k === "Is") return true; return Object.values(node).some(v => (Array.isArray(v) ? v.some(declares) : v && typeof v === "object" && declares(v))); };
    argNodes.forEach((a, i) => { if (i < argNodes.length - 1 && a.e && (a.e.k === "CollExpr" || a.e.k === "Tuple") && declares(a.e)) this.unsupported(a.e, "declaração dentro de [ ] ou ( , ) usada por outro argumento"); });
    const pre = argNodes.map(a => (a.skip || a.e.k === "Lambda" || a.e.k === "CollExpr" || a.e.k === "Tuple" || a.e.k === "OutDecl" || a.mod || this.isBuiltinMethodRef(a.e, sc)) ? null : this.compileExpr(a.e, sc));
    const score = m => {
      let s = 0;
      for (let i = 0; i < n; i++) {
        const p = m.params[Math.min(i, m.params.length - 1)];
        let pt = p.type;
        if (p.mod === "params" && !(n === m.params.length && pre[i] && pre[i].t && pre[i].t.arr)) pt = pt.arr || pt;
        const a = argNodes[i];
        if ((a.mod || null) !== ((p.mod === "params" ? null : p.mod) || null)) return -1;
        if (a.e && a.e.k === "CollExpr") {
          // [1, 2] só serve para parâmetros que aceitam a coleção (com params, também o vetor inteiro)
          // escopo de rascunho: out var dentro de [ ] não fica declarado duas vezes
          const fits = t => { try { this.compileExpr(a.e, new sc.constructor(sc), t); return true; } catch (err) { if (err instanceof CompileError) return false; throw err; } };
          if (fits(pt) || (p.mod === "params" && n === m.params.length && fits(p.type))) { s += 2; continue; }
          return -1;
        }
        if (a.e && a.e.k === "Tuple") {
          // compila num escopo de rascunho: out var / padrões dentro da tupla não ficam declarados duas vezes
          try { const c = this.compileExpr(a.e, new sc.constructor(sc), pt); if (!canImplicit(c.t, pt)) return -1; s += sameType(c.t, pt) ? 3 : 2; continue; }
          catch (err) { if (err instanceof CompileError) return -1; throw err; }
        }
        if (!pre[i]) { s += 1; continue; }
        const at = pre[i].t;
        if (sameType(at, pt)) s += 3;
        else if (canImplicit(at, pt, pre[i].cv)) s += isDyn(pt) ? 1 : 2;
        else return -1;
      }
      return s;
    };
    let best = null, bestS = -1;
    const scored = cands.map(m => ({ m, s: score(m) }));
    for (const { m, s } of scored) if (s > bestS) { best = m; bestS = s; }
    const tied = scored.filter(x => x.s === bestS && bestS >= 0).map(x => x.m);
    if (tied.length > 1) {
      // regra do C#: vence a sobrecarga cujos parâmetros convertem implicitamente para os das outras
      // (F(long) ganha de F(double) para F(1), porque long vira double mas não o contrário)
      const paramT = (m, i) => { const p = m.params[Math.min(i, m.params.length - 1)]; return p.mod === "params" && !(pre[i] && pre[i].t && pre[i].t.arr) ? (p.type.arr || p.type) : p.type; };
      const better = (a, b) => {
        let strictly = false;
        for (let i = 0; i < n; i++) {
          const ta = paramT(a, i), tb = paramT(b, i);
          if (sameType(ta, tb)) continue;
          if (canImplicit(ta, tb) && !canImplicit(tb, ta)) strictly = true;
          else return false;
        }
        return strictly;
      };
      const winners = tied.filter(a => tied.every(b => a === b || better(a, b)));
      if (winners.length !== 1) this.unsupported(node, `escolha entre sobrecargas de ${name}`);
      best = winners[0];
    }
    if (!best) {
      // explica o argumento incompatível com a primeira sobrecarga que tem a quantidade certa
      const m = cands[0];
      for (let i = 0; i < n; i++) {
        const p = m.params[Math.min(i, m.params.length - 1)];
        const a = argNodes[i];
        const pmod = p.mod === "params" ? null : p.mod;
        if ((a.mod || null) !== (pmod || null)) {
          if (pmod) this.err(a.e, "CS1620", `O argumento ${i + 1} deve ser passado com a palavra-chave ${Q(pmod)}`);
          this.err(a.e, "CS1615", `O argumento ${i + 1} não pode ser passado com a palavra-chave ${Q(a.mod)}`);
        }
        let pt = p.type;
        if (p.mod === "params") pt = pt.arr || pt;
        if (pre[i] && !canImplicit(pre[i].t, pt, pre[i].cv)) {
          this.err(a.e, "CS1503", `Argumento ${i + 1}: não é possível converter de ${tq(pre[i].t)} para ${tq(pt)}`);
        }
      }
      best = m;
    }
    // compila de verdade com os tipos esperados
    const ps = best.params;
    const args = [];
    let packed = null;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      if (p.mod === "params") {
        const elemT = p.type.arr || "dynamic";
        if (n === ps.length && pre[i] && pre[i].t && pre[i].t.arr) { args.push(this.coerce(pre[i], p.type, argNodes[i].e)); break; }
        // F([1, 2]) com params int[]: a expressão de coleção já é o vetor inteiro
        if (n === ps.length && argNodes[i].e.k === "CollExpr") {
          // forma não expandida só se os itens couberem no vetor inteiro (params int[][] com [1, 2] é um item só)
          let whole = null;
          try { this.compileExpr(argNodes[i].e, new sc.constructor(sc), p.type); whole = true; } catch (err) { if (!(err instanceof CompileError)) throw err; }
          if (whole) whole = this.compileExpr(argNodes[i].e, sc, p.type);
          if (whole) { args.push(whole); break; }
        }
        const items = [];
        for (let j = i; j < n; j++) items.push(this.coerce(pre[j] || this.compileExpr(argNodes[j].e, sc, elemT), elemT, argNodes[j].e));
        packed = this.buildArray(elemT, items, null, p.type);
        args.push(packed);
        break;
      }
      if (i >= n || argNodes[i].skip) {
        if (!p.defC) p.defC = p.def ? this.coerce(this.compileExpr(p.def, this.staticScope(best.cls), p.type), p.type, p.def) : this.E(p.type, () => this.defaultValue(p.type));
        args.push(p.defC);
        continue;
      }
      const a = argNodes[i];
      if (a.mod === "out" || a.mod === "ref") {
        let lv;
        if (a.e.k === "OutDecl") lv = this.declareOutVar(a.e, sc, p.type);
        else {
          lv = this.compileLValue(a.e, sc);
          if (a.mod === "ref" && lv.local && lv.local.assigned === false) this.err(a.e, "CS0165", `Uso de variável local não atribuída ${Q(lv.name)}`);
          if (!sameType(lv.t, p.type) && !isDyn(p.type) && !isDyn(lv.t)) this.err(a.e, "CS1503", `Argumento ${i + 1}: não é possível converter de ${Q(a.mod + " " + typeName(lv.t))} para ${Q(a.mod + " " + typeName(p.type))}`);
          if (lv.local) lv.local.assigned = true;
        }
        args.push(this.refOf(lv, a.e));
        continue;
      }
      const c = pre[i] || this.compileExpr(a.e, sc, p.type);
      args.push(this.coerce(c, p.type, a.e));
    }
    return { m: best, args };
  };

  P.declareOutVar = function (d, sc, ptype) {
    let t = d.type.name === "var" ? ptype : this.resolveType(d.type, sc);
    if (sc.conflict(d.name)) this.err(d, "CS0128", `Uma variável local ou função chamada ${Q(d.name)} já está definida neste escopo`);
    const slot = sc.fn.alloc();
    const info = { slot, type: t, assigned: true };
    sc.vars.set(d.name, info);
    return this.localLV({ v: info, depth: 0 }, d, d.name);
  };

  P.evalArgs = function* (call, fr) {
    const vals = new Array(call.args.length);
    if (call.order) { for (const i of call.order) { const a = call.args[i]; vals[i] = a.s ? a.s(fr) : yield* a.g(fr); } return vals; }
    for (let i = 0; i < call.args.length; i++) { const a = call.args[i]; vals[i] = a.s ? a.s(fr) : yield* a.g(fr); }
    return vals;
  };
  P.argsSync = function (call) { return call.args.every(a => a.s); };

  // procura a implementação mais "filha" de um método virtual
  P.dispatch = function (obj, m) {
    if (!(obj instanceof CsObject)) return m;
    for (let c = obj.cls; c; c = c.base) {
      const found = (c.methods.get(m.name) || []).find(x => x.key === m.key && !x.isAbstract);
      if (found) return found;
      if (c === m.cls) break;
    }
    if (m.cls && m.cls.kind === "interface") {
      for (let c = obj.cls; c; c = c.base) {
        const found = (c.methods.get(m.name) || []).find(x => x.params.length === m.params.length && !x.isAbstract);
        if (found) return found;
      }
    }
    return m;
  };

  P.callUserMethods = function (ms, recvC, e, sc, name, opts) {
    const at = e.callee || e;
    const through = recvC && recvC.t && !opts.nonVirtual && at.obj && at.obj.k !== "This" && at.obj.k !== "Base" ? recvC.t.cls : null;
    ms = this.accessibleMethods(ms, at, sc, through);
    const call = this.resolveCall(ms, e.args, sc, e, name);
    const m = call.m;
    const self = this;
    let getSelf;
    if (m.isStatic) getSelf = null;
    else if (recvC) getSelf = recvC;
    else {
      if (sc.fn.isStatic || opts.outer) this.staticErr(e, m);
      getSelf = { s: fr => fr.self };
    }
    const virt = (m.isVirtual || (m.cls && m.cls.kind === "interface")) && !opts.nonVirtual;
    const ret = m.ret;
    const rt = this.rt, line = e.line;
    const staticCls = m.isStatic ? m.cls : null;
    return this.E(ret, null, function* (fr) {
      if (staticCls && staticCls.staticState !== 2) self.ensureStatics(staticCls); // static C() roda no primeiro uso
      let o = null;
      if (getSelf) o = getSelf.s ? getSelf.s(fr) : yield* getSelf.g(fr);
      const vals = yield* self.evalArgs(call, fr); // C# calcula os argumentos antes de reclamar do null
      if (getSelf && (o === null || o === undefined)) throw nullRef();
      const target = virt ? self.dispatch(o, m) : m;
      if (target.isAbstract) throw exc("InvalidOperationException", `Método abstrato ${m.name} sem implementação.`);
      const r = yield* self.invoke(target, o, vals);
      rt.line = line;
      return r;
    });
  };

  P.callLocalFunc = function (info, depth, e, sc) {
    const call = this.resolveCall([info], e.args, sc, e, info.name);
    const self = this, slot = info.slot;
    return this.E(info.ret, null, function* (fr) {
      const clo = frameAt(fr, depth).v[slot].closure;
      const vals = yield* self.evalArgs(call, fr);
      return yield* self.invoke(info, clo.self, vals, clo);
    });
  };

  P.callDelegate = function (fc, e, sc, name) {
    const t = fc.t;
    if (!(t && t.fn) && !isDyn(t)) this.err(e.callee, "CS1955", `O membro não invocável ${Q(name)} não pode ser usado como um método`);
    const params = (t && t.params) || [];
    const args = e.args.map((a, i) => {
      const c = this.compileExpr(a.e, sc, params[i]);
      return params[i] ? this.coerce(c, params[i], a.e) : c;
    });
    if (t && t.fn && t.params && args.length !== t.params.length) this.err(e, "CS1593", `O delegado ${Q(name)} não usa ${args.length} argumentos`);
    return this.E((t && t.ret) || "dynamic", null, function* (fr) {
      const f = fc.s ? fc.s(fr) : yield* fc.g(fr);
      if (!f) throw nullRef();
      const vals = [];
      for (const a of args) vals.push(a.s ? a.s(fr) : yield* a.g(fr));
      return yield* f.invoke(vals);
    });
  };

  // ============================================================ lambdas
  P.compileLambda = function (e, sc, expected) {
    const exp = expected && expected.fn ? expected : null;
    const fn = new (sc.fn.constructor)(sc.fn, { cls: sc.fn.cls, isStatic: sc.fn.isStatic, ret: exp ? exp.ret : "dynamic", isLambda: true, method: { name: "lambda" } });
    const inner = new (sc.constructor)(sc, fn);
    const ptypes = e.params.map((p, i) => (p.type ? this.resolveType(p.type, sc) : exp && exp.params ? exp.params[i] || "dynamic" : "dynamic"));
    e.params.forEach((p, i) => {
      if (sc.conflict(p.name)) this.err(e, "CS0136", `Uma variável local chamada ${Q(p.name)} não pode ser declarada neste escopo porque esse nome é usado em um escopo delimitador`);
      inner.vars.set(p.name, { slot: fn.alloc(), type: ptypes[i], assigned: true });
    });
    let body, ret;
    if (e.body.k === "Block") {
      body = this.compileBlock(e.body, inner);
      ret = fn.lambdaRets.length ? fn.lambdaRets[0] : "void";
      if (exp && exp.ret && exp.ret !== "dynamic") ret = exp.ret;
    } else {
      const c = this.compileExpr(e.body, inner, exp && exp.ret !== "void" ? exp.ret : null);
      ret = c.t;
      if (exp && exp.ret === "void") body = this.mkExprStmt(c);
      else body = this.mkReturn(exp && exp.ret && exp.ret !== "dynamic" ? this.coerce(c, exp.ret, e.body) : c);
    }
    const self = this;
    const n = e.params.length;
    const copyArg = ptypes.map(t => { const u = t && t.nullable ? t.nullable : t; return !!(u && (u.tuple || (u.cls && u.cls.kind === "struct"))); });
    const make = fr => new CsFunc(function* (args) {
      const f = { v: new Array(fn.nSlots), p: fr, self: fr.self };
      for (let i = 0; i < n; i++) f.v[i] = copyArg[i] ? copyVal(args[i]) : args[i]; // tupla/struct chega como cópia
      if (++self.rt.depth > self.rt.maxDepth) { self.rt.depth = 0; throw new CsException("StackOverflowException", "Stack overflow.", { fatal: true }); }
      try {
        const r = body.s ? body.s(f) : yield* body.g(f);
        return r === RET ? f.ret : undefined;
      } finally { self.rt.depth--; }
    }, n, ret);
    return this.E({ fn: true, params: ptypes, ret }, make, null, { lambda: true });
  };

  // ============================================================ operadores
  P.compileUnary = function (e, sc) {
    const c0 = this.compileExpr(e.e, sc);
    const op = e.op;
    if (c0.t && c0.t.nullable) {
      // int? / bool?: null continua null e o resultado continua anulável
      const r = this.compileUnaryOn({ ...c0, t: c0.t.nullable }, e);
      const f = r.fn;
      return this.mapE(c0, { nullable: r.t }, v => (v === null || v === undefined ? null : f(v)));
    }
    const r = this.compileUnaryOn(c0, e);
    return this.unaryE(c0, r.t, r.fn);
  };

  // devolve { t, fn } do operador unário para o tipo de c
  P.compileUnaryOn = function (c, e) {
    const t = c.t;
    const op = e.op;
    if (op === "!") {
      if (t !== "bool" && !isDyn(t)) this.err(e, "CS0023", `O operador "!" não pode ser aplicado ao operando do tipo ${tq(t)}`);
      return { t: "bool", fn: v => !v };
    }
    if (isDyn(t)) return { t: "dynamic", fn: op === "-" ? v => (v instanceof CsDecimal ? decNeg(v) : -codeOf(v)) : op === "~" ? v => ~v : v => (v instanceof CsDecimal ? v : codeOf(v)) };
    if (t && t.en && op === "~") return { t, fn: v => enumValue(t.en, ~v.value) };
    const rt = unaryPromote(t);
    if (!rt || (op === "~" && !isIntegral(rt))) this.err(e, "CS0023", `O operador ${Q(op)} não pode ser aplicado ao operando do tipo ${tq(t)}`);
    const resT = op === "-" && rt === "uint" ? "long" : rt;
    if (resT === "decimal" && (op === "+" || op === "-")) return { t: resT, fn: op === "+" ? v => v : v => decNeg(v) };
    if (op === "+") return { t: resT, fn: v => codeOf(v) };
    if (op === "-") return { t: resT, fn: INT_TYPES.has(resT) ? v => wrap(-codeOf(v), resT) : v => -codeOf(v) };
    // ~ em long/ulong: complemento de 64 bits (o ~ do JavaScript corta em 32)
    if (resT === "long") return { t: resT, fn: v => Number(BigInt.asIntN(64, ~BigInt(Math.trunc(codeOf(v))))) };
    if (resT === "ulong") this.unsupported(e, "~ em ulong"); // o resultado passa da precisão dos números do navegador
    return { t: resT, fn: v => wrap(~codeOf(v), resT) };
  };
  P.unaryE = function (c, t, f) {
    const r = this.mapE(c, t, f);
    if (c.cv !== undefined && c.cv !== null) { try { r.cv = f(c.cv); } catch { /* sem constante */ } }
    return r;
  };

  // função (a, b) -> resultado para um operador binário entre os tipos lt e rt
  // a + b com "public static V operator +(V a, V b)"
  P.userOperator = function (e, sc) {
    const l = this.compileExpr(e.l, sc), r = this.compileExpr(e.r, sc);
    const found = new Set();
    for (const t of [l.t, r.t]) if (t && t.cls) for (const m of this.findMethods(t.cls, "op " + e.op)) found.add(m);
    const ms = [...found].filter(m => canImplicit(l.t, m.params[0].type, l.cv) && canImplicit(r.t, m.params[1].type, r.cv));
    if (!ms.length) return null;
    const call = { k: "Call", callee: { k: "Name", name: "op " + e.op, line: e.line, col: e.col }, args: [{ e: e.l }, { e: e.r }], line: e.line, col: e.col };
    return this.callUserMethods(ms, null, call, sc, "op " + e.op, {});
  };

  P.binOp = function (op, lt, rt, node) {
    const self = this;
    const err = () => this.err(node, "CS0019", `O operador ${Q(op)} não pode ser aplicado a operandos do tipo ${tq(lt)} e ${tq(rt)}${op === "+" && (lt === "bool" || rt === "bool") ? "" : ""}`);
    const unN = t => (t && t.nullable ? t.nullable : t);
    const L = unN(lt), R = unN(rt);
    const nullable = (lt && lt.nullable) || (rt && rt.nullable);
    const lift = (f, t) => (nullable ? { t: ["==", "!=", "<", ">", "<=", ">="].includes(op) ? t : { nullable: t }, f: (a, b) => (a === null || b === null ? (op === "==" ? a === b : op === "!=" ? a !== b : ["<", ">", "<=", ">="].includes(op) ? false : null) : f(a, b)) } : { t, f });

    if ((op === "+" || op === "-") && L && L.fn && R && R.fn) return { t: L, f: op === "+" ? addDelegate : removeDelegate };
    // texto
    if (op === "+" && (L === "string" || R === "string")) {
      if (L === "void" || R === "void") err();
      return { t: "string", f: (a, b) => self.str(a, L) + self.str(b, R) };
    }
    // == com object compara referência (o mesmo objeto), não valor: object a = 1, c = 1; a == c é false.
    // Números "dentro" de object não têm identidade aqui, então esse caso vai para o servidor
    if ((op === "==" || op === "!=") && (L === "object" || R === "object") && L !== "null" && R !== "null") {
      if (L === "object" && R === "object") this.unsupported(node, "== entre dois valores do tipo object");
      const neg = op === "!=";
      if (!isDyn(L) || !isDyn(R)) return { t: "bool", f: (a, b) => (a === b) !== neg };
    }
    if (isDyn(L) || isDyn(R)) return this.dynBinOp(op, L, R);
    // DateTime / TimeSpan (com DateTime? e TimeSpan?: null em qualquer lado dá null, ou false na comparação)
    if (L === "DateTime" && R === "DateTime" && op === "-") return lift((a, b) => new CsTimeSpan(a.d - b.d), "TimeSpan");
    if (L === "DateTime" && R === "TimeSpan" && (op === "+" || op === "-")) return lift((a, b) => new CsDateTime(new Date(a.d.getTime() + (op === "+" ? b.ms : -b.ms))), "DateTime");
    if (L === "TimeSpan" && R === "TimeSpan" && (op === "+" || op === "-")) return lift((a, b) => new CsTimeSpan(op === "+" ? a.ms + b.ms : a.ms - b.ms), "TimeSpan");
    if ((L === "DateTime" && R === "DateTime") || (L === "TimeSpan" && R === "TimeSpan")) {
      const k = L === "DateTime" ? v => v.d.getTime() : v => v.ms;
      switch (op) {
        case "<": return lift((a, b) => k(a) < k(b), "bool");
        case ">": return lift((a, b) => k(a) > k(b), "bool");
        case "<=": return lift((a, b) => k(a) <= k(b), "bool");
        case ">=": return lift((a, b) => k(a) >= k(b), "bool");
        case "==": return lift((a, b) => k(a) === k(b), "bool");
        case "!=": return lift((a, b) => k(a) !== k(b), "bool");
        default: break;
      }
    }
    // tuplas: (a, b) == (c, d) usa o == de cada elemento (NaN == NaN é false)
    if ((op === "==" || op === "!=") && L && R && L.tuple && R.tuple) {
      if (L.tuple.length !== R.tuple.length) this.err(node, "CS8373", `Tuplas com tamanhos diferentes não podem ser comparadas (${L.tuple.length} e ${R.tuple.length} elementos)`);
      const fs = L.tuple.map((x, i) => this.binOp("==", x, R.tuple[i], node).f);
      const neg = op === "!=";
      return lift((a, b) => fs.every((f, i) => f(a.items[i], b.items[i])) !== neg, "bool");
    }
    // igualdade
    if (op === "==" || op === "!=") {
      const neg = op === "!=";
      if (isNumLike(L) && isNumLike(R)) {
        if (L === "char" && R === "char") return lift((a, b) => (a === b) !== neg, "bool");
        if (promote(L, R) === "float") return lift((a, b) => (Math.fround(codeOf(a)) === Math.fround(codeOf(b))) !== neg, "bool");
        if (promote(L, R) === "decimal") { const dn = v => (typeof v === "string" ? v.charCodeAt(0) : v); return lift((a, b) => (decCmp(dn(a), dn(b)) === 0) !== neg, "bool"); }
        return lift((a, b) => (codeOf(a) === codeOf(b)) !== neg, "bool");
      }
      if (L === "null" || R === "null") {
        if ((isValueType(L) && L !== "null" && !lt.nullable) || (isValueType(R) && R !== "null" && !rt.nullable)) { /* C# permite (sempre false/true) */ }
        return { t: "bool", f: (a, b) => ((a === null || a === undefined) === (b === null || b === undefined) && (a === null || a === undefined || b === null || b === undefined ? true : a === b)) !== neg };
      }
      if ((L === "string") !== (R === "string") || (L === "bool") !== (R === "bool") || (isNumLike(L) !== isNumLike(R) && (isValueType(L) || isValueType(R)) && !(L && L.en) && !(R && R.en))) err();
      if (L && L.en && R && R.en && L.en !== R.en) err();
      if ((L && L.en) !== (R && R.en) && (isNumLike(L) || isNumLike(R))) err();
      return { t: "bool", f: (a, b) => valuesEqual(a, b) !== neg };
    }
    // bool? com & e |: lógica de três valores (false & null = false, true | null = true)
    if ((op === "&" || op === "|") && L === "bool" && R === "bool" && nullable) {
      const isNull = v => v === null || v === undefined;
      const f = op === "&"
        ? (a, b) => (a === false || b === false ? false : isNull(a) || isNull(b) ? null : true)
        : (a, b) => (a === true || b === true ? true : isNull(a) || isNull(b) ? null : false);
      return { t: { nullable: "bool" }, f };
    }
    // lógicos sem curto-circuito
    if ((op === "&" || op === "|" || op === "^") && L === "bool" && R === "bool") {
      return lift(op === "&" ? (a, b) => a && b : op === "|" ? (a, b) => a || b : (a, b) => a !== b, "bool");
    }
    // flags de enum
    if (L && L.en && R && R.en && L.en === R.en && (op === "|" || op === "&" || op === "^")) {
      const en = L.en;
      return { t: L, f: (a, b) => enumValue(en, op === "|" ? a.value | b.value : op === "&" ? a.value & b.value : a.value ^ b.value) };
    }
    if (L && L.en && R && R.en && L.en === R.en && ["<", ">", "<=", ">="].includes(op)) return this.cmpOp(op, v => v.value);
    if (L && L.en && isIntegral(R) && (op === "+" || op === "-")) return { t: L, f: (a, b) => enumValue(L.en, op === "+" ? a.value + b : a.value - b) };
    // numéricos
    if (!isNumLike(L) || !isNumLike(R)) {
      if (["<", ">", "<=", ">="].includes(op) && L === "string" && R === "string") this.err(node, "CS0019", `O operador ${Q(op)} não pode ser aplicado a operandos do tipo "string" e "string" (para comparar textos use string.Compare ou .CompareTo)`);
      err();
    }
    // float: os dois lados viram float antes de comparar (16777217 vira 16777216f)
    const isF = promote(L, R) === "float";
    if (["<", ">", "<=", ">="].includes(op) && promote(L, R) === "decimal") { const c = { "<": x => x < 0, ">": x => x > 0, "<=": x => x <= 0, ">=": x => x >= 0 }[op]; const dn = v => (typeof v === "string" ? v.charCodeAt(0) : v); return lift((a, b) => c(decCmp(dn(a), dn(b))), "bool"); }
    if (["<", ">", "<=", ">="].includes(op)) return lift(this.cmpOp(op, isF ? v => Math.fround(codeOf(v)) : codeOf).f, "bool");
    let t = promote(L, R);
    if (!t) err();
    if (op === "<<" || op === ">>") {
      t = unaryPromote(L);
      if (!isIntegral(L) || !isIntegral(R)) err();
      if (t === "long" || t === "ulong") {
        // 64 bits: deslocamento por multiplicação (o << do JavaScript só tem 32 bits)
        const shl = (a, b) => { const r = codeOf(a) * 2 ** (codeOf(b) & 63); return t === "long" ? BigIntWrap(r) : r; };
        const shr = (a, b) => Math.floor(codeOf(a) / 2 ** (codeOf(b) & 63));
        return lift(op === "<<" ? shl : shr, t);
      }
      if (t === "uint") return lift(op === "<<" ? (a, b) => wrap(codeOf(a) << (codeOf(b) & 31), t) : (a, b) => codeOf(a) >>> (codeOf(b) & 31), t);
      return lift(op === "<<" ? (a, b) => wrap(codeOf(a) << (codeOf(b) & 31), t) : (a, b) => codeOf(a) >> (codeOf(b) & 31), t);
    }
    if (["&", "|", "^"].includes(op)) {
      if (!isIntegral(L) || !isIntegral(R)) err();
      if (t === "long" || t === "ulong") {
        // 64 bits com BigInt (o & | ^ do JavaScript corta em 32 bits)
        const B = v => BigInt(Math.trunc(codeOf(v)));
        const g = op === "&" ? (a, b) => B(a) & B(b) : op === "|" ? (a, b) => B(a) | B(b) : (a, b) => B(a) ^ B(b);
        const conv = t === "long" ? r => Number(BigInt.asIntN(64, r)) : r => Number(BigInt.asUintN(64, r));
        return lift((a, b) => conv(g(a, b)), t);
      }
      const f = op === "&" ? (a, b) => codeOf(a) & codeOf(b) : op === "|" ? (a, b) => codeOf(a) | codeOf(b) : (a, b) => codeOf(a) ^ codeOf(b);
      return lift((a, b) => wrap(f(a, b), t), t);
    }
    if (t === "decimal" && ["+", "-", "*", "/", "%"].includes(op)) {
      // decimal guarda a escala: 1.10m + 2.20m = 3,30; 1.5m * 2m = 3,0; 10m / 4m = 2,5
      // aritmética exata de 28 dígitos (1m / 3m = 0,3333333333333333333333333333)
      const n = v => (typeof v === "string" ? v.charCodeAt(0) : v);
      const g = { "+": decAdd, "-": decSub, "*": decMul, "/": decDiv, "%": decMod }[op];
      return lift((a, b) => g(n(a), n(b)), t);
    }
    const isInt = INT_TYPES.has(t);
    const chars = L === "char" || R === "char";
    const A = chars ? codeOf : null;
    let f;
    switch (op) {
      case "+": f = isInt ? (a, b) => wrap(a + b, t) : (a, b) => a + b; break;
      case "-": f = isInt ? (a, b) => wrap(a - b, t) : (a, b) => a - b; break;
      case "*": f = isInt ? (t === "int" ? (a, b) => Math.imul(a, b) : t === "uint" ? (a, b) => Math.imul(a, b) >>> 0 : (a, b) => wrap(a * b, t)) : (a, b) => a * b; break;
      case "/":
        if (isInt) f = (a, b) => {
          if (b === 0) throw divZero();
          // int.MinValue / -1 não cabe: o .NET lança OverflowException mesmo sem "checked"
          if (b === -1 && ((t === "int" && a === -2147483648) || (t === "long" && a <= -9223372036854775808))) throw exc("OverflowException", "Arithmetic operation resulted in an overflow.");
          return wrap(Math.trunc(a / b), t);
        };
        else if (t === "decimal") f = (a, b) => { if (b === 0) throw divZero(); return a / b; };
        else f = (a, b) => a / b;
        break;
      case "%":
        if (isInt || t === "decimal") f = (a, b) => { if (b === 0) throw divZero(); const r = a % b; return r === 0 ? 0 : r; };
        else f = (a, b) => a % b;
        break;
      default: err();
    }
    if (t === "float") { const g = f; f = (a, b) => Math.fround(g(Math.fround(a), Math.fround(b))); } // operandos e resultado em float
    if (A) { const g = f; f = (a, b) => g(A(a), A(b)); }
    return lift(f, t);
  };

  P.cmpOp = function (op, key) {
    switch (op) {
      case "<": return { t: "bool", f: (a, b) => key(a) < key(b) };
      case ">": return { t: "bool", f: (a, b) => key(a) > key(b) };
      case "<=": return { t: "bool", f: (a, b) => key(a) <= key(b) };
      default: return { t: "bool", f: (a, b) => key(a) >= key(b) };
    }
  };

  // operação com valor de tipo desconhecido (object/dynamic): decide em tempo de execução
  P.dynBinOp = function (op, L, R) {
    const self = this;
    const isStrish = v => typeof v === "string" && v.length !== 1;
    // dynamic com decimal: mantém as casas (dynamic x = 1.50m; x + 1 é 2,50)
    const decArith = { "+": decAdd, "-": decSub, "*": decMul }[op];
    const anyDec = (a, b) => a instanceof CsDecimal || b instanceof CsDecimal;
    const dn = v => (typeof v === "string" ? v.charCodeAt(0) : v);
    const decRes = (a, b) => decArith(dn(a), dn(b));
    switch (op) {
      case "+": return { t: "dynamic", f: (a, b) => (isStrish(a) || isStrish(b) || L === "string" || R === "string" ? self.str(a, L) + self.str(b, R) : anyDec(a, b) ? decRes(a, b) : codeOf(a) + codeOf(b)) };
      case "-": return { t: "dynamic", f: (a, b) => (anyDec(a, b) ? decRes(a, b) : codeOf(a) - codeOf(b)) };
      case "*": return { t: "dynamic", f: (a, b) => (anyDec(a, b) ? decRes(a, b) : codeOf(a) * codeOf(b)) };
      case "/": return { t: "dynamic", f: (a, b) => { if (anyDec(a, b)) return decDiv(dn(a), dn(b)); const x = codeOf(a), y = codeOf(b); if (Number.isInteger(x) && Number.isInteger(y) && L !== "double" && R !== "double") { if (y === 0) throw divZero(); return Math.trunc(x / y); } return x / y; } };
      case "%": return { t: "dynamic", f: (a, b) => (anyDec(a, b) ? decMod(dn(a), dn(b)) : codeOf(a) % codeOf(b)) };
      case "==": return { t: "bool", f: (a, b) => valuesEqual(a, b) };
      case "!=": return { t: "bool", f: (a, b) => !valuesEqual(a, b) };
      case "<": return { t: "bool", f: (a, b) => compareValues(a, b) < 0 };
      case ">": return { t: "bool", f: (a, b) => compareValues(a, b) > 0 };
      case "<=": return { t: "bool", f: (a, b) => compareValues(a, b) <= 0 };
      case ">=": return { t: "bool", f: (a, b) => compareValues(a, b) >= 0 };
      case "&": return { t: "dynamic", f: (a, b) => (typeof a === "boolean" ? a && b : a & b) };
      case "|": return { t: "dynamic", f: (a, b) => (typeof a === "boolean" ? a || b : a | b) };
      case "^": return { t: "dynamic", f: (a, b) => (typeof a === "boolean" ? a !== b : a ^ b) };
      default: return { t: "dynamic", f: () => { throw exc("InvalidOperationException", `Operador ${op} não suportado aqui`); } };
    }
  };

  P.compileBinary = function (e, sc) {
    const op = e.op;
    if (op === "&&" || op === "||") {
      const l = this.compileExpr(e.l, sc), r = this.compileExpr(e.r, sc);
      for (const [c, n] of [[l, e.l], [r, e.r]]) {
        if (c.t !== "bool" && !isDyn(c.t)) this.err(e, "CS0019", `O operador ${Q(op)} não pode ser aplicado a operandos do tipo ${tq(l.t)} e ${tq(r.t)}`);
        void n;
      }
      const and = op === "&&";
      if (l.s && r.s) {
        const a = l.s, b = r.s;
        const res = this.E("bool", and ? fr => a(fr) && b(fr) : fr => a(fr) || b(fr));
        if (l.cv !== undefined && r.cv !== undefined) res.cv = and ? l.cv && r.cv : l.cv || r.cv;
        return res;
      }
      return this.E("bool", null, function* (fr) {
        const a = l.s ? l.s(fr) : yield* l.g(fr);
        if (and ? !a : a) return a;
        return r.s ? r.s(fr) : yield* r.g(fr);
      });
    }
    if (op === "??") {
      const l = this.compileExpr(e.l, sc);
      const lt = l.t && l.t.nullable ? l.t.nullable : l.t;
      if (isValueType(l.t) && !(l.t && l.t.nullable)) this.err(e, "CS0019", `O operador "??" não pode ser aplicado a operandos do tipo ${tq(l.t)} (só funciona com valores que podem ser null)`);
      // tipo do resultado como no C#: o da esquerda se o da direita couber nele; senão o da direita
      // (int? ?? 1.5 dá double; int? ?? long? dá long?; int? ?? int? continua int?)
      const rc = this.compileExpr(e.r, sc, lt);
      let r, t, convL = null;
      if (rc.t && rc.t.nullable && l.t && l.t.nullable && canImplicit(rc.t.nullable, lt)) { r = this.coerce(rc, l.t, e.r); t = l.t; }
      else if (isDyn(lt) || isDyn(rc.t) || rc.lambda || rc.methodGroup || canImplicit(rc.t, lt, rc.cv)) { r = this.coerce(rc, isDyn(lt) ? null : lt, e.r); t = r.t === "dynamic" ? lt : canImplicit(r.t, lt) ? lt : r.t; }
      else if (canImplicit(lt, rc.t) || (l.t && l.t.nullable && canImplicit(l.t, rc.t))) { r = rc; t = rc.t; convL = this.convFn(lt, rc.t && rc.t.nullable ? rc.t.nullable : rc.t); }
      else { r = this.coerce(rc, lt, e.r); t = lt; } // dá o erro de conversão de sempre
      const cl = convL;
      if (l.s && r.s) { const a = l.s, b = r.s; return this.E(t, fr => { const v = a(fr); return v === null || v === undefined ? b(fr) : cl ? cl(v) : v; }); }
      return this.E(t, null, function* (fr) {
        const v = l.s ? l.s(fr) : yield* l.g(fr);
        if (v !== null && v !== undefined) return cl ? cl(v) : v;
        return r.s ? r.s(fr) : yield* r.g(fr);
      });
    }
    if (this.hasOperators && OPERATORS.has(op)) {
      const user = this.userOperator(e, sc);
      if (user) return user;
    }
    // (1, null) == (1, "a"): dentro de ==/!= o null de uma tupla é comparado com o elemento do outro lado
    const tupCmp = (op === "==" || op === "!=") && (e.l.k === "Tuple" || e.r.k === "Tuple");
    const prevNullOk = this.tupleNullOk;
    if (tupCmp) this.tupleNullOk = true;
    let l, r;
    try { l = this.compileExpr(e.l, sc); r = this.compileExpr(e.r, sc); } finally { this.tupleNullOk = prevNullOk; }
    // t == (t.Item1 = 9, 2): o lado esquerdo vale o que era antes do lado direito rodar
    const lT = l.t && l.t.nullable ? l.t.nullable : l.t;
    if (lT && lT.tuple) l = this.mapE(l, l.t, copyVal);
    for (const [c, n] of [[l, e.l], [r, e.r]]) {
      if (c.typeOnly) this.err(n, "CS0119", `${tq(c.t)} é um tipo, que não é válido no contexto fornecido`);
      if (c.methodGroup) this.err(n, "CS0019", `O operador ${Q(op)} não pode ser aplicado a operandos do tipo "grupo de métodos". Faltou o () na chamada de ${Q(c.methodGroup)}?`);
    }
    if (l.t === "void" || r.t === "void") this.err(e, "CS0019", `O operador ${Q(op)} não pode ser aplicado a operandos do tipo ${tq(l.t)} e ${tq(r.t)}`);
    const { t, f } = this.binOp(op, l.t, r.t, { line: e.opLine || e.line, col: e.opCol || e.col });
    if (l.cv !== undefined && r.cv !== undefined && l.cv !== null && r.cv !== null) {
      let cv, failed = false;
      try { cv = f(l.cv, r.cv); }
      catch (ex) {
        if (ex instanceof CsException && ex.csType === "DivideByZeroException") this.err(e, "CS0020", "Divisão por zero constante");
        if (ex instanceof CsException && ex.csType === "OverflowException" && t === "decimal") this.err(e, "CS0463", "Falha na avaliação da expressão de constante decimal");
        failed = true; // sem constante: calcula na hora de rodar
      }
      const v = cv;
      if (!failed && (typeof v !== "object" || v === null || v instanceof CsDecimal)) return this.E(t, () => v, null, { cv: v });
    }
    if (l.s && r.s) { const a = l.s, b = r.s; return this.E(t, fr => f(a(fr), b(fr))); }
    return this.E(t, null, function* (fr) {
      const a = l.s ? l.s(fr) : yield* l.g(fr);
      const b = r.s ? r.s(fr) : yield* r.g(fr);
      return f(a, b);
    });
  };

  P.compileUpdate = function (e, sc) {
    const lv = this.compileLValue(e.e, sc);
    this.checkWritable(lv, e.e);
    if (lv.local && lv.local.assigned === false) this.err(e.e, "CS0165", `Uso de variável local não atribuída ${Q(lv.name)}`);
    const t = lv.t;
    const T = t && t.nullable ? t.nullable : t;
    const d = e.op === "++" ? 1 : -1;
    let step;
    if (T === "char") step = v => String.fromCharCode((v.charCodeAt(0) + d) & 0xFFFF);
    else if (INT_TYPES.has(T)) step = v => wrap(v + d, T);
    else if (T === "float") step = v => Math.fround(v + d);
    else if (T === "decimal") step = v => decAdd(v, d); // 1.50m++ continua com duas casas
    else if (isNumeric(T)) step = v => v + d;
    else if (T && T.en) step = v => enumValue(T.en, v.value + d);
    else if (isDyn(T)) step = v => (v instanceof CsDecimal ? decAdd(v, d) : codeOf(v) + d);
    else this.err(e, "CS0023", `O operador ${Q(e.op)} não pode ser aplicado ao operando do tipo ${tq(t)}`);
    if (t && t.nullable) { const s0 = step; step = v => (v === null ? null : s0(v)); }
    const prefix = e.prefix;
    if (lv.fast && lv.fast.depth === 0 && lv.setS) {
      const slot = lv.fast.slot;
      if (t === "int") {
        return this.E(t, prefix ? fr => (fr.v[slot] = (fr.v[slot] + d) | 0) : fr => { const o = fr.v[slot]; fr.v[slot] = (o + d) | 0; return o; });
      }
      return this.E(t, prefix ? fr => (fr.v[slot] = step(fr.v[slot])) : fr => { const o = fr.v[slot]; fr.v[slot] = step(o); return o; });
    }
    if (lv.prepS && lv.getS && lv.setS) {
      const { prepS, getS, setS } = lv;
      return this.E(t, fr => { const o = prepS(fr); const old = getS(o); const nv = step(old); setS(o, nv); return prefix ? nv : old; });
    }
    const { prepS, prepG, getS, getG, setS, setG } = lv;
    return this.E(t, null, function* (fr) {
      const o = prepS ? prepS(fr) : yield* prepG(fr);
      const old = getS ? getS(o) : yield* getG(o);
      const nv = step(old);
      if (setS) setS(o, nv); else yield* setG(o, nv);
      return prefix ? nv : old;
    });
  };

  // (1, "a") e (Nome: "Ana", Idade: 30); o tipo pode vir de onde a tupla vai: (double, int) t = (1, 2);
  P.compileTuple = function (e, sc, expected) {
    const ex = expected && expected.nullable ? expected.nullable : expected;
    const exT = ex && ex.tuple && ex.tuple.length === e.items.length ? ex : null;
    const cs = e.items.map((it, i) => {
      const want = exT ? exT.tuple[i] : null; // pode faltar (var ou _ numa desconstrução)
      const c = this.compileExpr(it.e, sc, want);
      if (c.t === "void") this.err(it.e, "CS8210", "Uma tupla não pode conter um valor do tipo void");
      // só converte aqui o que é implícito; ((int, int))(1.9, 2.9) deixa a conversão explícita para o cast
      return want && canImplicit(c.t, want, c.cv) ? this.coerce(c, want, it.e) : c;
    });
    for (let i = 0; i < cs.length; i++) if (cs[i].t === "null" && !(exT && exT.tuple[i]) && !this.tupleNullOk) this.err(e.items[i].e, "CS8135", "A tupla com elementos null não tem tipo natural (declare o tipo da tupla)");
    // nomes: os escritos, ou o nome da variável usada ((x, y) tem campos x e y)
    const names = e.items.map(it => it.name || (it.e.k === "Name" ? it.e.name : it.e.k === "Member" ? it.e.name : null));
    const t = { tuple: cs.map(c => c.t), names };
    const vt = t.tuple.map(x => isValueType(x));
    const cp = (x, i) => (vt[i] ? copyVal(x) : x); // struct guardada em object continua a mesma
    if (cs.every(c => c.s)) { const ss = cs.map(c => c.s); return { ...this.E(t, fr => new CsTuple(ss.map((f, i) => cp(f(fr), i)), vt, t.tuple)), fresh: true }; }
    return { ...this.E(t, null, function* (fr) { const vs = []; for (let i = 0; i < cs.length; i++) { const c = cs[i]; vs.push(cp(c.s ? c.s(fr) : yield* c.g(fr), i)); } return new CsTuple(vs, vt, t.tuple); }), fresh: true };
  };

  // t.Item1, t.Nome: campo de tupla (pode ser lido e alterado)
  P.tupleMemberLV = function (obj, e) {
    const tt = obj.t;
    let i = tt.names ? tt.names.indexOf(e.name) : -1;
    const m = /^Item([1-9][0-9]*)$/.exec(e.name);
    if (i < 0 && m && +m[1] <= tt.tuple.length) i = +m[1] - 1;
    if (i < 0) this.err(e, "CS1061", `${tq(tt)} não contém uma definição para ${Q(e.name)}`);
    const lv = { node: e, name: e.name, t: tt.tuple[i], index: i };
    const os = obj.s, og = obj.g;
    if (os) lv.prepS = fr => { const o = os(fr); if (o === null || o === undefined) throw nullRef(); return o; };
    else lv.prepG = function* (fr) { const o = yield* og(fr); if (o === null || o === undefined) throw nullRef(); return o; };
    lv.getS = o => o.items[i];
    // só dá para alterar uma tupla guardada numa variável, campo ou posição de vetor (não a cópia devolvida por um método)
    const target = e.obj.k === "Paren" ? e.obj.e : e.obj;
    const isVar = target.k === "Name" || target.k === "Member" || target.k === "This" || (target.k === "Index" && obj.lv && obj.lv.isArrayElem);
    if (isVar) lv.setS = (o, v) => { o.items[i] = v; };
    else lv.cantModify = true;
    return lv;
  };

  // (a, b) = (b, a);  /  (x, y) = ponto;
  P.compileDeconstructAssign = function (e, sc) {
    const n = e.l.items.length;
    const lvs = e.l.items.map(it => {
      if (it.name) this.err(it.e, "CS8131", "Uma desconstrução não pode ter nomes de elementos");
      if (it.e.k === "Name" && it.e.name === "_" && !sc.lookup("_")) return null; // descarte
      if (it.e.k === "Tuple") this.unsupported(it.e, "desconstrução aninhada: (a, (b, c)) = ...");
      const lv = this.compileLValue(it.e, sc);
      this.checkWritable(lv, it.e);
      return lv;
    });
    const expected = { tuple: lvs.map(lv => (lv ? lv.t : null)), names: lvs.map(() => null) };
    const c = this.compileExpr(e.r, sc, expected);
    const { types, get } = this.deconParts(c, n, e.r);
    const slot = sc.fn.alloc();
    // destinos com objeto/posição (a[x], obj.Campo) são preparados antes do lado direito, da esquerda para a direita
    // todas as conversões acontecem antes da primeira atribuição (se uma falhar, nada muda)
    const slot2 = sc.fn.alloc();
    const plans = lvs.map((lv, i) => {
      if (!lv) return null;
      const part = this.coerce(this.E(types[i], fr => fr.v[slot][i]), lv.t, e.l.items[i].e);
      const ready = this.E(lv.t, fr => fr.v[slot2][i]);
      if (lv.local) lv.local.assigned = true;
      if (!lv.fast && (lv.prepS || lv.prepG) && lv.setS) return { i, prepS: lv.prepS, prepG: lv.prepG, setS: lv.setS, part };
      return { i, part, st: this.storeE(lv, ready, null) };
    }).filter(Boolean);
    // guarda os valores antes de atribuir: (t.Item2, t.Item1) = t não pode ler um valor já trocado
    const snap = v => types.map((tt, i) => (isValueType(tt) ? copyVal(get(v, i)) : get(v, i)));
    // o valor da expressão é a tupla já convertida para os tipos dos destinos: var t = ((a, b) = ('A', 'B')) dá (65, 66)
    const resT = { tuple: lvs.map((lv, i) => (lv ? lv.t : types[i])), names: lvs.map(() => null) };
    const convs = lvs.map((lv, i) => (lv ? this.convFn(types[i], lv.t) : null));
    const resVt = resT.tuple.map(x => isValueType(x));
    return this.E(resT, null, function* (fr) {
      const objs = [];
      for (const p of plans) objs.push(p.st ? null : p.prepS ? p.prepS(fr) : yield* p.prepG(fr));
      const v = c.s ? c.s(fr) : yield* c.g(fr);
      const vals = snap(v);
      fr.v[slot] = vals;
      const conv = [];
      for (const p of plans) conv[p.i] = p.part.s ? p.part.s(fr) : yield* p.part.g(fr);
      fr.v[slot2] = conv;
      for (let k = 0; k < plans.length; k++) {
        const p = plans[k];
        if (p.st) { if (p.st.s) p.st.s(fr); else yield* p.st.g(fr); continue; }
        p.setS(objs[k], conv[p.i]);
      }
      return new CsTuple(vals.map((x, i) => (convs[i] ? convs[i](x) : x)), resVt, resT.tuple);
    });
  };

  P.compileAssign = function (e, sc) {
    if (e.l.k === "Tuple") return this.compileDeconstructAssign(e, sc);
    // _ = Metodo();  joga o resultado fora
    if (e.op === "=" && e.l.k === "Name" && e.l.name === "_" && !sc.lookup("_") && !(sc.fn.cls && this.lookupMember(sc.fn.cls, "_"))) return this.compileExpr(e.r, sc);
    const lv = this.compileLValue(e.l, sc);
    if (e.op === "+=" || e.op === "-=") lv.eventOutside = false;
    this.checkWritable(lv, e.l);
    const op = e.op;
    let valueC; // calcula o novo valor a partir de (antigo, fr)
    if (op === "=") {
      let r;
      if (e.r.k === "ArrLit") r = this.compileArrLit(e.r, lv.t, sc);
      else r = this.compileExpr(e.r, sc, lv.t);
      r = this.coerce(r, lv.t, e.r);
      if (lv.local) lv.local.assigned = true;
      return this.storeE(lv, r, null);
    }
    if (lv.local && lv.local.assigned === false) this.err(e.l, "CS0165", `Uso de variável local não atribuída ${Q(lv.name)}`);
    if (lv.t && lv.t.fn && (op === "+=" || op === "-=")) { // somar/tirar métodos de um delegate ou evento
      const r = this.coerce(this.compileExpr(e.r, sc, lv.t), lv.t, e.r);
      return this.storeE(lv, r, op === "+=" ? addDelegate : removeDelegate);
    }
    if (this.hasOperators && lv.t && lv.t.cls && op !== "??=" && this.findMethods(lv.t.cls, "op " + op.slice(0, -1)).length) {
      // a += b chama o operator + da classe
      return this.compileAssign({ ...e, op: "=", r: { k: "Bin", op: op.slice(0, -1), l: e.l, r: e.r, line: e.line, col: e.col } }, sc);
    }
    if (op === "??=") {
      const r = this.coerce(this.compileExpr(e.r, sc, lv.t), lv.t, e.r);
      return this.storeE(lv, r, (old, v) => (old === null || old === undefined ? v : old), true);
    }
    const bop = op.slice(0, -1);
    const r = this.compileExpr(e.r, sc);
    const T = lv.t;
    const { t, f } = this.binOp(bop, T, r.t, { line: e.opLine || e.line, col: e.opCol || e.col });
    // x op= y  equivale a  x = (T)(x op y)
    if (!canImplicit(t, T) && !(canExplicit(t, T) && canImplicit(r.t, T, r.cv)) && !(isIntegral(T) && isNumLike(t) && r.cv !== undefined)) {
      if (canExplicit(t, T)) this.err(e, "CS0266", `Não é possível converter implicitamente tipo ${tq(t)} em ${tq(T)}. Existe uma conversão explícita (há uma conversão ausente?)`);
      this.err(e, "CS0029", `Não é possível converter implicitamente tipo ${tq(t)} em ${tq(T)}`);
    }
    const back = this.convFn(t, T, true);
    const combine = back ? (old, v) => back(f(old, v)) : f;
    return this.storeE(lv, r, combine);
  };

  // gera a expressão de atribuição; combine(old, v) para compostas
  P.storeE = function (lv, r, combine, lazyRight = false) {
    const t = lv.t;
    if (lv.fast && lv.fast.depth === 0 && r.s) {
      const slot = lv.fast.slot, rs = r.s;
      if (!combine) return this.E(t, fr => (fr.v[slot] = rs(fr)));
      if (lazyRight) return this.E(t, fr => { const o = fr.v[slot]; return o === null || o === undefined ? (fr.v[slot] = rs(fr)) : o; });
      return this.E(t, fr => (fr.v[slot] = combine(fr.v[slot], rs(fr))));
    }
    const { prepS, prepG, getS, getG, setS, setG } = lv;
    if (prepS && setS && (getS || !combine) && r.s) {
      const rs = r.s;
      if (!combine) return this.E(t, fr => { const o = prepS(fr); const v = rs(fr); setS(o, v); return v; });
      if (lazyRight) return this.E(t, fr => { const o = prepS(fr); const old = getS(o); if (old !== null && old !== undefined) return old; const v = rs(fr); setS(o, v); return v; }); // ??= com valor: não grava
      return this.E(t, fr => { const o = prepS(fr); const v = combine(getS(o), rs(fr)); setS(o, v); return v; });
    }
    return this.E(t, null, function* (fr) {
      const o = prepS ? prepS(fr) : yield* prepG(fr);
      let v;
      if (!combine) v = r.s ? r.s(fr) : yield* r.g(fr);
      else {
        const old = getS ? getS(o) : yield* getG(o);
        if (lazyRight) { if (old !== null && old !== undefined) return old; v = r.s ? r.s(fr) : yield* r.g(fr); }
        else v = combine(old, r.s ? r.s(fr) : yield* r.g(fr));
      }
      if (setS) setS(o, v); else yield* setG(o, v);
      return v;
    });
  };

  P.unify = function (a, b, node, exp) {
    if (sameType(a.t, b.t)) return a.t;
    if (a.t === "null") return isValueType(b.t) ? { nullable: b.t } : b.t;
    if (b.t === "null") return isValueType(a.t) ? { nullable: a.t } : a.t;
    if (a.t === "dynamic") return b.t;
    if (b.t === "dynamic") return a.t;
    if (canImplicit(a.t, b.t, a.cv)) return b.t;
    if (canImplicit(b.t, a.t, b.cv)) return a.t;
    if (exp && canImplicit(a.t, exp) && canImplicit(b.t, exp)) return exp;
    this.err(node, "CS0173", `Não é possível determinar o tipo de expressão condicional porque não há conversão implícita entre ${tq(a.t)} e ${tq(b.t)}`);
  };

  P.compileCondExpr = function (e, sc, expected) {
    const c = this.compileCond(e.c, sc);
    let a = this.compileExpr(e.a, sc, expected), b = this.compileExpr(e.b, sc, expected);
    const t = this.unify(a, b, e, expected);
    a = this.coerce(a, t, e.a); b = this.coerce(b, t, e.b);
    if (c.s && a.s && b.s) {
      const cs = c.s, as = a.s, bs = b.s;
      const r = this.E(t, fr => (cs(fr) ? as(fr) : bs(fr)));
      if (c.cv !== undefined && a.cv !== undefined && b.cv !== undefined) r.cv = c.cv ? a.cv : b.cv;
      return r;
    }
    return this.E(t, null, function* (fr) {
      const v = c.s ? c.s(fr) : yield* c.g(fr);
      const x = v ? a : b;
      return x.s ? x.s(fr) : yield* x.g(fr);
    });
  };

  P.compileCast = function (e, sc) {
    const to = this.resolveType(e.type, sc);
    const c = this.compileExpr(e.e, sc, to);
    if (c.t === "void") this.err(e, "CS0030", `Não é possível converter tipo "void" em ${tq(to)}`);
    if (!canExplicit(c.t, to)) {
      let hint = "";
      if (c.t === "string" && isNumeric(to)) hint = `. Para transformar texto em número use ${typeName(to)}.Parse(...) ou Convert.To...`;
      this.err(e, "CS0030", `Não é possível converter tipo ${tq(c.t)} em ${tq(to)}${hint}`);
    }
    // constante que não cabe: (byte)300 é erro em tempo de compilação
    if (c.cv !== undefined && typeof c.cv === "number" && INT_TYPES.has(to) && isIntegral(c.t)) {
      const conv = this.convFn(c.t, to, true);
      if (conv && conv(c.cv) !== c.cv && !this.inUnchecked) this.err(e, "CS0221", `O valor da constante "${c.cv}" não pode ser convertido em ${tq(to)} (use a sintaxe "unchecked" para substituir)`);
    }
    if (isDyn(c.t)) {
      const self = this;
      this.checkBoxedTest(c.t, to, e);
      return this.mapE(c, to, v => self.dynConv(v, to, "unbox"));
    }
    // (B)a de classe base para filha: confere o objeto de verdade, como o .NET
    if (c.t && c.t.cls && to && to.cls && !canImplicit(c.t, to)) {
      const test = this.typeTest(to);
      return this.mapE(c, to, v => {
        if (v === null || v === undefined || test(v)) return v;
        throw exc("InvalidCastException", `Unable to cast object of type '${v.cls ? v.cls.name : "?"}' to type '${to.cls.name}'.`);
      });
    }
    return this.convert(c, c.t, to, true);
  };

  P.compileIs = function (e, sc) {
    const c = this.compileExpr(e.e, sc);
    const inner = sc;
    const m = this.compilePattern(e.pat, c.t, inner);
    // "x is int n" declara n no escopo de fora (como o C# faz)
    const match = m.match;
    if (c.s) { const s = c.s; return this.E("bool", fr => match(s(fr), fr)); }
    const g = c.g;
    return this.E("bool", null, function* (fr) { return match(yield* g(fr), fr); });
  };

  P.compileSwitchExpr = function (e, sc, expected) {
    const val = this.compileExpr(e.e, sc);
    const arms = e.arms.map(a => {
      const inner = new (sc.constructor)(sc);
      const m = this.compilePattern(a.pat, val.t, inner);
      const when = a.when ? this.compileCond(a.when, inner) : null;
      const v = this.compileExpr(a.val, inner, expected);
      return { m, when, v, node: a.val };
    });
    let t = expected || null;
    if (!t) {
      for (const a of arms) {
        if (a.v.t === "dynamic" || a.v.t === "null") continue;
        if (!t) t = a.v.t;
        else if (!sameType(t, a.v.t)) t = this.unify({ t }, a.v, a.node);
      }
      if (!t) t = "dynamic";
    }
    for (const a of arms) a.v = this.coerce(a.v, t, a.node);
    return this.E(t, null, function* (fr) {
      const v = val.s ? val.s(fr) : yield* val.g(fr);
      for (const a of arms) {
        if (!a.m.match(v, fr)) continue;
        if (a.when && !(a.when.s ? a.when.s(fr) : yield* a.when.g(fr))) continue;
        return a.v.s ? a.v.s(fr) : yield* a.v.g(fr);
      }
      throw exc("SwitchExpressionException", "Non-exhaustive switch expression failed to match its input.");
    });
  };

  // ============================================================ new
  P.compileNew = function (e, sc, expected) {
    let t;
    if (!e.type) {
      if (!expected) this.err(e, "CS8754", 'Não há nenhum tipo de destino para "new()"');
      t = expected;
    } else t = this.resolveType(e.type, sc);
    if (t && t.fn && e.args.length === 1 && !e.init) return this.coerce(this.compileExpr(e.args[0].e, sc, t), t, e.args[0].e);
    let base;
    if (t && t.cls) base = this.newUser(t, e, sc);
    else base = this.builtins.newBuiltin(t, e.args, sc, e);
    if (!e.init) return { ...base, fresh: true };
    return { ...this.applyInit(base, t, e.init, sc), fresh: true };
  };

  // pessoa with { Idade = 16 }: cópia do record com os campos trocados
  P.compileWith = function (e, sc) {
    const src = this.compileExpr(e.obj, sc);
    const t = src.t;
    if (!(t && t.cls && (t.cls.isRecord || t.cls.kind === "struct"))) {
      if (t && t.tuple) this.unsupported(e, "with em tupla");
      this.err(e, "CS8858", `O tipo de receptor ${tq(t)} não é um tipo de registro válido e não é um tipo de estrutura.`);
    }
    const base = this.mapE(src, t, v => {
      if (v === null || v === undefined) throw nullRef();
      const o = new CsObject(v.cls);
      for (const [k, x] of Object.entries(v.f)) o.f[k] = copyVal(x);
      return o;
    });
    return { ...this.applyInit(base, t, e.init, sc), fresh: true };
  };

  P.newUser = function (t, e, sc) {
    const cls = t.cls;
    if (cls.isStatic) this.err(e, "CS0712", `Não é possível criar uma instância da classe estática ${Q(cls.name)}`);
    if (cls.isAbstract || cls.kind === "interface") this.err(e, "CS0144", `Não é possível criar uma instância da classe abstrata ou interface ${Q(cls.name)}`);
    if (!cls.ctors.length && !cls.decl.recordParams) cls.ctors.push({ name: ".ctor", cls, params: [], isStatic: false, isCtor: true, implicit: true, decl: cls.decl, key: ".ctor()" });
    // construtor protected também não vale com "new" fora da própria classe
    const visible = cls.ctors.filter(c => this.canAccess(c.access === "protected" ? "private" : c.access, cls, sc, null));
    if (cls.ctors.length && !visible.length) this.err(e, "CS0122", `${Q(cls.name + "." + cls.name + "(" + cls.ctors[0].params.map(p => typeName(p.type)).join(", ") + ")")} é inacessível devido ao seu nível de proteção`);
    const call = this.resolveCall(visible, e.args, sc, e, cls.name);
    const self = this, rt = this.rt, line = e.line;
    return this.E(t, null, function* (fr) {
      if (cls.staticState !== 2) self.ensureStatics(cls);
      const vals = yield* self.evalArgs(call, fr);
      const o = yield* self.newObject(cls, call.m, vals);
      rt.line = line;
      return o;
    });
  };

  // inicializadores: new Pessoa { Nome = "x" }  /  new List<int> { 1, 2 }  /  new Dictionary<..> { {"a", 1} }
  P.applyInit = function (base, t, init, sc) {
    const steps = [];
    for (const it of init.items) {
      if (it.kind === "prop") {
        const fake = { k: "Member", obj: { k: "__obj" }, name: it.name, line: it.line, col: it.col };
        let lv;
        if (t && t.cls) {
          const mem = this.findField(t.cls, it.name);
          if (!mem) this.err(fake, "CS0117", `${Q(t.cls.name)} não contém uma definição para ${Q(it.name)}`);
          lv = this.memberLV(mem, { t, s: fr => fr.__init }, sc, fake);
          if (lv.setBlocked) this.err(fake, "CS0272", `A propriedade ou o indexador ${Q(t.cls.name + "." + it.name)} não pode ser usado neste contexto porque o acessador set é inacessível`);
          if (lv.readonlyField) this.err(fake, "CS0191", `Um campo somente leitura ${Q(it.name)} não pode ser atribuído (exceto em um construtor ou inicializador)`);
          if (lv.eventOutside) this.eventError(lv, fake);
          if (lv.noSetter && !(mem.m.setterDecl === "auto" || mem.m.setterDecl)) this.err(fake, "CS0200", `A propriedade ${Q(t.cls.name + "." + it.name)} não pode ser atribuída, pois é somente leitura`);
          lv.noSetter = false;
        } else lv = this.builtins.instanceLV({ t, s: fr => fr.__init }, it.name, fake, sc);
        const r = it.e.k === "ArrLit" ? this.compileArrLit(it.e, lv.t, sc) : this.coerce(this.compileExpr(it.e, sc, lv.t), lv.t, it.e);
        steps.push(this.storeE(lv, r, null));
      } else if (it.kind === "index") {
        const node = { k: "Index", obj: { k: "__obj" }, args: [it.key], line: it.line, col: it.col };
        const saved = this.compileExpr;
        void saved;
        const lv = this.indexLVOn({ t, s: fr => fr.__init }, [it.key], node, sc);
        const r = this.coerce(this.compileExpr(it.e, sc, lv.t), lv.t, it.e);
        steps.push(this.storeE(lv, r, null));
      } else {
        const callNode = { k: "Call", callee: { k: "Member", obj: { k: "__obj" }, name: "Add", line: it.line, col: it.col }, args: it.args.map(a => ({ e: a })), line: it.line, col: it.col };
        steps.push(this.builtins.instanceCall({ t, s: fr => fr.__init }, "Add", callNode.args, sc, callNode, null));
      }
    }
    const bs = base.s, bg = base.g;
    return this.E(t, null, function* (fr) {
      const o = bs ? bs(fr) : yield* bg(fr);
      const prev = fr.__init;
      for (const st of steps) {
        fr.__init = o;
        if (st.s) st.s(fr); else yield* st.g(fr);
      }
      fr.__init = prev;
      return o;
    });
  };

  P.indexLVOn = function (objC, argNodes, node, sc) {
    const saved = this.compileExpr.bind(this);
    const self = this;
    // reaproveita indexLV com um objeto já compilado
    const fakeObj = { k: "__compiledObj" };
    const orig = this.compileExpr;
    this.compileExpr = function (n, s, ex, st) { return n === fakeObj ? objC : orig.call(self, n, s, ex, st); };
    try { return this.indexLV({ ...node, obj: fakeObj, args: argNodes }, sc); }
    finally { this.compileExpr = orig; void saved; }
  };

  P.compileNewArr = function (e, sc, expected) {
    if (!e.elem) {
      // new[] { 1, 2, 3 }
      const items = e.init.items.map(it => this.compileExpr(it, sc));
      if (!items.length) this.err(e, "CS0826", "Nenhum tipo melhor encontrado para a matriz de tipo implícito");
      let t = items[0].t;
      for (const c of items.slice(1)) if (!sameType(c.t, t)) { if (canImplicit(t, c.t)) t = c.t; else if (!canImplicit(c.t, t)) this.err(e, "CS0826", "Nenhum tipo melhor encontrado para a matriz de tipo implícito"); }
      const arrT = { arr: t, dims: 1 };
      return this.buildArray(t, items.map((c, i) => this.coerce(c, t, e.init.items[i])), null, arrT);
    }
    const elem = this.resolveType(e.elem, sc);
    const arrT = { arr: elem, dims: e.dims || 1 };
    if (e.init) {
      if (e.sizes.length) {
        const sizes = e.sizes.map(s => this.compileExpr(s, sc));
        if (e.dims === 1 && sizes[0].cv !== undefined && sizes[0].cv !== e.init.items.length) this.err(e, "CS0847", `Um inicializador de matriz de comprimento ${sizes[0].cv} é esperado`);
      }
      return this.compileArrLit(e.init, arrT, sc);
    }
    const sizes = e.sizes.map(s => {
      const c = this.compileExpr(s, sc);
      if (!isIntegral(c.t) && !isDyn(c.t)) this.err(s, "CS0029", `Não é possível converter implicitamente tipo ${tq(c.t)} em "int" (o tamanho do vetor precisa ser inteiro)`);
      return this.convert(c, c.t, "int");
    });
    const self = this;
    const make = dims => {
      for (const d of dims) if (d < 0) throw exc("OverflowException", "Arithmetic operation resulted in an overflow.");
      const total = dims.reduce((a, b) => a * b, 1);
      if (total > 50_000_000) throw exc("OutOfMemoryException", "Array dimensions exceeded supported range.");
      const isStruct = elem && ((elem.cls && elem.cls.kind === "struct") || elem.tuple);
      const data = isStruct ? Array.from({ length: total }, () => self.defaultValue(elem)) : new Array(total).fill(self.defaultValue(elem));
      return new CsArray(elem, data, dims.length > 1 ? dims : undefined);
    };
    if (sizes.every(s => s.s)) { const ss = sizes.map(s => s.s); return this.E(arrT, fr => make(ss.map(s => s(fr)))); }
    return this.E(arrT, null, function* (fr) {
      const d = [];
      for (const s of sizes) d.push(s.s ? s.s(fr) : yield* s.g(fr));
      return make(d);
    });
  };

  void CsList; void CsDict; void CsStringBuilder; void elemTypeOf; void keyOf; void CsDateTime; void EXC_TYPES;
}
