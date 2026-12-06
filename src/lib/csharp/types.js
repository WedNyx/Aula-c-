// Tipos estáticos usados pelo verificador: conversões implícitas/explícitas e promoção numérica,
// seguindo as regras do C#.
import { NUMERIC, INT_TYPES, VALUE_TYPES, typeName } from "./runtime.js";

export const BUILTIN_REF_TYPES = new Set(["string", "object", "StringBuilder", "Type", "Random", "Exception", "dynamic"]);
export const EXC_PARENT = {
  Exception: null,
  SystemException: "Exception",
  ApplicationException: "Exception",
  ArgumentException: "SystemException",
  ArgumentNullException: "ArgumentException",
  ArgumentOutOfRangeException: "ArgumentException",
  ArithmeticException: "SystemException",
  DivideByZeroException: "ArithmeticException",
  OverflowException: "ArithmeticException",
  FormatException: "SystemException",
  IndexOutOfRangeException: "SystemException",
  InvalidOperationException: "SystemException",
  InvalidCastException: "SystemException",
  ArrayTypeMismatchException: "SystemException",
  NullReferenceException: "SystemException",
  KeyNotFoundException: "SystemException",
  NotImplementedException: "SystemException",
  NotSupportedException: "SystemException",
  StackOverflowException: "SystemException",
  TypeInitializationException: "SystemException",
};
export const EXC_TYPES = new Set(Object.keys(EXC_PARENT));

export function excIsA(type, target, userClasses) {
  let t = type;
  const seen = new Set();
  while (t && !seen.has(t)) {
    if (t === target) return true;
    seen.add(t);
    const u = userClasses && userClasses.get(t);
    if (u) t = u.baseName || "Exception";
    else t = EXC_PARENT[t] === undefined ? "Exception" : EXC_PARENT[t];
  }
  return target === "Exception";
}

export const isNumeric = t => typeof t === "string" && NUMERIC.has(t) && t !== "char";
export const isNumLike = t => typeof t === "string" && NUMERIC.has(t);
export const isIntegral = t => typeof t === "string" && (INT_TYPES.has(t) || t === "char");
export const isDyn = t => t === "dynamic" || t === "object" || (t && t.typeParam);
export const isEnumT = t => !!(t && t.en);

export function isValueType(t) {
  if (typeof t === "string") return VALUE_TYPES.has(t) || t === "DateTime" || t === "TimeSpan" || t === "ConsoleKeyInfo";
  if (t && t.en) return true;
  if (t && t.cls && t.cls.kind === "struct") return true;
  if (t && t.tuple) return true;
  return false;
}

export function sameType(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a === "string" || typeof b === "string") return false;
  if (a.arr && b.arr) return a.dims === b.dims && sameType(a.arr, b.arr);
  if (a.gen && b.gen) return a.gen === b.gen && a.args.length === b.args.length && a.args.every((x, i) => sameType(x, b.args[i]));
  if (a.cls && b.cls) return a.cls === b.cls;
  if (a.en && b.en) return a.en === b.en;
  if (a.nullable && b.nullable) return sameType(a.nullable, b.nullable);
  // (int Id, string Nome) e (int, string) são o mesmo tipo: os nomes não contam
  if (a.tuple && b.tuple) return a.tuple.length === b.tuple.length && a.tuple.every((x, i) => sameType(x, b.tuple[i]));
  return false;
}

const WIDEN = {
  sbyte: ["short", "int", "long", "float", "double", "decimal"],
  byte: ["short", "ushort", "int", "uint", "long", "ulong", "float", "double", "decimal"],
  short: ["int", "long", "float", "double", "decimal"],
  ushort: ["int", "uint", "long", "ulong", "float", "double", "decimal"],
  int: ["long", "float", "double", "decimal"],
  uint: ["long", "ulong", "float", "double", "decimal"],
  long: ["float", "double", "decimal"],
  ulong: ["float", "double", "decimal"],
  char: ["ushort", "int", "uint", "long", "ulong", "float", "double", "decimal"],
  float: ["double"],
};

const RANGE = { sbyte: [-128, 127], byte: [0, 255], short: [-32768, 32767], ushort: [0, 65535], uint: [0, 4294967295], ulong: [0, Infinity], int: [-2147483648, 2147483647], long: [-Infinity, Infinity] };

const ENUMERABLE_GENS = new Set(["IEnumerable", "ICollection", "IList", "IReadOnlyList", "IReadOnlyCollection", "IOrderedEnumerable"]);

const isRefType = t => !isValueType(t) && t !== "void";

