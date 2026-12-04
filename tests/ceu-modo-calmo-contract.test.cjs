const assert = require('node:assert/strict')
const fs = require('node:fs')

const css = fs.readFileSync('src/ceu.css', 'utf8')
// o céu é montado fora do container que recebe .calm (main.jsx), então a regra olha a página toda
assert.ok(css.includes('body:has(.calm) .estrela-brilho { animation: none !important; }'), 'modo calmo para as estrelas')
assert.ok(css.includes('@media (prefers-reduced-motion: reduce) { .estrela-brilho { animation: none !important; } }'))

console.log('Céu noturno respeita o modo calmo e a preferência de menos movimento.')
