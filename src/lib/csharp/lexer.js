// Analisador léxico do C# da Aula: transforma o texto em "tokens" (palavras, números, textos,
// símbolos), guardando linha e coluna de cada um para as mensagens de erro.
import { CompileError, UnsupportedError } from "./errors.js";

export const KEYWORDS = new Set([
  "abstract", "as", "base", "bool", "break", "byte", "case", "catch", "char", "class", "const", "continue",
  "decimal", "default", "do", "double", "else", "enum", "false", "finally", "float", "for", "foreach", "if",
  "in", "int", "interface", "internal", "is", "long", "namespace", "new", "null", "object", "out", "override",
  "params", "private", "protected", "public", "readonly", "ref", "return", "sbyte", "sealed", "short", "static",
  "string", "struct", "switch", "this", "throw", "true", "try", "uint", "ulong", "ushort", "using", "virtual",
  "void", "while",
]);

// do maior para o menor, para "<<=" ganhar de "<<" e de "<"
const PUNCT = [
  "<<=", ">>=", "??=", "...",
  "..", "==", "!=", "<=", ">=", "&&", "||", "++", "--", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "=>", "??", "?.", "::", "<<",
  "{", "}", "(", ")", "[", "]", ";", ",", ".", ":", "?", "+", "-", "*", "/", "%", "=", "<", ">", "!", "&", "|", "^", "~",
];

const isIdStart = c => /[A-Za-z_À-ɏ]/.test(c);
const isId = c => /[A-Za-z0-9_À-ɏ]/.test(c);

