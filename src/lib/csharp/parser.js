// Analisador sintático: transforma os tokens numa árvore (AST) do programa C#.
// Cobre o C# usado em aula: top-level statements e class Program/Main, classes simples,
// enums, propriedades, métodos, controle de fluxo, arrays, List/Dictionary, lambdas simples,
// switch (comando e expressão), padrões básicos, try/catch, interpolação.
import { tokenize } from "./lexer.js";
import { CompileError, UnsupportedError } from "./errors.js";

const PREDEFINED = new Set(["bool", "byte", "sbyte", "char", "decimal", "double", "float", "int", "uint", "long", "ulong", "short", "ushort", "object", "string", "void"]);
const MODIFIERS = new Set(["public", "private", "protected", "internal", "static", "readonly", "const", "abstract", "virtual", "override", "sealed", "async", "partial", "new", "extern", "unsafe", "volatile"]);
const ASSIGN_OPS = new Set(["=", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "<<=", ">>=", "??="]);

// operadores que a classe pode redefinir (os de um operando só ficam com o servidor)
const OVERLOADABLE = new Set(["+", "-", "*", "/", "%", "==", "!=", "<", ">", "<=", ">="]);

const BIN_PREC = [
  ["??"],
  ["||"],
  ["&&"],
  ["|"],
  ["^"],
  ["&"],
  ["==", "!="],
  ["<", ">", "<=", ">=", "is", "as"],
  ["<<", ">>"],
  ["+", "-"],
  ["*", "/", "%"],
];

export function parse(src, file = "Program.cs") {
  const p = new Parser(tokenize(src, file), file);
  return p.parseCompilationUnit();
}

// Parse de uma expressão isolada (usada nas strings interpoladas)
export function parseExpressionText(text, file, line, col) {
  let toks;
  try { toks = tokenize(text, file); }
  catch (e) { if (e instanceof CompileError) { e.line = line; e.col = col; } throw e; }
  // reposiciona para a linha/coluna da string original
  for (const t of toks) {
    if (t.line === 1) t.col = col + t.col - 1;
    t.line = line + t.line - 1;
  }
  const p = new Parser(toks, file);
  const e = p.parseExpr();
  if (p.cur.type !== "eof") p.fail(`Expressão inválida dentro de { } na string interpolada`, "CS1525");
  return e;
}

class Parser {
  constructor(tokens, file) {
    this.t = tokens; this.i = 0; this.file = file;
    // checked { } / checked(...) mudam a regra de estouro: o executor do navegador ainda não faz isso, vai para o servidor
    for (let k = 0; k + 1 < tokens.length; k++) {
      const a = tokens[k], b = tokens[k + 1];
      if (a.type === "ident" && !a.verbatim && a.value === "checked" && b.type === "punct" && (b.value === "{" || b.value === "(")) {
        throw new UnsupportedError(file, a.line, a.col, a.value);
      }
    }
  }
  get cur() { return this.t[this.i]; }
  peek(o = 1) { return this.t[Math.min(this.i + o, this.t.length - 1)]; }
  next() { const t = this.t[this.i]; if (this.i < this.t.length - 1) this.i++; return t; }
  is(v, o = 0) { const t = this.peek(o); return (t.type === "punct" || t.type === "keyword") && t.value === v; }
  isIdent(o = 0, name) { const t = this.peek(o); return t.type === "ident" && (name === undefined || t.value === name); }
  accept(v) { if (this.is(v)) { return this.next(); } return null; }
  fail(msg, code = "CS1525", tok = this.cur) { throw new CompileError(this.file, tok.line, tok.col, code, msg); }
  unsupported(what, tok = this.cur) { throw new UnsupportedError(this.file, tok.line, tok.col, what); }
  describe(tok) {
    if (tok.type === "eof") return "fim do arquivo";
    if (tok.type === "string" || tok.type === "interp") return "texto";
    return `'${tok.value}'`;
  }
  expect(v, code) {
    if (this.is(v)) return this.next();
    // ";" esperado: o .NET aponta para o fim do token anterior
    if (v === ";") {
      const prev = this.t[this.i - 1] || this.cur;
      const len = prev.type === "string" ? String(prev.value).length + 2 : (prev.raw || String(prev.value)).length;
      // texto de várias linhas: o fim é o fim do texto, não o começo
      if (prev.endLine) throw new CompileError(this.file, prev.endLine, prev.endCol, "CS1002", "; esperado");
      throw new CompileError(this.file, prev.line, prev.col + Math.max(1, len), "CS1002", "; esperado");
    }
    const codes = { ")": "CS1026", "]": "CS1003", "}": "CS1513", "{": "CS1514", "(": "CS1003" };
    this.fail(`${v} esperado`, code || codes[v] || "CS1003");
  }
  expectIdent(what = "Identificador") {
    if (this.cur.type === "ident") return this.next();
    if (this.cur.type === "keyword") this.fail(`Identificador esperado; '${this.cur.value}' é uma palavra reservada`, "CS1041");
    this.fail(`${what} esperado`, "CS1001");
  }
  node(k, tok, props) { return { k, line: tok.line, col: tok.col, ...props }; }

  // ---------------- unidade de compilação ----------------
  parseCompilationUnit() {
    const unit = { usings: [], types: [], stmts: [], file: this.file };
    while (this.cur.type !== "eof") {
      if (this.is("using") && !this.is("(", 1) && !this.isUsingDecl()) {
        const tok = this.next();
        const isStatic = !!this.accept("static");
        if (this.isIdent(0) && this.is("=", 1)) { this.next(); this.next(); }
        const name = this.parseDottedName();
        this.expect(";");
        unit.usings.push(this.node("Using", tok, { name, isStatic }));
        continue;
      }
      if (this.is("namespace")) {
        this.next();
        const ns = this.parseDottedName();
        if (this.accept(";")) { this.fileNs = ns; continue; } // namespace de arquivo
        this.expect("{");
        while (!this.is("}") && this.cur.type !== "eof") {
          if (this.is("using")) { this.next(); this.parseDottedName(); this.expect(";"); continue; }
          if (this.is("namespace")) this.unsupported("namespaces dentro de namespaces");
          const d = this.parseTypeDecl();
          d.ns = ns;
          unit.types.push(d);
        }
        this.expect("}");
        continue;
      }
      if (this.looksLikeTypeDecl()) { const d = this.parseTypeDecl(); d.ns = this.fileNs || ""; unit.types.push(d); continue; }
      unit.stmts.push(this.parseStatement());
    }
    return unit;
  }

  // using var x = ...; / using Tipo x = ...; (e não a diretiva "using System;" ou "using X = Y;")
  isUsingDecl() {
    if (!this.is("using")) return false;
    if (this.is("var", 1)) return true;
    // using Tipo nome = ...; ou using System.IO.StringReader r = ...; (a diretiva termina em ; ou tem =)
    let j = 1;
    if (!this.isIdent(j)) return false;
    while (this.is(".", j + 1) && this.isIdent(j + 2)) j += 2;
    return this.isIdent(j + 1) || this.is("<", j + 1) || this.is("[", j + 1) || this.is("?", j + 1);
  }

  parseDottedName() {
    let n = this.expectIdent("Nome").value;
    while (this.accept(".")) n += "." + this.expectIdent("Nome").value;
    return n;
  }

  looksLikeTypeDecl() {
    let o = 0;
    while (this.is("[", o)) { // atributos [Serializable]
      let depth = 0;
      do { if (this.is("[", o)) depth++; if (this.is("]", o)) depth--; o++; } while (depth > 0 && this.peek(o).type !== "eof");
    }
    while (MODIFIERS.has(this.peek(o).value) && this.peek(o).type === "keyword" || (this.isIdent(o, "partial") || this.isIdent(o, "async"))) o++;
    return this.is("class", o) || this.is("struct", o) || this.is("interface", o) || this.is("enum", o) || this.isIdent(o, "record")
      || (this.isIdent(o, "delegate") && !this.is("(", o + 1) && !this.is("{", o + 1));
  }

