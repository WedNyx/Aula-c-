const assert = require('node:assert/strict')
const fs = require('node:fs')

// a versão da plataforma mora em três lugares; toda PR que muda a versão precisa mudar os três
const releases = fs.readFileSync('src/releases.js', 'utf8')
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'))
const lock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8'))

const first = releases.match(/export const RELEASES = \[\s*\{\s*version:\s*'([^']+)'/)
assert.ok(first, 'a primeira entrada de RELEASES precisa ter version')
const current = first[1]
assert.equal(pkg.version, current, 'package.json com a mesma versão da novidade mais recente')
assert.equal(lock.version, current, 'package-lock.json (topo) com a mesma versão')
assert.equal(lock.packages[''].version, current, 'package-lock.json (pacote raiz) com a mesma versão')

// versões em ordem decrescente e sem repetição
const all = [...releases.matchAll(/\{\s*version:\s*'([^']+)'/g)].map(m => m[1])
const num = v => v.split('.').map(Number)
for (let i = 1; i < all.length; i++) {
  const [a, b] = [num(all[i - 1]), num(all[i])]
  const cmp = a[0] - b[0] || a[1] - b[1] || a[2] - b[2]
  assert.ok(cmp > 0, `versões em ordem decrescente: ${all[i - 1]} deveria ser maior que ${all[i]}`)
}

console.log(`Versão ${current} igual em releases.js, package.json e package-lock.json.`)