export function tokenize(src, file = "Program.cs") {
  const tokens = [];
  let i = 0, line = 1, col = 1;
  const peek = (o = 0) => src[i + o];
  const adv = (n = 1) => {
    for (let k = 0; k < n; k++) {
      if (src[i] === "\n") { line++; col = 1; } else col++;
      i++;
    }
  };
  const err = (msg, code, l = line, c = col) => { throw new CompileError(file, l, c, code, msg); };

  const readEscape = () => {
    const c = peek();
    adv();
    switch (c) {
      case "n": return "\n"; case "t": return "\t"; case "r": return "\r"; case "0": return "\0";
      case "\\": return "\\"; case "\"": return "\""; case "'": return "'"; case "a": return "\x07"; case "b": return "\b";
      case "u": { const h = src.substr(i, 4); adv(4); return String.fromCharCode(parseInt(h, 16)); }
      default: err(`Sequência de escape '\\${c}' não reconhecida`, "CS1009", line, col - 2);
    }
  };

  // miolo de um texto com três aspas, já sem a margem (a indentação das aspas que fecham)
  const readRaw = (quotes, startLine, startCol) => {
    const close = '"'.repeat(quotes);
    const open = /^[ \t\r]*\n/.exec(src.slice(i));
    if (!open) { // tudo na mesma linha
      const at = src.indexOf(close, i), nl = src.indexOf("\n", i);
      if (at < 0 || (nl >= 0 && nl < at)) err("Texto com três aspas não foi fechado", "CS8997", startLine, startCol);
      const firstLine = line, indent = col - 1;
      const text = src.slice(i, at);
      adv(at - i + quotes);
      return { text, firstLine, indent };
    }
    adv(open[0].length);
    const firstLine = line, lines = [];
    let margin = null;
    while (margin === null) {
      if (i >= src.length) err("Texto com três aspas não foi fechado", "CS8997", startLine, startCol);
      const nl = src.indexOf("\n", i);
      const row = src.slice(i, nl < 0 ? src.length : nl);
      const last = /^([ \t]*)("+)/.exec(row);
      if (last && last[2].length >= quotes) { margin = last[1]; adv(margin.length + quotes); }
      else { lines.push(row.replace(/\r$/, "")); adv(row.length + (nl < 0 ? 0 : 1)); }
    }
    if (!lines.length) err("Texto com três aspas precisa ter pelo menos uma linha", "CS9000", startLine, startCol);
    const text = lines.map((row, k) => {
      if (row.startsWith(margin)) return row.slice(margin.length);
      if (!row.trim()) return "";
      err("A linha do texto não pode começar antes das aspas que fecham (confira a indentação)", "CS8999", firstLine + k, 1);
    }).join("\n");
    return { text, firstLine, indent: margin.length };
  };

  // separa o texto e as partes { } de um $"""..."""
  const rawHoles = (text, firstLine, indent) => {
    const parts = [];
    let buf = "", k = 0;
    const where = at => { const before = text.slice(0, at).split("\n"); return { line: firstLine + before.length - 1, col: indent + before[before.length - 1].length + 1 }; };
    while (k < text.length) {
      const ch = text[k];
      if (ch === "}") err("'}' sozinho num texto com $ e três aspas", "CS9007", where(k).line, where(k).col);
      if (ch !== "{") { buf += ch; k++; continue; }
      const pos = where(++k);
      parts.push(buf); buf = "";
      let depth = 0, expr = "", fmt = null, align = null;
      for (;;) {
        if (k >= text.length) err("} esperado na string interpolada", "CS1733", pos.line, pos.col);
        const d = text[k];
        if (d === '"') {
          let j = k + 1;
          while (j < text.length && text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
          expr += text.slice(k, j + 1); k = j + 1; continue;
        }
        if (d === "'") { const lit = /^'(\\.|[^'\\])'/.exec(text.slice(k)); if (lit) { expr += lit[0]; k += lit[0].length; continue; } }
        if (d === "(" || d === "[" || d === "{") depth++; // { } de switch { } e new[] { } dentro da expressão
        if (d === ")" || d === "]") depth--;
        if (d === "}") { if (depth === 0) { k++; break; } depth--; }
        if (depth === 0 && d === ":" && fmt === null && !expr.includes("?")) {
          k++; fmt = "";
          while (k < text.length && text[k] !== "}") fmt += text[k++];
          continue;
        }
        if (depth === 0 && d === "," && align === null && fmt === null) {
          k++; let a = "";
          while (k < text.length && text[k] !== "}" && text[k] !== ":") a += text[k++];
          align = a.trim(); continue;
        }
        expr += d; k++;
      }
      parts.push({ expr, line: pos.line, col: pos.col, fmt, align });
    }
    parts.push(buf);
    return parts;
  };

  // lê o miolo de uma string (normal ou literal @), devolvendo partes para interpolação
  const readString = (verbatim, interp, startLine, startCol) => {
    const parts = []; let buf = "";
    for (;;) {
      if (i >= src.length || (!verbatim && peek() === "\n")) err("Nova linha na constante", "CS1010", startLine, startCol);
      const c = peek();
      if (c === "\"") {
        if (verbatim && peek(1) === "\"") { buf += "\""; adv(2); continue; }
        adv(); break;
      }
      if (interp && c === "{") {
        if (peek(1) === "{") { buf += "{"; adv(2); continue; }
        adv();
        parts.push(buf); buf = "";
        // expressão até o "}" do mesmo nível (respeita parênteses e strings simples)
        const exprLine = line, exprCol = col;
        let depth = 0, expr = "", fmt = null, align = null;
        for (;;) {
          if (i >= src.length || peek() === "\n" && !verbatim) err("} esperado na string interpolada", "CS1733", exprLine, exprCol);
          const d = peek();
          if (d === "\"" ) { // string dentro da expressão
            expr += d; adv();
            while (i < src.length && peek() !== "\"") { if (peek() === "\\") { expr += peek(); adv(); } expr += peek(); adv(); }
            expr += "\""; adv(); continue;
          }
          if (d === "'") { const lit = /^'(\\.|[^'\\])'/.exec(src.slice(i, i + 4)); if (lit) { expr += lit[0]; adv(lit[0].length); continue; } }
          if (d === "(" || d === "[" || d === "{") depth++; // { } de switch { } e new[] { } dentro da expressão
          if (d === ")" || d === "]") depth--;
          if (d === "}") { if (depth === 0) { adv(); break; } depth--; }
          if (depth === 0 && d === ":" && fmt === null && !/\?\s*$/.test(expr) && !expr.includes("?")) {
            adv(); fmt = "";
            while (i < src.length && peek() !== "}") { fmt += peek(); adv(); }
            continue;
          }
          if (depth === 0 && d === "," && align === null && fmt === null) {
            adv(); let a = "";
            while (i < src.length && peek() !== "}" && peek() !== ":") { a += peek(); adv(); }
            align = a.trim(); continue;
          }
          expr += d; adv();
        }
        parts.push({ expr, line: exprLine, col: exprCol, fmt, align });
        continue;
      }
      if (interp && c === "}") {
        if (peek(1) === "}") { buf += "}"; adv(2); continue; }
        err("'}' sozinho numa string interpolada: use '}}'", "CS8086");
      }
      if (!verbatim && c === "\\") { adv(); buf += readEscape(); continue; }
      buf += c; adv();
    }
    parts.push(buf);
    return parts;
  };

  while (i < src.length) {
    const c = peek();
    if (c === " " || c === "\t" || c === "\r" || c === "\n" || c === "﻿") { adv(); continue; }
    if (c === "/" && peek(1) === "/") { while (i < src.length && peek() !== "\n") adv(); continue; }
    if (c === "/" && peek(1) === "*") {
      const l = line, k = col; adv(2);
      while (i < src.length && !(peek() === "*" && peek(1) === "/")) adv();
      if (i >= src.length) err("Comentário de bloco não fechado: falta */", "CS1035", l, k);
      adv(2); continue;
    }
    if (c === "#") {
      // #region/#pragma/#nullable não mudam o programa; #if/#define mudam — esses vão para o servidor
      const dir = /^#\s*(\w+)/.exec(src.slice(i, i + 20));
      if (dir && ["if", "elif", "else", "endif", "define", "undef", "error", "warning", "line"].includes(dir[1])) {
        throw new UnsupportedError(file, line, col, `a diretiva #${dir[1]}`);
      }
      while (i < src.length && peek() !== "\n") adv();
      continue;
    }
    const tl = line, tc = col;
    const push = (type, value, extra = {}) => tokens.push({ type, value, line: tl, col: tc, ...extra });

    // texto com três aspas ("""...""" e $"""...""")
    if (src.startsWith('"""', i) || (c === "$" && /^\$+"""/.test(src.slice(i, i + 8)))) {
      if (c === "$" && peek(1) === "$") throw new UnsupportedError(file, tl, tc, 'textos com $$ e três aspas');
      const interp = c === "$";
      if (interp) adv();
      const quotes = /^"+/.exec(src.slice(i))[0].length;
      adv(quotes);
      const { text, firstLine, indent } = readRaw(quotes, tl, tc);
      const end = { endLine: line, endCol: col };
      if (interp) push("interp", rawHoles(text, firstLine, indent), end);
      else push("string", text, end);
      continue;
    }
    // strings: "..."  @"..."  $"..."  $@"..."  @$"..."
    if (c === "\"" || ((c === "@" || c === "$") && (peek(1) === "\"" || ((peek(1) === "@" || peek(1) === "$") && peek(2) === "\"")))) {
      let verbatim = false, interp = false;
      while (peek() === "@" || peek() === "$") { if (peek() === "@") verbatim = true; else interp = true; adv(); }
      adv(); // abre aspas
      const parts = readString(verbatim, interp, tl, tc);
      const end = { endLine: line, endCol: col };
      if (interp) push("interp", parts, end);
      else push("string", parts.join(""), end);
      continue;
    }
    if (c === "'") {
      adv();
      let ch;
      if (peek() === "\\") { adv(); ch = readEscape(); } else if (peek() === "'" ) err("Literal de caractere vazio", "CS1011", tl, tc);
      else { ch = peek(); adv(); }
      if (peek() !== "'") err("Literal de caractere com mais de um caractere (use aspas duplas para textos)", "CS1012", tl, tc);
      adv();
      push("char", ch);
      continue;
    }
    if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(peek(1) || ""))) {
      let s = "";
      if (c === "0" && (peek(1) === "x" || peek(1) === "X")) {
        adv(2);
        while (/[0-9A-Fa-f_]/.test(peek() || "")) { s += peek(); adv(); }
        push("number", parseInt(s.replace(/_/g, ""), 16), { kind: "int" });
        continue;
      }
      while (/[0-9_]/.test(peek() || "")) { s += peek(); adv(); }
      let isReal = false;
      if (s === "0" && (peek() === "b" || peek() === "B") && /[01_]/.test(peek(1) || "")) {
        adv(); let bits = "";
        while (/[01_]/.test(peek() || "")) { bits += peek(); adv(); }
        const value = parseInt(bits.replace(/_/g, ""), 2);
        if (value > 2147483647) throw new UnsupportedError(file, tl, tc, "número binário grande");
        push("number", value, { kind: "int" });
        continue;
      }
      if (peek() === "." && /[0-9]/.test(peek(1) || "")) { isReal = true; s += "."; adv(); while (/[0-9_]/.test(peek() || "")) { s += peek(); adv(); } }
      if (peek() === "e" || peek() === "E") {
        isReal = true; s += "e"; adv();
        if (peek() === "+" || peek() === "-") { s += peek(); adv(); }
        while (/[0-9]/.test(peek() || "")) { s += peek(); adv(); }
      }
      let kind = isReal ? "double" : "int";
      const suf = (peek() || "").toLowerCase();
      if (suf === "f") { kind = "float"; adv(); }
      else if (suf === "d") { kind = "double"; adv(); }
      else if (suf === "m") { kind = "decimal"; adv(); }
      else if (suf === "l") { kind = "long"; adv(); if ((peek() || "").toLowerCase() === "u") { adv(); kind = "ulong"; } }
      else if (suf === "u") {
        adv();
        if ((peek() || "").toLowerCase() === "l") { adv(); kind = "ulong"; }
        else kind = Number(s.replace(/_/g, "")) > 4294967295 ? "ulong" : "uint";
      }
      const num = Number(s.replace(/_/g, ""));
      const uns = kind === "uint" || kind === "ulong"; // sufixo u/ul escrito pelo aluno
      if (kind === "int" && !Number.isFinite(num)) err("Número grande demais", "CS1021", tl, tc);
      // literal sem sufixo: o primeiro tipo onde cabe (int, uint, long, ulong)
      if (kind === "int" && num > 2147483647) {
        if (num <= 4294967295) kind = "uint";
        else if (num <= 9223372036854775807) kind = "long";
        else if (num <= 18446744073709551615) kind = "ulong";
        else err("O número é grande demais para caber em qualquer tipo inteiro", "CS1021", tl, tc);
      }
      push("number", num, { kind, raw: s, uns });
      continue;
    }
    if (c === "@" && isIdStart(peek(1) || "")) { adv(); }
    if (isIdStart(c) || (c === "@" && isIdStart(peek() || ""))) {
      let s = "";
      while (i < src.length && isId(peek())) { s += peek(); adv(); }
      // @class, @checked: com @ é sempre um nome, nunca palavra-chave
      if (c === "@") push("ident", s, { verbatim: true });
      else push(KEYWORDS.has(s) ? "keyword" : "ident", s);
      continue;
    }
    const p = PUNCT.find(op => src.startsWith(op, i));
    if (p) { adv(p.length); push("punct", p); continue; }
    err(`Caractere inesperado '${c}'`, "CS1056", tl, tc);
  }
  tokens.push({ type: "eof", value: "", line, col });
  return tokens;
}