  skipAttributes() {
    while (this.is("[")) {
      let depth = 0;
      do { if (this.is("[")) depth++; if (this.is("]")) depth--; this.next(); } while (depth > 0 && this.cur.type !== "eof");
    }
  }

  parseModifiers() {
    const mods = new Set();
    for (;;) {
      if (this.cur.type === "keyword" && MODIFIERS.has(this.cur.value) && !(this.cur.value === "new" && this.is("(", 1))) { mods.add(this.next().value); continue; }
      if (this.isIdent(0, "partial") || (this.isIdent(0, "async") && !this.is("(", 1) && !this.is("=>", 1))) { mods.add(this.next().value); continue; }
      return mods;
    }
  }

  parseTypeDecl() {
    this.skipAttributes();
    const mods = this.parseModifiers();
    const tok = this.cur;
    if (this.isIdent(0, "delegate")) { // delegate int Conta(int a, int b);
      this.next();
      const ret = this.parseType();
      const name = this.expectIdent("Nome do delegate").value;
      if (this.is("<")) this.unsupported("delegates genéricos");
      const params = this.parseParams();
      this.expect(";");
      return this.node("Delegate", tok, { name, ret, params });
    }
    if (this.accept("enum")) {
      const name = this.expectIdent("Nome do enum").value;
      if (this.accept(":")) this.parseType();
      this.expect("{");
      const members = [];
      while (!this.is("}")) {
        const mt = this.expectIdent("Nome do valor do enum");
        let value = null;
        if (this.accept("=")) value = this.parseExpr();
        members.push({ name: mt.value, value, line: mt.line, col: mt.col });
        if (!this.accept(",")) break;
      }
      this.expect("}");
      this.accept(";");
      return this.node("Enum", tok, { name, members });
    }
    let kind, recordStruct = false;
    if (this.isIdent(0, "record")) { this.next(); kind = "record"; this.accept("class"); if (this.accept("struct")) recordStruct = true; }
    else kind = this.next().value; // class | struct | interface
    const nameTok = this.expectIdent("Nome da classe");
    const typeParams = [];
    if (this.accept("<")) { do typeParams.push(this.expectIdent().value); while (this.accept(",")); this.expect(">"); }
    const members = [];
    // record Pessoa(string Nome, int Idade);
    let recordParams = null;
    if (kind === "record" && this.is("(")) recordParams = this.parseParams();
    const bases = [];
    let baseArgs = null;
    if (this.accept(":")) {
      do {
        bases.push(this.parseType());
        if (this.is("(")) baseArgs = this.parseArgs();
      } while (this.accept(","));
    }
    while (this.isIdent(0, "where")) { while (!this.is("{") && !this.is(";") && this.cur.type !== "eof") this.next(); }
    const decl = this.node("Class", tok, { kind, name: nameTok.value, typeParams, bases, baseArgs, members, isStatic: mods.has("static"), isAbstract: mods.has("abstract"), recordParams, recordStruct, isPartial: mods.has("partial") });
    if (recordParams && this.accept(";")) return decl;
    this.expect("{");
    while (!this.is("}")) {
      if (this.cur.type === "eof") this.fail("} esperado", "CS1513");
      members.push(...this.parseMember(decl));
    }
    this.expect("}");
    this.accept(";");
    return decl;
  }

  parseMember(cls) {
    this.skipAttributes();
    if (this.looksLikeTypeDecl()) return [this.parseTypeDecl()];
    const startTok = this.cur;
    const mods = this.parseModifiers();
    const isStatic = mods.has("static") || mods.has("const") || cls.isStatic;
    // construtor
    if (this.isIdent(0, cls.name) && this.is("(", 1)) {
      const tok = this.next();
      const params = this.parseParams();
      let baseCall = null;
      if (this.accept(":")) {
        const which = this.next();
        if (which.value !== "base" && which.value !== "this") this.fail("base ou this esperado", "CS1018", which);
        baseCall = { which: which.value, args: this.parseArgs(), line: which.line, col: which.col };
      }
      const body = this.parseMethodBody();
      return [this.node("Method", tok, { name: ".ctor", isCtor: true, params, body, baseCall, isStatic: mods.has("static"), ret: null, mods })];
    }
    if (this.is("~")) this.unsupported("destrutores (~Classe)");
    // public event Action<int> Mudou;
    if (this.isIdent(0, "event") && !this.is("(", 1) && !this.is("=", 1) && !this.is(";", 1) && !this.is(",", 1)) {
      this.next();
      const type = this.parseType();
      const decls = [];
      do {
        const nt = this.expectIdent("Nome do evento");
        if (this.is(".")) this.unsupported("implementação explícita de interface", nt);
        if (this.is("{")) this.unsupported("event com add/remove");
        let init = null;
        if (this.accept("=")) init = this.parseVarInit();
        decls.push({ name: nt.value, init, line: nt.line, col: nt.col });
      } while (this.accept(","));
      this.expect(";");
      return [this.node("Field", startTok, { type, decls, isStatic, isConst: false, isEvent: true, mods, startTok })];
    }
    if ((this.isIdent(0, "implicit") || this.isIdent(0, "explicit")) && this.isIdent(1, "operator")) this.unsupported("conversão implícita/explícita definida na classe");
    const typeTok = this.cur;
    const type = this.parseType();
    // operador sobrecarregado: public static V operator +(V a, V b)
    if (this.isIdent(0, "operator")) {
      const opTok = this.next();
      const sym = this.cur.value;
      if (this.cur.type !== "punct" || !OVERLOADABLE.has(sym)) this.unsupported("sobrecarga desse operador");
      this.next();
      if (this.is(">")) this.unsupported("sobrecarga desse operador");
      const params = this.parseParams();
      if (params.length !== 2) this.unsupported("operador de um operando só (como -a ou ++)");
      const body = this.parseMethodBody();
      return [this.node("Method", opTok, { name: "op " + sym, ret: type, params, body, isStatic: true, isOperator: true, mods, typeParams: [] })];
    }
    if (this.is("this")) this.unsupported("indexadores em classes (this[...])");
    const nameTok = this.expectIdent("Nome do membro");
    if (this.is(".")) this.unsupported("implementação explícita de interface (Interface.Membro)");
    // método
    if (this.is("(") || this.is("<")) {
      const typeParams = [];
      if (this.accept("<")) { do typeParams.push(this.expectIdent().value); while (this.accept(",")); this.expect(">"); }
      const params = this.parseParams();
      while (this.isIdent(0, "where")) { while (!this.is("{") && !this.is("=>") && this.cur.type !== "eof") this.next(); }
      const body = (cls.kind === "interface" || mods.has("abstract")) && this.accept(";") ? null : this.parseMethodBody();
      return [this.node("Method", nameTok, { name: nameTok.value, ret: type, params, body, isStatic, mods, typeParams })];
    }
    // propriedade
    if (this.is("{") || this.is("=>")) {
      const prop = this.node("Prop", nameTok, { name: nameTok.value, type, isStatic, getter: null, setter: null, init: null, mods });
      if (this.accept("=>")) { prop.getter = { body: this.parseExpr(), expr: true }; this.expect(";"); return [prop]; }
      this.expect("{");
      while (!this.is("}")) {
        const accMods = this.parseModifiers();
        const acc = this.expectIdent("get ou set");
        if (!["get", "set", "init"].includes(acc.value)) this.fail("get ou set esperado", "CS1014", acc);
        let body = "auto";
        if (this.accept(";")) body = "auto";
        else if (this.accept("=>")) { body = { body: this.parseExpr(), expr: true }; this.expect(";"); }
        else body = { body: this.parseBlock() };
        if (acc.value === "get") { prop.getter = body; prop.getterMods = accMods; }
        else { prop.setter = body; prop.setterMods = accMods; prop.initOnly = acc.value === "init"; }
      }
      this.expect("}");
      if (this.accept("=")) { prop.init = this.parseVarInit(); this.expect(";"); }
      if (!prop.getter && !prop.setter) this.fail("Propriedade sem get nem set", "CS0548", nameTok);
      return [prop];
    }
    // campo(s)
    const decls = [];
    let nt = nameTok;
    for (;;) {
      let init = null;
      if (this.accept("=")) init = this.parseVarInit();
      decls.push({ name: nt.value, init, line: nt.line, col: nt.col });
      if (!this.accept(",")) break;
      nt = this.expectIdent();
    }
    this.expect(";");
    return [this.node("Field", typeTok, { type, decls, isStatic, isConst: mods.has("const"), mods, startTok })];
  }

