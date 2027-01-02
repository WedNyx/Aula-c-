import { mesclar } from './lib/mesclar.ts'
import { DEFAULT_TURMAS } from './lib/shifts.ts'

const PREFIX = 'student:'
const STUDENT_SUMMARY_PREFIX = 'student-summary:'
const TEACHER_META_KEY = 'teachermeta:main'
const TEACHER_NOTES_KEY = 'teachernotes:main'
const TEACHER_REMINDERS_KEY = 'teacherreminders:main'
const CLASS_REMINDERS_KEY = 'classreminders:main'

// Sala de Embarque: o aluno só recebe acesso ao painel depois que o professor
// abre a turma ou libera seu perfil individualmente.
export async function joinClassroomLobby(turmaId, studentName, avatar) {
  return kvCall({ action: 'lobby_join', turmaId, studentName, avatar })
}

export async function leaveClassroomLobby(turmaId, studentName) {
  try { return await kvCall({ action: 'lobby_leave', turmaId, studentName }) }
  catch { return { ok: false } }
}

export async function getClassroomLobby(auth) {
  return kvCall({ action: 'lobby_list', auth })
}

export async function setClassroomLobbyGate(turmaId, open, auth) {
  return kvCall({ action: 'lobby_set_gate', turmaId, open: !!open, auth })
}

export async function grantClassroomLobbyStudent(turmaId, studentName, auth) {
  return kvCall({ action: 'lobby_grant', turmaId, studentName, auth })
}

export async function purgeStudentCpfs(auth) {
  return kvCall({ action: 'purge_student_cpfs', auth })
}

// ─── leitura em lote (mget) ──────────────────────────────────────────────────────────────────
// A tela do aluno fazia ~180 requisições por minuto, quase todas um 'get' de uma chave só. Agora a
// batida busca todas as chaves de uma vez (prefetchKeys) e guarda o resultado por alguns segundos;
// os 'get' sem senha dessas chaves são respondidos daqui, sem rede. Qualquer gravação ou remoção
// feita por esta aba apaga a cópia da chave na hora, então ninguém lê de volta um valor velho que
// ela mesma acabou de mudar. Se o lote falhar, nada muda: cada 'get' vai ao servidor como antes.
const batchCache = new Map() // chave -> { value, until }
let batchSupported = true
// contador de gravações: cada gravação (no envio E na resposta) marca a chave/prefixo com um
// número novo; um lote que começou antes dessa marca não pode guardar aquela chave, senão traria
// de volta o valor de antes do salvamento
let writeGen = 0
const keyWriteGen = new Map()
const prefixWriteGen = new Map()
function writtenSince(key, gen) {
  if ((keyWriteGen.get(key) || 0) > gen) return true
  for (const [prefix, g] of prefixWriteGen) if (g > gen && key.startsWith(prefix)) return true
  return false
}

// Última versão recebida de cada chave. O lote manda essas versões e o servidor só devolve o conteúdo
// do que mudou ("same" = continua igual), então um aluno parado quase não gasta cota do banco.
const conhecidas = new Map() // chave -> { rev, value }
const listasDoLote = new Map() // prefixo -> { items, until }

function cachedGet(body) {
  if (body.action === 'list_with_values' && body.cached) {
    const lista = listasDoLote.get(body.prefix)
    return lista && lista.until >= Date.now() ? { items: lista.items } : null
  }
  if (body.action !== 'get' || body.auth || body.fresh || !batchCache.size) return null
  const hit = batchCache.get(body.key)
  if (!hit) return null
  if (hit.until < Date.now()) { batchCache.delete(body.key); return null }
  return { value: hit.value }
}

function forgetCached(body) {
  writeGen++
  if (body.key) keyWriteGen.set(body.key, writeGen)
  if (body.prefix && body.action !== 'list_with_values') prefixWriteGen.set(body.prefix, writeGen)
  if (body.action !== 'list_with_values') {
    const alvo = String(body.key || body.prefix || '')
    for (const p of [...listasDoLote.keys()]) if (alvo.startsWith(p) || (body.prefix && p.startsWith(alvo))) listasDoLote.delete(p)
  }
  if (!batchCache.size) return
  if (body.key) batchCache.delete(body.key)
  if (body.prefix && body.action !== 'list_with_values') {
    for (const k of [...batchCache.keys()]) if (k.startsWith(body.prefix)) batchCache.delete(k)
  }
}

// ttlMs: por quanto tempo as chaves valem sem nova consulta. Opções:
//   ttlLongo + longas: chaves que têm um relógio próprio na tela e precisam durar até o próximo lote
//   lists: { prefixo: ttl } listas que vão junto; presence: avisa que este aluno continua na sala
// Devolve false se o lote falhou, ou { presence } com a resposta do servidor ao sinal de presença.
//   codigo: código do aluno ainda não salvo, que pega carona no lote (a resposta volta em "codigo")
const CHAVES_POR_LOTE = 40 // teto do servidor: acima disso ele recusava o pedido inteiro
export async function prefetchKeys(keys, ttlMs, { longas = [], ttlLongo = ttlMs, lists = {}, presence, codigo } = {}) {
  const unique = [...new Set(keys.filter(Boolean))]
  const nomesDasListas = Object.keys(lists)
  if (unique.length > CHAVES_POR_LOTE || nomesDasListas.length > 12) {
    const partes = Math.max(Math.ceil(unique.length / CHAVES_POR_LOTE), Math.ceil(nomesDasListas.length / 12))
    const respostas = await Promise.all(Array.from({ length: partes }, (_, i) => prefetchKeys(
      unique.length > i * CHAVES_POR_LOTE ? unique.slice(i * CHAVES_POR_LOTE, (i + 1) * CHAVES_POR_LOTE) : unique.slice(0, 1), ttlMs,
      { longas, ttlLongo, lists: Object.fromEntries(nomesDasListas.slice(i * 12, (i + 1) * 12).map(p => [p, lists[p]])), ...(i ? {} : { presence, codigo }) })))
    return respostas.every(Boolean) && respostas[0]
  }
  if (!batchSupported || !unique.length) return false
  const startGen = writeGen
  const revs = {}
  for (const k of unique) if (conhecidas.has(k)) revs[k] = conhecidas.get(k).rev
  const enviadas = new Map(unique.filter(k => revs[k]).map(k => [k, conhecidas.get(k).value]))
  const prefixos = Object.keys(lists)
  try {
    const r = await kvCall({ action: 'mget', keys: unique, ...(enviadas.size ? { revs } : {}), ...(prefixos.length ? { lists: prefixos } : {}), ...(presence ? { presence } : {}), ...(codigo ? { codigo } : {}) })
    const agora = Date.now()
    const values = { ...(r?.values || {}) }
    for (const k of r?.same || []) if (enviadas.has(k)) values[k] = enviadas.get(k)
    // o servidor guardou o código que foi junto: a cópia daqui recebe só essa parte
    if (codigo && r?.codigo?.encaixa && values[codigo.key]) {
      const files = r.codigo.files || codigo.files
      values[codigo.key] = JSON.stringify({ ...JSON.parse(values[codigo.key]), files, code: files[0]?.code || '', codeAt: r.codigo.at, codeVersaoAt: r.codigo.versaoAt })
    }
    for (const k of unique) {
      if (!Object.hasOwn(values, k) || writtenSince(k, startGen)) continue
      batchCache.set(k, { value: values[k], until: agora + (longas.includes(k) ? ttlLongo : ttlMs) })
      if (r?.revs?.[k]) conhecidas.set(k, { rev: r.revs[k], value: values[k] })
      else conhecidas.delete(k)
    }
    for (const p of prefixos) {
      if (r?.lists?.[p] && ![...keyWriteGen].some(([k, g]) => g > startGen && k.startsWith(p))) listasDoLote.set(p, { items: r.lists[p], until: agora + lists[p] })
    }
    return { presence: r?.presence, codigo: r?.codigo }
  } catch (e) {
    // servidor ainda sem 'mget' (deploy antigo em cache): para de tentar nesta aba
    if (/KV error 400|KV error 404/.test(String(e?.message))) batchSupported = false
    return false
  }
}

export function clearBatchCache() { batchCache.clear(); conhecidas.clear(); listasDoLote.clear() }
// só para os testes: o mesmo caminho de leitura/gravação que o app usa
export const __kvForTests = (body) => kvCall(body)

