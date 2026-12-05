// Erros do interpretador: de compilação (antes de rodar, com arquivo/linha/coluna e código CS como
// o compilador do .NET) e de execução (exceções do programa, como System.FormatException).

export class CompileError extends Error {
  constructor(file, line, col, code, message) {
    super(message);
    this.file = file; this.line = line; this.col = col; this.code = code;
  }
  // mesmo formato do dotnet build: Program.cs(5,13): error CS1002: ; esperado
  format() { return `${this.file}(${this.line},${this.col}): error ${this.code}: ${this.message}`; }
}

// recurso de C# que o interpretador do navegador ainda não sabe executar
export class UnsupportedError extends Error {
  constructor(file, line, col, what) {
    super(what);
    this.file = file; this.line = line; this.col = col; this.what = what;
  }
}

// exceção lançada pelo programa do aluno (pode ser pega com try/catch)
export class CsException extends Error {
  constructor(type, message, extra = {}) {
    super(message);
    this.csType = type; // ex.: "FormatException"
    Object.assign(this, extra);
  }
}

// mensagens das exceções, iguais às do .NET (em inglês, como aparecem no terminal de verdade)
// + uma dica em português para o aluno
export const EXCEPTION_HINTS = {
  TypeInitializationException: "Um campo static desta classe deu erro ao ser criado. Depois disso, a classe não pode mais ser usada: confira o valor inicial dos campos static.",
  FormatException: "O texto digitado não é um número válido. Confira a entrada ou use int.TryParse.",
  DivideByZeroException: "Divisão de número inteiro por zero. Confira o divisor antes de dividir.",
  IndexOutOfRangeException: "Você tentou acessar uma posição que não existe no vetor. Lembre: as posições vão de 0 até Length - 1.",
  ArgumentOutOfRangeException: "Posição fora da lista ou do texto. Lembre: as posições vão de 0 até Count - 1.",
  NullReferenceException: "Você usou uma variável que está vazia (null). Confira se ela recebeu um valor.",
  InvalidCastException: "Conversão de tipo impossível.",
  OverflowException: "O número ficou grande (ou pequeno) demais para o tipo.",
  KeyNotFoundException: "Essa chave não existe no dicionário. Use ContainsKey ou TryGetValue antes.",
  InvalidOperationException: "Operação inválida nesse momento.",
  ArgumentException: "Valor inválido passado para o método.",
  ArgumentNullException: "Um valor null foi passado onde não podia.",
  StackOverflowException: "Um método chamou a si mesmo sem parar (recursão infinita).",
  Exception: "",
};