  parseMethodBody() {
    if (this.accept("=>")) { const e = this.parseExpr(); this.expect(";"); return { k: "ExprBody", e, line: e.line, col: e.col }; }
    if (this.is("{")) return this.parseBlock();
    this.expect("{");
  }

  parseParams() {
    this.expect("(");
    const params = [];
    if (!this.is(")")) {
      do {
        this.skipAttributes();
        let mod = null;
        if (this.is("out") || this.is("ref") || this.is("params") || this.is("in") || this.is("this")) mod = this.next().value;
        const tok = this.cur;
        const type = this.parseType();
        const name = this.expectIdent("Nome do parâmetro").value;
        let def = null;
        if (this.accept("=")) def = this.parseExpr();
        params.push({ type, name, def, mod, line: tok.line, col: tok.col });
      } while (this.accept(","));
    }
    this.expect(")");
    return params;
  }

  // ---------------- tipos ----------------
  // tenta ler um tipo; devolve null (sem consumir) se não houver
  tryParseType() {
    const save = this.i;
    try {
      const t = this.parseType(true);
      if (t) return t;
    } catch (e) { if (!(e instanceof CompileError)) throw e; }
    this.i = save;
    return null;
  }

  parseType(soft = false) {
    const tok = this.cur;
    let t;
    if (tok.type === "keyword" && PREDEFINED.has(tok.value)) { this.next(); t = { k: "Type", name: tok.value, args: [], line: tok.line, col: tok.col }; }
    else if (tok.type === "ident") {
      this.next();
      let name = tok.value;
      while (this.is(".") && this.isIdent(1)) { this.next(); name = this.next().value; } // System.Collections.Generic.List -> List
      t = { k: "Type", name, args: [], line: tok.line, col: tok.col };
      if (this.is("<")) {
        const save = this.i;
        this.next();
        const args = [];
        let ok = true;
        do {
          const a = this.tryParseType();
          if (!a) { ok = false; break; }
          args.push(a);
        } while (this.accept(","));
        if (ok && this.is(">")) { this.next(); t.args = args; }
        else if (ok && this.is(">>")) { // List<List<int>> : divide o >>
          const tk = this.cur;
          this.t.splice(this.i, 1, { ...tk, type: "punct", value: ">" }, { ...tk, type: "punct", value: ">", col: tk.col + 1 });
          this.next(); t.args = args;
        }
        else { if (soft) { this.i = save; return null; } this.fail("> esperado", "CS1003"); }
      }
    }
    else if (this.is("(")) {
      // tupla (int, string) ou (int Id, string Nome)
      const save = this.i;
      this.next();
      const elems = [], names = [];
      let ok = true;
      do {
        const et = this.tryParseType();
        if (!et) { ok = false; break; }
        let nm = null;
        if (this.isIdent(0) && (this.is(",", 1) || this.is(")", 1))) nm = this.next().value;
        elems.push(et); names.push(nm);
      } while (this.accept(","));
      if (!ok || elems.length < 2 || !this.is(")")) {
        this.i = save;
        if (soft) return null;
        this.fail("Tipo esperado", "CS1031");
      }
      this.next();
      t = { k: "TupleType", elems, names, line: tok.line, col: tok.col };
    }
    else { if (soft) return null; this.fail("Tipo esperado", "CS1031"); }
    if (this.is("?") && !soft) { this.next(); t.nullable = true; }
    else if (this.is("?") && soft) {
      // int? x = ...  (só é anulável se vier um identificador depois)
      if (this.peek(1).type === "ident" || this.is("[", 1) || this.is(">", 1) || this.is(",", 1) || this.is(")", 1)) { this.next(); t.nullable = true; }
    }
    while (this.is("[") && (this.is("]", 1) || this.is(",", 1))) {
      this.next();
      let dims = 1;
      while (this.accept(",")) dims++;
      this.expect("]");
      t = { k: "Type", name: "[]", elem: t, dims, args: [], line: tok.line, col: tok.col };
    }
    return t;
  }

  // ---------------- comandos ----------------
  parseBlock() {
    const tok = this.expect("{");
    const body = [];
    while (!this.is("}")) {
      if (this.cur.type === "eof") throw new CompileError(this.file, this.cur.line, this.cur.col, "CS1513", "} esperado");
      body.push(this.parseStatement());
    }
    this.next();
    return this.node("Block", tok, { body });
  }

  parseEmbedded() {
    const s = this.parseStatement();
    if (s.k === "Var" || s.k === "UsingDecl") this.fail("Declaração não permitida aqui: use chaves { } em volta", "CS1023", s);
    return s;
  }

