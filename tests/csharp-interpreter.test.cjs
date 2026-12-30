// Interpretador de C# do navegador (src/lib/csharp): saídas iguais às do .NET, erros de compilação
// no formato do dotnet build (em português), exceções, entrada interativa e proteções.
const assert = require('node:assert/strict')

async function main() {
  const { runCSharp, compileCSharp } = await import('../src/lib/csharp/index.js')

  async function run(code, inputs = [], opts = {}) {
    let out = ''
    const q = [...inputs]
    const r = await runCSharp([{ name: 'Program.cs', code }], {
      write: t => { out += t },
      clear: () => { out += '[CLEAR]' },
      readLine: async () => { const v = q.shift(); return v === undefined ? null : v },
      readKey: async () => 'k',
      sleep: async () => {},
      ...opts,
    })
    return { out, r }
  }
  let count = 0
  async function expectOut(name, code, expected, inputs) {
    const { out, r } = await run(code, inputs)
    assert.equal(r.status, 'ok', `${name}: status ${r.status} ${JSON.stringify(r.error || r.exception || '')}`)
    assert.equal(out, expected, `${name}: saída diferente`)
    count++
  }
  async function expectCompileError(name, code, codeId, msgPart) {
    const { r } = await run(code)
    assert.equal(r.status, 'compile-error', `${name}: esperava erro de compilação, veio ${r.status} ${JSON.stringify(r.exception || '')}`)
    assert.equal(r.error.code, codeId, `${name}: código ${r.error.code} (${r.error.text})`)
    if (msgPart) assert.ok(r.error.text.includes(msgPart), `${name}: mensagem "${r.error.text}" não contém "${msgPart}"`)
    count++
    return r.error
  }
  async function expectException(name, code, type, inputs) {
    const { out, r } = await run(code, inputs)
    assert.equal(r.status, 'exception', `${name}: esperava exceção, veio ${r.status}`)
    assert.equal(r.exception.type, type, `${name}: tipo ${r.exception.type}`)
    count++
    return { out, r }
  }

  // ---------------------------------------------------------------- saída e números
  await expectOut('olá mundo', 'Console.WriteLine("Olá, mundo!");', 'Olá, mundo!\n')
  await expectOut('Main clássico', `using System;
namespace Aula { class Program { static void Main(string[] args) { Console.Write("a"); Console.Write(1); Console.WriteLine(); } } }`, 'a1\n')
  await expectOut('divisão inteira e double', `int a = 7, b = 2;
Console.WriteLine(a / b); Console.WriteLine(a % b); Console.WriteLine((double)a / b);
double c = 7; Console.WriteLine(c / 2); Console.WriteLine(7 / 2.0); Console.WriteLine(-7 / 2 + " " + -7 % 2);`, '3\n1\n3,5\n3,5\n3,5\n-3 -1\n')
  await expectOut('formatação de double como o .NET', `Console.WriteLine(0.1 + 0.2);
Console.WriteLine(10.0 / 3); Console.WriteLine(5.0); Console.WriteLine(1e20); Console.WriteLine(0.00001);
Console.WriteLine(1.0 / 0); Console.WriteLine(1/3f); Console.WriteLine(long.MaxValue);`,
  '0,30000000000000004\n3,3333333333333335\n5\n1E+20\n1E-05\n∞\n0,33333334\n9223372036854775807\n')
  await expectOut('estouro de int dá a volta', 'Console.WriteLine(int.MaxValue + 1); byte b = 255; b++; Console.WriteLine(b);', '-2147483648\n0\n')
  await expectOut('char é número em contas', `Console.WriteLine('a' + 1); Console.WriteLine((char)('a' + 1));
for (char c = 'a'; c <= 'e'; c++) Console.Write(c);
Console.WriteLine();`, '98\nb\nabcde\n')
  await expectOut('formatos', `Console.WriteLine($"{3.14159:F2} {1234567.891:N2} {0.256:P1} {42:D5} {255:X}");
Console.WriteLine(3.0.ToString("0.00") + " " + 1234567.ToString("#,##0") + " " + 0.5.ToString("0%"));
Console.WriteLine($"[{"ab",5}] [{"ab",-5}] [{3.5,8:F2}]");
Console.WriteLine(string.Format("{0} + {1} = {2:F1}", 1, 2, 3.0));`,
  '3,14 1.234.567,89 25,6% 00042 FF\n3,00 1.234.567 50%\n[   ab] [ab   ] [    3,50]\n1 + 2 = 3,0\n')
  await expectOut('Math.Round é bancário', 'Console.WriteLine(Math.Round(2.5) + " " + Math.Round(3.5) + " " + Math.Round(1.25, 1) + " " + Math.Round(2.5, MidpointRounding.AwayFromZero));', '2 4 1,2 3\n')
  await expectOut('Math', 'Console.WriteLine(Math.Pow(2, 10) + " " + Math.Sqrt(2) + " " + Math.Max(3, 7.5) + " " + Math.Abs(-3) + " " + Math.Floor(-2.5));', '1024 1,4142135623730951 7,5 3 -3\n')
  await expectOut('Convert', 'Console.WriteLine(Convert.ToInt32(2.5) + " " + Convert.ToInt32(3.5) + " " + Convert.ToInt32("42") + " " + (int)2.9 + " " + Convert.ToDouble("3,25"));', '2 4 42 2 3,25\n')
  await expectOut('bool imprime True/False', 'Console.WriteLine(true); Console.WriteLine(3 > 5);', 'True\nFalse\n')

  // ---------------------------------------------------------------- entrada interativa
  await expectOut('ReadLine + Parse', `Console.Write("Nome: ");
string nome = Console.ReadLine();
Console.Write("Idade: ");
int idade = int.Parse(Console.ReadLine());
Console.WriteLine($"Olá {nome}, você tem {idade} anos.");
if (idade >= 18) Console.WriteLine("Maior"); else Console.WriteLine("Menor");`, 'Nome: Idade: Olá Ana, você tem 17 anos.\nMenor\n', ['Ana', '17'])
  await expectOut('validação com TryParse em do/while', `int n;
do { Console.Write("?"); } while (!int.TryParse(Console.ReadLine(), out n) || n < 1 || n > 10);
Console.WriteLine(n);`, '???6\n', ['abc', '11', '6'])
  await expectOut('ler até "fim"', `string linha;
while ((linha = Console.ReadLine()) != "fim") Console.WriteLine("eco: " + linha);`, 'eco: a\neco: b\n', ['a', 'b', 'fim'])
  await expectOut('vetor lido do teclado', `int n = int.Parse(Console.ReadLine());
int[] v = new int[n];
for (int i = 0; i < n; i++) v[i] = Convert.ToInt32(Console.ReadLine());
Console.WriteLine($"Maior: {v.Max()}, Menor: {v.Min()}, Soma: {v.Sum()}");`, 'Maior: 10, Menor: -2, Soma: 12\n', ['3', '4', '-2', '10'])

  // ---------------------------------------------------------------- controle de fluxo
  await expectOut('switch com texto, while/break/continue', `string cmd = "sair";
switch (cmd) { case "entrar": Console.WriteLine("E"); break; case "sair": Console.WriteLine("S"); break; default: break; }
int i = 0;
while (true) { i++; if (i == 2) continue; if (i > 4) break; Console.Write(i); }
Console.WriteLine();
int x = 6;
string faixa = x switch { < 5 => "baixo", >= 5 and < 8 => "médio", _ => "alto" };
Console.WriteLine(faixa);
Console.WriteLine(x > 5 ? "grande" : "pequeno");`, 'S\n134\nmédio\ngrande\n')

  // ---------------------------------------------------------------- textos
  await expectOut('métodos de string', `string s = "  Programação em C#  ";
Console.WriteLine(s.Trim().ToUpper()); Console.WriteLine(s.Length); Console.WriteLine(s.Contains("C#"));
Console.WriteLine(s.Trim().Substring(0, 11)); Console.WriteLine(s.Replace("C#", "CSharp").Trim());
Console.WriteLine("a,b,,c".Split(',').Length); Console.WriteLine("abc".IndexOf('c'));
Console.WriteLine("x".PadLeft(5, '*')); Console.WriteLine(new string('-', 3));
Console.WriteLine(new string("banana".Reverse().ToArray()));`, 'PROGRAMAÇÃO EM C#\n21\nTrue\nProgramação\nProgramação em CSharp\n4\n2\n****x\n---\nananab\n')
  await expectOut('StringBuilder', `var sb = new System.Text.StringBuilder();
for (int i = 0; i < 3; i++) sb.Append(i).Append('-');
sb.AppendLine("fim");
Console.Write(sb.ToString());`, '0-1-2-fim\n')

  // ---------------------------------------------------------------- coleções e LINQ
  await expectOut('List, Dictionary, HashSet, Stack, Queue', `var nomes = new List<string> { "Bia", "Ana", "Caio" };
nomes.Add("Davi"); nomes.Sort();
Console.WriteLine(string.Join(" | ", nomes) + " " + nomes.Count);
var notas = new Dictionary<string, double>();
notas["Ana"] = 9.5; notas.Add("Bia", 7);
foreach (var kv in notas) Console.WriteLine($"{kv.Key}: {kv.Value}");
Console.WriteLine(notas.ContainsKey("Caio"));
if (notas.TryGetValue("Bia", out double nb)) Console.WriteLine(nb);
var hs = new HashSet<int> { 1, 2, 2, 3 }; Console.WriteLine(hs.Count);
var pilha = new Stack<string>(); pilha.Push("a"); pilha.Push("b"); Console.WriteLine(pilha.Pop() + pilha.Peek());
var fila = new Queue<int>(); fila.Enqueue(1); fila.Enqueue(2); Console.WriteLine(fila.Dequeue());`,
  'Ana | Bia | Caio | Davi 4\nAna: 9,5\nBia: 7\nFalse\n7\n3\nba\n1\n')
  await expectOut('LINQ', `var nums = new[] { 5, 2, 8, 1, 9 };
Console.WriteLine(string.Join(" ", nums.OrderBy(n => n)));
Console.WriteLine(nums.Where(n => n % 2 == 1).Sum() + " " + nums.Max() + " " + nums.Average());
Console.WriteLine(nums.First(n => n > 5) + " " + nums.Any(n => n > 8) + " " + nums.All(n => n > 0) + " " + nums.Count(n => n > 2));
Console.WriteLine(string.Join(",", nums.Select(n => n * 10).Take(2)));
var lista = nums.ToList(); lista.RemoveAll(n => n < 3); Console.WriteLine(string.Join(",", lista));`,
  '1 2 5 8 9\n15 9 5\n8 True True 3\n50,20\n5,8,9\n')
  await expectOut('matriz e vetor de vetores', `int[,] m = new int[3, 3];
for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) m[i, j] = i * 3 + j;
Console.WriteLine(m[2, 1] + " " + m.GetLength(0) + " " + m.Length);
int[][] jag = new int[2][]; jag[0] = new int[] { 1, 2 }; jag[1] = new int[3];
Console.WriteLine(jag[0][1] + jag[1].Length);
int[] v = { 5, 3, 9, 1 }; Array.Sort(v); Console.WriteLine(string.Join(", ", v));`, '7 3 9\n5\n1, 3, 5, 9\n')

  // ---------------------------------------------------------------- orientação a objetos
  await expectOut('classes, herança, virtual/override, ToString', `class Pessoa {
  public string Nome { get; set; }
  public int Idade { get; set; }
  public Pessoa(string nome, int idade) { Nome = nome; Idade = idade; }
  public virtual string Apresentar() => $"Sou {Nome} e tenho {Idade} anos";
  public override string ToString() => Nome;
}
class Aluno : Pessoa {
  public double Nota { get; set; }
  public Aluno(string n, int i, double nota) : base(n, i) { Nota = nota; }
  public override string Apresentar() => base.Apresentar() + $" e tirei {Nota}";
}
class Program {
  static void Main() {
    Pessoa p = new Aluno("Rafa", 15, 8.5);
    Console.WriteLine(p.Apresentar());
    var lista = new List<Pessoa> { p, new Pessoa("Lia", 30) };
    Console.WriteLine(string.Join(", ", lista));
  }
}`, 'Sou Rafa e tenho 15 anos e tirei 8,5\nRafa, Lia\n')
  await expectOut('interface, abstrata, enum, static, const', `enum Cor { Vermelho, Verde = 5, Azul }
interface IForma { double Area(); string Nome { get; } }
abstract class Forma : IForma {
  public abstract double Area();
  public virtual string Nome => "forma";
  public override string ToString() => $"{Nome} com área {Area():F2}";
}
class Circulo : Forma { double r; public Circulo(double r) { this.r = r; } public override double Area() => Math.PI * r * r; public override string Nome => "círculo"; }
class Ret : Forma { public double L { get; init; } public double A { get; init; } public override double Area() => L * A; }
class Program {
  const string NOME = "Jogo";
  static int pontos = 0;
  static void Main() {
    List<IForma> formas = new() { new Circulo(1), new Ret { L = 2, A = 3 } };
    foreach (var f in formas) Console.WriteLine(f);
    Console.WriteLine(string.Join(">", formas.OrderByDescending(f => f.Area()).Select(f => f.Nome)));
    Cor c = Cor.Azul;
    Console.WriteLine(c + " " + (int)c + " " + (Cor)5);
    pontos += 2; pontos++;
    Console.WriteLine(NOME + pontos);
  }
}`, 'círculo com área 3,14\nforma com área 6,00\nforma>círculo\nAzul 6 Verde\nJogo3\n')
  await expectOut('struct copia, record compara por valor, propriedade com validação', `struct Ponto { public int X; public Ponto(int x) { X = x; } }
record Pessoa(string Nome, int Idade);
class Produto { private double preco; public double Preco { get { return preco; } set { preco = value < 0 ? 0 : value; } } }
class Program { static void Main() {
  Ponto a = new Ponto(1); Ponto b = a; b.X = 10; Console.WriteLine(a.X + " " + b.X);
  Console.WriteLine(new Pessoa("Ana", 20) == new Pessoa("Ana", 20));
  Console.WriteLine(new Pessoa("Ana", 20));
  var p = new Produto { Preco = -3 }; Console.WriteLine(p.Preco);
} }`, '1 10\nTrue\nPessoa { Nome = Ana, Idade = 20 }\n0\n')
  await expectOut('funções locais, ref/out/params, lambdas, recursão', `int Fat(int n) => n <= 1 ? 1 : n * Fat(n - 1);
int Soma(params int[] valores) { int s = 0; foreach (var v in valores) s += v; return s; }
void Troca(ref int a, ref int b) { int t = a; a = b; b = t; }
bool Divide(int a, int b, out int r) { if (b == 0) { r = 0; return false; } r = a / b; return true; }
Func<int, int> quadrado = x => x * x;
int contador = 0; Action inc = () => contador++; inc(); inc();
int p = 1, q = 2; Troca(ref p, ref q);
Console.WriteLine($"{Fat(10)} {Soma(1, 2, 3)} {p}{q} {quadrado(7)} {contador}");
if (Divide(10, 3, out var res)) Console.WriteLine(res);
string? talvez = null; int? ni = null;
Console.WriteLine((talvez ?? "vazio") + " " + ni.HasValue + " " + (ni ?? 4));`, '3628800 6 21 49 2\n3\nvazio False 4\n')
  await expectOut('exceção própria e try/catch/finally/when', `class SaldoException : Exception { public SaldoException(string m) : base(m) { } }
class Program { static void Main() {
  try { throw new SaldoException("sem saldo"); } catch (SaldoException e) { Console.WriteLine("Erro: " + e.Message); }
  try { int.Parse("abc"); } catch (FormatException) { Console.WriteLine("formato"); } finally { Console.WriteLine("fim"); }
  try { throw new ArgumentException("x"); } catch (Exception e) when (e is ArgumentException) { Console.WriteLine("arg"); }
} }`, 'Erro: sem saldo\nformato\nfim\narg\n')
  await expectOut('métodos genéricos e Enumerable.Range', `static T Maior<T>(T a, T b) where T : IComparable<T> => a.CompareTo(b) >= 0 ? a : b;
Console.WriteLine(Maior(3, 9) + " " + Maior("abc", "abd"));
Console.WriteLine(string.Join(",", Enumerable.Range(1, 5).Where(n => n % 2 == 1)));
class Caixa<T> { public T Valor { get; set; } public Caixa(T v) { Valor = v; } }`, '9 abd\n1,3,5\n')
  // achados da revisão do Codex no PR #81
  await expectOut('função local enxerga variável do mesmo bloco', 'int x = 3; int F() => x; Console.WriteLine(F());', '3\n')
  await expectOut('construtor estático', 'class A { public static int N; static A() { N = 5; } } class Program { static void Main() { Console.WriteLine(A.N); } }', '5\n')
  await expectOut('ThenBy desempata sem desfazer o OrderBy', `var v = new[] {3, 2, 1, 4};
Console.WriteLine(string.Join(",", v.OrderBy(x => x % 2).ThenBy(x => x)));
Console.WriteLine(string.Join(",", v.OrderBy(x => x % 2).ThenByDescending(x => x)));`, '2,4,1,3\n4,2,3,1\n')
  await expectOut('LINQ adiado: roda só quando percorre', `var xs = new List<int> {1, 2}; var q = xs.Where(x => x > 1); xs.Add(3); Console.WriteLine(string.Join(",", q));
int n = 0; var s = new[] {1,2,3}.Select(x => { n++; return x; }); Console.WriteLine(n); Console.WriteLine(s.Count() + " " + n);`, '2,3\n0\n3 3\n')
  await expectOut('struct com valor padrão', 'struct P { public int X; } class Program { static void Main() { P p = default(P); Console.WriteLine(p.X); var arr = new P[2]; arr[0].X = 5; Console.WriteLine(arr[1].X + arr[0].X); } }', '0\n5\n')
  await expectOut('?. protege a cadeia inteira', 'string s = null; Console.WriteLine(s?.Trim().ToUpper() ?? "none"); Console.WriteLine(s?.Trim().Length ?? -1); string t = " a "; Console.WriteLine(t?.Trim().ToUpper());', 'none\n-1\nA\n')
  await expectOut('argumentos nomeados', 'static int Sub(int a, int b) => a - b; static int F(int a = 1, int b = 2) => a * 10 + b; Console.WriteLine(Sub(b: 2, a: 5)); Console.WriteLine(F(b: 5)); Console.WriteLine(F(3, b: 4));', '3\n15\n34\n')
  await expectOut('delegate de método ligado ao objeto certo', `class A { int X; public A(int x) { X = x; } public int Get() => X; public Func<int> Bind(A other) => other.Get; }
class Program { static void Main() { Console.WriteLine(new A(1).Bind(new A(2))()); var a = new A(7); Func<int> f = a.Get; Console.WriteLine(f()); } }`, '2\n7\n')
  // segunda rodada da revisão do Codex
  await expectOut('struct dentro de struct é copiada', 'struct Inner { public int X; } struct Outer { public Inner I; } class Program { static void Main() { Outer a = default(Outer); Outer b = a; b.I.X = 5; Console.WriteLine(a.I.X); } }', '0\n')
  await expectOut('lambda no foreach lembra a volta dela', 'var fs = new List<Func<int>>(); foreach (int i in new int[]{0,1,2}) fs.Add(() => i); Console.WriteLine(string.Join(",", fs.Select(f => f())));', '0,1,2\n')
  await expectOut('LINQ para no First/Any/Take', 'Console.WriteLine(new int[]{1,0}.Select(x => 10/x).First()); Console.WriteLine(new int[]{1,0}.Select(x => 10/x).Any()); Console.WriteLine(string.Join(",", new int[]{2,1,0}.Select(x => 10/x).Take(2)));', '10\nTrue\n5,10\n')
  await expectOut('static inicializado no primeiro uso', 'class A { public static int X = B.Y; } class B { public static int Y = 3; } class Program { static void Main() { Console.WriteLine(A.X); } }', '3\n')
  await expectOut('deslocamento de long', 'long n = 1; Console.WriteLine(n << 40); long m = -1099511627776; Console.WriteLine(m >> 38);', '1099511627776\n-4\n')
  await expectOut('int? continua null no ++', 'int? n = null; n++; Console.WriteLine(n.HasValue); ++n; Console.WriteLine(n.HasValue);', 'False\nFalse\n')
  await expectOut('catch com when não cobre os seguintes', 'try { throw new Exception(); } catch (Exception) when (false) { } catch (Exception) { Console.WriteLine("handled"); }', 'handled\n')
  await expectOut('using chama Dispose', 'class R : IDisposable { public void Dispose() { Console.WriteLine("disposed"); } } class Program { static void Main() { using (var r = new R()) { Console.WriteLine("body"); } } }', 'body\ndisposed\n')
  await expectException('CopyTo para vetor pequeno', 'int[] dst = new int[1]; new List<int>{1,2}.CopyTo(dst);', 'ArgumentException')
  // terceira rodada da revisão do Codex
  await expectOut('>> de uint é sem sinal', 'uint n = uint.MaxValue; Console.WriteLine(n >> 1);', '2147483647\n')
  await expectOut('operador unário em int?/bool? null', 'int? n = null; Console.WriteLine(-n); bool? b = null; Console.WriteLine(!b); int? m = 3; Console.WriteLine(-m);', '\n\n-3\n')
  await expectOut('exceção dentro do when conta como falso', 'static bool F() => throw new Exception("filter"); try { throw new Exception("original"); } catch (Exception) when (F()) { } catch (Exception e) { Console.WriteLine(e.Message); }', 'original\n')
  await expectOut('record e struct como chave de Dictionary/HashSet', `record P(int X);
struct S { public int A; public S(int a) { A = a; } }
class Program { static void Main() {
  var d = new Dictionary<P, string>(); d.Add(new P(1), "found"); Console.WriteLine(d.ContainsKey(new P(1)));
  var hs = new HashSet<P> { new P(2), new P(2), new P(3) }; foreach (var p in hs) Console.Write(p.X); Console.WriteLine();
  var ds = new Dictionary<S, int>(); ds[new S(1)] = 5; Console.WriteLine(ds.ContainsKey(new S(1)));
} }`, 'True\n23\nTrue\n')
  await expectOut('sobrecarga mais específica vence', 'class Program { static string F(double x) => "double"; static string F(long x) => "long"; static void Main() { Console.WriteLine(F(1)); } }', 'long\n')
  await expectOut('foreach em vetor vê mudanças nos elementos', 'int[] a = {1,2,3}; foreach (int x in a) { Console.Write(x); a[1] = 9; } Console.WriteLine();', '193\n')
  await expectOut('DateTime.Ticks desde o ano 1', 'Console.WriteLine(new DateTime(1970, 1, 1).Ticks); Console.WriteLine(new DateTime(2024, 2, 29, 10, 30, 0).Ticks);', '621355968000000000\n638447994000000000\n')
  await expectException('Chunk(0)', 'Console.WriteLine(new int[]{1}.Chunk(0).First().Length);', 'ArgumentOutOfRangeException')
  // quarta rodada da revisão do Codex
  await expectOut('bool? com & e | (três valores)', 'bool? n = null; Console.WriteLine((false & n).HasValue); Console.WriteLine((true | n).HasValue); Console.WriteLine((true & n).HasValue);', 'True\nTrue\nFalse\n')
  await expectOut('Array.Sort com início e tamanho', 'int[] a = {9,3,2,8}; Array.Sort(a, 1, 2); Console.WriteLine(string.Join(",", a));', '9,2,3,8\n')
  await expectOut('Sum/Average/Max com int?', 'int?[] a = {1, null, 3}; Console.WriteLine(a.Average()); Console.WriteLine(a.Sum()); Console.WriteLine(a.Max()); int?[] z = {null}; Console.WriteLine(z.Average() == null);', '2\n4\n3\nTrue\n')
  await expectOut('sufixos u e UL', 'uint n = 1u; ulong m = 1UL; Console.WriteLine(n + m);', '2\n')
  await expectOut('break logo depois de mudar a lista', 'var xs = new List<int>{1,2,3}; foreach (int x in xs) { xs.Remove(x); break; } Console.WriteLine(xs.Count);', '2\n')
  await expectOut('Array.Copy no mesmo vetor', 'int[] a = {1,2,3,4}; Array.Copy(a, 0, a, 1, 3); Console.WriteLine(string.Join(",", a));', '1,1,2,3\n')
  // quinta rodada da revisão do Codex
  await expectOut('struct igual por valor em listas', 'struct S { public int X; } class Program { static void Main() { var a = new S(); var xs = new List<S>{a}; Console.WriteLine(xs.Contains(a)); Console.WriteLine(xs.IndexOf(a)); } }', 'True\n0\n')
  await expectOut('object[] como lista de argumentos do formato', 'object[] values = {1, 2}; Console.WriteLine("{0} {1}", values); Console.WriteLine(string.Format("{0}-{1}", values));', '1 2\n1-2\n')
  await expectOut('& | ^ em long com 64 bits', 'long n = 4294967296; Console.WriteLine(n | 1); Console.WriteLine(n & (n + 5)); Console.WriteLine(n ^ 3);', '4294967297\n4294967296\n4294967299\n')
  await expectOut('emoji conta como 2 char (UTF-16)', 'int count = 0; foreach (char c in "😀") count++; Console.WriteLine(count); Console.WriteLine("😀".Count()); Console.WriteLine("😀".ToCharArray().Length);', '2\n2\n2\n')
  await expectOut('DefaultIfEmpty com valor', 'Console.WriteLine(new int[]{}.DefaultIfEmpty(42).First()); Console.WriteLine(new int[]{7}.DefaultIfEmpty(42).First());', '42\n7\n')
  await expectOut('int.MinValue / -1 dá OverflowException', 'int a = int.MinValue; int b = -1; try { Console.WriteLine(a / b); } catch (OverflowException) { Console.WriteLine("overflow"); }', 'overflow\n')
  await expectOut('DateTime.MinValue é o ano 1', 'Console.WriteLine(DateTime.MinValue.Year);', '1\n')
  await expectOut('(B)a de base para filha confere o objeto', 'class A {} class B : A {} class Program { static void Main() { A a = new A(); try { B b = (B)a; Console.WriteLine("cast succeeded"); } catch (InvalidCastException) { Console.WriteLine("invalid cast"); } A ok = new B(); B b2 = (B)ok; Console.WriteLine("ok"); } }', 'invalid cast\nok\n')
  await expectOut('int? para long? mantém null', 'int? a = null; long? b = a; Console.WriteLine(b.HasValue); int? c = 5; long? d = c; Console.WriteLine(d);', 'False\n5\n')
  // sexta rodada da revisão do Codex
  await expectOut('foreach numa consulta LINQ avança um item por vez', 'int[] xs = {1, 0}; foreach (var x in xs.Select(n => 10 / n)) { Console.WriteLine(x); break; }', '10\n')
  await expectOut('Array.Resize de struct cria valores separados', 'struct S { public int X; } class Program { static void Main() { S[] xs = {}; Array.Resize(ref xs, 2); xs[0].X = 7; Console.WriteLine(xs[1].X); } }', '0\n')
  await expectOut('argumentos nomeados calculados na ordem escrita', 'int i = 0; void F(int a, int b) { Console.WriteLine($"{a},{b}"); } F(b: i++, a: i++);', '1,0\n')
  await expectOut('AddYears em 29/02', 'Console.WriteLine(new DateTime(2024, 2, 29).AddYears(1).ToString("yyyy-MM-dd"));', '2025-02-28\n')
  await expectOut('SymmetricExceptWith com repetidos', 'var s = new HashSet<int>{1}; s.SymmetricExceptWith(new int[]{2,2}); Console.WriteLine(s.Contains(2));', 'True\n')
  await expectOut('Convert com base 16', 'Console.WriteLine(Convert.ToInt32("FFFFFFFF", 16)); Console.WriteLine(Convert.ToInt32("ff", 16)); try { Convert.ToByte("100", 16); } catch (OverflowException) { Console.WriteLine("overflow"); }', '-1\n255\noverflow\n')
  // sétima rodada da revisão do Codex
  await expectOut('Select/Where seguido de OrderBy/ThenBy', 'Console.WriteLine(string.Join(",", new int[]{2,1}.Select(x => x).OrderBy(x => x))); Console.WriteLine(string.Join(",", new int[]{3,1,2}.Where(x => x > 1).OrderByDescending(x => x).ThenBy(x => x)));', '1,2\n3,2\n')
  await expectOut('delegate de método sobrecarregado no objeto certo', 'class C { int X; public C(int x) { X = x; } public string F(string s) => s + "!"; public int F(int x) => X + x; } class Program { static void Main() { var b = new C(7); Func<int,int> f = b.F; Func<string,string> g = b.F; Console.WriteLine(f(2)); Console.WriteLine(g("oi")); } }', '9\noi!\n')
  await expectOut('ToArray/ToList copiam structs', 'struct S { public int X; } class Program { static void Main() { var xs = new List<S>{new S { X = 1 }}; var a = xs.ToArray(); a[0].X = 7; Console.WriteLine(xs[0].X); var b = xs.Select(s => s).ToList(); var c = b.ToArray(); c[0].X = 9; Console.WriteLine(b[0].X); } }', '1\n1\n')
  await expectOut('variável do foreach é cópia da struct', 'struct S { public int X; public void Inc() { X++; } } class Program { static void Main() { S[] a = { new S { X = 1 } }; foreach (var s in a) s.Inc(); Console.WriteLine(a[0].X); } }', '1\n')
  await expectOut('static C() roda no primeiro uso', 'class C { static C() { Console.WriteLine("static"); } public static void F() { Console.WriteLine("method"); } } class D { static D() { Console.WriteLine("nunca"); } } class Program { static void Main() { Console.WriteLine("before"); C.F(); C.F(); } }', 'before\nstatic\nmethod\nmethod\n')
  await expectOut('SelectMany com seletor de resultado', 'var a = new int[] {1,2}; var b = new int[] {3,4}; Console.WriteLine(string.Join(",", new int[][]{a,b}.SelectMany(x => x, (x,y) => y * 10)));', '10,20,30,40\n')
  // oitava rodada da revisão do Codex
  await expectOut('TimeSpan igual por duração em coleções', 'var s = new HashSet<TimeSpan>(); s.Add(TimeSpan.FromSeconds(1)); Console.WriteLine(s.Contains(TimeSpan.FromSeconds(1))); var l = new List<TimeSpan>{TimeSpan.FromMinutes(1)}; Console.WriteLine(l.Contains(TimeSpan.FromSeconds(60)));', 'True\nTrue\n')
  await expectOut('Where com índice', 'Console.WriteLine(string.Join(",", new int[]{10,20,30}.Where((x,i) => i % 2 == 0)));', '10,30\n')
  await expectOut('struct guardada em object é uma cópia', 'struct S { public int X; public void Inc() { X++; } } class Program { static void Main() { S a = new S { X = 1 }; object b = a; a.Inc(); S c = (S)b; Console.WriteLine(c.X); } }', '1\n')
  await expectOut('object[] apontando para string[] recusa número', 'object[] a = new string[1]; try { a[0] = 42; Console.WriteLine("stored"); } catch (Exception) { Console.WriteLine("rejected"); } a[0] = "ok"; Console.WriteLine(a[0]);', 'rejected\nok\n')
  await expectOut('argumentos calculados antes do erro de null', 'class C { public void F(int x) {} } class Program { static void Main() { C c = null; int n = 0; try { c.F(n++); } catch (NullReferenceException) {} Console.WriteLine(n); } }', '1\n')
  await expectOut('Aggregate com seletor final', 'int[] a = {1,2}; Console.WriteLine(a.Aggregate(0, (s,x) => s+x, s => s*10));', '30\n')
  // nona rodada da revisão do Codex
  await expectOut('using com dois recursos descarta o primeiro se o segundo falhar', 'class R : IDisposable { int id; public R(int i) { if (i == 2) throw new Exception("boom"); id = i; } public void Dispose() { Console.WriteLine("dispose " + id); } } class Program { static void Main() { try { using (R a = new R(1), b = new R(2)) {} } catch (Exception e) { Console.WriteLine(e.Message); } } }', 'dispose 1\nboom\n')
  await expectOut('IndexOf com início e quantidade', 'Console.WriteLine("abc".IndexOf("bc", 0, 2)); Console.WriteLine("abcbc".IndexOf("bc", 2, 3));', '-1\n3\n')
  await expectOut('variável do corpo do for/while capturada é nova a cada volta', 'var fs = new List<Func<int>>(); for (int i = 0; i < 3; i++) { int j = i; fs.Add(() => j); } int k = 0; while (k < 2) { int m = k * 10; fs.Add(() => m); k++; } var sh = new List<Func<int>>(); for (int i = 0; i < 2; i++) sh.Add(() => i); Console.WriteLine(string.Join(",", fs.Select(f => f())) + " " + string.Join(",", sh.Select(f => f())));', '0,1,2,0,10 2,2\n')
  await expectOut('Keys e Values acompanham o dicionário', 'var d = new Dictionary<string,int>{{"a",1}}; var keys = d.Keys; var vals = d.Values; d.Add("b",2); Console.WriteLine(keys.Count + " " + vals.Sum()); d.Remove("a"); Console.WriteLine(string.Join(",", keys));', '2 3\nb\n')
  await expectOut('Split com limite mantém o resto original', 'Console.WriteLine("a,b".Split(\',\', 0).Length); Console.WriteLine(string.Join("|", "a,b;c".Split(new char[]{\',\',\';\'}, 2))); Console.WriteLine(string.Join("|", "a,,b,c".Split(\',\', 3, StringSplitOptions.RemoveEmptyEntries)));', '0\na|b;c\na|b|c\n')
  // décima rodada da revisão do Codex
  await expectOut('Sum confere estouro a cada soma', 'int[] a = {2147483647, 1, -1}; try { Console.WriteLine(a.Sum()); } catch (OverflowException) { Console.WriteLine("ovf"); } int?[] b = {2147483647, 1}; try { Console.WriteLine(b.Sum()); } catch (OverflowException) { Console.WriteLine("ovf"); } Console.WriteLine(new int?[]{1,null,2}.Sum());', 'ovf\novf\n3\n')
  await expectOut('base.P chama a propriedade da classe base', 'class A { public virtual int P => 1; } class B : A { public override int P => base.P + 1; } class Program { static void Main() { Console.WriteLine(new B().P); } }', '2\n')
  await expectOut('DateTime? e TimeSpan? com null', 'DateTime? x = null; DateTime? y = null; Console.WriteLine(x == y); DateTime? z = new DateTime(2020,1,1); Console.WriteLine(x < z); TimeSpan? u = TimeSpan.FromHours(1); Console.WriteLine((z + u).Value.Hour); TimeSpan? t = null; Console.WriteLine((z + t) == null);', 'True\nFalse\n1\nTrue\n')
  await expectOut('uint: literal grande e multiplicação exata', 'uint x = uint.MaxValue; Console.WriteLine(x * x); uint y = 3000000000; Console.WriteLine(y * 3u); int m = -2147483648; Console.WriteLine(m);', '1\n410065408\n-2147483648\n')
  await expectOut('new List/Queue a partir de vetor copia os itens', 'int[] a = {1,2}; var xs = new List<int>(a); xs[0] = 9; xs.Add(3); var q = new Queue<int>(a); q.Dequeue(); var l2 = new List<int>(xs); l2.Add(4); Console.WriteLine(a[0] + " " + a.Length + " " + xs.Count);', '1 2 3\n')
  await expectOut('using descarta todos mesmo se um Dispose falhar', 'class R : IDisposable { int id; public R(int i) { id = i; } public void Dispose() { Console.WriteLine(id); if (id == 2) throw new Exception("d2"); } } class Program { static void Main() { try { using (R a = new R(1), b = new R(2)) {} } catch (Exception e) { Console.WriteLine(e.Message); } } }', '2\n1\nd2\n')
  await expectOut('??= com valor não altera a lista', 'var xs = new List<string>{"x"}; foreach (var x in xs) { xs[0] ??= "y"; Console.WriteLine(x); } var ys = new List<string>{null}; ys[0] ??= "z"; Console.WriteLine(ys[0]);', 'x\nz\n')
  await expectOut('Array.Fill com início e quantidade', 'int[] a = {1,2,3}; Array.Fill(a, 9, 1, 1); Console.WriteLine(string.Join(",", a));', '1,9,3\n')
  await expectOut('TimeSpan com milissegundos', 'Console.WriteLine(new TimeSpan(1,2,3,4,5).TotalMilliseconds);', '93784005\n')
  // 11ª rodada da revisão do Codex
  await expectOut('?? escolhe o tipo mais largo', 'int? x = null; double y = x ?? 1.5; Console.WriteLine(y); long? l = 5; int? i = null; Console.WriteLine(i ?? l); int? k = 3; int? n = null; Console.WriteLine(n ?? k);', '1,5\n5\n3\n')
  await expectOut('Distinct entrega um por vez', 'Console.WriteLine(new int[]{1,0}.Select(x => 10 / x).Distinct().First()); Console.WriteLine(string.Join(",", new[]{1,2,1,3}.Distinct()));', '10\n1,2,3\n')
  await expectOut('~ em long usa 64 bits', 'long x = 4294967296L; Console.WriteLine(~x);', '-4294967297\n')
  await expectOut('Queue/Stack/HashSet alterados no foreach dão erro', 'var q = new Queue<int>(); q.Enqueue(1); q.Enqueue(2); try { foreach (var v in q) { Console.WriteLine(v); if (v == 1) q.Enqueue(3); } } catch (InvalidOperationException) { Console.WriteLine("ioe"); } var s = new Stack<int>(); s.Push(1); try { foreach (var v in s) s.Pop(); } catch (InvalidOperationException) { Console.WriteLine("ioe2"); } var hs = new HashSet<int>{1,2}; try { foreach (var v in hs) hs.Add(9); } catch (InvalidOperationException) { Console.WriteLine("ioe3"); } foreach (var v in hs) hs.Contains(v); Console.WriteLine("ok");', '1\nioe\nioe2\nioe3\nok\n')
  await expectOut('StringBuilder.Append com trecho', 'var b = new System.Text.StringBuilder(); b.Append("abcdef", 1, 2); Console.WriteLine(b.ToString());', 'bc\n')
  // 12ª rodada da revisão do Codex
  await expectOut('is/as com coleções confere o tipo dos itens', 'object xs = new List<int>(); Console.WriteLine((xs as List<string>) == null); Console.WriteLine((xs as List<int>) != null); object a = new int[1]; Console.WriteLine((a as string[]) == null); Console.WriteLine(a is int[]); object s = new string[1]; Console.WriteLine(s is object[]);', 'True\nTrue\nTrue\nTrue\nTrue\n')
  await expectOut('float converte os dois lados antes da conta', 'float x = 16777216f; int y = 16777217; Console.WriteLine(-x + y); Console.WriteLine(x == y); Console.WriteLine(x < y);', '0\nTrue\nFalse\n')
  await expectOut('DateTime padrão é o ano 1', 'DateTime d = default; Console.WriteLine(d.Year); Console.WriteLine(d == DateTime.MinValue); var arr = new DateTime[1]; Console.WriteLine(arr[0].Year);', '1\nTrue\n1\n')
  await expectOut('Array.IndexOf/LastIndexOf com início e quantidade', 'int[] a = {1,2,1}; Console.WriteLine(Array.IndexOf(a,1,1)); Console.WriteLine(Array.IndexOf(a,1,1,1)); Console.WriteLine(Array.LastIndexOf(a,1,1)); Console.WriteLine(Array.LastIndexOf(a,2,2,1)); Console.WriteLine(Array.LastIndexOf(a,1));', '2\n-1\n0\n-1\n2\n')
  // 13ª rodada da revisão do Codex
  await expectOut('foreach sobre Where de lista alterada dá erro', 'var xs = new List<int>{1,2}; try { foreach (var x in xs.Where(x => true)) { Console.WriteLine(x); xs.Add(3); } } catch (InvalidOperationException) { Console.WriteLine("caught"); }', '1\ncaught\n')
  await expectOut('classe com static que falhou continua inutilizável', 'class C { public static int X = F(); static int F() { throw new Exception("x"); } } class Program { static void Main() { for (int i = 0; i < 2; i++) { try { Console.WriteLine(C.X); } catch (TypeInitializationException) { Console.WriteLine("tie"); } } } }', 'tie\ntie\n')
  await expectOut('Aggregate consome um elemento por vez', 'int n = 0; Console.WriteLine(new int[]{1,2}.Select(x => ++n).Aggregate(0, (a, x) => a + n)); Console.WriteLine(new[]{1,2,3}.Aggregate((a, b) => a * b));', '3\n6\n')
  await expectOut('new DateTime com milissegundos', 'var d = new DateTime(2024,1,2,3,4,5,678); Console.WriteLine(d.Millisecond + " " + d.Second); Console.WriteLine(new DateTime().Year);', '678 5\n1\n')
  await expectException('estouro de pilha em static continua fatal', 'class C { public static int X = F(1); static int F(int n) { return F(n + 1); } } class Program { static void Main() { try { Console.WriteLine(C.X); } catch (Exception) { Console.WriteLine("caught"); } } }', 'StackOverflowException')
  await expectOut('@checked e @class são nomes comuns', 'class Program { static int @checked(int x) { return x + 1; } static void Main() { Console.WriteLine(@checked(1)); int @class = 3; Console.WriteLine(@class); } }', '2\n3\n')
  await expectOut('TypeInitializationException guarda a causa', 'class C { public static int X = int.Parse("bad"); } class Program { static void Main() { try { Console.WriteLine(C.X); } catch (TypeInitializationException e) { Console.WriteLine(e.InnerException is FormatException); } } }', 'True\n')
  // cultura pt-BR: como um "dotnet run" num computador em português
  await expectOut('números no formato brasileiro', 'double a = 1.62; Console.WriteLine("Altura: " + a); Console.WriteLine($"{1234.5:N2} | {10.5:C} | {-3.25:C} | {0.1234:P1} | {2.5:0.00} | {1234567.891:#,##0.00}"); Console.WriteLine(12345.678.ToString("E2"));', 'Altura: 1,62\n1.234,50 | R$\u00A010,50 | -R$\u00A03,25 | 12,3% | 2,50 | 1.234.567,89\n1,23E+004\n')
  await expectOut('double.Parse com vírgula (ponto é milhar)', 'Console.WriteLine(double.Parse("3,5") + 1); Console.WriteLine(double.Parse("3.5")); Console.WriteLine(double.Parse("1.000,25")); int.TryParse("1.000", out int q); Console.WriteLine(q); double x = double.Parse(Console.ReadLine()); Console.WriteLine(x * 2);', '4,5\n35\n1000,25\n0\n5\n', ['2,5'])
  await expectOut('datas em português', 'var d = new DateTime(2026, 12, 5, 0, 32, 7); Console.WriteLine(d); Console.WriteLine(d.ToString("D")); Console.WriteLine(d.ToShortDateString()); Console.WriteLine(d.ToString("dddd, dd \'de\' MMMM")); Console.WriteLine(d.DayOfWeek);', '05/12/2026 00:32:07\nsábado, 5 de dezembro de 2026\n05/12/2026\nsábado, 05 de dezembro\nSaturday\n')
  // decimal guarda as casas, como no .NET: 10.50m aparece 10,50
  await expectOut('decimal mantém os zeros do literal', 'decimal p = 10.50m; Console.WriteLine(p); Console.WriteLine("Total: " + 5.00m); Console.WriteLine($"Preço: {19.90m}"); decimal x = -2.50m; Console.WriteLine(x); Console.WriteLine(-x); Console.WriteLine(0.00m);', '10,50\nTotal: 5,00\nPreço: 19,90\n-2,50\n2,50\n0,00\n')
  await expectOut('contas com decimal seguem a escala do .NET', 'Console.WriteLine(1.10m + 2.20m); Console.WriteLine(1.5m * 2m); Console.WriteLine(10m / 4m); Console.WriteLine(2.50m * 3); Console.WriteLine(5.00m - 1.5m); Console.WriteLine(7.50m % 2m); decimal d = 1.50m; d++; Console.WriteLine(d); d += 0.25m; Console.WriteLine(d);', '3,30\n3,0\n2,5\n7,50\n3,50\n1,50\n2,50\n2,75\n')
  await expectOut('decimal.Parse e Convert guardam as casas digitadas', 'Console.WriteLine(decimal.Parse("1,50")); Console.WriteLine(Convert.ToDecimal("3,000")); decimal.TryParse("7,20", out decimal r); Console.WriteLine(r); Console.WriteLine(decimal.Parse("1.234,5"));', '1,50\n3,000\n7,20\n1234,5\n')
  await expectOut('Math e LINQ com decimal', 'Console.WriteLine(Math.Round(2.567m, 2)); Console.WriteLine(Math.Round(1.5m, 3)); Console.WriteLine(Math.Abs(-3.10m)); Console.WriteLine(Math.Floor(2.50m)); Console.WriteLine(Math.Max(1.50m, 1.2m)); var l = new List<decimal>{1.10m, 2.25m}; Console.WriteLine(l.Sum()); Console.WriteLine(l.Max());', '2,57\n1,5\n3,10\n2\n1,50\n3,35\n2,25\n')
  await expectOut('decimal compara pelo valor, não pelas casas', 'Console.WriteLine(1.50m == 1.5m); Console.WriteLine(1.50m.Equals(1.5m)); Console.WriteLine(1.10m.CompareTo(1.1m)); Console.WriteLine(1.50m.GetHashCode() == 1.5m.GetHashCode()); var dic = new Dictionary<decimal, string>(); dic[1.50m] = "a"; Console.WriteLine(dic.ContainsKey(1.5m)); switch (1.50m) { case 1.5m: Console.WriteLine("igual"); break; }', 'True\nTrue\n0\nTrue\nTrue\nigual\n')
  await expectOut('formatos e conversões de decimal', 'decimal v = 1234.50m; Console.WriteLine($"{v:N2} {v:F1} {v:C}"); Console.WriteLine((int)2.75m); Console.WriteLine((double)2.50m); object o = 1.50m; Console.WriteLine(o); decimal? n = 2.50m; Console.WriteLine(n + 1.00m); dynamic y = 1.50m; Console.WriteLine(y * 2);', '1.234,50 1234,5 R$\u00A01.234,50\n2\n2,5\n1,50\n3,50\n3,00\n')
  // revisão do Codex no PR do decimal
  await expectOut('- -2.50m continua positivo', 'Console.WriteLine(- -2.50m); Console.WriteLine(- -2m); Console.WriteLine(-2.50m);', '2,50\n2\n-2,50\n')
  await expectCompileError('case 1.50m e case 1.5m são o mesmo rótulo', 'switch (1.5m) { case 1.50m: break; case 1.5m: break; }', 'CS0152')
  await expectOut('decimal com casas convertido para enum', 'enum E { A = 1 } class Program { static void Main() { E e = (E)1.00m; Console.WriteLine(e); Console.WriteLine(e == E.A); Console.WriteLine((int)e); } }', 'A\nTrue\n1\n')
  await expectOut('divisão não exata não perde precisão na conta seguinte', 'decimal d = 1m / 3m; Console.WriteLine(d + 0m == d); Console.WriteLine(d * 1m == d); Console.WriteLine(d - 0m == d); Console.WriteLine(Math.Round(d, 2)); var l = new List<decimal>{d, 1.50m}; Console.WriteLine(l.Sum() == d + 1.5m);', 'True\nTrue\nTrue\n0,33\nTrue\n')
  await expectOut('const decimal com conta continua constante', 'const decimal d = 1.10m + 2.20m; Console.WriteLine(d); switch (3.3m) { case 1.10m + 2.20m: Console.WriteLine("ok"); break; } const decimal n = -d; Console.WriteLine(n);', '3,30\nok\n-3,30\n')
  await expectCompileError('1m / 0.00m é divisão por zero constante', 'Console.WriteLine(1m / 0.00m);', 'CS0020')
  await expectOut('decimal com muitas casas não mostra lixo do double', 'Console.WriteLine(0.10000000000000000m); Console.WriteLine(1.230000000000000000m); Console.WriteLine(1.0000000000000000000000000000m);', '0,10000000000000000\n1,230000000000000000\n1,0000000000000000000000000000\n')
  await expectOut('decimal.Parse não aceita expoente (como no .NET)', 'try { decimal.Parse("1,5e-2"); } catch (FormatException) { Console.WriteLine("fe"); } Console.WriteLine(decimal.TryParse("1e-2", out decimal r)); Console.WriteLine(r); try { Convert.ToDecimal("1e2"); } catch (FormatException) { Console.WriteLine("fe2"); } Console.WriteLine(double.Parse("1,5e-2"));', 'fe\nFalse\n0\nfe2\n0,015\n')
  await expectException('decimal 0,00 ainda divide por zero', 'decimal z = 0.00m; Console.WriteLine(1m / z);', 'DivideByZeroException')
  // índices do fim (^1), intervalos (..), expressões de coleção e using var
  await expectOut('^ conta do fim em textos, vetores e listas', 'int[] v = {1,2,3,4,5}; Console.WriteLine(v[^1]); Console.WriteLine(v[^2]); v[^1] = 9; Console.WriteLine(string.Join(",", v)); string s = "Olá"; Console.WriteLine(s[^1]); var l = new List<int>{7,8}; Console.WriteLine(l[^1]); l[^1]++; Console.WriteLine(l[1]);', '5\n4\n1,2,3,4,9\ná\n8\n9\n')
  await expectOut('intervalos .. em textos e vetores', 'string s = "Olá mundo"; Console.WriteLine(s[0..3]); Console.WriteLine(s[4..]); Console.WriteLine(s[..^1]); Console.WriteLine(s[..]); int n = 2; Console.WriteLine(s[n..(n + 2)]); int[] v = {1,2,3,4}; Console.WriteLine(string.Join(",", v[1..3])); Console.WriteLine(string.Join(",", v[^2..]));', 'Olá\nmundo\nOlá mund\nOlá mundo\ná \n2,3\n3,4\n')
  await expectException('v[^0] passa do fim', 'int[] v = {1}; Console.WriteLine(v[^0]);', 'IndexOutOfRangeException')
  await expectException('intervalo ao contrário', 'string s = "abc"; Console.WriteLine(s[2..1]);', 'ArgumentOutOfRangeException')
  await expectCompileError('intervalo em List', 'var l = new List<int>{1}; var x = l[0..1];', 'CS1503', 'GetRange')
  await expectCompileError('i + 1..j precisa de parênteses', 'string s = "abc"; int i = 0; Console.WriteLine(s[i + 1..2]);', 'CS0019')
  await expectCompileError('intervalo não recebe atribuição', 'int[] v = {1,2}; v[0..1] = null;', 'CS0131')
  await expectCompileError('^ em dicionário', 'var d = new Dictionary<int,int>(); Console.WriteLine(d[^1]);', 'CS1503')
  await expectOut('expressões de coleção [1, 2, 3]', 'int[] a = [1, 2, 3]; List<int> l = [4, 5]; List<int> t = [..a, ..l, 6]; HashSet<string> h = ["x", "y", "x"]; Console.WriteLine(string.Join(",", t)); Console.WriteLine(h.Count); int[] vazio = []; Console.WriteLine(vazio.Length); l = []; Console.WriteLine(l.Count); IEnumerable<int> e = [7, 8]; Console.WriteLine(e.Sum()); double[] d = [1, 2.5]; Console.WriteLine(d[1]); bool b = false; int[] x = b ? [1] : [2, 3]; Console.WriteLine(x.Length); int[] nn = null; Console.WriteLine(nn?[0] == null);', '1,2,3,4,5,6\n2\n0\n0\n15\n2,5\n2\nTrue\n')
  await expectOut('expressão de coleção em campo, retorno e argumento', 'class Loja { public List<string> Itens = []; public int[] Num { get; set; } = [1, 2]; } class Program { static int[] F() { return [9, 8]; } static List<int> G() => [5]; static void Mostra(int[] v) { Console.WriteLine(v.Length); } static void Main() { var l = new Loja(); l.Itens.Add("a"); Console.WriteLine(l.Itens.Count + " " + l.Num.Length + " " + F()[1] + " " + G()[0]); Mostra([1, 2, 3]); } }', '1 2 8 5\n3\n')
  await expectCompileError('var com expressão de coleção', 'var x = [1, 2];', 'CS9176')
  await expectOut('struct em caixa (dynamic) continua a mesma em [ ], [..] e [a..b]', 'using System; struct S { public int X; public void Set(int v) { X = v; } } class P { static void Main() { dynamic o = new S { X = 1 }; object[] b = [o]; object[] c = [..b]; object[] d = b[0..1]; o.Set(9); Console.WriteLine(((S)b[0]).X + " " + ((S)c[0]).X + " " + ((S)d[0]).X); } }', '9 9 9\n')
  await expectOut('struct espalhada em object[] vira caixa nova', 'using System; struct S { public int X; } class P { static void Main() { S[] a = {new S {X=1}}; object[] b = [..a]; a[0].X = 9; Console.WriteLine(((S)b[0]).X); S s = new S{X=2}; object[] c = [s]; s.X = 7; Console.WriteLine(((S)c[0]).X); } }', '1\n2\n')
  // o compilador transforma a[^n] em a[a.Length - n] (sem criar System.Index): ^-1 dá IndexOutOfRangeException
  await expectOut('^ com número negativo em vetor', 'using System; class P { static void Main() { int n = -1; int[] a = {1,2}; try { Console.WriteLine(a[^n]); } catch (IndexOutOfRangeException) { Console.WriteLine("index"); } catch (ArgumentOutOfRangeException) { Console.WriteLine("arg"); } } }', 'index\n')
  // typeof e GetType() mostram o nome .NET do tipo
  await expectOut('typeof e GetType()', 'using System; using System.Collections.Generic; namespace N { class A {} class B : A {} enum Cor { R } struct S {} class P { static void Main() { Console.WriteLine(typeof(int)); Console.WriteLine(typeof(int).Name); Console.WriteLine(typeof(List<string>)); Console.WriteLine(typeof(int[]).Name); A a = new B(); Console.WriteLine(a.GetType()); Console.WriteLine(a.GetType().Name + " " + a.GetType().Namespace); Console.WriteLine(a.GetType() == typeof(B)); Console.WriteLine(a.GetType() == typeof(A)); int x = 3; Console.WriteLine(x.GetType()); Console.WriteLine("s".GetType().Name); Console.WriteLine(Cor.R.GetType()); Console.WriteLine(new S().GetType()); Console.WriteLine(new A()); Type t = typeof(double); Console.WriteLine($"tipo: {t}"); int? n = 5; Console.WriteLine(n.GetType()); Console.WriteLine(typeof(int?)); Console.WriteLine((1, "a").GetType()); } } }', 'System.Int32\nInt32\nSystem.Collections.Generic.List`1[System.String]\nInt32[]\nN.B\nB N\nTrue\nFalse\nSystem.Int32\nString\nN.Cor\nN.S\nN.A\ntipo: System.Double\nSystem.Int32\nSystem.Nullable`1[System.Int32]\nSystem.ValueTuple`2[System.Int32,System.String]\n')
  await expectOut('GetType() sem this, classe aninhada e Equals', 'using System; class Out { public class In {} } class A { public override string ToString() => GetType().Name + "!" + this.GetType(); } class B : A {} class P { static void Main() { Console.WriteLine(new Out.In().GetType()); Console.WriteLine(typeof(A).Namespace == null); Console.WriteLine(new B()); Console.WriteLine(typeof(int) != typeof(long)); Console.WriteLine(typeof(int).Equals(3.GetType())); } }', 'Out+In\nTrue\nB!B\nTrue\nTrue\n')
  await expectOut('Type em is/as/cast e enum do .NET', 'using System; using System.Text; class P { static void Main() { object o = "hello"; Console.WriteLine(o is Type t); Console.WriteLine((o as Type) == null); try { var x = (Type)o; } catch (InvalidCastException) { Console.WriteLine("cast"); } object k = typeof(int); Console.WriteLine(k is Type); Console.WriteLine(k is StringBuilder); Console.WriteLine(typeof(DayOfWeek)); Console.WriteLine(DayOfWeek.Monday.GetType().Namespace); int[][] a = new int[1][]; string[] s = {""}; Console.WriteLine(a.GetType() + " " + s.GetType()); } }', 'False\nTrue\ncast\nTrue\nFalse\nSystem.DayOfWeek\nSystem\nSystem.Int32[][] System.String[]\n')
  // decimal exato com 28 dígitos, como o System.Decimal
  await expectOut('decimal com 28 dígitos', 'using System; using System.Linq; class P { static void Main() { decimal a = 1m/3m; Console.WriteLine(a); Console.WriteLine(2m/3m); Console.WriteLine(10m/3m); Console.WriteLine(100m/3m); Console.WriteLine(1m/4m); Console.WriteLine(10.00m/2m); Console.WriteLine(decimal.MaxValue); Console.WriteLine(123456789012345678.123456789m * 2); Console.WriteLine(a*3 == 1m); Console.WriteLine(a < 0.3333333333333333333333333334m); Console.WriteLine(new[]{0.1m,0.2m,0.3m}.Sum()); Console.WriteLine(10m % 3m); decimal m = decimal.MaxValue; try { decimal x = m + 1; Console.WriteLine(x); } catch (OverflowException) { Console.WriteLine("ovf"); } } }', '0,3333333333333333333333333333\n0,6666666666666666666666666667\n3,3333333333333333333333333333\n33,333333333333333333333333333\n0,25\n5,00\n79228162514264337593543950335\n246913578024691356,246913578\nFalse\nTrue\n0,6\n1\novf\n')
  await expectOut('Math e formatação com decimal exato', 'using System; class P { static void Main() { decimal a = 2m/3m; Console.WriteLine(Math.Round(a, 4)); Console.WriteLine(Math.Round(2.5m)); Console.WriteLine(Math.Round(2.5m, MidpointRounding.AwayFromZero)); Console.WriteLine(Math.Floor(-2.5m)); Console.WriteLine(Math.Abs(-a)); Console.WriteLine(Math.Max(a, 0.5m)); Console.WriteLine(decimal.MaxValue.ToString("N0")); Console.WriteLine((1m/3m).ToString("F20")); Console.WriteLine(1.005m.ToString("F2")); Console.WriteLine(decimal.Parse("1,234567890123456789")); } }', '0,6667\n2\n3\n-3\n0,6666666666666666666666666667\n0,6666666666666666666666666667\n79.228.162.514.264.337.593.543.950.335\n0,33333333333333333333\n1,01\n1,234567890123456789\n')
  await expectOut('decimal arredonda uma vez e separa chaves exatas', 'using System; using System.Linq; using System.Collections.Generic; class P { static void Main() { Console.WriteLine(0.0000000000000000000000000149m * 0.01m); decimal a = 1m/3m, b = 0.3333333333333333333333333334m; Console.WriteLine(new[]{a,b}.Distinct().Count()); var d = new Dictionary<decimal,int>(); d[a]=1; d[b]=2; d[1.50m]=3; d[1.5m]=4; Console.WriteLine(d.Count); Console.WriteLine(new[]{1.50m, 1.5m, 1.500m}.Distinct().Count()); var hs = new HashSet<decimal>{ a*3, 0.9999999999999999999999999999m }; Console.WriteLine(hs.Count); } }', '0,0000000000000000000000000001\n2\n3\n1\n1\n')
  await expectOut('chaves de decimal: long igual, NaN e strings parecidas', 'using System; using System.Linq; using System.Collections.Generic; class P { static void Main() { var d = new Dictionary<decimal,int>(); d[1000000000000001m] = 1; d[1000000000000001L] = 2; Console.WriteLine(d.Count); object a = 1.50m; object b = double.NaN; Console.WriteLine(a.Equals(b)); Console.WriteLine(new object[]{1.5m, double.PositiveInfinity}.Contains(double.NaN)); var o = new Dictionary<object,int>(); o[1m/3m] = 1; o["dec:0.3333333333333333333333333333"] = 2; o["decimal:0.3333333333333333333333333333"] = 3; Console.WriteLine(o.Count); var t = new HashSet<(decimal, string)> { (1m/3m, "x"), (0.3333333333333333333333333333m, "x") }; Console.WriteLine(t.Count); } }', '1\nFalse\nFalse\n3\n1\n')
  await expectOut('Average exato e decimal x double', 'using System; using System.Linq; class P { static void Main() { decimal a = 1m / 3m; Console.WriteLine(new[]{a}.Average() == a); Console.WriteLine(new[]{1m,2m,2m}.Average()); Console.WriteLine(new decimal?[]{1m,null,2m}.Average()); object x = 1.50m; object y = 1.5000000000000002; Console.WriteLine(x.Equals(y)); } }', 'True\n1,6666666666666666666666666667\n1,5\nFalse\n')
  await expectCompileError('literal decimal fora do intervalo', 'Console.WriteLine(79228162514264337593543950336m);', 'CS0594')
  await expectOut('Clamp, dynamic e conversão de double/float para decimal', 'using System; using System.Collections.Generic; class P { static void Main() { decimal a = 1m / 3m; Console.WriteLine(Math.Clamp(a, 0m, 1m) == a); Console.WriteLine(Math.Clamp(2.5m, 0m, 1.50m)); dynamic d = a; decimal b = -d; Console.WriteLine(b == -a); Console.WriteLine((decimal)0.1f); Console.WriteLine((decimal)(0.1+0.2)); var h = new HashSet<decimal>{ (decimal)(0.1+0.2), 0.3m }; Console.WriteLine(h.Count); Console.WriteLine((decimal)123456789.123f); Console.WriteLine((decimal)1e-7); Console.WriteLine((decimal)1e-30); try { var x = (decimal)double.NaN; } catch (OverflowException) { Console.WriteLine("ovf"); } } }', 'True\n1,50\nTrue\n0,1\n0,3\n1\n123456800\n0,0000001\n0\novf\n')
  await expectOut('decimal: cast para inteiro, expoente, dynamic ++ e formatos G/personalizado', 'using System; class P { static void Main() { decimal a = 0.9999999999999999999999999999m; Console.WriteLine((int)a); Console.WriteLine((int)2.9m); try { var x = (int)3000000000m; } catch (OverflowException e) { Console.WriteLine(e.Message); } try { var y = (byte)256.5m; } catch (OverflowException e) { Console.WriteLine(e.Message); } Console.WriteLine(1.234567890123456789m == 1.234567890123456789e0m); Console.WriteLine(1.5e2m); Console.WriteLine(1e-2m); decimal q = 1m/3m; dynamic d = q; d++; decimal b = d; Console.WriteLine(b == q + 1m); Console.WriteLine(q.ToString("G")); Console.WriteLine(q.ToString("0.0000000000000000000000000000")); Console.WriteLine(1.005m.ToString("0.00")); Console.WriteLine((-2m/3m).ToString("0.00;(0.00)")); } }', '0\n2\nValue was either too large or too small for an Int32.\nValue was either too large or too small for an unsigned byte.\nTrue\n150\n0,01\nTrue\n0,3333333333333333333333333333\n0,3333333333333333333333333333\n1,01\n(0,67)\n')
  await expectOut('Convert com decimal exato', 'using System; class P { static void Main() { Console.WriteLine(Convert.ToInt32(2.5000000000000000000000000001m)); Console.WriteLine(Convert.ToInt32(2.5m)); Console.WriteLine(Convert.ToInt64(0.5000000000000000000000000001m)); Console.WriteLine(Convert.ToDecimal(0.1+0.2)); Console.WriteLine(Convert.ToDecimal(0.1f)); } }', '3\n2\n1\n0,3\n0,1\n')
  await expectOut('decimal: % sem limite, Convert de long e expoente enorme', 'using System; class P { static void Main() { decimal n = decimal.MaxValue; Console.WriteLine(n.ToString("0%")); Console.WriteLine(0.125m.ToString("0.0%")); long l = 1000000000000001L; Console.WriteLine(Convert.ToDecimal(l) == l); Console.WriteLine(Convert.ToDecimal(l) - l); Console.WriteLine(1e-1000000000m); } }', '7922816251426433759354395033500%\n12,5%\nTrue\n0\n0\n')
  await expectOut('formato com seção de zero em decimal', 'using System; class P { static void Main() { Console.WriteLine(0m.ToString("0.0;(0.0);zero")); Console.WriteLine(0.00m.ToString("0.0;(0.0);zero")); Console.WriteLine((-1.5m).ToString("0.0;(0.0);zero")); } }', 'zero\nzero\n(1,5)\n')
  await expectOut('padrões relacionais e rótulos de switch com decimal exato', 'using System; class P { static void Main() { decimal a = 1m / 3m; Console.WriteLine(a is < 0.3333333333333333333333333334m); string r = a switch { < 0.3333333333333333333333333334m => "menor", _ => "outro" }; Console.WriteLine(r); switch (a) { case 1m / 3m: Console.WriteLine("um terço"); break; case 0.3333333333333333333333333334m: Console.WriteLine("quase"); break; } } }', 'True\nmenor\num terço\n')
  await expectCompileError('rótulo decimal repetido (1.50m e 1.5m)', 'using System; class P { static void Main() { decimal x = 1.5m; switch (x) { case 1.50m: break; case 1.5m: break; } } }', 'CS0152')
  await expectOut('decimal vindo de long grande compara exato', 'using System; using System.Linq; class P { static void Main() { decimal a = 1000000000000001L; decimal b = 1000000000000001.01m; Console.WriteLine(a == b); Console.WriteLine(a.Equals(b)); Console.WriteLine(new[]{a}.Contains(b)); Console.WriteLine(a.CompareTo(b)); Console.WriteLine(new[]{b,a}.Min()); Console.WriteLine(a); } }', 'False\nFalse\nFalse\n-1\n1000000000000001\n1000000000000001\n')
  await expectCompileError('literal decimal com expoente enorme', 'Console.WriteLine(1e1000000000m);', 'CS0594')
  await expectCompileError('constante decimal que estoura', 'Console.WriteLine(decimal.MaxValue + 1);', 'CS0463')
  await expectOut('enum e classe declarados dentro de outra classe', 'using System; class Outer { public enum E { A, B } public static int X = 3; public class In { public static int Y = 4; } } class P { static void Main() { Console.WriteLine(Outer.E.B); Outer.E e = Outer.E.A; Console.WriteLine(e); Console.WriteLine(Outer.X + Outer.In.Y); Console.WriteLine(typeof(Outer.E)); } }', 'B\nA\n7\nOuter+E\n')
  await expectCompileError('tipo que não está dentro da classe', 'using System; class A {} class B {} class P { static void Main() { var x = A.B.ToString(); } }', 'CS0117')
  await expectOut('GetType() em nulo', 'string s = null; try { Console.WriteLine(s.GetType()); } catch (NullReferenceException) { Console.WriteLine("nulo"); }', 'nulo\n')
  await expectOut('params bool[][] com out var na forma expandida', 'using System; class P { static void F(params bool[][] a) { Console.WriteLine(a.Length + " " + a[0][0]); } static void Main() { F([int.TryParse("1", out var n)]); Console.WriteLine(n); } }', '1 True\n1\n')
  await expectOut('Dictionary vazio com []', 'Dictionary<int, int> d = []; d[1] = 2; Console.WriteLine(d.Count);', '1\n')
  await expectCompileError('expressão de coleção em int', 'int x = [];', 'CS9174')
  await expectOut('using var fecha no fim do bloco', 'class Rec : IDisposable { string n; public Rec(string n) { this.n = n; Console.WriteLine("abre " + n); } public void Dispose() { Console.WriteLine("fecha " + n); } } class Program { static int F() { using var r = new Rec("F"); return 1; } static void Main() { using var a = new Rec("A"); using Rec b = new Rec("B"); if (true) { using var c = new Rec("C"); Console.WriteLine("dentro"); } Console.WriteLine(F()); int k = 0; while (true) { using var t = new Rec("T"); k++; if (k == 2) break; } Console.WriteLine("fim"); } }', 'abre A\nabre B\nabre C\ndentro\nfecha C\nabre F\nfecha F\n1\nabre T\nfecha T\nabre T\nfecha T\nfim\nfecha B\nfecha A\n')
  await expectOut('using var no programa sem Main', 'using System;\nusing var r = new Rec();\nConsole.WriteLine("topo");\nclass Rec : IDisposable { public void Dispose() { Console.WriteLine("fecha"); } }', 'topo\nfecha\n')
  await expectCompileError('using var solto depois do if', 'if (true) using var x = new System.IO.StringReader("");', 'CS1023')
  // revisão do Codex no PR de ^, .., [ ] e using var
  await expectOut('^ é resolvido antes do lado direito', 'class Program { static int F(List<int> a) { a.Add(2); return 9; } static void Main() { List<int> a = [1]; a[^1] = F(a); Console.WriteLine(string.Join(",", a)); List<int> b = [1, 2]; b[^1] += F(b); Console.WriteLine(string.Join(",", b)); } }', '9,2\n1,11,2\n')
  await expectOut('params recebe a expressão de coleção inteira', 'class Program { static void F(params int[] a) { Console.WriteLine(a.Length); } static void Main() { F([1, 2]); F(1, 2, 3); F([]); } }', '2\n3\n0\n')
  await expectOut('using var não esconde funções locais', 'class R : IDisposable { public void Dispose() { Console.WriteLine("fecha"); } } class Program { static void Main() { F(); using var r = new R(); int x = 5; G(); void F() { Console.WriteLine("ok"); } void G() => Console.WriteLine(x); } }', 'ok\n5\nfecha\n')
  await expectOut('using com tipo qualificado', 'namespace N { class R : IDisposable { public void Dispose() { Console.WriteLine("fecha"); } } class Program { static void Main() { using N.R r = new N.R(); Console.WriteLine("dentro"); } } }', 'dentro\nfecha\n')
  await expectOut('struct é copiado no espalhamento e no intervalo', 'struct S { public int X; } class Program { static void Main() { S[] a = {new S {X=1}}; S[] b = [..a]; b[0].X = 9; Console.WriteLine(a[0].X); S[] c = a[0..1]; c[0].X = 7; Console.WriteLine(a[0].X); S s = new S {X=2}; S[] d = [s]; d[0].X = 5; Console.WriteLine(s.X); } }', '1\n1\n2\n')
  await expectOut('params int[][] com [1, 2] é um item só', 'class Program { static void F(params int[][] a) { Console.WriteLine(a.Length + " " + a[0].Length); } static void Main() { F([1, 2]); } }', '1 2\n')
  await expectOut('SortedSet com expressão de coleção fica em ordem', 'SortedSet<int> s = [3, 1, 3]; Console.WriteLine(string.Join(",", s));', '1,3\n')
  await expectOut('a? [0] com espaço continua nulo-condicional', 'int[] a = {7}; Console.WriteLine(a? [0]); int[] n = null; Console.WriteLine(n? [0] == null);', '7\nTrue\n')
  await expectOut('a? [0] dentro de ?: e ?: aninhado com coleções', 'bool flag = true, b = false; int[] a = {7}; Console.WriteLine(flag ? a? [0] : 2); int[] y = flag ? (b ? [1] : [4, 5, 6]) : []; Console.WriteLine(y.Length); int[] z = flag ? b ? [1] : [2] : [3, 3, 3]; Console.WriteLine(z.Length);', '7\n3\n1\n')
  await expectOut('sobrecarga escolhe quem aceita a coleção', 'class Program { static void F(int x, int y) { Console.WriteLine("int"); } static void F(int[] x, long y) { Console.WriteLine("vetor " + x.Length); } static void Main() { F([1, 2], 1); F(1, 2); } }', 'vetor 2\nint\n')
  // tuplas
  await expectOut('tuplas: criar, ler, nomes e ToString', 'var t = (1, "a"); Console.WriteLine(t); Console.WriteLine(t.Item1 + " " + t.Item2); (string Nome, int Idade) p = ("Ana", 30); Console.WriteLine(p.Nome + " " + p.Idade); p.Idade++; Console.WriteLine(p); var n = (Nome: "Caio", Idade: 3); Console.WriteLine($"{n.Nome} {n.Idade} {n}"); var nome = "Zé"; var idade = 7; var z = (nome, idade); Console.WriteLine(z.nome); var tt = (1, (2, 3)); Console.WriteLine(tt.Item2.Item1 + " " + tt); (double, int) d = (1, 2); Console.WriteLine(d.Item1 / 4);', '(1, a)\n1 a\nAna 30\n(Ana, 31)\nCaio 3 (Caio, 3)\nZé\n2 (1, (2, 3))\n0,25\n')
  await expectOut('método devolve tupla e desconstrução', 'class Program { static (int Min, int Max) Extremos(int[] v) { int mi = v[0], ma = v[0]; foreach (var x in v) { if (x < mi) mi = x; if (x > ma) ma = x; } return (mi, ma); } static void Mostra((string Nome, int Idade) p) => Console.WriteLine($"{p.Nome} tem {p.Idade}"); static void Main() { var r = Extremos(new[] {3, 9, 1}); Console.WriteLine(r.Min + "-" + r.Max); var (a, b) = Extremos(new[] {5, 2}); Console.WriteLine(a + " " + b); (int x, int y) = (5, 6); (x, y) = (y, x); Console.WriteLine(x + "," + y); var (_, segundo) = (1, 2); Console.WriteLine(segundo); double dd; int ii; (dd, ii) = (1, 2); Console.WriteLine(dd / 4); Mostra(("Bia", 20)); } }', '1-9\n2 5\n6,5\n2\n0,25\nBia tem 20\n')
  await expectOut('foreach desconstrói dicionário e lista de tuplas', 'var d = new Dictionary<string, int> { {"um", 1}, {"dois", 2} }; foreach (var (k, v) in d) Console.WriteLine(k + "=" + v); var l = new List<(string, double)> { ("x", 1.5), ("y", 2) }; foreach ((string n, double val) in l) Console.WriteLine($"{n}: {val}");', 'um=1\ndois=2\nx: 1,5\ny: 2\n')
  await expectOut('tupla é valor: cópia, igualdade e chave de dicionário', '(string Nome, int Idade) p = ("Ana", 30); var q = p; q.Idade = 99; Console.WriteLine(p.Idade); (int, int)[] arr = new (int, int)[2]; arr[0].Item1 = 5; Console.WriteLine(arr[1].Item1 + " " + arr[0]); var lst = new List<(int, int)> { (1, 2) }; var e = lst[0]; e.Item1 = 7; Console.WriteLine(lst[0]); (int a, int b) w = (3, 4); object o = w; w.a = 100; Console.WriteLine(o); Console.WriteLine((1, 2) == (1, 2)); Console.WriteLine((1, "a") != (1, "b")); Console.WriteLine((1, "a").Equals((1, "a"))); var dic = new Dictionary<(int, int), string>(); dic[(1, 2)] = "x"; Console.WriteLine(dic[(1, 2)]); (int, string) vazio = default; Console.WriteLine(vazio.Item2 == null);', '30\n0 (5, 0)\n(1, 2)\n(3, 4)\nTrue\nTrue\nTrue\nx\nTrue\n')
  await expectOut('LINQ com tuplas', 'var pares = new[] {1, 2, 3}.Select(x => (x, x * x)).ToList(); Console.WriteLine(pares[2].Item2); Console.WriteLine(string.Join(" ", pares)); Console.WriteLine(pares.MaxBy(p => p.Item2)); var ord = new List<(string, int)> { ("b", 2), ("a", 1) }; Console.WriteLine(string.Join(",", ord.OrderBy(x => x.Item2).Select(x => x.Item1)));', '9\n(1, 1) (2, 4) (3, 9)\n(3, 9)\na,b\n')
  await expectCompileError('tupla sem Item3', 'var t = (1, 2); Console.WriteLine(t.Item3);', 'CS1061')
  await expectCompileError('desconstruir em número errado de variáveis', 'var (a, b, c) = (1, 2);', 'CS8132')
  await expectCompileError('tupla com tipo errado', '(int, string) t = ("a", 1);', 'CS0029')
  await expectCompileError('alterar tupla devolvida por método', 'class Program { static (int, int) F() => (1, 2); static void Main() { F().Item1 = 3; } }', 'CS1612')
  // revisão do Codex no PR das tuplas
  await expectOut('desconstrução lê os valores antes de atribuir', 'var t = (1, 2); (t.Item2, t.Item1) = t; Console.WriteLine(t); int x, y; (x, y) = (1, 2); x += 1; y++; Console.WriteLine(x + y);', '(2, 1)\n5\n')
  await expectOut('conversão de tupla converte cada elemento', 'var c = ((char)65, 2); (int, int) u = c; Console.WriteLine(u.Item1 + 1); var dd = (2.7, 1); var ii = ((int, int))dd; Console.WriteLine(ii);', '66\n(2, 1)\n')
  await expectOut('new (int, int)[] { ... }', 'var a = new (int, int)[] { (1, 2), (3, 4) }; Console.WriteLine(a[1] + " " + a.Length);', '(3, 4) 2\n')
  await expectOut('tupla com DateTime como chave', 'var d = new Dictionary<(DateTime, int), string>(); d[(new DateTime(2024, 1, 1), 1)] = "ok"; Console.WriteLine(d.ContainsKey((new DateTime(2024, 1, 1), 1)));', 'True\n')
  await expectOut('== de tupla usa o == de cada elemento', 'Console.WriteLine((double.NaN, 1) == (double.NaN, 1)); Console.WriteLine((double.NaN, 1).Equals((double.NaN, 1))); Console.WriteLine((1, 2.0) == (1, 2));', 'False\nTrue\nTrue\n')
  await expectOut('cast explícito de tupla literal', 'var t = ((int, int))(1.9, 2.9); Console.WriteLine(t);', '(1, 2)\n')
  await expectOut('lambda recebe cópia da tupla', 'var xs = new List<(int, int)> { (1, 2) }; xs.ForEach(x => x.Item1++); Console.WriteLine(xs[0]); var ys = xs.Select(x => { x.Item2 = 0; return x; }).ToList(); Console.WriteLine(xs[0] + " " + ys[0]);', '(1, 2)\n(1, 2) (1, 0)\n')
  await expectOut('desconstrução prepara a[x] antes de atribuir x', 'int x = 0; var a = new int[2]; (x, a[x]) = (1, 9); Console.WriteLine(string.Join(",", a) + " " + x);', '9,0 1\n')
  await expectOut('tuplas com TimeSpan em ordem', 'Console.WriteLine((TimeSpan.FromDays(2), 1).CompareTo((TimeSpan.FromDays(1), 1))); var arr = new[] { (TimeSpan.FromDays(2), 1), (TimeSpan.FromDays(1), 1) }; Array.Sort(arr); Console.WriteLine(arr[0].Item1.Days);', '1\n1\n')
  await expectOut('== guarda o lado esquerdo antes do direito', 'var t = (1, 2); Console.WriteLine(t == (t.Item1 = 9, 2));', 'False\n')
  await expectOut('desconstrução com _ e var mantém os tipos conhecidos', 'string x = "x"; (x, _) = (null, 1); Console.WriteLine(x == null); (string s, var y) = (null, 1); Console.WriteLine(s == null && y == 1);', 'True\nTrue\n')
  await expectOut('foreach recebe cópia da tupla', 'var a = new[] { (1, 2) }; foreach (var it in a) { a[0].Item1 = 9; Console.WriteLine(it.Item1); }', '1\n')
  await expectOut('cast de tupla com ? nos dois lados', 'var t1 = ((int, int)?)(1.9, 2.9); Console.WriteLine(t1); (double, double)? d = (1.9, 2.9); var u = ((int, int))d; Console.WriteLine(u);', '(1, 2)\n(1, 2)\n')
  await expectOut('Equals de tuplas de tipos diferentes é false', 'Console.WriteLine(((char)97, 1).Equals(("a", 1))); Console.WriteLine((1, 2).Equals((1, 2)));', 'False\nTrue\n')
  await expectOut('lambda com parâmetro object não copia a struct guardada', 'struct Counter { int n; public override string ToString() { n++; return n.ToString(); } } class Program { static void Main() { object o = new Counter(); var xs = new List<object> { o }; xs.ForEach(x => Console.WriteLine(x.ToString())); Console.WriteLine(o.ToString()); } }', '1\n2\n')
  await expectOut('t.Item1 grava na tupla que está na variável', 'var t = (1, 2); t.Item1 = (t = (3, 4)).Item2; Console.WriteLine(t); var w = (1, 2); (w, w.Item1) = ((3, 4), 5); Console.WriteLine(w); var arr = new[] { (1, 2) }; arr[0].Item2 = 7; Console.WriteLine(arr[0]); var tt = (1, 2); tt.Item1 += 5; tt.Item2++; Console.WriteLine(tt);', '(4, 4)\n(5, 4)\n(1, 7)\n(6, 3)\n')
  await expectOut('tupla guarda a mesma referência de um object', 'struct Counter { int n; public override string ToString() { n++; return n.ToString(); } } class Program { static void Main() { object o = new Counter(); var t = (o, 1); Console.WriteLine(t.Item1.ToString()); Console.WriteLine(o.ToString()); var t2 = t; Console.WriteLine(t2.Item1.ToString()); } }', '1\n2\n3\n')
  await expectOut('valor da desconstrução já convertido', 'int a = 0, b = 0; var s = ((char)65, (char)66); var r = ((a, b) = s); Console.WriteLine(r.Item1 + " " + a);', '65 65\n')
  await expectOut('tupla com elemento IComparable do aluno', 'class P2 : IComparable<P2> { public int N; public int CompareTo(P2 o) => N.CompareTo(o.N); } class Program { static void Main() { Console.WriteLine((new P2 { N = 2 }, 0).CompareTo((new P2 { N = 1 }, 0))); var arr = new[] { (new P2 { N = 2 }, 0), (new P2 { N = 1 }, 0) }; Array.Sort(arr); Console.WriteLine(arr[0].Item1.N); } }', '1\n1\n')
  await expectOut('tupla em object mantém o formato dos elementos', 'var t = (1f / 3f, 0); object o = t; Console.WriteLine(t); Console.WriteLine(o); Console.WriteLine(o.ToString());', '(0,33333334, 0)\n(0,33333334, 0)\n(0,33333334, 0)\n')
  await expectOut('null dentro de tupla no ==', 'Console.WriteLine((1, null) == (1, "a")); Console.WriteLine((1, (string)null) != (1, null));', 'False\nFalse\n')
  await expectOut('tupla literal como argumento usa o tipo do parâmetro', 'class Program { static void F((byte, byte) t) { Console.WriteLine(t.Item1 + t.Item2); } static void G(object o) { Console.WriteLine(o); } static void Main() { F((1, 2)); G((1, "x")); } }', '3\n(1, x)\n')
  await expectOut('desconstrução converte tudo antes de atribuir', 'int a = 0, b = 0; dynamic d = "oops"; var s = (1, d); try { (a, b) = s; } catch (Exception) { Console.WriteLine("erro"); } Console.WriteLine(a);', 'erro\n0\n')
  await expectOut('tupla em dynamic lê Item1', 'dynamic t = (1, 2); Console.WriteLine(t.Item1); Console.WriteLine(t.Item2 + 1);', '1\n3\n')
  await expectOut('tupla com texto de 1 letra ordena como texto', 'Console.WriteLine(("a", 0).CompareTo(("B", 0))); var arr = new[] { ("B", 0), ("a", 0) }; Array.Sort(arr); Console.WriteLine(arr[0].Item1); Console.WriteLine((\'a\', 0).CompareTo((\'B\', 0)));', '-1\na\n1\n')
  // ajustes da última revisão do Codex nas tuplas
  await expectOut('tupla copiada ao ir para dynamic', 'var t = (1, 2); dynamic d = t; t.Item1 = 9; Console.WriteLine(d.Item1);', '1\n')
  await expectOut('tupla convertida leva os tipos do destino', 'var s = (1f / 3f, 0); (double, int) u = s; object o = u; Console.WriteLine(u); Console.WriteLine(o);', '(0,3333333432674408, 0)\n(0,3333333432674408, 0)\n')
  await expectOut('(Counter, int) para (object, int) guarda a struct numa caixa só', 'struct Counter { int n; public override string ToString() { n++; return n.ToString(); } } class Program { static void Main() { (Counter, int) c = (new Counter(), 1); (object, int) oo = c; var copy = oo; Console.WriteLine(copy.Item1.ToString()); Console.WriteLine(oo.Item1.ToString()); } }', '1\n2\n')
  await expectOut('(Counter, int) para (object, int) copia a struct para a caixa', 'struct Counter { public int n; public override string ToString() { n++; return n.ToString(); } } class Program { static void Main() { (Counter, int) c = (new Counter(), 1); (object, int) oo = c; Console.WriteLine(oo.Item1.ToString()); Console.WriteLine(c.Item1.n); var copy = oo; Console.WriteLine(copy.Item1.ToString()); Console.WriteLine(oo.Item1.ToString()); } }', '1\n0\n2\n3\n')
  await expectOut('out var dentro de tupla passada a método', 'class Program { static void F((bool, int) t) { Console.WriteLine(t); } static void Main() { F((int.TryParse("1", out var n), n)); } }', '(True, 1)\n')
  await expectOut('out var dentro de [ ] passado a método', 'class Program { static void F(bool[] a) { Console.WriteLine(a.Length); } static void Main() { F([int.TryParse("1", out var n)]); Console.WriteLine(n); } }', '1\n1\n')
  await expectOut('?: com a?[0] no lado falso', 'bool f = true; int[][] a = { new int[] { 2 } }; int[] x = f ? [1] : a?[0]; Console.WriteLine(x[0]);', '1\n')
  await expectOut('[..dinamicos] converte cada item', 'dynamic[] source = { "oops" }; try { bool[] b = [..source]; Console.WriteLine(b[0]); } catch (Exception) { Console.WriteLine("erro"); }', 'erro\n')
  await expectOut('cores e Clear', `Console.ForegroundColor = ConsoleColor.Green; Console.Write("v"); Console.ResetColor(); Console.Clear(); Console.WriteLine("ok");`, 'v[CLEAR]ok\n')

  // ---------------------------------------------------------------- erros de compilação (como o dotnet build)
  let e = await expectCompileError('falta ;', 'int x = 5\nConsole.WriteLine(x);', 'CS1002', '; esperado')
  assert.equal(e.text, 'Program.cs(1,10): error CS1002: ; esperado')
  assert.ok(e.hint.includes('ponto e vírgula'))
  await expectCompileError('texto em int', 'int idade = "15";', 'CS0029', 'int.Parse')
  await expectCompileError('ReadLine em int', 'int n = Console.ReadLine();', 'CS0029')
  await expectCompileError('double em int', 'double d = 3.5; int i = d;', 'CS0266', 'conversão explícita')
  await expectCompileError('maiúscula errada no método', 'Console.Writeline("oi");', 'CS0117', 'WriteLine')
  await expectCompileError('console minúsculo', 'console.WriteLine("oi");', 'CS0103', 'Console')
  await expectCompileError('Lenght', 'string s = "a"; Console.WriteLine(s.Lenght);', 'CS1061', 'Length')
  await expectCompileError('variável sem valor', 'int total; Console.WriteLine(total);', 'CS0165')
  await expectCompileError('acumulador sem valor', 'int soma; for (int i = 0; i < 3; i++) soma += i;', 'CS0165')
  await expectCompileError('nome não existe', 'Console.WriteLine(y);', 'CS0103')
  await expectCompileError('variável repetida', 'int a = 1; int a = 2;', 'CS0128')
  await expectCompileError('método não static chamado do Main', 'class Program { static void Main() { Ola(); } void Ola() { } }', 'CS0120', 'static')
  await expectCompileError('nem todos os caminhos retornam', 'class Program { static int D(int x) { if (x > 0) return x; } static void Main() { } }', 'CS0161')
  await expectCompileError('comparar texto com número', 'string n = "a"; if (n == 5) {}', 'CS0019')
  await expectCompileError('tipo inexistente', 'Strin nome = "x";', 'CS0246', 'string')
  await expectCompileError('vetor não tem Add', 'int[] v = new int[3]; v.Add(1);', 'CS1061', 'List<int>')
  await expectCompileError('texto sem fechar aspas', 'Console.WriteLine("abc);', 'CS1010')
  await expectCompileError('falta }', 'if (true) { Console.WriteLine("a");', 'CS1513')
  await expectCompileError('expressão sem efeito', 'int x = 3; x + 1;', 'CS0201')
  await expectCompileError('quantidade de argumentos', 'Console.WriteLine(Soma(1, 2, 3)); static int Soma(int a, int b) => a + b;', 'CS1501')
  await expectCompileError('aspas erradas em char', 'char c = "a";', 'CS0029', 'aspas simples')
  await expectCompileError('case sem break', 'int x = 1; switch (x) { case 1: Console.WriteLine(1); default: break; }', 'CS0163', 'break')
  await expectCompileError('if com = em vez de ==', 'int x = 1; if (x = 5) { }', 'CS0029', '==')
  await expectCompileError('atribuir à variável do foreach', 'foreach (int n in new int[]{1}) { n = 3; }', 'CS1656')
  await expectCompileError('string é somente leitura', 'string s = "abc"; s[0] = \'x\';', 'CS0200')
  await expectCompileError('divisão por zero constante', 'Console.WriteLine(10 / 0);', 'CS0020')
  await expectCompileError('sem Main', 'class A { }', 'CS5001')

  // ---------------------------------------------------------------- exceções em tempo de execução
  let x = await expectException('Parse inválido', 'Console.Write("Idade: ");\nint idade = int.Parse(Console.ReadLine());', 'FormatException', ['vinte'])
  assert.equal(x.r.exception.lines[0], "Unhandled exception. System.FormatException: The input string 'vinte' was not in a correct format.")
  assert.equal(x.r.exception.lines[1], '   at Program.Main() in Program.cs:line 2')
  assert.ok(x.r.exception.hint.includes('TryParse'))
  await expectException('índice fora', 'int[] v = new int[3]; v[5] = 1;', 'IndexOutOfRangeException')
  await expectException('divisão por zero', 'int z = 0; Console.WriteLine(10 / z);', 'DivideByZeroException')
  await expectException('null', 'string s = null; Console.WriteLine(s.Length);', 'NullReferenceException')
  await expectException('chave ausente', 'var d = new Dictionary<string, int>(); Console.WriteLine(d["x"]);', 'KeyNotFoundException')
  await expectException('lista alterada no foreach', 'var l = new List<int> { 1, 2, 3 }; foreach (var i in l) if (i == 2) l.Remove(i);', 'InvalidOperationException')
  await expectException('recursão infinita', 'void F(int n) { F(n + 1); } F(0);', 'StackOverflowException')

  // ---------------------------------------------------------------- proteções
  const loop = await run('while (true) { }', [], { stepLimit: 200000 })
  assert.equal(loop.r.status, 'limit', 'laço infinito é interrompido')
  count++
  const big = await run('while (true) Console.Write("xxxxxxxxxx");', [], { outputLimit: 10000 })
  assert.equal(big.r.status, 'output-limit', 'saída gigante é interrompida')
  count++

  // ---------------------------------------------------------------- recursos ainda não suportados vão para o servidor
  for (const code of ["using System.Text.RegularExpressions; var r = new Regex(\"a\");", "var t = Tuple.Create(1, 2);", "Queue<int> q = [];", "class G<T> {} class P { static void Main() { Console.WriteLine(new G<int>().GetType()); } }", "interface I {} class C : I {} class P { static void Main() { I i = new C(); Console.WriteLine(i.GetType()); } }", "object o = 1; Console.WriteLine(o.GetType());", "Console.WriteLine(typeof(IEnumerable<int>));", "Console.WriteLine(typeof(ISet<int>));", "Console.WriteLine(typeof(System.Uri)); Console.WriteLine(typeof(System.Reflection.BindingFlags));", "class Outer<T> { public enum E { A } public void F() { Console.WriteLine(typeof(E)); } } class P { static void Main() { new Outer<int>().F(); } }", "class Outer<T> { public enum E { A } public void F() { Console.WriteLine(E.A.GetType()); } } class P { static void Main() { new Outer<int>().F(); } }", "class Outer<T> { public class Inner {} public void F() { Console.WriteLine(typeof(Inner)); } } class P { static void Main() { new Outer<int>().F(); } }", "var a = new int[1][,]; Console.WriteLine(a.GetType() == typeof(int[][,]));", "Type t = Type.GetType(\"System.Int32\"); Console.WriteLine(t == typeof(int));", "Console.WriteLine(typeof(List<>)); Console.WriteLine(typeof(Dictionary<,>));", "Console.WriteLine(typeof(int).FullName);", "object[] a = new string[1]; Console.WriteLine(a.GetType() == typeof(string[]));", "class A{} class B:A{} class P { static void Main() { A[][] a = new B[1][]; Console.WriteLine(a.GetType()); } }", "IList<int> a = new List<int>{1,2}; Console.WriteLine(a[^1]);", "class E { int i; public bool MoveNext() => ++i <= 2; public int Current => i; } class Src { public E GetEnumerator() => new E(); } class P { static void Main() { int[] a = [..new Src()]; Console.WriteLine(a.Length); } }", "class P { static void F(bool[] a, int b) { Console.WriteLine(b); } static void Main() { F([int.TryParse(\"1\", out var n)], n); } }", "class C { public int Length => 3; public C Slice(int s, int l) => this; } class P { static void Main() { var a = new C(); var b = a[^2..]; } }", "int a = 0; (a, int b) = (1, 2); Console.WriteLine(b);", "class P2 { public override bool Equals(object o) => o is P2; public override int GetHashCode() => 1; } class P { static void Main() { Console.WriteLine((new P2(), 1).Equals((new P2(), 1))); } }", "int a = 0, b = 0, c = 0; (a, (b, c)) = (1, (2, 3)); Console.WriteLine(b);", "var (a, (b, c)) = (1, (2, 3)); Console.WriteLine(b);", "object o = \"oi\"; var t = o as (int, int)?; Console.WriteLine(t == null);", "await Task.Delay(10);", "int[] v = {1}; var q = from x in v select x;", "using System.IO.StringReader sr = new System.IO.StringReader(\"a\");", "class R : IDisposable { public static bool C; public void Dispose() { C = true; } } class P { static void Main() { try { using var r = new R(); throw new Exception(); } catch (Exception) when (!R.C) { Console.WriteLine(\"f\"); } } }", "#if false\nConsole.WriteLine(\"x\");\n#endif", "object n = 1.0; Console.WriteLine(n is int);", "class A { public int X = 1; } class B : A { public new int X = 2; } class P { static void Main() {} }", "namespace One { class A {} } namespace Two { class A {} } class P { static void Main() {} }", "string n = \"a\"; string s = $$\"\"\"\n {{n}}\n \"\"\";", "object a = 1; object b = a; Console.WriteLine(a == b);", "ulong u = 1; Console.WriteLine(~u);", "int x = 1; checked { x++; } Console.WriteLine(x);", "int n = 0; try { try { throw new Exception(); } finally { n = 1; } } catch (Exception) when (n == 0) { Console.WriteLine(\"c\"); }", "Console.WriteLine(double.Parse(\"3.5\", System.Globalization.CultureInfo.InvariantCulture));", "double.TryParse(\"3.5\", System.Globalization.NumberStyles.Any, System.Globalization.CultureInfo.InvariantCulture, out double x); Console.WriteLine(x);", "for (var (i, j) = (0, 2); i < j; i++) Console.WriteLine(i);"]) {
    const c = compileCSharp([{ name: 'Program.cs', code }])
    assert.equal(c.ok, false)
    assert.equal(c.kind, 'unsupported', `"${code}" deveria cair no compilador do servidor, veio ${c.kind} ${JSON.stringify(c.error)}`)
    count++
  }

  // vários arquivos no mesmo projeto
  const multi = await runCSharp([
    { name: 'Program.cs', code: 'var c = new Calculadora(); Console.WriteLine(c.Somar(2, 3));' },
    { name: 'Calculadora.cs', code: 'public class Calculadora { public int Somar(int a, int b) => a + b; }' },
  ], { write: () => {} })
  assert.equal(multi.status, 'ok')
  const multiErr = await runCSharp([
    { name: 'Program.cs', code: 'Console.WriteLine(1);' },
    { name: 'Calculadora.cs', code: 'public class Calculadora { public int Somar(int a, int b) => a + b }' },
  ], { write: () => {} })
  assert.equal(multiErr.status, 'compile-error')
  assert.equal(multiErr.error.file, 'Calculadora.cs')
  count += 2

  // ---------------------------------------------------------------- programas comparados com o .NET 8 oficial
  // a saída/erro de cada caso foi gravada rodando o mesmo código no dotnet (pt-BR)
  for (const caso of require('./fixtures/csharp-casos-dotnet.json')) {
    const { out, r } = await run(caso.codigo, caso.entrada || [])
    const limpa = t => t.replace(/\r/g, '').trimEnd()
    if (caso.erro) {
      assert.equal(r.status, 'compile-error', `${caso.nome}: esperava ${caso.erro}, veio ${r.status} ${out}`)
      assert.equal(`${r.error.code} linha ${r.error.line}`, `${caso.erro} linha ${caso.linha}`, `${caso.nome}: ${r.error.text}`)
    } else {
      assert.equal(r.status, caso.excecao ? 'exception' : 'ok', `${caso.nome}: ${r.status} ${JSON.stringify(r.error || r.exception || '')}`)
      if (caso.excecao) assert.equal(r.exception.type, caso.excecao, caso.nome)
      assert.equal(limpa(out), caso.saida, `${caso.nome}: saída diferente`)
    }
    count++
  }

  // arredondamento das formatações igual ao do .NET (empate exato vai para o algarismo par)
  await expectOut('arredondamento', 'double[] v = { 2.25, 7.25, 2.5, 1.005, 2.675 }; foreach (var x in v) Console.WriteLine($"{x:F0} {x:F1} {x:N1} {x:0.0} {x:0.##} {x:E1} {x:P0}");',
    '2 2,2 2,2 2,3 2,25 2,2E+000 225%\n7 7,2 7,2 7,3 7,25 7,2E+000 725%\n2 2,5 2,5 2,5 2,5 2,5E+000 250%\n1 1,0 1,0 1,0 1,01 1,0E+000 100%\n3 2,7 2,7 2,7 2,68 2,7E+000 267%\n')
  await expectOut('long grande em formato personalizado', 'long c = 1234567890123456; Console.WriteLine(c.ToString("0")); Console.WriteLine($"{c:#,##0}");',
    '1234567890123456\n1.234.567.890.123.456\n')
  await expectCompileError('override sem virtual', 'var b = new B();\nclass A { public void F() {} }\nclass B : A { public override void F() {} }', 'CS0506')
  await expectCompileError('override sem base', 'var b = new B();\nclass A {}\nclass B : A { public override void F() {} }', 'CS0115')

  // recursos que o navegador ainda não roda avisam isso, em vez de acusar um erro que não existe
  for (const codigo of [
    'class C { public int this[int i] => i; } class P { static void Main() {} }',
    'class C { public event EventHandler Mudou; } class P { static void Main() {} }',
    'interface I { void F(); } class C : I { void I.F() {} } class P { static void Main() {} }',
    'var x = 1; if (x is { }) Console.WriteLine(1);',
    'static class E { public static int Dobro(this string s) => 2; } class P { static void Main() { Console.WriteLine("a".Dobro()); } }',
  ]) {
    const c = compileCSharp([{ name: 'Program.cs', code: codigo }])
    assert.equal(c.kind, 'unsupported', `${codigo}: veio ${c.kind || 'ok'} ${JSON.stringify(c.error)}`)
    count++
  }

  console.log(`Interpretador C#: ${count} verificações OK (saídas, erros do compilador, exceções, entrada interativa e proteções).`)
}

main().catch(err => { console.error(err); process.exit(1) })
