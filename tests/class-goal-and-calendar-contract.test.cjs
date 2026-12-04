const assert = require('node:assert/strict')
const fs = require('node:fs')

const app = fs.readFileSync('src/App.jsx', 'utf8')

// meta da turma: a soma é refeita do zero a cada leitura (renomeado/movido/apagado sai da conta)
// e a lista completa é relida de tempos em tempos para conferir alunos antigos sem resumo
assert.ok(!app.includes('const pointsByName = new Map();'), 'a soma não pode acumular nomes antigos num mapa que nunca encolhe')
assert.ok(app.includes('points = new Map(legacy.map(n => [n, fullPoints.get(n)]));'))
assert.ok(app.includes('Date.now() - lastFull > 10 * 60 * 1000'))
assert.ok(app.includes('if (!all.length && fullPoints) return;'), 'releitura completa que falha não pode trocar o total por uma foto antiga')

// calendário: dia tirado à mão pelo professor não volta sozinho na próxima atualização
assert.ok(app.includes('const removedClassDaysRef = useRef(new Set());'))
assert.ok(app.includes('removedClassDaysRef.current.has(`${turmaId}|${tk}`)'))
assert.ok(app.includes('if (has) removedClassDaysRef.current.add('))

console.log('Meta da turma recalcula do zero e o calendário respeita o dia removido pelo professor.')

// página inicial: o tour sempre volta para a tela da aula (os passos apontam para o editor)
assert.ok(app.includes('useEffect(() => { if (tourStep >= 0) setStudentView("aula"); }, [tourStep]);'))
assert.ok(app.indexOf('const [tourStep, setTourStep]') < app.indexOf('if (tourStep >= 0) setStudentView("aula")'), 'o efeito vem depois da declaração de tourStep')