  parseStatement() {
    const tok = this.cur;
    if (tok.type === "keyword" || tok.type === "punct") {
      switch (tok.value) {
        case "{": return this.parseBlock();
        case ";": this.next(); return this.node("Empty", tok, {});
        case "if": {
          this.next(); this.expect("(");
          const cond = this.parseExpr(); this.expect(")");
          const then = this.parseEmbedded();
          let els = null;
          if (this.accept("else")) els = this.parseEmbedded();
          return this.node("If", tok, { cond, then, els });
        }
        case "while": {
          this.next(); this.expect("(");
          const cond = this.parseExpr(); this.expect(")");
          return this.node("While", tok, { cond, body: this.parseEmbedded() });
        }
        case "do": {
          this.next();
          const body = this.parseEmbedded();
          this.expect("while"); this.expect("(");
          const cond = this.parseExpr(); this.expect(")"); this.expect(";");
          return this.node("DoWhile", tok, { cond, body });
        }
        case "for": {
          this.next(); this.expect("(");
          let init = [];
          if (!this.is(";")) {
            // for (var (i, j) = ...; ...): desconstrução no for vai para o servidor
            const sv = this.i, dt = this.tryParseDeconstructTargets();
            if (dt && this.is("=")) this.unsupported("desconstrução na inicialização do for");
            this.i = sv;
            const decl = this.tryParseLocalDecl();
            if (decl) init = [decl];
            else { do init.push(this.node("Expr", this.cur, { e: this.parseExpr() })); while (this.accept(",")); }
          }
          this.expect(";");
          const cond = this.is(";") ? null : this.parseExpr();
          this.expect(";");
          const iter = [];
          if (!this.is(")")) { do iter.push(this.parseExpr()); while (this.accept(",")); }
          this.expect(")");
          return this.node("For", tok, { init, cond, iter, body: this.parseEmbedded() });
        }
        case "foreach": {
          this.next(); this.expect("(");
          // foreach (var (chave, valor) in dicionario) / foreach ((int a, int b) in pares)
          const targets = this.tryParseDeconstructTargets();
          if (targets) {
            if (!this.accept("in")) this.fail("in esperado", "CS1515");
            const coll = this.parseExpr();
            this.expect(")");
            const body = this.parseEmbedded();
            const hidden = "<item" + (this.hiddenN = (this.hiddenN || 0) + 1) + ">";
            const vtype = { k: "Type", name: "var", args: [], line: tok.line, col: tok.col };
            const dec = this.node("Deconstruct", tok, { targets, init: this.node("Name", tok, { name: hidden }) });
            return this.node("Foreach", tok, { type: vtype, name: hidden, nameLine: tok.line, nameCol: tok.col, coll, body: this.node("Block", tok, { body: [dec, body] }) });
          }
          const type = this.parseType();
          const nameTok = this.expectIdent("Nome da variável");
          if (!this.accept("in")) this.fail("in esperado", "CS1515");
          const coll = this.parseExpr();
          this.expect(")");
          return this.node("Foreach", tok, { type, name: nameTok.value, nameLine: nameTok.line, nameCol: nameTok.col, coll, body: this.parseEmbedded() });
        }
        case "switch": return this.parseSwitchStatement();
        case "break": this.next(); this.expect(";"); return this.node("Break", tok, {});
        case "continue": this.next(); this.expect(";"); return this.node("Continue", tok, {});
        case "return": {
          this.next();
          const e = this.is(";") ? null : this.parseExpr();
          this.expect(";");
          return this.node("Return", tok, { e });
        }
        case "throw": {
          this.next();
          const e = this.is(";") ? null : this.parseExpr();
          this.expect(";");
          return this.node("Throw", tok, { e });
        }
        case "try": {
          this.next();
          const block = this.parseBlock();
          const catches = [];
          while (this.is("catch")) {
            const ct = this.next();
            let type = null, name = null;
            if (this.accept("(")) {
              type = this.parseType();
              if (this.cur.type === "ident") name = this.next().value;
              this.expect(")");
            }
            let when = null;
            if (this.isIdent(0, "when")) { this.next(); this.expect("("); when = this.parseExpr(); this.expect(")"); }
            catches.push({ type, name, when, block: this.parseBlock(), line: ct.line, col: ct.col });
          }
          let fin = null;
          if (this.accept("finally")) fin = this.parseBlock();
          if (!catches.length && !fin) this.fail("catch ou finally esperado", "CS1524");
          return this.node("Try", tok, { block, catches, fin });
        }
        case "const": {
          this.next();
          const d = this.tryParseLocalDecl(true);
          if (!d) this.fail("Declaração de constante esperada", "CS1001");
          d.isConst = true;
          this.expect(";");
          return d;
        }
        case "else": this.fail("else sem if: confira as chaves e o ; antes do else", "CS1525");
        case "case": case "default":
          if (tok.value === "case" || this.is(":", 1)) this.fail(`'${tok.value}' fora de um switch`, "CS1525");
          break;
        case "using": {
          if (this.is("(", 1)) { // using (var x = ...) { } -> Dispose() no fim
            this.next(); this.next();
            const d = this.tryParseLocalDecl();
            const e = d ? null : this.parseExpr();
            this.expect(")");
            const body = this.parseEmbedded();
            return this.node("Using", tok, { decl: d, e, body });
          }
          if (this.isUsingDecl()) {
            this.next();
            const d = this.tryParseLocalDecl();
            if (!d) this.fail("Declaração esperada depois de using", "CS1001");
            this.expect(";");
            return this.node("UsingDecl", tok, { decl: d });
          }
          this.fail("using só pode ficar no começo do arquivo", "CS1529");
        }
        case "yield": break;
        default: break;
      }
    }
    if (tok.type === "ident" && !tok.verbatim) {
      if (tok.value === "unchecked" && this.is("{", 1)) { this.next(); return { ...this.parseBlock(), unchecked: true }; }
      if (tok.value === "lock" && this.is("(", 1)) {
        this.next(); this.next();
        const e = this.parseExpr();
        this.expect(")");
        return this.node("Lock", tok, { e, body: this.parseEmbedded() });
      }
      if (tok.value === "goto" && (this.isIdent(1) || this.is("case", 1) || this.is("default", 1))) this.unsupported("goto");
      if ((tok.value === "unsafe" && this.is("{", 1)) || (tok.value === "fixed" && this.is("(", 1))) this.unsupported(tok.value);
    }
    if (tok.type === "ident" && this.is(":", 1)) this.unsupported("rótulos e goto");
    if (this.isIdent(0, "yield") && (this.is("return", 1) || this.is("break", 1))) this.unsupported("yield return (iteradores)");
    if (this.isIdent(0, "await")) this.unsupported("async/await");
    // função local:  static int Soma(int a, int b) { ... }  /  void Ola() => ...
    {
      const save = this.i;
      const mods = this.parseModifiers();
      if (this.looksLikeTypeDecl()) {
        this.i = save;
        this.fail("Declare as classes depois do código principal (ou fora do Main)", "CS8803");
      }
      const typeTok = this.cur;
      const type = this.tryParseType();
      if (type && this.cur.type === "ident" && (this.is("(", 1) || this.is("<", 1))) {
        const nameTok = this.next();
        const typeParams = [];
        if (this.accept("<")) { do typeParams.push(this.expectIdent().value); while (this.accept(",")); this.expect(">"); }
        const params = this.parseParams();
        while (this.isIdent(0, "where")) { while (!this.is("{") && !this.is("=>") && this.cur.type !== "eof") this.next(); }
        const body = this.parseMethodBody();
        const method = this.node("Method", nameTok, { name: nameTok.value, ret: type, params, body, isStatic: true, local: true, mods, typeParams });
        return this.node("LocalFunc", typeTok, { method });
      }
      this.i = save;
      if (mods.size && !mods.has("const")) {
        // "public int x = 1;" dentro de um método
        const m = [...mods][0];
        const d = this.tryParseLocalDecl();
        if (d) this.fail(`O modificador '${m}' não é válido aqui (variáveis dentro de métodos não levam ${m})`, "CS0106", tok);
        this.i = save;
      }
    }
    if (this.is("(") || (this.isIdent(0, "var") && this.is("(", 1))) { const dd = this.tryParseDeconstructDecl(); if (dd) return dd; }
    const decl = this.tryParseLocalDecl();
    if (decl) { this.expect(";"); return decl; }
    const e = this.parseExpr();
    if (!isStatementExpr(e)) {
      // "x;"  ou  "a + b;"  não são comandos válidos
      if (this.is(";")) this.fail("Somente expressões de atribuição, chamada, incremento, decremento e new podem ser usadas como instrução", "CS0201", e);
    }
    if (!this.is(";") && this.cur.type === "ident" && e.k === "Name") {
      // "Strin x = 1" -> tipo desconhecido, deixa o verificador explicar
      this.fail("; esperado", "CS1002");
    }
    this.expect(";");
    return this.node("Expr", tok, { e });
  }

  // tenta ler "tipo nome = valor, nome2 ...;" — devolve null se não parecer declaração
  // alvos de desconstrução: var (a, b)  ou  (int a, string b)  ou  (var a, _)
  tryParseDeconstructTargets() {
    const save = this.i;
    try {
      const targets = [];
      const target = typed => {
        const tk = this.cur;
        let type = null;
        if (!typed && this.is("(")) this.unsupported("desconstrução aninhada: var (a, (b, c))");
        if (typed) {
          if (this.isIdent(0, "var") && this.isIdent(1)) this.next();
          else { type = this.tryParseType(); if (!type) throw new CompileError(this.file, tk.line, tk.col, "CS1001", "x"); }
        }
        const nt = this.expectIdent("Nome da variável");
        return { type, name: nt.value, line: nt.line, col: nt.col };
      };
      if (this.isIdent(0, "var") && this.is("(", 1)) {
        this.next(); this.next();
        do targets.push(target(false)); while (this.accept(","));
      } else if (this.is("(")) {
        this.next();
        do targets.push(target(true)); while (this.accept(","));
      } else return null;
      if (targets.length < 2 || !this.accept(")")) { this.i = save; return null; }
      return targets;
    } catch (e) {
      if (!(e instanceof CompileError)) throw e;
      this.i = save;
      return null;
    }
  }
  // var (a, b) = ...;  /  (int a, string b) = ...;
  tryParseDeconstructDecl() {
    const save = this.i, tok = this.cur;
    const targets = this.tryParseDeconstructTargets();
    if (!targets) return null;
    if (!this.is("=")) { this.i = save; return null; }
    this.next();
    const init = this.parseExpr();
    this.expect(";");
    return this.node("Deconstruct", tok, { targets, init });
  }