// chaves que mudam pelo professor e precisam chegar rápido (teclado travado, resumo, status da IA,
// lembretes). Cada uma tem um relógio próprio na tela, que lê o que a batida trouxe
export function studentFastKeys(shift) {
  return [
    keyboardLockKeyFor(shift), musicLockKeyFor(shift), resumoTriggerKeyFor(shift), CLASS_REMINDERS_KEY, quizRoomKeyFor(shift),
    AI_HEALTH_KEY, aiHealthProviderKey('gemini'), aiHealthProviderKey('nvidia'), aiHealthProviderKey('laguna'),
  ]
}

// tudo o que a batida do aluno lê (incluindo as três leituras do salvamento) + as chaves rápidas
export function studentTickKeys(shift, name) {
  return [
    ...studentFastKeys(shift),
    resetFlagKey(null), resetFlagKey(shift), nudgeKeyFor(shift, name),
    `exam:config:${shift || 'all'}`, 'exam:config:all', accessModeKeyFor(shift, name),
    NYX_LOCKS_KEY, bossKeyFor(shift), tourneyKeyFor(shift), TEACHER_META_KEY,
    inspectionKeyFor(shift, name), teacherCodeKey(shift), kbLaunchKeyFor(shift, name),
    supportKeyFor(shift, name), kickKeyFor(shift, name), scoreFixKeyFor(shift, name),
    codeSendKeyFor(shift, name), nameToKey(shift, name),
  ]
}

// as três leituras que todo salvamento faz antes de gravar (ver persist em App.jsx)
export function studentSaveKeys(shift, name) {
  return [nameToKey(shift, name), TEACHER_META_KEY, inspectionKeyFor(shift, name)]
}
export function studentKey(shift, name) { return nameToKey(shift, name) }
export const partnerListPrefix = (shift) => `${PARTNER_PREFIX}${shift || 'sem-turno'}:`
export const CLASS_POINTS_PREFIX = STUDENT_SUMMARY_PREFIX

// o que o painel do professor acompanha o tempo todo e não precisa de senha: vai num pedido só
export function teacherPanelKeys(turmaIds) {
  return [
    ...turmaIds.map(keyboardLockKeyFor), CLASS_REMINDERS_KEY,
    AI_HEALTH_KEY, aiHealthProviderKey('gemini'), aiHealthProviderKey('nvidia'), aiHealthProviderKey('laguna'),
  ]
}

