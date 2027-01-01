// Gasto do banco e da hospedagem: o que protege a cota grátis numa turma grande.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
const dir = path.dirname(fileURLToPath(import.meta.url)), PORT = 8983, BASE = `http://localhost:${PORT}`
for (const k of ['KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN']) delete process.env[k]
Object.assign(process.env, { SUPABASE_URL: BASE, SUPABASE_SERVICE_ROLE_KEY: 'f', TEACHER_PASSWORD: 'senha-teste', FAKE_SUPABASE_PORT: String(PORT) })
const fake = spawn('node', [path.join(dir, 'fake-supabase-server.mjs')], { env: process.env, stdio: ['ignore', 'pipe', 'inherit'] })
process.on('exit', () => fake.kill())
await new Promise(r => fake.stdout.once('data', r))
const url = pathToFileURL(path.join(dir, '../../api/kv.js')).href
const { default: A, normalizaRev } = await import(url)
const { default: B } = await import(`${url}?outra-instancia`) // memória separada, como na hospedagem
const pede = async (h, body, ip = '10.0.0.7') => {
  const r = { status(c) { r.c = c; return r }, json(o) { r.b = o; return r } }
  await h({ method: 'POST', body, headers: { 'x-forwarded-for': ip }, socket: {} }, r)
  assert.ok(!r.c || r.c === 200, `${body.action}: ${r.c} ${JSON.stringify(r.b)}`); return r.b
}
const gasto = async f => { await fetch(`${BASE}/__zerar`, { method: 'POST' }); await f(); return (await fetch(`${BASE}/__stats`)).json() }
const auth = 'senha-teste', key = 'student:matutino:Aluno_Ficticio', ficha = key.replace('student:', 'student-summary:')
const perfil = { name: 'Aluno Ficticio', shift: 'matutino', lastSeen: 1000, phase: 'coding', nyxPoints: 5, code: 'Console.WriteLine("olá, {0}");\n'.repeat(1500) }

// 1. perfil grande salva de novo (o perfil inteiro ia no endereço da consulta e era recusado)
assert.ok(JSON.stringify(perfil).length > 40000)
await pede(A, { action: 'set', key, value: JSON.stringify(perfil) })
const salvo = await pede(A, { action: 'set', key, value: JSON.stringify({ ...perfil, nyxPoints: 6, birthDate: '2000-01-01' }) })
assert.ok(salvo.ok && salvo.rev); assert.deepEqual(salvo.removed, ['birthDate'])
console.log('✅ perfil grande salva mais de uma vez')

// 2. gravação em outra instância não é desfeita por uma cópia velha em memória
await pede(B, { action: 'set_attendance', key, date: '2026-09-22', status: 'absent', auth })
const s2 = await pede(A, { action: 'set', key, value: JSON.stringify({ ...perfil, nyxPoints: 7 }) })
assert.equal(s2.patch.attendance['2026-09-22'], 'absent')
const lido = JSON.parse((await pede(B, { action: 'get', key })).value)
assert.equal(lido.nyxPoints, 7); assert.equal(lido.attendance['2026-09-22'], 'absent')
console.log('✅ correção da chamada feita em outra instância continua valendo')

// 3. nada mudou: nem o servidor nem o navegador recebem o perfil de novo
const l1 = await pede(A, { action: 'mget', keys: [key, 'exam:config:matutino'] })
assert.equal(JSON.parse(l1.values[key]).nyxPoints, 7); assert.equal(l1.values['exam:config:matutino'], null)
let l2; const g = await gasto(async () => { l2 = await pede(B, { action: 'mget', keys: [key], revs: l1.revs }) })
assert.deepEqual(l2.same, [key]); assert.ok(!(key in l2.values)); assert.ok(g.bytesLidos < 400 && g.consultas === 1, JSON.stringify(g))
await pede(A, { action: 'set', key, value: JSON.stringify({ ...perfil, nyxPoints: 8 }) })
const l3 = await pede(B, { action: 'mget', keys: [key], revs: l1.revs })
assert.equal(JSON.parse(l3.values[key]).nyxPoints, 8); assert.equal(l3.same.length, 0)
console.log('✅ lote só devolve o que mudou')