  tryParseLocalDecl(isConst = false) {
    const save = this.i;
    const tok = this.cur;
    const type = this.tryParseType();
    if (!type) { this.i = save; return null; }
    if (this.cur.type !== "ident") { this.i = save; return null; }
    // "x y" só é declaração se depois vier = ; , in ou )
    const after = this.peek(1);
    if (!(after.type === "punct" && ["=", ";", ",", ")"].includes(after.value)) && !(after.type === "keyword" && after.value === "in")) {
      // ex.: "int x" sem ; no fim da linha (o próximo token está em outra linha)
      if (after.line > this.cur.line && type.k === "Type") {
        const nt = this.next();
        throw new CompileError(this.file, nt.line, nt.col + nt.value.length, "CS1002", "; esperado");
      }
      this.i = save; return null;
    }
    const decls = [];
    for (;;) {
      const nt = this.expectIdent("Nome da variável");
      let init = null;
      if (this.accept("=")) init = this.parseVarInit();
      decls.push({ name: nt.value, init, line: nt.line, col: nt.col });
      if (!this.accept(",")) break;
    }
    return this.node("Var", tok, { type, decls, isConst });
  }

  parseVarInit() {
    if (this.is("{")) return this.parseArrayLiteral();
    return this.parseExpr();
  }

  parseArrayLiteral() {
    const tok = this.expect("{");
    const items = [];
    while (!this.is("}")) {
      items.push(this.is("{") ? this.parseArrayLiteral() : this.parseExpr());
      if (!this.accept(",")) break;
    }
    this.expect("}");
    return this.node("ArrLit", tok, { items });
  }

  parseSwitchStatement() {
    const tok = this.next();
    this.expect("(");
    const e = this.parseExpr();
    this.expect(")");
    this.expect("{");
    const sections = [];
    while (!this.is("}")) {
      const labels = [];
      while (this.is("case") || this.is("default")) {
        const lt = this.next();
        if (lt.value === "default") { this.expect(":"); labels.push({ def: true, line: lt.line, col: lt.col }); continue; }
        const pat = this.parsePattern();
        let when = null;
        if (this.isIdent(0, "when")) { this.next(); when = this.parseExpr(); }
        this.expect(":");
        labels.push({ pat, when, line: lt.line, col: lt.col });
      }
      if (!labels.length) this.fail("case ou default esperado", "CS1525");
      const body = [];
      while (!this.is("case") && !this.is("default") && !this.is("}")) {
        if (this.cur.type === "eof") this.fail("} esperado", "CS1513");
        body.push(this.parseStatement());
      }
      sections.push({ labels, body, line: labels[0].line, col: labels[0].col });
    }
    this.expect("}");
    return this.node("Switch", tok, { e, sections });
  }

  // padrões: constante, _, < 5, >= 1 and <= 10, not null, int n, var x, Tipo
  parsePattern() { return this.parsePatternOr(); }
  parsePatternOr() {
    let l = this.parsePatternAnd();
    while (this.isIdent(0, "or")) { const t = this.next(); l = this.node("POr", t, { l, r: this.parsePatternAnd() }); }
    return l;
  }
  parsePatternAnd() {
    let l = this.parsePatternNot();
    while (this.isIdent(0, "and")) { const t = this.next(); l = this.node("PAnd", t, { l, r: this.parsePatternNot() }); }
    return l;
  }
  parsePatternNot() {
    if (this.isIdent(0, "not")) { const t = this.next(); return this.node("PNot", t, { p: this.parsePatternNot() }); }
    return this.parsePatternPrimary();
  }
  parsePatternPrimary() {
    const tok = this.cur;
    if (this.isIdent(0, "_") ) { this.next(); return this.node("PDiscard", tok, {}); }
    if (["<", ">", "<=", ">="].some(op => this.is(op))) {
      const op = this.next().value;
      return this.node("PRel", tok, { op, e: this.parseBinary(7 + 1) });
    }
    if (this.is("{") || (this.cur.type === "ident" && this.is("{", 1))) this.unsupported("padrão de propriedades { Nome: valor }");
    if (this.is("[")) this.unsupported("padrão de lista [ ... ]");
    if (this.is("(")) {
      this.next();
      const p = this.parsePattern();
      if (this.is(",")) this.unsupported("padrão de tupla (a, b)");
      this.expect(")");
      return p;
    }
    if (this.isIdent(0, "var") && this.isIdent(1)) { this.next(); const n = this.next(); return this.node("PType", tok, { type: null, name: n.value }); }
    // tipo com ou sem nome:  int n  /  string
    if ((this.cur.type === "keyword" && PREDEFINED.has(this.cur.value) && this.cur.value !== "void") ||
        (this.cur.type === "ident" && this.isIdent(1) && !this.isIdent(1, "and") && !this.isIdent(1, "or") && !this.isIdent(1, "when"))) {
      const save = this.i;
      const type = this.tryParseType();
      if (type && this.cur.type === "ident" && !["and", "or", "when"].includes(this.cur.value)) {
        const n = this.next();
        return this.node("PType", tok, { type, name: n.value });
      }
      let baseT = type; while (baseT && baseT.name === "[]") baseT = baseT.elem; // int[] também é um tipo
      if (type && baseT && PREDEFINED.has(baseT.name) && (this.is(":") || this.is("=>") || this.is(")") || this.isIdent(0, "when") || this.isIdent(0, "and") || this.isIdent(0, "or") || this.is(",") || this.is(";") || this.is("&&") || this.is("||") || this.is("?"))) {
        return this.node("PType", tok, { type, name: null });
      }
      this.i = save;
    }
    // constante (inclui null, enum.Valor, números negativos, textos)
    return this.node("PConst", tok, { e: this.parseBinary(7 + 1) });
  }

  // ---------------- expressões ----------------
  parseExpr() { return this.parseAssignment(); }

  parseAssignment() {
    // lambda:  x => ...   (a, b) => ...   () => ...
    const lam = this.tryParseLambda();
    if (lam) return lam;
    const l = this.parseConditional();
    if (this.cur.type === "punct" && ASSIGN_OPS.has(this.cur.value)) {
      const opTok = this.next();
      if (!["Name", "Member", "Index"].includes(l.k) && !(l.k === "Tuple" && opTok.value === "=")) this.fail("O lado esquerdo de uma atribuição deve ser uma variável, propriedade ou indexador", "CS0131", l);
      const r = this.is("{") && opTok.value === "=" ? this.parseArrayLiteral() : this.parseAssignment();
      return this.node("Assign", opTok, { op: opTok.value, l, r, line: l.line, col: l.col, opLine: opTok.line, opCol: opTok.col });
    }
    return l;
  }

  tryParseLambda() {
    const tok = this.cur;
    if (this.isIdent(0, "async")) return null;
    if (this.cur.type === "ident" && this.is("=>", 1)) {
      const name = this.next().value; this.next();
      return this.node("Lambda", tok, { params: [{ name }], body: this.parseLambdaBody() });
    }
    if (this.is("(")) {
      // procura o ) correspondente e vê se vem =>
      let depth = 0, o = 0;
      for (;;) {
        const t = this.peek(o);
        if (t.type === "eof") return null;
        if (t.type === "punct" && t.value === "(") depth++;
        if (t.type === "punct" && t.value === ")") { depth--; if (depth === 0) break; }
        o++;
      }
      if (!this.is("=>", o + 1)) return null;
      this.next();
      const params = [];
      if (!this.is(")")) {
        do {
          let type = null;
          if (!(this.cur.type === "ident" && (this.is(",", 1) || this.is(")", 1)))) type = this.parseType();
          params.push({ name: this.expectIdent("Nome do parâmetro").value, type });
        } while (this.accept(","));
      }
      this.expect(")"); this.expect("=>");
      return this.node("Lambda", tok, { params, body: this.parseLambdaBody() });
    }
    return null;
  }