async function kvCall(body) {
  const cached = cachedGet(body)
  if (cached) return cached
  const isWrite = body.action !== 'get' && body.action !== 'mget'
  if (isWrite) forgetCached(body)
  let resp
  try {
    resp = await fetch('/api/kv', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  } finally {
    // marca de novo quando a gravação termina: um lote que saiu enquanto ela viajava também
    // pode ter lido o valor antigo
    if (isWrite) forgetCached(body)
  }
  if (!resp.ok) {
    // tenta trazer o texto do erro que veio no corpo da resposta (ex: mensagem de cota do
    // Supabase) além do status — ajuda o diagnóstico a identificar a causa real, não só o número
    let detail = '', serverMessage = ''
    try { const corpo = await resp.json(); detail = corpo?.error || ''; serverMessage = corpo?.message || '' } catch {}
    throw Object.assign(new Error(`KV error ${resp.status}${detail ? `: ${detail}` : ''}`), { serverMessage })
  }
  const r = await resp.json()
  // leitura direta: a cópia do lote passa a valer isto, senão a próxima leitura traria o valor velho de volta
  // (o teclado liberado travava de novo até a batida seguinte)
  if (body.action === 'get' && body.fresh && !body.auth) {
    const copia = batchCache.get(body.key)
    if (copia) { keyWriteGen.set(body.key, ++writeGen); copia.value = r?.value ?? null }
  }
  return r
}

// tenta de novo (com uma pequena espera crescente) antes de desistir de verdade — uma falha
// passageira de rede (ex: wifi da sala oscilando bem na hora do envio) não pode derrubar a entrega
// na primeira tentativa sem nenhuma segunda chance. Usado nos pontos mais sensíveis a essa falha
// passageira: entrega de resumo pra turma/aluno (setScoreFix, setResumoTrigger) — os mesmos que já
// tinham exatamente esse problema (sem retry nenhum e sem nem avisar quando falhava de verdade).
async function kvCallWithRetry(body, attempts = 3, delayMs = 500) {
  let lastError
  for (let i = 0; i < attempts; i++) {
    try { return await kvCall(body) }
    catch (e) { lastError = e; if (i < attempts - 1) await new Promise(r => setTimeout(r, delayMs * (i + 1))) }
  }
  throw lastError
}

// ── ler para depois salvar por cima ──
// Uma leitura que falha não é uma lista vazia: tratar como vazia e salvar depois apagaria tudo.
// Enquanto a primeira leitura não der certo, o salvamento dessa chave é recusado (devolve false).
const lidas = new Set(), semLeitura = new Set()
async function lerParaEditar(key, { auth, insistir = false } = {}) {
  for (;;) {
    try {
      const { value } = await kvCall({ action: 'get', key, auth })
      lidas.add(key); semLeitura.delete(key)
      return value ?? null
    } catch (e) {
      if (!lidas.has(key)) semLeitura.add(key)
      if (!insistir) throw e
      await new Promise(resolve => setTimeout(resolve, 4000))
    }
  }
}

function safeName(name) {
  return String(name || '').trim().replace(/\s+/g, '_').replace(/["'\/\\:]/g, '')
}

function nameToKey(shift, name) {
  return `${PREFIX}${shift || 'sem-turno'}:${safeName(name)}`
}

function nudgeKeyFor(shift, name) {
  return `nudge:${shift || 'sem-turno'}:${safeName(name)}`
}

function teacherCodeKey(shift) {
  return `teachercode:${shift || 'matutino'}`
}

const DUEL_PREFIX = 'duel:'
function duelKeyFor(shift, nameA, nameB) {
  const [x, y] = [safeName(nameA), safeName(nameB)].sort()
  return `${DUEL_PREFIX}${shift || 'sem-turno'}:${x}__${y}`
}

function resetFlagKey(shift) {
  return shift ? `classroom_reset_flag:${shift}` : 'classroom_reset_flag'
}

export async function saveStudent(shift, name, data) {
  return (await saveStudentComResposta(shift, name, data)).ok
}
// devolve também o que o servidor decidiu sobre o código (ver decideCodigo em api/kv.js)
export async function saveStudentComResposta(shift, name, data) {
  try {
    const key = nameToKey(shift, name)
    const r = await kvCall({ action: 'set', key, value: JSON.stringify(data) })
    // o servidor diz a versão nova e só o que ele guardou de diferente: a próxima batida não precisa
    // baixar de volta o perfil que acabou de sair daqui
    if (r.ok === true && r.rev) {
      const guardado = { ...JSON.parse(JSON.stringify(data)), ...(r.patch || {}) }
      for (const campo of r.removed || []) delete guardado[campo]
      conhecidas.set(key, { rev: r.rev, value: JSON.stringify(guardado) })
    }
    return { ok: r.ok === true, codigo: r.codigo }
  } catch { return { ok: false } }
}
// salva só o código, na hora. "saindo" deixa o navegador terminar o envio mesmo com a aba fechando
export async function saveCodeNow(shift, name, codigo, { saindo = false } = {}) {
  const body = { action: 'save_code', key: nameToKey(shift, name), codigo }
  const texto = JSON.stringify(body)
  forgetCached(body)
  try {
    // o navegador só aceita terminar depois pedidos de até 64 KB
    const resp = await fetch('/api/kv', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: texto, ...(saindo && new Blob([texto]).size < 60000 ? { keepalive: true } : {}) })
    return resp.ok ? (await resp.json()).codigo || null : null
  } catch { return null }
  finally { forgetCached(body) }
}
const versoesKeyFor = (shift, name) => `versoes:${shift || 'sem-turno'}:${safeName(name)}`
// versões anteriores do código, da mais nova para a mais velha. null = não deu para ler
export async function getCodeVersions(shift, name) {
  try {
    const r = await kvCall({ action: 'get', key: versoesKeyFor(shift, name), fresh: true })
    const lista = r.value ? JSON.parse(r.value) : []
    return Array.isArray(lista) ? lista.filter(v => Array.isArray(v?.files) && v.files.length) : []
  } catch { return null }
}
// renomear/mudar de turma: as versões acompanham o aluno (chamar antes de apagar o perfil antigo)
export async function moveCodeVersions(de, para, auth) {
  try {
    const { value } = await kvCall({ action: 'get', key: versoesKeyFor(de.shift, de.name), fresh: true })
    if (value) await kvCall({ action: 'set', key: versoesKeyFor(para.shift, para.name), value, auth })
  } catch { /* sem as versões antigas o aluno continua com o código atual */ }
}

// strict: lança o erro em vez de devolver null, para quem precisa separar "sem conexão" de "não existe"
export async function getStudent(shift, name, auth, strict = false) {
  try {
    const r = await kvCall({ action: 'get', key: nameToKey(shift, name), auth })
    return r.value ? JSON.parse(r.value) : null
  } catch (error) { if (strict) throw error; return null }
}

export async function setNudge(shift, name, text, auth) {
  try {
    const r = await kvCall({ action: 'set', key: nudgeKeyFor(shift, name), value: JSON.stringify({ text, at: Date.now() }), auth })
    return r.ok === true
  } catch { return false }
}

export async function getNudge(shift, name) {
  try {
    const r = await kvCall({ action: 'get', key: nudgeKeyFor(shift, name) })
    return r.value ? JSON.parse(r.value) : null
  } catch { return null }
}

// ── modo guiado (acessibilidade): flag por aluno, ligada pelo professor — fica numa chave separada
// para o heartbeat do aluno (que resalva o registro inteiro a cada poucos segundos) nunca sobrescrever
// uma mudança feita pelo professor enquanto a aba do aluno já está aberta ──
function accessModeKeyFor(shift, name) {
  return `accessmode:${shift || 'sem-turno'}:${safeName(name)}`
}
export async function getAccessMode(shift, name) {
  try {
    const r = await kvCall({ action: 'get', key: accessModeKeyFor(shift, name) })
    return r.value === '1'
  } catch { return false }
}
export async function setAccessMode(shift, name, value, auth) {
  try {
    const r = await kvCall({ action: 'set', key: accessModeKeyFor(shift, name), value: value ? '1' : '0', auth })
    return r.ok === true
  } catch { return false }
}

// ── perfis de apoio (educação inclusiva): flags por aluno, ligadas pelo professor ──
// sensorial = modo calmo (sem sons/festa) · foco = esconde ranking/loja/duelos ·
// leitura = texto mais espaçado · ritmo = atividade reduzida (4 questões diretas)
function supportKeyFor(shift, name) {
  return `support:${shift || 'sem-turno'}:${safeName(name)}`
}
export async function getSupport(shift, name, opcoes) {
  try {
    const value = await lerParaEditar(supportKeyFor(shift, name), opcoes)
    return value ? JSON.parse(value) : {}
  } catch { return {} }
}
export async function setSupport(shift, name, flags, auth) {
  if (semLeitura.has(supportKeyFor(shift, name))) return false
  try {
    const r = await kvCall({ action: 'set', key: supportKeyFor(shift, name), value: JSON.stringify(flags || {}), auth })
    return r.ok === true
  } catch { return false }
}
// ── chefão da turma (evento do telão): a turma causa "dano" ganhando pontos. Cada turma tem seu
// próprio chefão — duas turmas do mesmo turno podem ter uma partida independente rolando ao mesmo
// tempo, uma não vê nem interfere na da outra ──
const BOSS_KEY = 'boss:config'
const bossKeyFor = (turmaId) => `${BOSS_KEY}:${turmaId || 'sem-turno'}`
export async function getBoss(turmaId) {
  try {
    const r = await kvCall({ action: 'get', key: bossKeyFor(turmaId) })
    return r.value ? JSON.parse(r.value) : null
  } catch { return null }
}
export async function setBoss(turmaId, state, auth) {
  try {
    const r = await kvCall({ action: 'set', key: bossKeyFor(turmaId), value: JSON.stringify(state), auth })
    return r.ok === true
  } catch { return false }
}
export async function clearBoss(turmaId, auth) {
  try { await kvCall({ action: 'delete', key: bossKeyFor(turmaId), auth }) } catch {}
}

// ── teclado travado da turma: um clique do professor congela o editor de código de todo mundo
// daquela turma (ex: pra pedir atenção durante uma explicação) — cada turma trava/libera
// independente das outras, mesmo padrão do chefão/torneio acima ──
const keyboardLockKeyFor = (turmaId) => `kbdlock:${turmaId || 'sem-turno'}`
// fresh: ignora o cache do lote (usado enquanto está travado, pra liberar rápido)
export async function getKeyboardLock(turmaId, { fresh = false } = {}) {
  try {
    const r = await kvCall({ action: 'get', key: keyboardLockKeyFor(turmaId), ...(fresh ? { fresh: true } : {}) })
    return r.value === '1'
  } catch { return false }
}
export async function setKeyboardLock(turmaId, value, auth) {
  try {
    const r = await kvCall({ action: 'set', key: keyboardLockKeyFor(turmaId), value: value ? '1' : '0', auth })
    return r.ok === true
  } catch { return false }
}

// ── resumo liberado pela turma HOJE: o professor clica em "Meu código" e todo aluno conectado que
// já tem código escrito e ainda está na fase "coding" tem a aula finalizada sozinho (mesma coisa
// que "Salvar e Finalizar Aula", só que sem precisar clicar) — a chave guarda a DATA liberada
// (não um booleano), então continua valendo o dia inteiro pra quem entra depois do clique também ──
// desde que o professor passou a gerar o resumo no próprio painel (a partir do código QUE ELE
// escreveu, já que os alunos só copiam), a chave guarda um objeto { date, resumo } em vez de só a
// data crua — "resumo" é o mesmo pra turma inteira, enviado pronto em vez de cada aluno pedir o
// dele pro Nyx. getResumoTrigger ainda entende o formato antigo (string crua, sem resumo) por
// compatibilidade com qualquer gatilho que já estivesse salvo antes dessa mudança.
const resumoTriggerKeyFor = (turmaId) => `resumotrigger:${turmaId || 'sem-turno'}`
export async function getResumoTrigger(turmaId) {
  try {
    const r = await kvCall({ action: 'get', key: resumoTriggerKeyFor(turmaId) })
    if (!r.value) return null
    try {
      const parsed = JSON.parse(r.value)
      if (parsed && typeof parsed === 'object' && parsed.date) return parsed
    } catch {}
    return { date: r.value, resumo: null }
  } catch { return null }
}
export async function setResumoTrigger(turmaId, dateKey, auth, resumo) {
  try {
    const r = await kvCallWithRetry({ action: 'set', key: resumoTriggerKeyFor(turmaId), value: JSON.stringify({ date: dateKey || '', resumo: resumo || null }), auth })
    return r.ok === true
  } catch { return false }
}

// ── 📒 caderno de resumos DO PROFESSOR: quando ele clica em "Gerar resumo", o resumo fica guardado
// aqui (por turma, por dia) ANTES de ir pra qualquer aluno — dá pra revisar antes de enviar. Só
// depois, numa ação separada (enviar pra turma toda ou pra um aluno específico), esse mesmo resumo
// vira o gatilho (setResumoTrigger) e/ou o scoreFix que entrega no Caderno de cada aluno ──
const teacherResumoKeyFor = (turmaId) => `teacherresumo:${turmaId || 'sem-turno'}`
export async function getTeacherResumoHistory(turmaId, strict = false) {
  try {
    const r = await kvCall({ action: 'get', key: teacherResumoKeyFor(turmaId) })
    return r.value ? JSON.parse(r.value) : {}
  } catch (error) { if (strict) throw error; return {} }
}
export async function saveTeacherResumoHistory(turmaId, history, auth) {
  try {
    const r = await kvCallWithRetry({ action: 'set', key: teacherResumoKeyFor(turmaId), value: JSON.stringify(history || {}), auth })
    return r.ok === true
  } catch { return false }
}

// ── "foto" do código do professor no momento do ÚLTIMO resumo gerado (por turma): guarda os
// arquivos de então + em qual dia isso foi, pra da próxima vez saber exatamente o que é código
// NOVO (codeDiffByFile) e o Nyx continuar o resumo a partir de onde parou, em vez de resumir tudo
// de novo do zero a cada clique em "Gerar resumo" — o que também evita respostas gigantes/cortadas
// quando o professor já tem vários arquivos .cs acumulados ──
const teacherResumoSnapshotKeyFor = (turmaId) => `teacherresumosnapshot:${turmaId || 'sem-turno'}`
export async function getTeacherResumoSnapshot(turmaId) {
  try {
    const r = await kvCall({ action: 'get', key: teacherResumoSnapshotKeyFor(turmaId) })
    return r.value ? JSON.parse(r.value) : null
  } catch { return null }
}
export async function saveTeacherResumoSnapshot(turmaId, snapshot, auth) {
  try {
    const r = await kvCall({ action: 'set', key: teacherResumoSnapshotKeyFor(turmaId), value: JSON.stringify(snapshot || null), auth })
    return r.ok === true
  } catch { return false }
}

// 🏟️ torneio da turma (chaveamento no telão): só o professor escreve; os alunos leem no tick
// e respondem gravando a pontuação no PRÓPRIO perfil (tourneyAnswer), que o telão apura. Cada
// turma tem o seu próprio torneio, independente das outras
const TOURNEY_KEY = 'tourney:config'
const tourneyKeyFor = (turmaId) => `${TOURNEY_KEY}:${turmaId || 'sem-turno'}`
export async function getTourney(turmaId) {
  try {
    const r = await kvCall({ action: 'get', key: tourneyKeyFor(turmaId) })
    return r.value ? JSON.parse(r.value) : null
  } catch { return null }
}
export async function setTourney(turmaId, state, auth) {
  try {
    const r = await kvCall({ action: 'set', key: tourneyKeyFor(turmaId), value: JSON.stringify(state), auth })
    return r.ok === true
  } catch { return false }
}
export async function clearTourney(turmaId, auth) {
  try { await kvCall({ action: 'delete', key: tourneyKeyFor(turmaId), auth }) } catch {}
}

// 🎉 quiz estilo Kahoot: temas criados pelo professor (compartilhados, é a biblioteca do professor)
// + a sala ativa (código, pergunta atual, fase) — essa sim, uma por turma, pra duas turmas do
// mesmo turno poderem ter um quiz rodando cada uma ao mesmo tempo sem se misturar.
// Só o professor escreve (prefixo quiz: protegido por senha no servidor); os alunos leem a sala no
// polling e respondem gravando no PRÓPRIO perfil (quizJoin/quizAnswers), que o telão do professor apura
const QUIZ_THEMES_KEY = 'quiz:themes'
const QUIZ_ROOM_KEY = 'quiz:room'
const quizRoomKeyFor = (turmaId) => `${QUIZ_ROOM_KEY}:${turmaId || 'sem-turno'}`
export async function getQuizThemes(opcoes) {
  try {
    const value = await lerParaEditar(QUIZ_THEMES_KEY, opcoes)
    return value ? JSON.parse(value) : []
  } catch { return [] }
}
export async function saveQuizThemes(themes, auth) {
  if (semLeitura.has(QUIZ_THEMES_KEY)) return false
  try {
    const r = await kvCall({ action: 'set', key: QUIZ_THEMES_KEY, value: JSON.stringify(themes || []), auth })
    return r.ok === true
  } catch { return false }
}

// ── turmas: lista de turmas do professor (pode ter mais de uma no mesmo turno, ex: duas de tarde).
// Enquanto essa chave nunca foi escrita (professor nunca abriu a tela de gerenciar turmas), devolve
// DEFAULT_TURMAS (as 2 de sempre) — zero migração, comportamento idêntico a antes dessa feature ──
const TURMAS_KEY = 'turmas:list'
export async function getTurmas(opcoes) {
  try {
    const value = await lerParaEditar(TURMAS_KEY, opcoes)
    return value ? JSON.parse(value) : DEFAULT_TURMAS
  } catch { return DEFAULT_TURMAS }
}
export async function saveTurmas(turmas, auth) {
  if (semLeitura.has(TURMAS_KEY)) return false
  try {
    const r = await kvCall({ action: 'set', key: TURMAS_KEY, value: JSON.stringify(turmas || []), auth })
    return r.ok === true
  } catch { return false }
}
// auth é opcional: sem ela (aluno), o servidor já esconde o campo "correct" das perguntas ainda
// não reveladas — só o professor autenticado enxerga o gabarito completo (ver redactQuizRoom em
// api/kv.js)
// fresh: ignora o cache do lote (quiz rolando, a tela precisa acompanhar o telão a cada 2,5s)
export async function getQuizRoom(turmaId, auth, { fresh = false } = {}) {
  try {
    const r = await kvCall({ action: 'get', key: quizRoomKeyFor(turmaId), auth, ...(fresh ? { fresh: true } : {}) })
    return r.value ? JSON.parse(r.value) : null
  } catch { return null }
}
export async function setQuizRoom(turmaId, state, auth) {
  try {
    const r = await kvCall({ action: 'set', key: quizRoomKeyFor(turmaId), value: JSON.stringify(state), auth })
    return r.ok === true
  } catch { return false }
}
export async function clearQuizRoom(turmaId, auth) {
  try { await kvCall({ action: 'delete', key: quizRoomKeyFor(turmaId), auth }) } catch {}
}

// backup completo: baixa TODAS as chaves do banco (menos as técnicas) num JSON —
// seguro contra acidente e histórico permanente antes de resetar a turma de uma cidade.
// precisa de auth: sem ela, o servidor esconde a data de nascimento dos alunos da resposta
export async function exportAllData(auth) {
  const r = await kvCall({ action: 'list_with_values', prefix: '', auth })
  const data = {}
  for (const item of r.items || []) {
    if (/^(ratelimit:|ai:health)/.test(item.key)) continue // contadores técnicos não interessam
    data[item.key] = item.value
  }
  return data
}

// backup automático agendado — o Vercel Cron dispara sozinho todo dia (veja vercel.json), e o
// professor também pode forçar um na hora aqui. Fica endpoint próprio (/api/backup), não passa
// pelo /api/kv normal.
export async function triggerBackupNow(auth) {
  try {
    const r = await fetch('/api/backup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ auth }) })
    return await r.json()
  } catch (e) { return { ok: false, reason: String(e?.message || e) } }
}
export async function getBackupList(auth) {
  try {
    const r = await fetch(`/api/backup?list=1&auth=${encodeURIComponent(auth || '')}`)
    const d = await r.json()
    return d.backups || []
  } catch { return [] }
}

// 🚨 erro de JS não tratado em qualquer sessão (aluno ou professor) — dispara sozinho (ver App.jsx)
// sem exigir que alguém perceba e avise. Nunca manda código nem dado pessoal, só mensagem/pilha/URL.
// "Falha ao mandar o erro" não pode virar outro erro (senão vira loop) — por isso o catch mudo.
export async function reportClientError({ message, stack, url, role }) {
  try { await kvCall({ action: 'log_error', message, stack, url, role }) } catch {}
}
// só o professor vê o log agregado de erros — ver checagem de senha na própria ação no servidor
export async function getRecentErrors(auth) {
  try {
    const r = await kvCall({ action: 'get_recent_errors', auth })
    return r.errors || []
  } catch { return [] }
}
// log das ações que exigiram a senha do professor (apagar, travar teclado, mudar configuração de
// turma etc.) — dá visibilidade de quando a senha foi usada e pra quê, ver recordAdminAction em api/kv.js
export async function getAdminLog(auth) {
  try {
    const r = await kvCall({ action: 'get_admin_log', auth })
    return r.actions || []
  } catch { return [] }
}

// todos os perfis de apoio de uma vez (pro indicador 💙 nos tiles do monitoramento) — só o
// professor pode listar em massa (o servidor exige a senha pra essa listagem)
export async function listAllSupport(auth) {
  try {
    const r = await kvCall({ action: 'list_with_values', prefix: 'support:', auth })
    const map = {}
    for (const item of r.items || []) {
      const flags = JSON.parse(item.value || '{}')
      map[item.key.replace(/^support:/, '')] = flags // chave: "turno:nome"
    }
    return map
  } catch { return {} }
}

// ── vistoria: libera um aluno específico fora do horário automático da aula ──
function inspectionKeyFor(shift, name) {
  return `inspection:${shift || 'sem-turno'}:${safeName(name)}`
}
export async function getInspection(shift, name) {
  try {
    const r = await kvCall({ action: 'get', key: inspectionKeyFor(shift, name) })
    return r.value === '1'
  } catch { return false }
}
export async function setInspection(shift, name, value, auth) {
  try {
    const r = await kvCall({ action: 'set', key: inspectionKeyFor(shift, name), value: value ? '1' : '0', auth })
    return r.ok === true
  } catch { return false }
}

// ── 🏆 Hall da Fama: uma "placa" por cidade encerrada, visível para os alunos das próximas cidades.
// Cada turma tem o seu — a chave antiga (sem turma, de antes de existir mais de uma turma) fica como
// histórico de matutino/vespertino (as 2 turmas originais, quando encerrar cidade ainda era um
// evento único do sistema inteiro); uma turma criada depois só lê a própria, sem herdar nada ──
const HALL_KEY = 'hall:entries'
const hallKeyFor = (turmaId) => `hall:entries:${turmaId || 'sem-turno'}`
// só as entradas DESTA turma, sem o histórico legado — usado na hora de gravar (pra não duplicar o
// legado a cada cidade nova encerrada); pra EXIBIR pro professor/aluno use getHallOfFame, que já mescla
export async function getOwnHallOfFame(turmaId, strict = false) {
  try {
    const r = await kvCall({ action: 'get', key: hallKeyFor(turmaId) })
    return r.value ? JSON.parse(r.value) : []
  } catch (error) { if (strict) throw error; return [] }
}
// histórico legado (de antes de existir mais de uma turma) — pertence a matutino E vespertino ao
// mesmo tempo, então quem for SOMAR entre várias turmas (ex: /impacto) precisa buscar isso só UMA
// vez à parte (getOwnHallOfFame de cada turma) pra não contar o mesmo histórico em dobro
export async function getLegacyHallOfFame(strict = false) {
  try {
    const legacy = await kvCall({ action: 'get', key: HALL_KEY })
    return legacy.value ? JSON.parse(legacy.value) : []
  } catch (error) { if (strict) throw error; return [] }
}
export async function getHallOfFame(turmaId, strict = false) {
  const own = await getOwnHallOfFame(turmaId, strict)
  if (turmaId !== 'matutino' && turmaId !== 'vespertino') return own
  const legacyEntries = await getLegacyHallOfFame(strict)
  return [...legacyEntries, ...own]
}
export async function saveHallOfFame(turmaId, entries, auth) {
  try {
    const r = await kvCall({ action: 'set', key: hallKeyFor(turmaId), value: JSON.stringify(entries || []), auth })
    return r.ok === true
  } catch { return false }
}

// ── ⌨️ tutorial de teclado: o professor "empurra" a abertura da tela pro aluno específico ──
function kbLaunchKeyFor(shift, name) {
  return `kblaunch:${shift || 'sem-turno'}:${safeName(name)}`
}
export async function setKeyboardLaunch(shift, name, auth) {
  try {
    const r = await kvCall({ action: 'set', key: kbLaunchKeyFor(shift, name), value: String(Date.now()), auth })
    return r.ok === true
  } catch { return false }
}
export async function getKeyboardLaunch(shift, name) {
  try {
    const r = await kvCall({ action: 'get', key: kbLaunchKeyFor(shift, name) })
    return r.value ? parseInt(r.value, 10) : null
  } catch { return null }
}

// ── travas do Nyx acionadas pelo professor no chat (zek / zeker) ──
const NYX_LOCKS_KEY = 'nyxlocks:global'
export async function getNyxLocks() {
  try {
    const r = await kvCall({ action: 'get', key: NYX_LOCKS_KEY })
    return r.value ? JSON.parse(r.value) : { zek: false, zeker: false }
  } catch { return { zek: false, zeker: false } }
}
export async function setNyxLocks(patch, auth) {
  try {
    const cur = await getNyxLocks()
    await kvCall({ action: 'set', key: NYX_LOCKS_KEY, value: JSON.stringify({ ...cur, ...patch, at: Date.now() }), auth })
    return true
  } catch { return false }
}

// ── gestão de alunos pelo professor ──
// nota: patchStudent escreve na MESMA chave que o próprio aluno usa pra salvar o progresso dele
// (student:turno:nome), então essa escrita continua sem exigir senha — do contrário o autosave
// do aluno quebraria. A senha do professor protege as ações que só ELE faz (ver kv.js).
export async function patchStudent(shift, name, patch, auth) {
  try {
    const cur = await getStudent(shift, name, auth)
    if (!cur) return false
    const r = await kvCall({ action: 'set', key: nameToKey(shift, name), value: JSON.stringify({ ...cur, ...patch, ...(patch.files ? {} : { codeAge: null, codeBase: cur.codeAt || 0 }) }), auth }) // sem código no patch, não disputa com o que o aluno está digitando
    return r.ok === true
  } catch { return false }
}

export async function deleteStudentProfile(shift, name, auth) {
  try {
    await kvCall({ action: 'delete', key: nameToKey(shift, name), auth })
    return true
  } catch { return false }
}

// desloga um aluno específico (usado após renomear/mover/excluir para a sessão antiga não recriar o perfil)
function kickKeyFor(shift, name) {
  return `kick:${shift || 'sem-turno'}:${safeName(name)}`
}
export async function setKick(shift, name, auth) {
  try { await kvCall({ action: 'set', key: kickKeyFor(shift, name), value: String(Date.now()), auth }) } catch {}
}
export async function checkKick(shift, name, joinedAt) {
  try {
    const r = await kvCall({ action: 'get', key: kickKeyFor(shift, name) })
    return !!(r.value && parseInt(r.value) > joinedAt)
  } catch { return false }
}

// correção de nota para aluno online (a sessão dele aplica e limpa a flag)
function scoreFixKeyFor(shift, name) {
  return `scorefix:${shift || 'sem-turno'}:${safeName(name)}`
}
// aceita um número (correção de nota da atividade, uso original) ou um objeto
// (ex: { kind:'exam', score } pra devolver pontos da prova, { kind:'exam-appeal-rejected' } pra recusar defesa)
export async function setScoreFix(shift, name, score, auth) {
  try {
    const payload = (score && typeof score === 'object') ? { ...score, at: Date.now() } : { score, at: Date.now() }
    const r = await kvCallWithRetry({ action: 'set', key: scoreFixKeyFor(shift, name), value: JSON.stringify(payload), auth })
    return r.ok === true
  } catch { return false }
}
export async function getScoreFix(shift, name) {
  try {
    const r = await kvCall({ action: 'get', key: scoreFixKeyFor(shift, name) })
    return r.value ? JSON.parse(r.value) : null
  } catch { return null }
}
export async function clearScoreFix(shift, name) {
  try { await kvCall({ action: 'delete', key: scoreFixKeyFor(shift, name) }) } catch {}
}

// ── 😊 check-in emocional: aluno registra como chegou hoje (opcional, dispensável) — o professor
// vê o mapa do dia inteiro como contexto extra pros perfis de apoio, sem exigir senha (o próprio
// aluno escreve sobre si mesmo, igual ao duelo/parceiro) ──
const CHECKIN_PREFIX = 'checkin:'
function checkinKeyFor(shift, name, dateStr) {
  return `${CHECKIN_PREFIX}${shift || 'sem-turno'}:${safeName(name)}:${dateStr}`
}
export async function setCheckin(shift, name, dateStr, mood) {
  try {
    const r = await kvCall({ action: 'set', key: checkinKeyFor(shift, name, dateStr), value: JSON.stringify({ mood, at: Date.now() }) })
    return r.ok === true
  } catch { return false }
}
export async function getCheckin(shift, name, dateStr) {
  try {
    const r = await kvCall({ action: 'get', key: checkinKeyFor(shift, name, dateStr) })
    return r.value ? JSON.parse(r.value) : null
  } catch { return null }
}
// todos os check-ins de uma data, pro painel do professor (chave: "turno:nome") — listagem em
// massa exige a senha do professor (o registro individual de cada aluno continua livre)
export async function listCheckinsForDate(dateStr, auth) {
  try {
    // só os de hoje saem do banco (antes vinham os de todos os dias, e o navegador jogava fora)
    const r = await kvCall({ action: 'list_with_values', prefix: CHECKIN_PREFIX, suffix: `:${dateStr}`, auth })
    const map = {}
    for (const item of r.items || []) {
      if (!item.key.endsWith(`:${dateStr}`)) continue
      const rest = item.key.slice(CHECKIN_PREFIX.length, -(dateStr.length + 1))
      try { map[rest] = JSON.parse(item.value) } catch {}
    }
    return map
  } catch { return {} }
}

export async function setDuel(shift, nameA, nameB, data) {
  try {
    const r = await kvCall({ action: 'set', key: duelKeyFor(shift, nameA, nameB), value: JSON.stringify(data) })
    return r.ok === true
  } catch { return false }
}

export async function getDuel(shift, nameA, nameB) {
  try {
    const r = await kvCall({ action: 'get', key: duelKeyFor(shift, nameA, nameB) })
    return r.value ? JSON.parse(r.value) : null
  } catch { return null }
}

export async function clearDuel(shift, nameA, nameB) {
  try { await kvCall({ action: 'delete', key: duelKeyFor(shift, nameA, nameB) }) } catch {}
}

export async function listDuels(shift) {
  try {
    const r = await kvCall({ action: 'list_with_values', prefix: `${DUEL_PREFIX}${shift || 'sem-turno'}:` })
    return (r.items || [])
      .map(item => { try { return JSON.parse(item.value) } catch { return null } })
      .filter(Boolean)
  } catch { return [] }
}

// ── ⚔️🤝 duelo em dupla (2x2): mesma ideia do duelo 1x1, mas com 4 jogadores — chave pelos 4
// nomes ordenados (não importa quem convidou), sem proteção de senha pelo mesmo motivo do duelo
// normal (cada jogador precisa poder escrever a própria resposta de dentro da sessão dele) ──
const TEAM_DUEL_PREFIX = 'teamduel:'
function teamDuelKeyFor(shift, names) {
  const sorted = (names || []).map(safeName).sort()
  return `${TEAM_DUEL_PREFIX}${shift || 'sem-turno'}:${sorted.join('__')}`
}
export async function setTeamDuel(shift, names, data) {
  try {
    const r = await kvCall({ action: 'set', key: teamDuelKeyFor(shift, names), value: JSON.stringify(data) })
    return r.ok === true
  } catch { return false }
}
export async function getTeamDuel(shift, names) {
  try {
    const r = await kvCall({ action: 'get', key: teamDuelKeyFor(shift, names) })
    return r.value ? JSON.parse(r.value) : null
  } catch { return null }
}
export async function clearTeamDuel(shift, names) {
  try { await kvCall({ action: 'delete', key: teamDuelKeyFor(shift, names) }) } catch {}
}
export async function listTeamDuels(shift) {
  try {
    const r = await kvCall({ action: 'list_with_values', prefix: `${TEAM_DUEL_PREFIX}${shift || 'sem-turno'}:` })
    return (r.items || [])
      .map(item => { try { return JSON.parse(item.value) } catch { return null } })
      .filter(Boolean)
  } catch { return [] }
}

// passa auth quando quem chama precisa da data de nascimento, usada nos documentos da turma
export async function listStudents(auth) {
  try {
    const r = await kvCall({ action: 'list_with_values', prefix: PREFIX, auth })
    return (r.items || [])
      .map(item => { try { return JSON.parse(item.value) } catch { return null } })
      .filter(Boolean)
  } catch { return [] }
}

// Atualização leve do monitoramento: o perfil completo é carregado só na abertura; durante a aula
// trafegam apenas os campos pequenos que mudam ao vivo.
const studentSummariesCache = new Map() // quem pediu -> { at, data, pending }
// cached: serve a cópia que veio no lote da batida (usada só na soma de pontos da turma)
export async function listStudentSummaries(auth, { cached = false, fresh = false } = {}) {
  const now = Date.now()
  if (cached) {
    const lista = cachedGet({ action: 'list_with_values', cached: true, prefix: STUDENT_SUMMARY_PREFIX })
    if (lista) return lista.items.map(item => { try { return JSON.parse(item.value) } catch { return null } }).filter(Boolean)
  }
  // a resposta do professor traz campos que a do aluno não traz: cada um com a sua cópia
  const quem = auth ? `prof:${auth}` : 'aluno'
  const copia = studentSummariesCache.get(quem) || { at: 0, data: [], pending: null }
  studentSummariesCache.set(quem, copia)
  // fresh: nem a cópia de 1,5 s nem um pedido que já estava a caminho servem (pódio do quiz)
  if (!fresh && now - copia.at < 1500) return copia.data
  if (!fresh && copia.pending) return copia.pending
  const pedido = (async () => {
    try {
      const r = await kvCall({ action: 'list_with_values', prefix: STUDENT_SUMMARY_PREFIX, auth })
      const data = (r.items || [])
        .map(item => { try { return JSON.parse(item.value) } catch { return null } })
        .filter(Boolean)
      Object.assign(copia, { at: Date.now(), data })
      return data
    } catch {
      return []
    } finally { if (copia.pending === pedido) copia.pending = null }
  })()
  copia.pending = pedido
  return pedido
}

export async function checkReset(shift, joinedAt) {
  try {
    for (const key of [resetFlagKey(null), resetFlagKey(shift)]) {
      const r = await kvCall({ action: 'get', key })
      if (r.value && parseInt(r.value) > joinedAt) return true
    }
    return false
  } catch { return false }
}

export async function resetAll(shift, auth) {
  try {
    await kvCall({ action: 'set', key: resetFlagKey(shift || null), value: String(Date.now()), auth })
    const studentPrefix = shift ? `${PREFIX}${shift}:` : PREFIX
    const nudgePrefix = shift ? `nudge:${shift}:` : 'nudge:'
    await Promise.all([
      kvCall({ action: 'delete_by_prefix', prefix: studentPrefix, auth }),
      kvCall({ action: 'delete_by_prefix', prefix: nudgePrefix, auth }),
    ])
    await new Promise(r => setTimeout(r, 400))
    await Promise.all([
      kvCall({ action: 'delete_by_prefix', prefix: studentPrefix, auth }),
      kvCall({ action: 'delete_by_prefix', prefix: nudgePrefix, auth }),
    ])
    return true
  } catch { return false }
}

// horário padrão das aulas, informado pelo professor — já vem preenchido de fábrica e vale
// enquanto ele não salvar outro no Calendário (o que ele salvar por cidade sempre vence;
// deixar um campo em branco por lá continua desligando a trava daquele turno)
const DEFAULT_SCHEDULE = {
  matutino:   { start: '09:00', end: '11:50', breakStart: '10:45', breakMin: '15' },
  vespertino: { start: '14:00', end: '16:50', breakStart: '15:45', breakMin: '15' },
}

const META_VAZIA = { city: '', classDays: [], contentNames: {} }
function lerMeta(value) {
  const m = value ? { ...META_VAZIA, ...JSON.parse(value) } : { ...META_VAZIA }
  m.schedule = {
    matutino: { ...DEFAULT_SCHEDULE.matutino, ...((m.schedule || {}).matutino || {}) },
    vespertino: { ...DEFAULT_SCHEDULE.vespertino, ...((m.schedule || {}).vespertino || {}) },
  }
  return m
}

export async function getTeacherMeta() {
  try {
    return lerMeta((await kvCall({ action: 'get', key: TEACHER_META_KEY })).value)
  } catch { return { ...META_VAZIA } } // sem conexão, sem trava — uma queda de rede não pode trancar aluno
}

// ── configurações no painel do professor ──
// Os alunos (músicas da turma) e outro aparelho do professor também mudam este registro. Por isso
// cada salvamento lê o que está no servidor e aplica só o que mudou aqui, um de cada vez.
let metaBase = META_VAZIA // o que o painel tinha na última vez em que combinou com o servidor
let metaFila = Promise.resolve()
const naFila = tarefa => { const p = metaFila.then(tarefa); metaFila = p.catch(() => {}); return p }

/** Lê as configurações para o painel, depois dos salvamentos em andamento. null = sem conexão. */
export function lerMetaDoPainel() {
  return naFila(async () => {
    try { return lerMeta((await kvCall({ action: 'get', key: TEACHER_META_KEY, fresh: true })).value) } catch { return null }
  })
}
/** Avisa que o painel passou a mostrar esta leitura: é contra ela que o próximo salvamento compara. */
export function adotarMetaDoPainel(meta) { metaBase = meta }

export function saveTeacherMeta(meta, auth) {
  return naFila(async () => {
    try {
      const { value } = await kvCall({ action: 'get', key: TEACHER_META_KEY, fresh: true })
      const junto = mesclar(metaBase, meta, value ? JSON.parse(value) : {})
      const result = await kvCall({ action: 'set', key: TEACHER_META_KEY, value: JSON.stringify(junto), auth })
      if (result.ok !== true) return false
      metaBase = meta
      return true
    } catch { return false }
  })
}

// bloco de anotações privado do professor. Tanto a leitura quanto a escrita exigem a senha
// no servidor (api/kv.js), para que observações de aula nunca apareçam para uma sessão de aluno.
export async function getTeacherNotes(auth, opcoes) {
  try {
    const value = await lerParaEditar(TEACHER_NOTES_KEY, { auth, ...opcoes })
    const notes = value ? JSON.parse(value) : []
    return Array.isArray(notes) ? notes : []
  } catch { return [] }
}

export async function saveTeacherNotes(notes, auth) {
  if (semLeitura.has(TEACHER_NOTES_KEY)) return false
  try {
    const r = await kvCall({ action: 'set', key: TEACHER_NOTES_KEY, value: JSON.stringify(notes || []), auth })
    return r.ok === true
  } catch { return false }
}

export async function getTeacherScheduledReminders(auth, strict = false) {
  try {
    const value = await lerParaEditar(TEACHER_REMINDERS_KEY, { auth })
    const reminders = value ? JSON.parse(value) : []
    return Array.isArray(reminders) ? reminders : []
  } catch (error) { if (strict) throw error; return [] }
}

export async function saveTeacherScheduledReminders(reminders, auth) {
  if (semLeitura.has(TEACHER_REMINDERS_KEY)) return false
  try {
    const r = await kvCall({ action: 'set', key: TEACHER_REMINDERS_KEY, value: JSON.stringify(reminders || []), auth })
    return r.ok === true
  } catch { return false }
}

export async function getClassScheduledReminders(strict = false) {
  try {
    const value = await lerParaEditar(CLASS_REMINDERS_KEY)
    const reminders = value ? JSON.parse(value) : []
    return Array.isArray(reminders) ? reminders : []
  } catch (error) { if (strict) throw error; return [] }
}

export async function saveClassScheduledReminders(reminders, auth) {
  if (semLeitura.has(CLASS_REMINDERS_KEY)) return false
  try {
    const r = await kvCall({ action: 'set', key: CLASS_REMINDERS_KEY, value: JSON.stringify(reminders || []), auth })
    return r.ok === true
  } catch { return false }
}

// devolvem { ok, message }: a mensagem do servidor explica por que não deu ("já está na playlist"…)
async function enviaMusica(action, turmaId, studentName, track) {
  try { const r = await kvCall({ action, turmaId, studentName, track }); return { ok: r?.ok === true, message: r?.message || '' } }
  catch (e) { return { ok: false, message: e?.serverMessage || '' } }
}
export const submitMusicSuggestion = (turmaId, studentName, track) => enviaMusica('submit_music_suggestion', turmaId, studentName, track)
export const addClassMusicTrack = (turmaId, studentName, track) => enviaMusica('add_class_music_track', turmaId, studentName, track)

// ── música bloqueada na hora: um clique do professor cala o player da turma inteira, sem mexer na
// permissão nem nas playlists. Devolve null se não deu para saber (a tela mantém o que já sabia)
const musicLockKeyFor = (turmaId) => `musiclock:${turmaId || 'sem-turno'}`
export async function getMusicLock(turmaId, { fresh = false } = {}) {
  try {
    const r = await kvCall({ action: 'get', key: musicLockKeyFor(turmaId), ...(fresh ? { fresh: true } : {}) })
    return r.value === '1'
  } catch { return null }
}
export async function setMusicLock(turmaId, value, auth) {
  try { return (await kvCall({ action: 'set', key: musicLockKeyFor(turmaId), value: value ? '1' : '0', auth })).ok === true }
  catch { return false }
}

export async function listMusicSuggestions(turmaId, auth) {
  try { const r=await kvCall({action:'list_music_suggestions',turmaId,auth}); return Array.isArray(r.items)?r.items:[] }
  catch { return [] }
}

export async function resolveMusicSuggestion(turmaId, id, auth) {
  try { const r=await kvCall({action:'resolve_music_suggestion',turmaId,id,auth}); return r.ok===true }
  catch { return false }
}

export async function saveTeacherCode(files, shift, auth) {
  if (semLeitura.has(teacherCodeKey(shift))) return false
  try {
    const r = await kvCall({ action: 'set', key: teacherCodeKey(shift), value: JSON.stringify({ files, at: Date.now() }), auth })
    return r.ok === true
  } catch { return false }
}

// ── biblioteca de aulas do PROFESSOR: aulas que ele salvou do próprio editor ──
// (chave sob teachercode: → escrita protegida pela senha do professor no servidor)
const TEACHER_LESSONS_KEY = 'teachercode:lessons'
export async function getTeacherLessons(opcoes) {
  try {
    const value = await lerParaEditar(TEACHER_LESSONS_KEY, opcoes)
    return value ? JSON.parse(value) : []
  } catch { return [] }
}
export async function setAttendance(shift, name, date, status, auth) {
  try {
    const r = await kvCall({ action: 'set_attendance', key: nameToKey(shift, name), date, status, auth })
    return r.ok === true
  } catch { return false }
}
export async function saveTeacherLessons(lessons, auth) {
  if (semLeitura.has(TEACHER_LESSONS_KEY)) return false
  try {
    const r = await kvCall({ action: 'set', key: TEACHER_LESSONS_KEY, value: JSON.stringify(lessons || []), auth })
    return r.ok === true
  } catch { return false }
}

export async function getTeacherCode(shift, opcoes) {
  try {
    const value = await lerParaEditar(teacherCodeKey(shift), opcoes)
    return value ? JSON.parse(value) : null
  } catch { return null }
}

// ── envio do código da turma para UM aluno específico, escolhido pelo professor ──
function codeSendKeyFor(shift, name) {
  return `codesend:${shift || 'sem-turno'}:${safeName(name)}`
}
export async function setCodeSend(shift, name, files, auth) {
  try {
    const r = await kvCall({ action: 'set', key: codeSendKeyFor(shift, name), value: JSON.stringify({ files, at: Date.now() }), auth })
    return r.ok === true
  } catch { return false }
}
export async function getCodeSend(shift, name) {
  try {
    const r = await kvCall({ action: 'get', key: codeSendKeyFor(shift, name) })
    return r.value ? JSON.parse(r.value) : null
  } catch { return null }
}

// ── saúde do Nyx (IA): toda chamada de qualquer aluno/professor reporta aqui — o painel do
// professor usa isso pra mostrar "Reconectando Nyx" quando a última chamada de alguém falhou ──
const AI_HEALTH_KEY = 'ai:health'
const aiHealthProviderKey = (provider) => `ai:health:${provider}`
// "provider" é opcional — quando informado, também grava a saúde DAQUELE modelo específico, pro
// indicador do painel do professor mostrar Nemotron/Laguna separados; a chave geral continua
// servendo pro aviso "Reconectando Nyx" (qualquer modelo). "global" (default true) controla se a
// chave GERAL também é escrita — desligado quando a chamada é só UMA tentativa dentro de uma
// sequência com fallback automático (ver askClaude/opts.silentHealth em lib/ai.js): o botão
// "Analisar código" tenta um modelo gratuito, e se falhar tenta o próximo, sem avisar o aluno — cada
// tentativa isolada não deve acender "Reconectando Nyx" pra sala inteira só porque o PRIMEIRO modelo
// da fila estava instável e o seguinte resolveu sozinho; só a falha da sequência INTEIRA representa
// o Nyx de verdade fora do ar.
export async function reportAiHealth(ok, provider, global = true) {
  if (global) {
    try {
      // "Reconectando Nyx" é um aviso pra sala INTEIRA — uma falha isolada de UM aluno (blip
      // passageiro de rede, um provedor engasgando por um segundo) não deveria acender esse aviso
      // pra todo mundo sozinha. Só conta como "Nyx caiu de vez" quando 2 chamadas SEGUIDAS falham
      // (de qualquer aluno/professor, sem sucesso entre elas) — reseta pra 0 assim que uma dá certo.
      let streak = 0
      if (!ok) {
        try {
          const prev = await kvCall({ action: 'get', key: AI_HEALTH_KEY })
          const prevData = prev?.value ? JSON.parse(prev.value) : null
          streak = (prevData && prevData.ok === false ? (prevData.streak || 1) : 0) + 1
        } catch { streak = 1 }
      }
      await kvCall({ action: 'set', key: AI_HEALTH_KEY, value: JSON.stringify({ ok, at: Date.now(), streak }) })
    } catch {}
  }
  if (provider) {
    try { await kvCall({ action: 'set', key: aiHealthProviderKey(provider), value: JSON.stringify({ ok, at: Date.now() }) }) } catch {}
  }
}
export async function getAiHealth() {
  try {
    const r = await kvCall({ action: 'get', key: AI_HEALTH_KEY })
    return r.value ? JSON.parse(r.value) : null
  } catch { return null }
}
export async function getAiHealthByProvider(provider) {
  try {
    const r = await kvCall({ action: 'get', key: aiHealthProviderKey(provider) })
    return r.value ? JSON.parse(r.value) : null
  } catch { return null }
}
export async function clearCodeSend(shift, name) {
  try { await kvCall({ action: 'delete', key: codeSendKeyFor(shift, name) }) } catch {}
}

// ── 🤝 parceiro de código: pareamento de ajuda sugerido/aprovado pelo professor — o aluno com
// dificuldade vira "ajudado", um colega livre vira "ajudante" e pode ver o código dele (só leitura)
// até marcar como resolvido; os dois ganham pontos. Chave por ALUNO AJUDADO (só uma parceria ativa
// por vez pra ele); sem proteção de senha porque o próprio ajudante precisa poder marcar como
// resolvido de dentro da sessão dele, igual ao duelo (duel:) ──
const PARTNER_PREFIX = 'partner:'
function partnerKeyFor(shift, helpedName) {
  return `${PARTNER_PREFIX}${shift || 'sem-turno'}:${safeName(helpedName)}`
}
export async function setPartner(shift, helpedName, data) {
  try {
    const r = await kvCall({ action: 'set', key: partnerKeyFor(shift, helpedName), value: JSON.stringify(data) })
    return r.ok === true
  } catch { return false }
}
export async function clearPartner(shift, helpedName) {
  try { await kvCall({ action: 'delete', key: partnerKeyFor(shift, helpedName) }) } catch {}
}
export async function listPartners(shift, { cached = false } = {}) {
  try {
    const r = await kvCall({ action: 'list_with_values', prefix: partnerListPrefix(shift), ...(cached ? { cached: true } : {}) })
    return (r.items || [])
      .map(item => { try { return JSON.parse(item.value) } catch { return null } })
      .filter(Boolean)
  } catch { return [] }
}

// cada turno tem sua PRÓPRIA prova, guardada numa chave separada (exam:config:matutino,
// exam:config:teste, etc.) — assim o professor pode ter uma prova da manhã em andamento e criar
// uma prova diferente pra tarde sem uma apagar a outra. "all" ("Todos os turnos") é só mais um
// turno possível aqui, usado quando o professor quer uma prova única valendo pra manhã+tarde juntas.
// auth é opcional: sem ela (aluno), o servidor já esconde o campo "correct" de cada questão —
// só o professor autenticado enxerga o gabarito completo (ver redactExamConfig em api/kv.js)
export async function getExamState(shift, auth, strict = false) {
  try {
    const r = await kvCall({ action: 'get', key: `exam:config:${shift || 'all'}`, auth })
    return r.value ? JSON.parse(r.value) : { status: 'idle' }
  } catch (error) { if (strict) throw error; return { status: 'idle' } }
}

export async function setExamState(state, auth, shift) {
  try {
    await kvCall({ action: 'set', key: `exam:config:${shift || 'all'}`, value: JSON.stringify(state), auth })
    return true
  } catch { return false }
}

// aluno: confere primeiro se tem uma prova só pro turno dele; se não tiver, cai pra prova
// combinada ("Todos os turnos") — essa é a única forma de uma prova valer pra mais de um turno.
// status "draft" (prova preparada mas ainda NÃO enviada pelo professor — igual o resumo, que fica
// guardado no Caderno antes de ir pra turma) nunca aparece pro aluno: conta como se não existisse
// nenhuma prova ainda, tanto pro turno próprio quanto pro combinado.
export async function getExamStateForStudent(shift) {
  const own = await getExamState(shift)
  if (own && own.status && own.status !== 'idle' && own.status !== 'draft') return own
  const all = await getExamState('all')
  return (all && all.status === 'draft') ? { status: 'idle' } : all
}

// corrige a prova no SERVIDOR (o gabarito nunca sai de lá) — o aluno manda só as respostas que
// escolheu e quantas vezes saiu da aba; volta com a nota já calculada, pronta pra salvar
export async function gradeExam(shift, answers, exits) {
  try {
    const r = await kvCall({ action: 'grade_exam', shift, answers, exits })
    return (r && typeof r.finalScore === 'number') ? r : null
  } catch { return null }
}

// corrige uma rodada do torneio no SERVIDOR — o aluno manda só as alternativas escolhidas (em
// índice ORIGINAL, não da posição embaralhada na tela), nunca o gabarito
export async function gradeTourneyRound(tourneyId, round, picks, turmaId) {
  try {
    const r = await kvCall({ action: 'grade_tourney_round', tourneyId, round, picks, turmaId })
    return (r && typeof r.score === 'number') ? r : null
  } catch { return null }
}

// corrige o duelo 1x1 no SERVIDOR — mesma ideia da prova/torneio: manda só as respostas escolhidas
// e o nome de quem está respondendo (pra achar o lado certo no documento do duelo), nunca o gabarito
export async function gradeDuel(shift, from, to, myName, answers) {
  try {
    const r = await kvCall({ action: 'grade_duel', shift, from, to, myName, answers })
    return (r && typeof r.score === 'number') ? r : null
  } catch { return null }
}

// mesma ideia pro duelo em dupla (2x2) — manda os 4 nomes do confronto (a ordem não importa, o
// servidor monta a mesma chave ordenada que o storage.js usa) e as respostas escolhidas
export async function gradeTeamDuel(shift, names, myName, answers) {
  try {
    const r = await kvCall({ action: 'grade_team_duel', shift, names, myName, answers })
    return (r && typeof r.score === 'number') ? r : null
  } catch { return null }
}

// sinais de texto que costumam aparecer quando o Supabase free tier estourou a cota (armazenamento,
// egress/banda ou limite de requisições) — não temos acesso à API de billing, então é uma detecção
// por palavras-chave no erro que já vem da chamada normal, sem custo extra
const QUOTA_HINTS = [/quota/i, /too many requests/i, /rate limit/i, /429/, /402/, /payment required/i, /exceeded/i, /disk.*full/i, /out of space/i, /egress/i]
function looksLikeQuotaIssue(errText) {
  const s = String(errText || '')
  return QUOTA_HINTS.some(re => re.test(s))
}

export async function migrateToFirebase(auth = '') {
  if (!auth) throw new Error('A senha do professor é obrigatória para migrar o banco.')
  return kvCall({ action: 'migrate_to_firebase', auth })
}

export async function diagnose(auth = '') {
  const out = { hasStorage: true, configured: true, writeRead: '—', listOk: false, keys: [], err: '', hasAI: null, quotaSuspect: false, backend: null, failoverReady: false, pendingSync: null, lastPrimaryFailureAt: null, storageHealth: null }

  // Verifica variáveis de ambiente (ação rápida, sem gastar nada)
  try {
    const ck = await kvCall({ action: 'check' })
    out.backend = ck.backend || null
    out.failoverReady = ck.failoverReady === true
    out.pendingSync = ck.pendingSync ?? null
    out.lastPrimaryFailureAt = ck.lastPrimaryFailureAt || null
    if (!ck.configured) {
      out.hasStorage = false
      out.configured = false
      out.writeRead = 'não configurado'
      out.err = 'Banco não configurado. Adicione as credenciais do Firebase ou do Supabase nas variáveis da Vercel.'
    }
  } catch (e) {
    out.hasStorage = false
    out.configured = false
    out.writeRead = 'erro'
    out.err = String(e?.message || e)
    out.quotaSuspect = looksLikeQuotaIssue(out.err)
  }

  // Testa escrita/leitura só se parece configurado
  if (out.configured) {
    try {
      await kvCall({ action: 'set', key: 'diag:ping', value: String(Date.now()) })
      const r = await kvCall({ action: 'get', key: 'diag:ping' })
      out.writeRead = r.value ? 'ok' : 'leitura vazia'
    } catch (e) {
      out.writeRead = 'erro'
      out.hasStorage = false
      out.err = String(e?.message || e)
      out.quotaSuspect = looksLikeQuotaIssue(out.err)
    }
  }

  // Métricas de capacidade são privilegiadas: somente o painel autenticado do professor
  // pede esses dados. As credenciais e a consulta ao PostgreSQL continuam no servidor.
  if (auth) {
    try {
      out.storageHealth = await kvCall({ action: 'storage_health', auth })
    } catch (e) {
      out.storageHealth = { error: String(e?.message || e) }
    }
  }

  // Verifica se a chave da IA está configurada (GET, sem gastar tokens)
  try {
    const r = await fetch('/api/claude')
    const d = await r.json()
    out.hasAI = !!d.configured
  } catch { out.hasAI = null }

  // Lista chaves existentes
  try {
    const r = await kvCall({ action: 'list_with_values', prefix: PREFIX })
    out.keys = (r.items || []).map(i => i.key)
    out.listOk = true
  } catch (e) {
    out.err = out.err || String(e?.message || e)
  }

  return out
}
