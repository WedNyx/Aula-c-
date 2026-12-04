const assert = require('node:assert/strict')
const fs = require('node:fs')
const terminal = fs.readFileSync('src/components/Terminal.jsx', 'utf8')

// execução local (interpretador C# no navegador) com o compilador do servidor como reserva
assert.match(terminal, /startCSharp\(/)
assert.match(terminal, /C# rodando no seu navegador/)
assert.match(terminal, /\/api\/execute-code/)
assert.match(terminal, /executeOnServer\(mode/)
// entrada interativa do Console.ReadLine + entrada pronta opcional
assert.match(terminal, /Console\.ReadLine/)
assert.match(terminal, /aria-label="Entrada do programa"/)
assert.match(terminal, /onNeedInput/)
// parar programa (botão e Ctrl+C)
assert.match(terminal, /■ Parar/)
assert.match(terminal, /event\.ctrlKey && event\.key\.toLowerCase\(\) === "c"/)
assert.match(terminal, /navigator\.clipboard\.writeText/)
assert.match(terminal, /execute\("build"\)/)
assert.match(terminal, /event\.ctrlKey && event\.key\.toLowerCase\(\) === "l"/)
assert.match(terminal, /lineColor\(lineText\(line\)\)/)
assert.doesNotMatch(terminal, /askClaude|RUN_SYSTEM/)

console.log('Terminal roda C# no navegador com entrada interativa, parar, reserva no servidor, atalhos e cópia.')