  parseLambdaBody() { return this.is("{") ? this.parseBlock() : this.parseExpr(); }

  parseConditional() {
    const c = this.parseBinary(0);
    if (this.is("?")) {
      const tok = this.next();
      (this.condStack ||= []).push(this.i - 1); // ?: que ainda esperam o seu ":" (para entender "a? [0] :")
      let a;
      try { a = this.parseExpr(); } finally { this.condStack.pop(); }
      this.expect(":", "CS1003");
      const b = this.parseExpr();
      return this.node("Cond", tok, { c, a, b, line: c.line, col: c.col });
    }
    if (this.isIdent(0, "switch") || this.is("switch")) {
      const tok = this.next();
      this.expect("{");
      const arms = [];
      while (!this.is("}")) {
        const at = this.cur;
        const pat = this.parsePattern();
        let when = null;
        if (this.isIdent(0, "when")) { this.next(); when = this.parseExpr(); }
        this.expect("=>");
        const val = this.is("throw") ? this.parseThrowExpr() : this.parseExpr();
        arms.push({ pat, when, val, line: at.line, col: at.col });
        if (!this.accept(",")) break;
      }
      this.expect("}");
      return this.node("SwitchExpr", tok, { e: c, arms, line: c.line, col: c.col });
    }
    return c;
  }

  parseThrowExpr() {
    const tok = this.next();
    return this.node("ThrowExpr", tok, { e: this.parseExpr() });
  }

  parseBinary(level) {
    if (level >= BIN_PREC.length) return this.parseUnary();
    let l = this.parseBinary(level + 1);
    for (;;) {
      const t = this.cur;
      if (!((t.type === "punct" || t.type === "keyword") && BIN_PREC[level].includes(t.value))) {
        // >> chega como dois ">" quando vem de genéricos; aqui juntamos de novo
        if (level === 8 && this.is(">") && this.is(">", 1) && this.peek(1).col === t.col + 1 && this.peek(1).line === t.line) {
          this.next(); this.next();
          const r = this.parseBinary(level + 1);
          l = this.node("Bin", t, { op: ">>", l, r, line: l.line, col: l.col, opLine: t.line, opCol: t.col });
          continue;
        }
        return l;
      }
      if (t.value === ">" && level === 7 && this.is(">", 1) && this.peek(1).col === t.col + 1 && this.peek(1).line === t.line) return l; // é ">>"
      this.next();
      if (t.value === "is") {
        // x is null / x is not null / x is int n / x is > 5
        const pat = this.parsePattern();
        l = this.node("Is", t, { e: l, pat, line: l.line, col: l.col });
        continue;
      }
      if (t.value === "as") { l = this.node("As", t, { e: l, type: this.parseType(), line: l.line, col: l.col }); continue; }
      if (t.value === "??") {
        const r = this.is("throw") ? this.parseThrowExpr() : this.parseBinary(level); // associa à direita
        l = this.node("Bin", t, { op: "??", l, r, line: l.line, col: l.col, opLine: t.line, opCol: t.col });
        continue;
      }
      const r = this.parseBinary(level + 1);
      l = this.node("Bin", t, { op: t.value, l, r, line: l.line, col: l.col, opLine: t.line, opCol: t.col });
    }
  }

  parseUnary() {
    const t = this.cur;
    if (t.type === "punct" && ["+", "-", "!", "~"].includes(t.value)) {
      this.next();
      const e = this.parseUnary();
      if (t.value === "-" && e.k === "Lit" && typeof e.v === "number") {
        // -2147483648 é int e -9223372036854775808 é long (sem o sinal, o número não caberia no tipo)
        let lt = e.t;
        if (lt === "uint" && !e.uns) lt = e.v === 2147483648 ? "int" : "long";
        else if (lt === "ulong" && !e.uns) lt = "long";
        return { ...e, t: lt, v: -e.v, line: t.line, col: t.col, neg: true };
      }
      return this.node("Unary", t, { op: t.value, e });
    }
    if (t.type === "punct" && (t.value === "++" || t.value === "--")) {
      this.next();
      const e = this.parseUnary();
      return this.node("Update", t, { op: t.value, prefix: true, e });
    }
    if (t.type === "punct" && t.value === "^") this.unsupported("índices a partir do fim (^1)");
    // cast:  (int)x   (double)(a + b)   (Cor)2
    if (this.is("(")) {
      const save = this.i;
      this.next();
      const type = this.tryParseType();
      if (type && this.is(")")) {
        this.next();
        const nx = this.cur;
        const predefined = PREDEFINED.has(type.name) || type.name === "[]";
        const canStart = nx.type === "ident" || nx.type === "number" || nx.type === "string" || nx.type === "interp" || nx.type === "char" ||
          (nx.type === "punct" && (nx.value === "(" || nx.value === "!" || nx.value === "~")) ||
          (nx.type === "keyword" && ["new", "this", "true", "false", "null", "base", "default", "typeof"].includes(nx.value)) ||
          (predefined && nx.type === "keyword" && PREDEFINED.has(nx.value)) ||
          (predefined && nx.type === "punct" && (nx.value === "-" || nx.value === "+" || nx.value === "++" || nx.value === "--"));
        if (canStart) {
          const e = this.parseUnary();
          return this.node("Cast", t, { type, e });
        }
      }
      this.i = save;
    }
    return this.parsePostfix(this.parsePrimary());
  }

  parseArgs() {
    this.expect("(");
    const args = [];
    if (!this.is(")")) {
      do {
        const at = this.cur;
        let name = null;
        if (this.cur.type === "ident" && this.is(":", 1) && !this.is(":", 2)) { name = this.next().value; this.next(); }
        let mod = null;
        if (this.is("out") || this.is("ref") || this.is("in")) mod = this.next().value;
        if (mod === "out") {
          // out int x  /  out var x  /  out x
          const save = this.i;
          const type = this.tryParseType();
          if (type && this.cur.type === "ident" && (this.is(")", 1) || this.is(",", 1))) {
            const n = this.next();
            const outName = n.value === "_" ? `<_${n.line}_${n.col}>` : n.value; // out int _  descarta
            args.push({ e: this.node("OutDecl", at, { type, name: outName }), mod, name, line: at.line, col: at.col });
            continue;
          }
          this.i = save;
          // out _  (sem tipo): descarta o valor
          if (this.isIdent(0, "_") && (this.is(")", 1) || this.is(",", 1))) {
            const n = this.next();
            args.push({ e: this.node("OutDecl", at, { type: { k: "Type", name: "var", args: [], line: n.line, col: n.col }, name: `<_${n.line}_${n.col}>` }), mod, name, line: at.line, col: at.col });
            continue;
          }
        }
        args.push({ e: this.parseExpr(), mod, name, line: at.line, col: at.col });
      } while (this.accept(","));
    }
    if (!this.is(")")) {
      if (this.cur.type === "string" || this.cur.type === "ident" || this.cur.type === "number") this.fail(", esperado", "CS1003");
      this.expect(")");
    }
    this.next();
    return args;
  }