// 4. a versão conhecida não fura a proteção de chaves do professor
await pede(A, { action: 'set', key: 'teacherreminders:main', value: '[]', auth })
const p = await pede(A, { action: 'mget', keys: ['teacherreminders:main'], lists: ['support:', 'student:'] })
assert.deepEqual(p.denied, ['teacherreminders:main']); assert.ok(!p.values['teacherreminders:main'] && !p.revs['teacherreminders:main'])
assert.ok(!p.lists); console.log('✅ chaves e listas protegidas continuam protegidas')

// 5. aluno parado: só o "visto por último" da ficha muda
const antes = Date.now()
assert.equal((await pede(B, { action: 'mget', keys: ['x:y'], presence: key })).presence, true)
const f = JSON.parse((await pede(A, { action: 'get', key: ficha })).value)
assert.ok(f.lastSeen >= antes); assert.equal(f.nyxPoints, 8)
assert.equal((await pede(A, { action: 'mget', keys: ['x:y'], presence: 'student:matutino:Nao_Existe' })).presence, false)
console.log('✅ sinal de presença atualiza só a ficha pequena')

// 6. listas: chaves difíceis, final pedido e releitura barata
await pede(A, { action: 'set', key: 'checkin:matutino:Ana_(Bia),_C:2026-10-01', value: '{"mood":"bem"}' })
await pede(A, { action: 'set', key: 'checkin:matutino:Ana_(Bia),_C:2026-10-02', value: '{"mood":"ok"}' })
const dia = await pede(B, { action: 'list_with_values', prefix: 'checkin:', suffix: ':2026-10-02', auth })
assert.deepEqual(dia.items.map(i => i.value), ['{"mood":"ok"}'])
const par = await pede(B, { action: 'mget', keys: ['checkin:matutino:Ana_(Bia),_C:2026-10-01', 'sem"aspas'] })
assert.equal(par.values['checkin:matutino:Ana_(Bia),_C:2026-10-01'], '{"mood":"bem"}'); assert.equal(par.values['sem"aspas'], null)
await pede(B, { action: 'list_with_values', prefix: 'student:' })
const relida = await gasto(() => pede(B, { action: 'list_with_values', prefix: 'student:' }))
assert.ok(relida.bytesLidos < 400, JSON.stringify(relida)); console.log('✅ listas só buscam o que mudou')

// 7. parceiro novo aparece na hora para quem gravou
await pede(A, { action: 'mget', keys: ['x:y'], lists: ['partner:matutino:'] })
await pede(A, { action: 'set', key: 'partner:matutino:Ana', value: '{"helped":"Ana"}' })
assert.equal((await pede(A, { action: 'mget', keys: ['x:y'], lists: ['partner:matutino:'] })).lists['partner:matutino:'].length, 1)
await pede(A, { action: 'delete', key: 'partner:matutino:Ana' })
assert.equal((await pede(A, { action: 'mget', keys: ['x:y'], lists: ['partner:matutino:'] })).lists['partner:matutino:'].length, 0)

// 8. consultas automáticas do painel não enchem o registro de ações; mudanças entram sempre
for (let i = 0; i < 10; i++) await pede(A, { action: 'lobby_list', auth })
for (let i = 0; i < 2; i++) await pede(A, { action: 'set', key: 'kbdlock:matutino', value: String(i), auth })
const log = (await pede(A, { action: 'get_admin_log', auth })).actions
assert.equal(log.filter(e => e.action === 'lobby_list').length, 1); assert.equal(log.filter(e => e.key === 'kbdlock:matutino').length, 2)
console.log('✅ registro de ações guarda mudanças, não consultas automáticas')

assert.equal(normalizaRev('2026-10-01T12:00:00.120000Z'), normalizaRev('2026-10-01T12:00:00.12+00:00'))
assert.notEqual(normalizaRev('2026-10-01T12:00:00.120001Z'), normalizaRev('2026-10-01T12:00:00.12+00:00'))
console.log('=== ECONOMIA SUPABASE: ok ==='); process.exit(0)
