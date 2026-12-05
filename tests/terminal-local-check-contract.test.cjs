const assert = require('node:assert/strict')
const fs = require('node:fs')

const terminal = fs.readFileSync('src/components/Terminal.jsx', 'utf8')
const executor = fs.readFileSync('api/execute-code.js', 'utf8')
const client = fs.readFileSync('src/lib/csharp/client.js', 'utf8')
const worker = fs.readFileSync('src/lib/csharp/worker.js', 'utf8')

assert.ok(terminal.includes('fetch("/api/execute-code"'))
assert.ok(terminal.includes('role="log" aria-live="polite" aria-label="Saída do terminal"'))
assert.ok(terminal.includes('disabled={running}'))
assert.ok(terminal.includes('aria-label="Comando do terminal"'))
assert.ok(executor.includes("language !== 'csharp'"))
assert.ok(executor.includes('CODE_LIMIT'))
assert.ok(executor.includes('enable_network: false'))
// o programa do aluno roda num Web Worker: laço infinito não trava a página e "Parar" encerra o worker
assert.ok(client.includes('new Worker(new URL("./worker.js", import.meta.url), { type: "module" })'))
assert.ok(client.includes('worker.terminate()'))
assert.ok(worker.includes('need-input'))

console.log('Terminal usa executor local em Web Worker, reserva protegida no servidor, estado seguro e nomes acessíveis.')