  parsePostfix(e, openBracket = false) {
    if (openBracket) {
      // depois de "?" já consumido: próximo token é "["
      const t = this.cur;
      this.next();
      const args = [];
      do args.push(this.parseExpr()); while (this.accept(","));
      this.expect("]");
      e = this.node("Index", t, { obj: e, args, line: e.line, col: e.col });
    }
    for (;;) {
      const t = this.cur;
      // a?[0] é acesso nulo-condicional; b ? [1] : [2] (com espaço) é o operador ?: com expressões de coleção
      let qIdx = this.is("?") && this.is("[", 1);
      if (qIdx && !(this.peek(1).line === t.line && this.peek(1).col === t.col + 1)) {
        // "? [" separado: só é o operador ?: se depois do ] correspondente vier ":" (b ? [1] : [2])
        let depth = 0, j = 1;
        for (; this.peek(j).type !== "eof"; j++) {
          if (this.is("[", j) || this.is("(", j) || this.is("{", j)) depth++;
          else if (this.is("]", j) || this.is(")", j) || this.is("}", j)) { depth--; if (depth === 0) break; }
        }
        // conta os ":" livres até o fim da expressão: se sobrar um além dos ?: que já esperam o seu, é b ? [1] : [2]
        let colons = 0, quests = 0, d = 0;
        for (let k = j + 1; this.peek(k).type !== "eof"; k++) {
          if (this.is("(", k) || this.is("[", k) || this.is("{", k)) d++;
          else if (this.is(")", k) || this.is("]", k) || this.is("}", k)) { if (d === 0) break; d--; }
          else if (d === 0 && (this.is(";", k) || this.is(",", k))) break;
          else if (d === 0 && this.is("?", k) && !(this.is("[", k + 1) && this.peek(k + 1).line === this.peek(k).line && this.peek(k + 1).col === this.peek(k).col + 1)) quests++; // a?[0] não é ?:
          else if (d === 0 && this.is(":", k)) colons++;
        }
        // só contam os ?: abertos no mesmo nível de parênteses que este ponto
        const sameLevel = q => { let b = 0; for (let k = q + 1; k < this.i; k++) { const v = this.t[k].type === "punct" ? this.t[k].value : null; if (v === "(" || v === "[" || v === "{") b++; else if (v === ")" || v === "]" || v === "}") b--; } return b === 0; };
        const pending = (this.condStack || []).filter(sameLevel).length;
        if (this.is(":", j + 1) && colons - quests > pending) qIdx = false;
      }
      if (this.is("?.") || qIdx) {
        // a?.b.c() : se "a" for null, a cadeia inteira vira null (nada depois do ?. roda)
        const target = e;
        const hole = this.node("NCHole", t, {});
        let body;
        if (this.is("?.")) { this.t[this.i] = { ...this.cur, value: "." }; body = this.parsePostfix(hole); }
        else { this.next(); body = this.parsePostfix(hole, true); }
        return this.node("NullCond", t, { target, hole, body, line: target.line, col: target.col });
      }
      if (this.is(".")) {
        this.next();
        const nt = this.cur;
        if (nt.type !== "ident" && !(nt.type === "keyword" && ["int", "string", "double", "bool", "char", "decimal", "long", "float", "object"].includes(nt.value))) {
          this.fail("Identificador esperado depois do ponto", "CS1001", nt);
        }
        this.next();
        e = this.node("Member", nt, { obj: e, name: nt.value });
        // Método genérico: Enumerable.Empty<int>()  ou  Convert.ChangeType...
        if (this.is("<")) {
          const save = this.i;
          this.next();
          const targs = [];
          let ok = true;
          do { const a = this.tryParseType(); if (!a) { ok = false; break; } targs.push(a); } while (this.accept(","));
          if (ok && this.is(">") && this.is("(", 1)) { this.next(); e.typeArgs = targs; }
          else this.i = save;
        }
        continue;
      }
      if (this.is("(")) {
        const args = this.parseArgs();
        e = this.node("Call", t, { callee: e, args, line: e.line, col: e.col });
        continue;
      }
      if (this.is("[") || this.is("?[")) {
        this.next();
        const args = [];
        // a[^1] (contando do fim) e a[1..3] / a[..^1] (intervalos)
        const endPart = () => {
          if (this.is("^")) { const ht = this.next(); return this.node("FromEnd", ht, { e: this.parseUnary() }); }
          return this.parseUnary();
        };
        do {
          let a = this.is("..") ? null : this.is("^") ? endPart() : this.parseExpr();
          if (this.is("..")) {
            const rt = this.next();
            // em C# o .. liga mais forte que + - * /: a[i + 1..j] é i + (1..j), que não compila
            if (a && (a.k === "Bin" || a.k === "Cond" || a.k === "Assign")) this.fail(`O operador "${a.op || "?:"}" não pode ser usado com um intervalo: use parênteses, como (i + 1)..j`, "CS0019", rt);
            const to = this.is("]") || this.is(",") ? null : endPart();
            a = this.node("Range", rt, { from: a, to });
          }
          args.push(a);
        } while (this.accept(","));
        this.expect("]");
        e = this.node("Index", t, { obj: e, args, line: e.line, col: e.col });
        continue;
      }
      if (this.is("++") || this.is("--")) {
        this.next();
        e = this.node("Update", t, { op: t.value, prefix: false, e, line: e.line, col: e.col });
        continue;
      }
      if (this.is("!") && (this.is(".", 1) || this.is(")", 1) || this.is(";", 1))) { this.next(); continue; } // operador null-forgiving
      if (this.isIdent(0, "with") && this.is("{", 1)) { // pessoa with { Idade = 16 }
        this.next();
        const init = this.parseObjInit();
        e = this.node("With", t, { obj: e, init, line: e.line, col: e.col });
        continue;
      }
      return e;
    }
  }