// conversão implícita de "from" para "to"? (constVal: valor da constante inteira, se houver)
export function canImplicit(from, to, constVal) {
  if (!from || !to) return true;
  if (sameType(from, to)) return true;
  if (isDyn(to) || isDyn(from)) return true;
  if (to === "void" || from === "void") return false;
  if (from === "null") return !isValueType(to) || !!to.nullable;
  if (to.nullable) return canImplicit(from, to.nullable, constVal) || (from.nullable && canImplicit(from.nullable, to.nullable));
  if (from.nullable) return false;
  if (from.tuple || to.tuple) return !!(from.tuple && to.tuple && from.tuple.length === to.tuple.length && from.tuple.every((x, i) => canImplicit(x, to.tuple[i])));
  if (typeof from === "string" && typeof to === "string") {
    if ((WIDEN[from] || []).includes(to)) return true;
    // constante inteira cabe num tipo menor: byte b = 10;
    if (from === "int" && typeof constVal === "number" && RANGE[to] && constVal >= RANGE[to][0] && constVal <= RANGE[to][1]) return true;
    if (EXC_TYPES.has(from) && EXC_TYPES.has(to)) return excIsA(from, to);
    if (NUMERIC.has(from) || NUMERIC.has(to) || from === "bool" || to === "bool" || from === "string" || to === "string") return false;
    return from === to;
  }
  if (to.en || from.en) return to.en && from === "int" && constVal === 0;
  if (from.cls && to.cls) {
    for (let c = from.cls; c; c = c.base) if (c === to.cls) return true;
    return to.cls.kind === "interface" && implementsIface(from.cls, to.cls.name);
  }
  if (from.cls && typeof to === "string" && EXC_TYPES.has(to)) return excIsA(from.cls.name, to, null) || clsDerivesFrom(from.cls, to);
  if (from.cls && to.iface) return implementsIface(from.cls, to.iface);
  if (to.gen && ENUMERABLE_GENS.has(to.gen)) {
    if (from === "string") return true;
    return !!(from.arr || from.gen);
  }
  if (from.arr && to.arr) return from.dims === to.dims && (sameType(from.arr, to.arr) || (isRefType(from.arr) && canImplicit(from.arr, to.arr)));
  if (from.fn || to.fn) return true;
  if (from.gen && to.gen) return from.gen === to.gen && from.args.length === to.args.length && from.args.every((a, i) => sameType(a, to.args[i]) || isDyn(a) || isDyn(to.args[i]));
  if (typeof from === "string" && (NUMERIC.has(from) || from === "bool" || from === "string")) return false;
  if (typeof to === "string" && (NUMERIC.has(to) || to === "bool" || to === "string")) return false;
  return true;
}

function clsDerivesFrom(cls, name) {
  for (let c = cls; c; c = c.base) if (c.baseName === name) return true;
  return false;
}

function implementsIface(cls, name) {
  for (let c = cls; c; c = c.base) if ((c.ifaceNames || []).includes(name)) return true;
  return false;
}

// existe conversão explícita (cast)?
export function canExplicit(from, to) {
  if (canImplicit(from, to)) return true;
  {
    // (double, double)? -> (int, int), ((int, int)?)(1.9, 2.9): tira o ? dos dois lados antes de comparar os elementos
    const F = from && from.nullable ? from.nullable : from, T = to && to.nullable ? to.nullable : to;
    if (F && T && (F.tuple || T.tuple)) return !!(F.tuple && T.tuple && F.tuple.length === T.tuple.length && F.tuple.every((x, i) => canExplicit(x, T.tuple[i])));
  }
  if (isNumLike(from) && isNumLike(to)) return true;
  if ((from && from.en && isNumLike(to)) || (to && to.en && isNumLike(from))) return true;
  if (from && from.en && to && to.en) return true;
  if (to && to.nullable) return canExplicit(from, to.nullable);
  if (from && from.nullable) return canExplicit(from.nullable, to);
  if (from && from.cls && to && to.cls) return canImplicit(to, from) || to.cls.kind === "interface" || from.cls.kind === "interface";
  if (isDyn(from)) return true;
  if (from === "string" || to === "string" || from === "bool" || to === "bool") return false;
  return !isNumLike(from) && !isNumLike(to);
}

// tipo do resultado de uma operação aritmética entre a e b
export function promote(a, b) {
  if (!isNumLike(a) || !isNumLike(b)) return null;
  const order = ["decimal", "double", "float", "ulong", "long", "uint"];
  for (const t of order) {
    if (a === t || b === t) {
      if (t === "uint" && (["int", "short", "sbyte"].includes(a) || ["int", "short", "sbyte"].includes(b))) return "long";
      if (t === "ulong" && (["int", "short", "sbyte", "long"].includes(a) || ["int", "short", "sbyte", "long"].includes(b))) return null;
      if (t === "decimal" && (["double", "float"].includes(a) || ["double", "float"].includes(b))) return null;
      return t;
    }
  }
  return "int";
}

export function unaryPromote(a) {
  if (!isNumLike(a)) return null;
  if (["char", "byte", "sbyte", "short", "ushort"].includes(a)) return "int";
  return a;
}

export function elemTypeOf(t) {
  if (!t) return "dynamic";
  if (t === "string") return "char";
  if (t.arr) return t.dims > 1 ? t.arr : t.arr;
  if (t.gen) {
    if (t.gen === "Dictionary" || t.gen === "SortedDictionary" || t.gen === "SortedList") return { gen: "KeyValuePair", args: t.args };
    return t.args[0] || "dynamic";
  }
  return "dynamic";
}

export function isEnumerable(t) {
  if (!t) return false;
  if (isDyn(t) || t === "string") return true;
  if (t.arr) return true;
  if (t.gen) return t.gen !== "KeyValuePair" && t.gen !== "Nullable" && !t.fn;
  return false;
}

export const tn = t => typeName(t);