  parsePrimary() {
    const t = this.cur;
    switch (t.type) {
      case "number": this.next(); return this.node("Lit", t, { v: t.value, t: t.kind, raw: t.raw, uns: t.uns });
      case "string": this.next(); return this.node("Lit", t, { v: t.value, t: "string" });
      case "char": this.next(); return this.node("Lit", t, { v: t.value, t: "char" });
      case "interp": {
        this.next();
        const parts = t.value.map(p => typeof p === "string" ? p : {
          e: parseExpressionText(p.expr, this.file, p.line, p.col),
          fmt: p.fmt, align: p.align != null ? Number(p.align) : null,
        });
        return this.node("Interp", t, { parts });
      }
      case "ident": {
        if (t.value === "unchecked" && !t.verbatim && this.is("(", 1)) { // unchecked(x): já é o padrão
          this.next(); this.next();
          const inner = this.parseExpr();
          this.expect(")");
          return this.node("Paren", t, { e: inner, unchecked: true });
        }
        if (t.value === "delegate" && !t.verbatim && (this.is("(", 1) || this.is("{", 1))) this.unsupported("métodos anônimos com delegate { } (use uma lambda =>)");
        if (t.value === "from" && this.isIdent(1) && this.is("in", 2)) this.unsupported("consultas LINQ (from ... select)");
        if (t.value === "sizeof" && this.is("(", 1)) this.unsupported(t.value);
        // typeof(List<>) / typeof(Dictionary<,>): tipo genérico aberto fica com o servidor
        if (t.value === "typeof" && this.is("(", 1) && this.is("<", 3) && (this.is(">", 4) || this.is(",", 4))) this.unsupported("typeof de tipo genérico aberto");
        if (t.value === "typeof" && this.is("(", 1)) { this.next(); this.expect("("); const type = this.parseType(); this.expect(")"); return this.node("Typeof", t, { type }); }
        this.next();
        if (t.value === "nameof" && this.is("(")) { this.next(); const e = this.parseExpr(); this.expect(")"); return this.node("Lit", t, { v: e.name || "", t: "string" }); }
        return this.node("Name", t, { name: t.value });
      }
      case "keyword": {
        switch (t.value) {
          case "true": case "false": this.next(); return this.node("Lit", t, { v: t.value === "true", t: "bool" });
          case "null": this.next(); return this.node("Lit", t, { v: null, t: "null" });
          case "this": this.next(); return this.node("This", t, {});
          case "base": this.next(); return this.node("Base", t, {});
          case "new": return this.parseNew();
          case "typeof": { this.next(); this.expect("("); const type = this.parseType(); this.expect(")"); return this.node("Typeof", t, { type }); }
          case "default": {
            this.next();
            if (this.accept("(")) { const type = this.parseType(); this.expect(")"); return this.node("Default", t, { type }); }
            return this.node("Default", t, { type: null });
          }
          case "throw": return this.parseThrowExpr();
          default:
            if (PREDEFINED.has(t.value)) {
              // int.Parse, string.Join, double.MaxValue...
              this.next();
              return this.node("Name", t, { name: t.value, predefined: true });
            }
        }
        break;
      }
      case "punct": {
        if (t.value === "(") {
          this.next();
          // elemento de tupla, com nome opcional: (Nome: "Ana", Idade: 30)
          const elem = () => {
            let name = null;
            if (this.isIdent(0) && this.is(":", 1)) { name = this.next().value; this.next(); }
            // (a, int b) = ...: desconstrução que mistura variável existente e nova vai para o servidor
            const sv = this.i, ty = this.tryParseType();
            if (ty && this.isIdent(0) && (this.is(",", 1) || this.is(")", 1))) this.unsupported("desconstrução que mistura variáveis novas e existentes");
            this.i = sv;
            return { name, e: this.parseExpr() };
          };
          const first = elem();
          if (this.is(",")) {
            const items = [first];
            while (this.accept(",")) items.push(elem());
            this.expect(")");
            return this.node("Tuple", t, { items });
          }
          if (first.name) this.fail(", esperado (uma tupla precisa de pelo menos dois elementos)", "CS8124");
          this.expect(")");
          return this.node("Paren", t, { e: first.e });
        }
        if (t.value === "[") {
          // expressão de coleção (C# 12): int[] v = [1, 2, 3]; List<int> l = [..v, 4];
          this.next();
          const items = [];
          while (!this.is("]")) {
            if (this.accept("..")) items.push({ spread: true, e: this.parseExpr() });
            else items.push({ e: this.parseExpr() });
            if (!this.accept(",")) break;
          }
          this.expect("]");
          return this.node("CollExpr", t, { items });
        }
        break;
      }
      case "eof": this.fail("Expressão esperada, mas o arquivo terminou", "CS1733");
    }
    if (t.type === "punct" && (t.value === ")" || t.value === ";" || t.value === "}")) this.fail(`Termo de expressão inválido '${t.value}'`, "CS1525");
    this.fail(`Termo de expressão inválido ${this.describe(t)}`, "CS1525");
  }

  parseNew() {
    const t = this.next();
    // new[] { 1, 2 }
    if (this.is("[")) {
      this.next(); this.expect("]");
      return this.node("NewArr", t, { elem: null, sizes: [], init: this.parseArrayLiteral() });
    }
    // new (int, string)[3]: vetor de tuplas
    let tupleElem = null;
    if (this.is("(")) {
      const save = this.i;
      const tp = this.tryParseType();
      const tup = tp && (tp.k === "TupleType" ? tp : tp.name === "[]" && tp.elem && tp.elem.k === "TupleType" ? tp.elem : null);
      if (tup && (this.is("[") || tp !== tup)) {
        // volta para logo depois do ")" da tupla: os [ ] (tamanho ou vazio) são lidos abaixo
        let k = save, depth = 0;
        for (; k < this.t.length; k++) {
          const v = this.t[k].type === "punct" ? this.t[k].value : null;
          if (v === "(") depth++;
          else if (v === ")" && --depth === 0) break;
        }
        this.i = k + 1;
        tupleElem = tup;
      } else this.i = save;
    }
    // new() { ... }  (tipo alvo)
    if (this.is("(") && !tupleElem) {
      const args = this.parseArgs();
      let init = null;
      if (this.is("{")) init = this.parseObjInit();
      return this.node("New", t, { type: null, args, init });
    }
    if (this.is("{")) this.unsupported("tipos anônimos (new { ... })");
    // tipo base sem os [] (para ler os tamanhos)
    const tt = this.cur;
    let type;
    if (tupleElem) type = tupleElem;
    else if (tt.type === "keyword" && PREDEFINED.has(tt.value)) { this.next(); type = { k: "Type", name: tt.value, args: [], line: tt.line, col: tt.col }; }
    else {
      const nameTok = this.expectIdent("Tipo");
      let name = nameTok.value;
      while (this.is(".") && this.isIdent(1)) { this.next(); name = this.next().value; }
      type = { k: "Type", name, args: [], line: nameTok.line, col: nameTok.col };
      if (this.is("<")) {
        this.next();
        do type.args.push(this.parseType()); while (this.accept(","));
        if (this.is(">>")) {
          const tk = this.cur;
          this.t.splice(this.i, 1, { ...tk, value: ">" }, { ...tk, value: ">", col: tk.col + 1 });
        }
        this.expect(">");
      }
    }
    if (this.is("?")) { this.next(); type.nullable = true; }
    if (this.is("[")) {
      // new int[5]  /  new int[3, 4]  /  new int[] { ... }  /  new int[2][]
      this.next();
      const sizes = [];
      let dims = 1;
      if (this.is("]") || this.is(",")) { while (this.accept(",")) dims++; }
      else { sizes.push(this.parseExpr()); while (this.accept(",")) { sizes.push(this.parseExpr()); dims++; } }
      this.expect("]");
      let elem = type;
      // jagged: new int[3][]
      while (this.is("[") && (this.is("]", 1) || this.is(",", 1))) {
        this.next(); let d = 1; while (this.accept(",")) d++; this.expect("]");
        elem = { k: "Type", name: "[]", elem, dims: d, args: [] };
      }
      let init = null;
      if (this.is("{")) init = this.parseArrayLiteral();
      if (!sizes.length && !init) this.fail("Tamanho do vetor ou inicializador { } esperado", "CS1586");
      return this.node("NewArr", t, { elem, dims, sizes, init });
    }
    let args = [];
    if (this.is("(")) args = this.parseArgs();
    else if (!this.is("{")) this.fail("( esperado", "CS1526");
    let init = null;
    if (this.is("{")) init = this.parseObjInit();
    return this.node("New", t, { type, args, init });
  }

  // { Nome = "x", Idade = 3 }  ou  { 1, 2, 3 }  ou  { ["a"] = 1 }  ou  { { "a", 1 } }
  parseObjInit() {
    const tok = this.expect("{");
    const items = [];
    while (!this.is("}")) {
      const it = this.cur;
      if (this.cur.type === "ident" && this.is("=", 1)) {
        const name = this.next().value; this.next();
        items.push({ kind: "prop", name, e: this.is("{") ? this.parseObjInitOrArray() : this.parseExpr(), line: it.line, col: it.col });
      } else if (this.is("[")) {
        this.next(); const key = this.parseExpr(); this.expect("]"); this.expect("=");
        items.push({ kind: "index", key, e: this.parseExpr(), line: it.line, col: it.col });
      } else if (this.is("{")) {
        const lit = this.parseArrayLiteral();
        items.push({ kind: "add", args: lit.items, line: it.line, col: it.col });
      } else {
        items.push({ kind: "add", args: [this.parseExpr()], line: it.line, col: it.col });
      }
      if (!this.accept(",")) break;
    }
    this.expect("}");
    return { items, line: tok.line, col: tok.col };
  }
  parseObjInitOrArray() { return this.parseArrayLiteral(); }
}

function isStatementExpr(e) {
  // x?.Metodo();  e  x?.Evento?.Invoke();  também são comandos
  return ["Assign", "Call", "Update", "New", "ThrowExpr"].includes(e.k) || (e.k === "Paren" && isStatementExpr(e.e)) || (e.k === "NullCond" && isStatementExpr(e.body));
}

export { PREDEFINED };
