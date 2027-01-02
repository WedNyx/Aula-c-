import { createClient } from '@supabase/supabase-js'
import { createSign, randomUUID } from 'node:crypto'
import { isValidTeacherPassword, teacherLoginFailBucket } from './_teacherAuth.js'
import { clientIp } from './_ip.js'
import { applyAttendanceOverrides } from '../src/lib/classroomUpdates.js'

const TABLE = 'kv_store'

// ─── proteção das ações só-do-professor ────────────────────────────────────────
// a senha do professor controlava só se a TELA do painel abria — o banco de dados em
// si aceitava qualquer pedido. Agora, as ações que só o professor deveria poder fazer
// (apagar tudo, mexer nas configurações da turma) exigem a senha de verdade aqui no
// servidor, verificada no campo "auth" do pedido.
const SET_PROTECTED_PREFIXES = ['versoes:', 'teachercode:', 'teachernotes:', 'teacherreminders:', 'classreminders:', 'nyxlocks:', 'exam:config', 'codesend:', 'accessmode:', 'support:', 'boss:', 'tourney:', 'inspection:', 'kick:', 'scorefix:', 'teachermeta:', 'classroom_reset_flag', 'nudge:', 'hall:', 'kblaunch:', 'kbdlock:', 'musiclock:', 'musiccache:', 'resumotrigger:', 'teacherresumo:', 'quiz:', 'backup:', 'backupinfo:', 'turmas:', 'errorlog:', 'adminlog:']
// "errorlog:" e "kbdlock:" faltavam aqui: a leitura já exigia senha (GET_PROTECTED_PREFIXES /
// SET_PROTECTED_PREFIXES respectivamente), mas sem entrar também em DELETE_PROTECTED_PREFIXES
// qualquer sessão anônima podia apagar o log de erros inteiro ou destravar o teclado da turma
// (kbdlock) sem senha nenhuma, chamando "delete" direto — mesmo com o "log_error"/"set" continuando
// devidamente livres pra quem só está registrando um erro de verdade ou o professor travando
const DELETE_PROTECTED_PREFIXES = ['versoes:', 'student:', 'teachercode:', 'teachernotes:', 'teacherreminders:', 'classreminders:', 'nyxlocks:', 'exam:config', 'accessmode:', 'support:', 'boss:', 'tourney:', 'inspection:', 'kick:', 'teachermeta:', 'classroom_reset_flag', 'nudge:', 'hall:', 'kblaunch:', 'kbdlock:', 'musiclock:', 'musiccache:', 'quiz:', 'backup:', 'backupinfo:', 'turmas:', 'errorlog:', 'adminlog:']
// list_with_values (listagem em massa) é NEGADA por padrão — só esses prefixos continuam
// listáveis sem senha, porque são dados que o próprio app precisa ler sem professor logado
// (seletor de perfil na tela de login, /impacto, portfólio público, estado de duelo/parceiro
// que os alunos usam pra jogar). "student:" ainda passa pela redação de campo sensível
// (redactStudentValue) quando não autorizado — as outras três nunca guardam dado sensível.
const PUBLIC_LIST_PREFIXES = ['student:', 'student-summary:', 'duel:', 'teamduel:', 'partner:']

// Chaves privadas exigem autenticação. Cadastros públicos têm nascimento
// removidos tanto na leitura individual quanto nas listagens.
const GET_PROTECTED_PREFIXES = ['backup:', 'backupinfo:', 'errorlog:', 'teachernotes:', 'teacherreminders:']
function needsTeacherAuth(action, key) {
  if (['lobby_list', 'lobby_set_gate', 'lobby_grant', 'purge_student_cpfs'].includes(action)) return true
  if (action === 'set_attendance') return true
  if (action === 'sync_replica') return true
  if (action === 'migrate_to_firebase') return true
  if (action === 'storage_health') return true
  if (action === 'list_music_suggestions' || action === 'resolve_music_suggestion') return true
  if (action === 'delete_by_prefix') return true // apaga em massa — sempre só-do-professor
  if (action === 'get_recent_errors') return true // lista os erros de todo mundo — sempre só-do-professor
  if (action === 'get_admin_log') return true // lista as ações administrativas — sempre só-do-professor
  const k = String(key || '')
  if (action === 'set') return SET_PROTECTED_PREFIXES.some(p => k.startsWith(p))
  if (action === 'delete') return DELETE_PROTECTED_PREFIXES.some(p => k.startsWith(p))
  if (action === 'list_with_values') return !PUBLIC_LIST_PREFIXES.some(p => k.startsWith(p))
  if (action === 'get') return GET_PROTECTED_PREFIXES.some(p => k.startsWith(p))
  return false
}

// O nascimento continua privado. CPF não faz mais parte da plataforma: leituras o
// removem inclusive para o professor e escritas antigas não conseguem reintroduzi-lo.
const SENSITIVE_STUDENT_FIELDS = ['birthDate']
// na ficha resumida, que qualquer um pode listar, isto vai só para o painel do professor
const TEACHER_SUMMARY_FIELDS = ['quizJoin', 'quizAnswers', 'examExits', 'examScoreRaw']
function redactStudentValue(key, value, authorized) {
  if (value != null && !authorized && String(key).startsWith('student-summary:')) {
    try {
      const ficha = studentObject(value)
      for (const f of TEACHER_SUMMARY_FIELDS) delete ficha[f]
      return JSON.stringify(ficha)
    } catch { return null }
  }
  if (value == null || !String(key).startsWith('student:')) return value
  try {
    const obj = studentObject(value)
    let changed = false
    if (Object.hasOwn(obj, 'cpf')) { delete obj.cpf; changed = true }
    for (const f of SENSITIVE_STUDENT_FIELDS) {
      if (!authorized && Object.hasOwn(obj, f)) { delete obj[f]; changed = true }
    }
    return changed ? JSON.stringify(obj) : value
  } catch {
    return null // Cadastro inválido não pode devolver texto bruto com dados pessoais.
  }
}

function studentObject(raw) {
  const obj = JSON.parse(raw)
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('invalid_student')
  return obj
}

const STUDENT_SUMMARY_PREFIX = 'student-summary:'
function studentSummaryKey(key) {
  return `${STUDENT_SUMMARY_PREFIX}${String(key).slice('student:'.length)}`
}

// Projeção pequena para o monitoramento periódico. Código, resumos, atividades, presenças e
// históricos continuam no perfil completo, mas deixam de viajar a cada atualização da tela.
function studentSummary(student) {
  const fields = [
    'name', 'shift', 'avatar', 'joinedAt', 'createdAt', 'lastSeen', 'phase', 'score', 'doneAt',
    'nyxPoints', 'hasError', 'feedback', 'helpAt', 'wantsPartner', 'selfSupport', 'errorAt',
    'errorMsg', 'examReady', 'examScore', 'examDone', 'examAppeal', 'typingBest', 'duelWins',
    'tourneyAnswer', 'portfolioPublic', 'portfolioActivatedAt',
    // o painel acompanha estes ao vivo: sala do quiz e saídas da prova
    ...TEACHER_SUMMARY_FIELDS,
  ]
  return Object.fromEntries(fields.filter(field => Object.hasOwn(student, field)).map(field => [field, student[field]]))
}

async function syncStudentSummary(key, student) {
  try {
    await store.set(studentSummaryKey(key), JSON.stringify(studentSummary(student)))
  } catch (error) {
    // Não perde o progresso do aluno se a projeção falhar; o próximo autosave tenta outra vez.
    console.warn('student_summary_sync_failed', error?.message || error)
  }
}

// ─── código do aluno: nunca perder ─────────────────────────────────────────────────────────────
// "codeAt" é a hora (do servidor) da última mudança no código. O navegador manda junto com o código:
//   codeBase: o codeAt que ele conhecia quando o aluno começou a mexer
//   codeAge:  há quantos ms o aluno mexeu pela última vez (null = não mexeu). É uma idade, e não uma
//             hora, porque o relógio dos computadores da sala nem sempre está certo.
// Se outro computador salvou no meio tempo, vale a edição mais recente, e a outra vai para as versões.
const VERSOES_PREFIX = 'versoes:'
const versoesKey = key => `${VERSOES_PREFIX}${String(key).slice('student:'.length)}`
const VERSOES_MAX = 15, VERSOES_BYTES = 200_000, VERSAO_A_CADA_MS = 10 * 60_000
function arquivosDe(student) {
  const lista = Array.isArray(student?.files) && student.files.length ? student.files : [{ name: 'Program.cs', code: student?.code || '' }]
  return lista.map(f => ({ name: String(f?.name || 'Program.cs'), code: String(f?.code || '') }))
}
const assinatura = files => JSON.stringify(files.map(f => [f.name, f.code]))
const linhasDe = files => files.flatMap(f => f.code.split('\n').map(l => l.trim()).filter(l => l.length > 1))
function linhasPerdidas(antes, depois) {
  const restam = new Map()
  for (const l of linhasDe(depois)) restam.set(l, (restam.get(l) || 0) + 1)
  let perdidas = 0
  for (const l of linhasDe(antes)) { const n = restam.get(l) || 0; if (n) restam.set(l, n - 1); else perdidas++ }
  return perdidas
}
// decide qual código fica no perfil; "guardar" é o que precisa ir para as versões anteriores
function decideCodigo(current, incoming, agora = Date.now()) {
  const novo = arquivosDe(incoming), atual = arquivosDe(current), atualAt = Number(current?.codeAt) || 0
  const comIdade = Object.hasOwn(incoming, 'codeAge')
  if (!current) return { files: novo, codeAt: agora, codeVersaoAt: 0, guardar: null }
  const fica = (guardar = null) => ({ files: atual, codeAt: atualAt, codeVersaoAt: Number(current.codeVersaoAt) || 0, guardar })
  if (assinatura(novo) === assinatura(atual)) return fica()
  // troca inteira de código (professor corrigiu, voltou uma versão, veio de outro computador): sempre guarda o de antes
  let codeAt = agora, troca = incoming.codeKeep === true
  if (comIdade) {
    const semConflito = (Number(incoming.codeBase) || 0) === atualAt
    if (incoming.codeAge == null) { if (!semConflito) return fica() }
    else {
      codeAt = agora - Math.max(0, Number(incoming.codeAge) || 0)
      if (!semConflito && codeAt < atualAt) return fica(novo)
      troca ||= !semConflito
    }
  }
  const ultima = Number(current.codeVersaoAt) || 0
  const vale = linhasDe(atual).length > 0 && (troca || linhasPerdidas(atual, novo) >= 3 || agora - ultima >= VERSAO_A_CADA_MS)
  return { files: novo, codeAt: Math.max(codeAt, atualAt + 1), codeVersaoAt: vale ? agora : ultima, guardar: vale ? atual : null }
}
function aplicaCodigo(next, d) {
  next.files = d.files; next.code = d.files[0]?.code || ''; next.codeAt = d.codeAt; next.codeVersaoAt = d.codeVersaoAt
  delete next.codeAge; delete next.codeBase; delete next.codeKeep
}
async function guardaVersao(key, files) {
  if (!files || !linhasDe(files).length) return
  try {
    for (let tentativa = 0; tentativa < 4; tentativa++) {
      const raw = await store.get(versoesKey(key))
      let lista = []
      try { lista = JSON.parse(raw || '[]') } catch {}
      if (!Array.isArray(lista)) lista = []
      const sig = assinatura(files)
      lista = [{ at: Date.now(), files }, ...lista.filter(v => assinatura(arquivosDe(v)) !== sig)].slice(0, VERSOES_MAX)
      while (lista.length > 1 && JSON.stringify(lista).length > VERSOES_BYTES) lista.pop()
      if (await store.compareAndSet(versoesKey(key), raw ?? null, JSON.stringify(lista))) return
    }
  } catch (error) { console.warn('code_version_failed', error?.message || error) }
}
// grava SÓ o código, sem mexer em pontos, presença ou notas
async function salvaCodigo(key, pedido) {
  const files = pedido?.files
  if (!String(key).startsWith('student:') || String(key).length > 300 || !Array.isArray(files) || !files.length || files.length > 30
    || files.some(f => typeof f?.code !== 'string') || JSON.stringify(files).length > 400_000) return null
  const incoming = { files, codeAge: pedido.codeAge ?? 0, codeBase: pedido.codeBase, codeKeep: pedido.codeKeep }
  for (let attempt = 0; attempt < 8; attempt++) {
    const raw = (attempt === 0 && USA_VERSAO && lembrado(key)?.value) || await store.get(key)
    if (raw == null) return null // perfil apagado: não recria
    const current = studentObject(raw), d = decideCodigo(current, incoming)
    const next = { ...current }
    aplicaCodigo(next, d)
    const mudou = JSON.stringify(next) !== JSON.stringify(current)
    if (!mudou || await store.compareAndSet(key, raw, JSON.stringify(next))) {
      await guardaVersao(key, d.guardar)
      return { at: d.codeAt, versaoAt: d.codeVersaoAt, ...(assinatura(d.files) !== assinatura(arquivosDe(incoming)) ? { files: d.files } : {}) }
    }
  }
  return null
}

async function saveStudentPrivate(key, value, authorized) {
  const incoming = studentObject(value)
  for (let attempt = 0; attempt < 8; attempt++) {
    // a 1ª tentativa parte da cópia em memória, sem reler o perfil: se ela estiver velha, a gravação
    // (que confere a versão) recusa e a 2ª tentativa relê do banco
    const raw = (attempt === 0 && USA_VERSAO && lembrado(key)?.value) || await store.get(key)
    const current = raw == null ? null : studentObject(raw)
    const next = { ...incoming }
    delete next.cpf
    const codigo = decideCodigo(current, authorized ? { ...incoming, codeKeep: true } : incoming)
    aplicaCodigo(next, codigo)
    // Só a ação autenticada set_attendance pode criar ou remover decisões de chamada.
    next.attendanceOverrides = current?.attendanceOverrides || {}
    next.attendanceFirst = { ...incoming.attendanceFirst, ...current?.attendanceFirst }
    next.attendance = applyAttendanceOverrides({ ...current?.attendance, ...incoming.attendance }, next.attendanceOverrides)
    // Uma atividade por data aceita uma única tentativa. O registro que já chegou ao banco vence
    // autosaves antigos e envios concorrentes, inclusive preservando nota e pontos já concedidos.
    // activityResults é a mesma ideia pra atividade respondida direto do Caderno (resumo enviado
    // pelo professor, sem passar pela fase "activity" de tela cheia).
    next.activityAttempts = { ...(incoming.activityAttempts || {}), ...(current?.activityAttempts || {}) }
    next.activityResults = { ...(incoming.activityResults || {}), ...(current?.activityResults || {}) }
    // O envio manda a lista INTEIRA de atividades do aluno, então repetir datas antigas é normal: só é
    // envio repetido quando não vem nenhuma data nova. (Antes bastava uma data já gravada, e da segunda
    // atividade em diante o aluno perdia os pontos e a nota atual ficava parada na primeira.)
    const datas = campo => Object.keys(incoming[campo] || {}).map(date => Boolean(current?.[campo]?.[date]))
    const jaGravadas = [...datas('activityAttempts'), ...datas('activityResults')]
    if (jaGravadas.length && jaGravadas.every(Boolean)) {
      next.nyxPoints = current.nyxPoints
      next.scoreHistory = { ...(incoming.scoreHistory || {}), ...(current.scoreHistory || {}) }
      next.score = current.score
      next.doneAt = current.doneAt
    }
    if (current) for (const field of SENSITIVE_STUDENT_FIELDS) {
      // Autosaves antigos enviam strings vazias: não podem apagar/repor dados privados.
      if (!authorized || !Object.hasOwn(incoming, field)) {
        delete next[field]
        if (Object.hasOwn(current, field)) next[field] = current[field]
      }
    }
    if (await store.compareAndSet(key, raw, JSON.stringify(next))) {
      await syncStudentSummary(key, next)
      await guardaVersao(key, codigo.guardar)
      return next
    }
  }
  return null
}

// 👋 sinal de presença: o aluno que não mudou nada não regrava mais o perfil inteiro. A batida dele só
// atualiza o "visto por último" na ficha pequena, que é a que o painel do professor acompanha.
const PRESENCA_MS = 15_000
async function marcaPresenca(key, raw) {
  const ficha = parseStoredObject(raw)
  if (!ficha?.name) return false
  if (Date.now() - (Number(ficha.lastSeen) || 0) < PRESENCA_MS) return true
  // se outra gravação chegou no meio, ela já trouxe um "visto por último" mais novo
  await store.compareAndSet(studentSummaryKey(key), raw, JSON.stringify({ ...ficha, lastSeen: Date.now() }))
  return true
}

// o que o servidor guardou de diferente do que o aluno mandou (correção de chamada, nota já dada):
// com isso o navegador monta a cópia dele sem baixar o perfil de novo
function diferencas(key, value, next) {
  const enviado = JSON.parse(value), guardado = JSON.parse(redactStudentValue(key, JSON.stringify(next), false))
  const patch = {}
  for (const campo of Object.keys(guardado)) if (JSON.stringify(guardado[campo]) !== JSON.stringify(enviado[campo])) patch[campo] = guardado[campo]
  return { patch, removed: Object.keys(enviado).filter(campo => !Object.hasOwn(guardado, campo)) }
}

// ─── gabarito da prova ("exam:config:<turno>") nunca pode ir pro navegador do aluno ──
// a prova era corrigida inteiramente no CLIENTE: o campo "correct" de cada questão viajava junto
// com o resto (pra montar a tela), então qualquer aluno que abrisse a aba de rede do navegador via
// a resposta certa de cada pergunta antes de responder. Esconde "correct" de toda pergunta quando
// quem pediu não é o professor — a correção de verdade agora acontece no servidor (ver action
// "grade_exam" mais abaixo), que é o único lugar que ainda enxerga o valor completo.
function redactExamConfig(key, value, authorized) {
  if (authorized || value == null || !String(key).startsWith('exam:config:')) return value
  try {
    const obj = JSON.parse(value)
    if (!Array.isArray(obj.questions)) return value
    obj.questions = obj.questions.map(q => {
      if (q == null || typeof q !== 'object') return q
      const { correct, ...rest } = q
      return rest
    })
    return JSON.stringify(obj)
  } catch {
    return value
  }
}

// ─── mesma ideia pro Quiz estilo Kahoot ("quiz:room") — mas aqui, diferente da prova, a resposta
// certa É pra aparecer pro aluno depois que a pergunta fecha (revelar é o jeito do jogo funcionar).
// Só esconde "correct" da(s) pergunta(s) que AINDA não fecharam: qualquer índice depois da atual, e
// a atual enquanto o status ainda é "question" (cronômetro rodando) ou "lobby" (nem começou) — a
// partir de "reveal" (aquela pergunta específica) ou "podium" (acabou tudo), libera geral.
function redactQuizRoom(key, value, authorized) {
  if (authorized || value == null || !String(key).startsWith('quiz:room')) return value
  try {
    const obj = JSON.parse(value)
    if (!Array.isArray(obj.questions)) return value
    const qIndex = obj.qIndex ?? -1
    const status = obj.status
    obj.questions = obj.questions.map((q, i) => {
      if (q == null || typeof q !== 'object') return q
      const revealed = i < qIndex || (i === qIndex && (status === 'reveal' || status === 'podium'))
      if (revealed) return q
      const { correct, ...rest } = q
      return rest
    })
    return JSON.stringify(obj)
  } catch {
    return value
  }
}

// ─── e pro Torneio da turma ("tourney:config") — mesma lógica de "só revela depois de fechar",
// mas por RODADA em vez de por pergunta (as 5 perguntas de uma rodada fecham todas juntas quando
// a rodada avança). "correta" de uma rodada ainda em disputa nunca aparece pra quem não é professor.
function redactTourneyConfig(key, value, authorized) {
  if (authorized || value == null || !String(key).startsWith('tourney:config')) return value
  try {
    const obj = JSON.parse(value)
    if (!obj.questions || typeof obj.questions !== 'object') return value
    const currentRound = obj.round
    const roundClosed = (r) => Number(r) < currentRound || (Number(r) === currentRound && obj.status === 'done')
    const redactedQuestions = {}
    for (const round of Object.keys(obj.questions)) {
      const arr = obj.questions[round]
      redactedQuestions[round] = (Array.isArray(arr) && !roundClosed(round))
        ? arr.map(q => {
            if (q == null || typeof q !== 'object') return q
            const { correta, ...rest } = q
            return rest
          })
        : arr
    }
    return JSON.stringify({ ...obj, questions: redactedQuestions })
  } catch {
    return value
  }
}

// ─── duelo 1x1 e em dupla ("duel:"/"teamduel:") — o documento é compartilhado pelos próprios
// jogadores (cada um escreve a própria resposta nele), então desde a hora que o duelo é criado o
// gabarito completo ("correct" de cada questão) já ficava ali dentro, visível pra quem quisesse
// abrir a aba de rede e entrar no duelo do adversário antes de responder. Esconde "correct" de toda
// pergunta quando quem pediu não é o professor — a correção de verdade agora acontece no servidor
// (ver "grade_duel"/"grade_team_duel" mais abaixo), igual à prova e ao torneio.
function redactDuelQuestions(key, value, authorized) {
  if (authorized || value == null) return value
  const k = String(key)
  if (!k.startsWith('duel:') && !k.startsWith('teamduel:')) return value
  try {
    const obj = JSON.parse(value)
    if (!Array.isArray(obj.questions)) return value
    obj.questions = obj.questions.map(q => {
      if (q == null || typeof q !== 'object') return q
      const { correct, ...rest } = q
      return rest
    })
    return JSON.stringify(obj)
  } catch {
    return value
  }
}

// ─── trava a nota do duelo/duelo em dupla contra forjamento direto ──────────────────────────────
// "grade_duel"/"grade_team_duel" existem JUSTAMENTE pra nota nunca ser calculada nem gravada pelo
// cliente (ver comentário deles mais abaixo) — mas a ação genérica "set" (usada de verdade pra
// criar o convite e pra aceitar) aceitava, sem senha nenhuma, um documento "duel:"/"teamduel:"
// inteiro por cima, JÁ COM scoreFrom/scoreTo/scores preenchidos. Bastava um aluno chamar /api/kv
// direto (fora do app) com um "set" contendo a nota que quisesse pra vencer qualquer duelo sem
// responder nada, furando toda a proteção de "grade_duel". O cliente nunca precisa (e nunca
// precisou) mandar essas notas via "set" — só cria o duelo com elas em null e muda "status" no
// aceite — então bloquear qualquer "set" que já venha com nota preenchida não quebra nada legítimo.
function isDuelScoreForgery(key, rawValue) {
  const k = String(key || '')
  if (!k.startsWith('duel:') && !k.startsWith('teamduel:')) return false
  let obj
  try { obj = JSON.parse(rawValue) } catch { return false }
  if (obj == null || typeof obj !== 'object') return false
  if (k.startsWith('duel:')) return obj.scoreFrom != null || obj.scoreTo != null
  return !!(obj.scores && typeof obj.scores === 'object' && Object.keys(obj.scores).length > 0)
}

// ─── grava um merge no documento com releitura-e-repetição, pra "grade_duel"/"grade_team_duel" ──
// entre o "get" já feito acima (usado só pra validar o pedido e calcular a nota) e o "set" que
// grava, outra sessão pode escrever por cima — ex: 3+ jogadores de um duelo em dupla respondendo
// quase no mesmo instante. A primeira versão desta função só reagia a UMA escrita concorrente por
// vez (relia numa base capturada uma única vez no início, só trocando ela quando A PRÓPRIA escrita
// falhava) — com 3+ gravações correndo ao mesmo tempo, dava pra um jogador B escrever por cima da
// nota de A com sucesso (o "set" e a releitura de B batiam certinho), mesmo que a base de B já
// estivesse desatualizada por não incluir a nota de A ainda, apagando A silenciosamente sem que
// NINGUÉM detectasse (nem A, que já tinha confirmado sucesso antes; nem B, que só confere a própria
// nota). Por isso cada TENTATIVA (não só as repetições) relê o documento na hora, bem em cima da
// escrita, encolhendo ao máximo a janela em que outra escrita pode se intrometer — sem precisar de
// um mecanismo de trava no banco (que os 3 backends suportados aqui — Supabase, Postgres direto,
// Redis via Upstash — não expõem de forma unificada).
async function writeMergedWithRetry(key, buildMerge, verifyMerge, maxAttempts = 16) {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    // a partir da 2ª tentativa, espera um tempinho ALEATÓRIO antes de tentar de novo — sem isso,
    // 3+ escritas perdendo a corrida ao mesmo tempo tendem a colidir de novo umas com as outras
    // na tentativa seguinte, na mesma hora, esgotando as tentativas sem nenhuma conseguir passar
    // (mais visível em duelos EM DUPLA/EQUIPE, com 4+ jogadores respondendo quase juntos)
    if (attempt > 0) await new Promise(resolve => setTimeout(resolve, 15 + Math.random() * 35 * attempt))
    const raw = await store.get(key)
    if (!raw) return { merged: null, ok: false }
    let config
    try { config = JSON.parse(raw) } catch { return { merged: null, ok: false } }
    const merged = buildMerge(config)
    const next = JSON.stringify(merged)
    // nada a gravar (ex.: este aluno já tinha nota): o documento lido já é a resposta
    if (next === raw) return verifyMerge(config, merged) ? { merged: config, ok: true } : { merged: null, ok: false }
    // grava SÓ se o documento ainda for exatamente o que foi lido, num passo atômico do banco.
    // Antes era "grava e relê": duas requisições liam a mesma versão, a primeira gravava e
    // conferia, e a segunda gravava por cima sem a nota da primeira — e também conferia certo,
    // porque relia a própria gravação. A nota da primeira sumia (vários jogadores enviando juntos)
    // ou o mesmo aluno conseguia notas diferentes em envios paralelos e descobria o gabarito.
    if (await store.compareAndSet(key, raw, next)) return { merged, ok: true }
    // alguém gravou entre a nossa leitura e a gravação: tenta de novo a partir da versão nova
  }
  return { merged: null, ok: false }
}

// ─── mesma derivação de chave usada em src/storage.js pra "duel:"/"teamduel:" — duplicada aqui de
// propósito (mesmo padrão já usado pra "exam:config:"/"tourney:config"): o servidor precisa achar o
// documento certo pra corrigir de verdade, sem depender do cliente mandar a chave pronta.
function safeNameForKey(name) {
  return String(name || '').trim().replace(/\s+/g, '_').replace(/["'\/\\:]/g, '')
}
function duelKeyFor(shift, nameA, nameB) {
  const [x, y] = [safeNameForKey(nameA), safeNameForKey(nameB)].sort()
  return `duel:${shift || 'sem-turno'}:${x}__${y}`
}
function teamDuelKeyFor(shift, names) {
  const sorted = (names || []).map(safeNameForKey).sort()
  return `teamduel:${shift || 'sem-turno'}:${sorted.join('__')}`
}

// ─── Firebase / Cloud Firestore ──────────────────────────────────────────────
// O Firebase vira o banco principal quando as credenciais abaixo estão presentes.
// A comunicação é feita pela API oficial do Firestore no servidor, sem expor a
// conta de serviço ao navegador e sem acrescentar um SDK grande ao pacote.
function firebaseServiceAccount() {
  const packed = process.env.FIREBASE_SERVICE_ACCOUNT_JSON || ''
  if (packed) {
    try {
      const json = packed.trim().startsWith('{')
        ? packed
        : Buffer.from(packed, 'base64').toString('utf8')
      const account = JSON.parse(json)
      if (account.private_key) account.private_key = account.private_key.replace(/\\n/g, '\n')
      return account
    } catch {
      throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON inválido.')
    }
  }
  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.GCLOUD_PROJECT || ''
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL || ''
  const privateKey = (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n')
  return projectId && clientEmail && privateKey
    ? { project_id: projectId, client_email: clientEmail, private_key: privateKey }
    : null
}

let FIREBASE_ACCOUNT = null
let FIREBASE_CONFIG_ERROR = ''
try {
  FIREBASE_ACCOUNT = firebaseServiceAccount()
} catch (error) {
  FIREBASE_CONFIG_ERROR = String(error?.message || error)
  console.error('firebase_configuration_invalid')
}
const FIREBASE_PROJECT_ID = FIREBASE_ACCOUNT?.project_id || ''
const FIREBASE_COLLECTION = process.env.FIREBASE_COLLECTION || TABLE
const FIREBASE_DATABASE_ID = process.env.FIREBASE_DATABASE_ID || '(default)'
const HAS_FIREBASE = !!(FIREBASE_PROJECT_ID && FIREBASE_ACCOUNT?.client_email && FIREBASE_ACCOUNT?.private_key)
let firebaseTokenCache = null

function base64Url(value) {
  return Buffer.from(value).toString('base64url')
}

function firebaseDocId(key) {
  return base64Url(String(key))
}

function firestoreDatabaseName() {
  return `projects/${FIREBASE_PROJECT_ID}/databases/${FIREBASE_DATABASE_ID}`
}

function firestoreRoot() {
  return `https://firestore.googleapis.com/v1/${firestoreDatabaseName()}/documents`
}

function firestoreDocumentName(key) {
  return `${firestoreDatabaseName()}/documents/${FIREBASE_COLLECTION}/${firebaseDocId(key)}`
}

function firestoreDocument(key) {
  return `https://firestore.googleapis.com/v1/${firestoreDocumentName(key)}`
}

const FIREBASE_INLINE_VALUE_BYTES = 700_000
const FIREBASE_CHUNK_BYTES = 450_000

function firestoreFields(key, value, metadata = {}) {
  const fields = {
    key: { stringValue: String(key) },
    value: { stringValue: String(value) },
    chunked: { booleanValue: false },
    updatedAt: { timestampValue: new Date().toISOString() },
  }
  if (metadata.sourceRevision) fields.sourceRevision = { stringValue: String(metadata.sourceRevision) }
  if (metadata.tombstone) fields.tombstone = { booleanValue: true }
  return fields
}

function splitFirebaseValue(value) {
  const buffer = Buffer.from(String(value), 'utf8')
  const chunks = []
  for (let offset = 0; offset < buffer.length; offset += FIREBASE_CHUNK_BYTES) {
    chunks.push(buffer.subarray(offset, offset + FIREBASE_CHUNK_BYTES).toString('base64'))
  }
  return chunks
}

function firestoreChunkUrl(key, generation, index) {
  return `${firestoreDocument(key)}/chunks/${generation}-${String(index).padStart(6, '0')}`
}

async function firebaseAccessToken() {
  if (!HAS_FIREBASE) throw new Error('Firebase não configurado. Adicione as credenciais FIREBASE_* na Vercel.')
  if (firebaseTokenCache && firebaseTokenCache.expiresAt > Date.now() + 60_000) return firebaseTokenCache.token
  const now = Math.floor(Date.now() / 1000)
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const claims = base64Url(JSON.stringify({
    iss: FIREBASE_ACCOUNT.client_email,
    sub: FIREBASE_ACCOUNT.client_email,
    aud: 'https://oauth2.googleapis.com/token',
    scope: 'https://www.googleapis.com/auth/datastore',
    iat: now,
    exp: now + 3600,
  }))
  const unsigned = `${header}.${claims}`
  const signer = createSign('RSA-SHA256')
  signer.update(unsigned)
  signer.end()
  const assertion = `${unsigned}.${signer.sign(FIREBASE_ACCOUNT.private_key).toString('base64url')}`
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok || !payload.access_token) throw new Error(`Firebase auth ${response.status}: ${payload.error_description || payload.error || 'falhou'}`)
  firebaseTokenCache = { token: payload.access_token, expiresAt: Date.now() + Number(payload.expires_in || 3600) * 1000 }
  return firebaseTokenCache.token
}

async function firestoreFetch(url, options = {}, allowed = []) {
  const token = await firebaseAccessToken()
  const response = await fetch(url, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(options.headers || {}) },
  })
  if (!response.ok && !allowed.includes(response.status)) {
    const message = await response.text().catch(() => '')
    throw new Error(`Firestore ${response.status}: ${message.slice(0, 500)}`)
  }
  return response
}

async function firestoreValue(document, key = document?.fields?.key?.stringValue || '') {
  if (!document || document.fields?.tombstone?.booleanValue === true) return null
  if (document.fields?.chunked?.booleanValue !== true) return document.fields?.value?.stringValue ?? null
  const count = Number(document.fields?.chunkCount?.integerValue || 0)
  const generation = document.fields?.chunkGeneration?.stringValue || 'legacy'
  const buffers = []
  for (let index = 0; index < count; index++) {
    const response = await firestoreFetch(firestoreChunkUrl(key, generation, index), { method: 'GET' })
    const chunk = await response.json()
    buffers.push(Buffer.from(chunk.fields?.data?.stringValue || '', 'base64'))
  }
  return Buffer.concat(buffers).toString('utf8')
}

async function deleteFirestoreChunks(key, count, generation = 'legacy') {
  for (let offset = 0; offset < count; offset += 400) {
    await firestoreCommit(Array.from({ length: Math.min(400, count - offset) }, (_, index) => ({
      delete: `${firestoreDocumentName(key)}/chunks/${generation}-${String(offset + index).padStart(6, '0')}`,
    })))
  }
}

async function firestoreSet(key, value, precondition = '', metadata = {}) {
  const raw = String(value)
  if (Buffer.byteLength(raw, 'utf8') > FIREBASE_INLINE_VALUE_BYTES) {
    const previousResponse = await firestoreFetch(firestoreDocument(key), { method: 'GET' }, [404])
    const previous = previousResponse.status === 404 ? null : await previousResponse.json()
    const generation = randomUUID()
    const chunks = splitFirebaseValue(raw)
    for (let index = 0; index < chunks.length; index++) {
      await firestoreFetch(firestoreChunkUrl(key, generation, index), {
        method: 'PATCH',
        body: JSON.stringify({ fields: { data: { stringValue: chunks[index] } } }),
      })
    }
    const url = new URL(firestoreDocument(key))
    if (precondition === 'missing') url.searchParams.set('currentDocument.exists', 'false')
    else if (precondition) url.searchParams.set('currentDocument.updateTime', precondition)
    const root = await firestoreFetch(url.toString(), {
      method: 'PATCH',
      body: JSON.stringify({ fields: {
        key: { stringValue: String(key) },
        chunked: { booleanValue: true },
        chunkGeneration: { stringValue: generation },
        chunkCount: { integerValue: String(chunks.length) },
        byteLength: { integerValue: String(Buffer.byteLength(raw, 'utf8')) },
        updatedAt: { timestampValue: new Date().toISOString() },
        ...(metadata.sourceRevision ? { sourceRevision: { stringValue: String(metadata.sourceRevision) } } : {}),
      } }),
    }, precondition ? [400, 409, 412] : [])
    if (!root.ok) {
      await deleteFirestoreChunks(key, chunks.length, generation)
      return root
    }
    if (previous?.fields?.chunked?.booleanValue === true) {
      await deleteFirestoreChunks(key, Number(previous.fields?.chunkCount?.integerValue || 0), previous.fields?.chunkGeneration?.stringValue || 'legacy')
    }
    return root
  }

  const previousResponse = precondition ? null : await firestoreFetch(firestoreDocument(key), { method: 'GET' }, [404])
  const previous = previousResponse?.status === 404 ? null : previousResponse ? await previousResponse.json() : null
  const url = new URL(firestoreDocument(key))
  if (precondition === 'missing') url.searchParams.set('currentDocument.exists', 'false')
  else if (precondition) url.searchParams.set('currentDocument.updateTime', precondition)
  const response = await firestoreFetch(url.toString(), {
    method: 'PATCH',
    body: JSON.stringify({ fields: firestoreFields(key, raw, metadata) }),
  }, precondition ? [400, 409, 412] : [])
  if (response.ok && previous?.fields?.chunked?.booleanValue === true) {
    await deleteFirestoreChunks(key, Number(previous.fields?.chunkCount?.integerValue || 0), previous.fields?.chunkGeneration?.stringValue || 'legacy')
  }
  return response
}

async function firestoreConflict(response) {
  if (response.ok) return false
  const payload = await response.json().catch(() => ({}))
  const status = payload?.error?.status
  if (['FAILED_PRECONDITION', 'ALREADY_EXISTS', 'ABORTED'].includes(status)) return true
  throw new Error(`Firestore ${response.status}: ${JSON.stringify(payload).slice(0, 500)}`)
}

async function firestoreShadowWrite(key, value, sourceRevision, tombstone = false) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const currentResponse = await firestoreFetch(firestoreDocument(key), { method: 'GET' }, [404])
    const current = currentResponse.status === 404 ? null : await currentResponse.json()
    const existingRevision = current?.fields?.sourceRevision?.stringValue || ''
    if (existingRevision && existingRevision >= sourceRevision) return false
    const written = await firestoreSet(key, tombstone ? '' : value, current ? current.updateTime : 'missing', { sourceRevision, tombstone })
    if (!(await firestoreConflict(written))) return true
  }
  throw new Error('Firebase shadow write contention.')
}

async function firestoreList(prefix) {
  const query = {
    structuredQuery: {
      from: [{ collectionId: FIREBASE_COLLECTION }],
      orderBy: [{ field: { fieldPath: 'key' }, direction: 'ASCENDING' }],
    },
  }
  if (prefix) {
    query.structuredQuery.where = {
      compositeFilter: {
        op: 'AND',
        filters: [
          { fieldFilter: { field: { fieldPath: 'key' }, op: 'GREATER_THAN_OR_EQUAL', value: { stringValue: prefix } } },
          { fieldFilter: { field: { fieldPath: 'key' }, op: 'LESS_THAN', value: { stringValue: prefix + '\uf8ff' } } },
        ],
      },
    }
  }
  const response = await firestoreFetch(`${firestoreRoot()}:runQuery`, {
    method: 'POST',
    body: JSON.stringify(query),
  })
  const rows = await response.json()
  return Promise.all((rows || []).filter(row => row.document && row.document.fields?.tombstone?.booleanValue !== true).map(async row => {
    const key = row.document.fields?.key?.stringValue || ''
    return {
      key,
      value: await firestoreValue(row.document, key),
      _chunkCount: Number(row.document.fields?.chunkCount?.integerValue || 0),
    }
  }))
}

async function firestoreCommit(writes) {
  if (!writes.length) return
  await firestoreFetch(`${firestoreRoot()}:commit`, {
    method: 'POST',
    body: JSON.stringify({ writes }),
  })
}

async function firestoreCreateMissing(items) {
  if (!items.length) return { migrated: 0, skipped: 0 }
  const response = await firestoreFetch(`${firestoreRoot()}:batchWrite`, {
    method: 'POST',
    body: JSON.stringify({
      writes: items.map(item => ({
        update: {
          name: firestoreDocumentName(item.key),
          fields: {
            ...firestoreFields(item.key, item.value, { sourceRevision: item.updatedAt || '' }),
            migratedFrom: { stringValue: 'supabase' },
          },
        },
        currentDocument: { exists: false },
      })),
    }),
  })
  const payload = await response.json()
  let migrated = 0
  let skipped = 0
  for (const status of payload.status || []) {
    const code = Number(status?.code || 0)
    if (!code) migrated++
    else if (code === 6) skipped++ // ALREADY_EXISTS: dual-write gravou uma versão mais nova.
    else throw new Error(`Firestore batchWrite: ${status?.message || code}`)
  }
  return { migrated, skipped }
}

const firebaseStore = {
  async compareAndSet(key, expected, value) {
    const currentResponse = await firestoreFetch(firestoreDocument(key), { method: 'GET' }, [404])
    if (currentResponse.status === 404) {
      if (expected != null) return false
      const written = await firestoreSet(key, value, 'missing')
      return !(await firestoreConflict(written))
    }
    const current = await currentResponse.json()
    if (await firestoreValue(current, key) !== expected) return false
    const written = await firestoreSet(key, value, current.updateTime)
    return !(await firestoreConflict(written))
  },
  async set(key, value) {
    const response = await firestoreSet(key, value)
    if (!response.ok) throw new Error('Firebase set falhou.')
  },
  async get(key) {
    const response = await firestoreFetch(firestoreDocument(key), { method: 'GET' }, [404])
    if (response.status === 404) return null
    return firestoreValue(await response.json(), key)
  },
  listWithValues: firestoreList,
  async delete(key) {
    const response = await firestoreFetch(firestoreDocument(key), { method: 'GET' }, [404])
    const document = response.status === 404 ? null : await response.json()
    if (document?.fields?.chunked?.booleanValue === true) {
      await deleteFirestoreChunks(key, Number(document.fields?.chunkCount?.integerValue || 0), document.fields?.chunkGeneration?.stringValue || 'legacy')
    }
    await firestoreFetch(firestoreDocument(key), { method: 'DELETE' }, [404])
  },
  async deleteByPrefix(prefix) {
    const items = await firestoreList(prefix)
    for (const item of items.filter(entry => entry._chunkCount > 0)) await this.delete(item.key)
    const inline = items.filter(entry => !entry._chunkCount)
    for (let offset = 0; offset < inline.length; offset += 400) {
      await firestoreCommit(inline.slice(offset, offset + 400).map(item => ({ delete: firestoreDocumentName(item.key) })))
    }
  },
}

// ─── Supabase JS Client ───────────────────────────────────────────────────────
// A integração atual da Vercel usa o prefixo AULAC para não sobrescrever
// variáveis antigas. Preferimos as credenciais novas e mantemos compatibilidade
// com os nomes usados pelas versões anteriores da plataforma.
const SUPABASE_URL = (
  process.env.AULAC_URL ||
  process.env.SUPABASE_URL ||
  ''
).replace(/\/$/, '')
const SUPABASE_KEY =
  process.env.AULAC_SECRET_KEY ||
  process.env.SUPABASE_SECRET_KEY ||
  process.env.SUPABASE_SERVICE_KEY ||
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  ''

const supabase = SUPABASE_URL && SUPABASE_KEY
  ? createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } })
  : null

// ─── Postgres (cria a tabela automaticamente) ─────────────────────────────────
// Aceita DATABASE_URL diretamente, ou deriva de SUPABASE_URL + DATABASE_PASSWORD
function getPgUrl() {
  if (process.env.AULAC_POSTGRES_URL) return process.env.AULAC_POSTGRES_URL
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL
  if (process.env.POSTGRES_URL) return process.env.POSTGRES_URL
  const pass =
    process.env.AULAC_POSTGRES_PASSWORD ||
    process.env.POSTGRES_PASSWORD ||
    process.env.DATABASE_PASSWORD ||
    ''
  const ref = SUPABASE_URL.match(/([a-z0-9]+)\.supabase\.co/)?.[1]
  if (ref && pass) return `postgresql://postgres:${encodeURIComponent(pass)}@db.${ref}.supabase.co:5432/postgres`
  return ''
}

let tableReady = false

async function ensureTable() {
  if (tableReady) return

  // Testa se a tabela já existe (pode ter sido criada antes ou via SQL Editor)
  const { error: testErr } = await supabase.from(TABLE).select('key').limit(1)
  if (!testErr) { tableReady = true; return }

  // Tabela não existe — tenta criá-la via pg
  const pgUrl = getPgUrl()
  if (!pgUrl) {
    throw new Error(
      'Tabela kv_store não existe no Supabase. ' +
      'Adicione DATABASE_PASSWORD no Vercel e clique "Inicializar banco" no painel do professor.'
    )
  }

  const pgPkg = await import('pg')
  const Client = pgPkg.default?.Client || pgPkg.Client
  const client = new Client({ connectionString: pgUrl, ssl: { rejectUnauthorized: false } })
  await client.connect()
  try {
    await client.query(
      `CREATE TABLE IF NOT EXISTS ${TABLE} (key TEXT PRIMARY KEY, value TEXT, updated_at TIMESTAMPTZ DEFAULT NOW())`
    )
    tableReady = true
  } finally {
    await client.end().catch(() => {})
  }
}

// ─── pg direto (quando não há Supabase mas há DATABASE_URL) ──────────────────
async function withPg(fn) {
  const pgUrl = getPgUrl()
  const pgPkg = await import('pg')
  const Client = pgPkg.default?.Client || pgPkg.Client
  const client = new Client({ connectionString: pgUrl, ssl: { rejectUnauthorized: false } })
  await client.connect()
  try {
    if (!tableReady) {
      await client.query(
        `CREATE TABLE IF NOT EXISTS ${TABLE} (key TEXT PRIMARY KEY, value TEXT, updated_at TIMESTAMPTZ DEFAULT NOW())`
      )
      tableReady = true
    }
    return await fn(client)
  } finally {
    await client.end().catch(() => {})
  }
}

// ─── Upstash / Vercel KV ─────────────────────────────────────────────────────
function redisEnv(directNames, suffixes) {
  for (const name of directNames) {
    if (process.env[name]) return process.env[name]
  }
  // Integrações Marketplace podem exigir um prefixo personalizado e gerar, por
  // exemplo, KV_REST_API1_KV_REST_API_URL. Aceita apenas sufixos exatos para
  // não confundir o token de escrita com o token read-only.
  const match = Object.entries(process.env).find(([name, value]) =>
    value && suffixes.some(suffix => name.endsWith(suffix))
  )
  return match?.[1] || ''
}

const REDIS_URL = redisEnv(
  ['KV_REST_API_URL', 'UPSTASH_REDIS_REST_URL'],
  ['_KV_REST_API_URL', '_UPSTASH_REDIS_REST_URL'],
).replace(/\/$/, '')
const REDIS_TOKEN = redisEnv(
  ['KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_TOKEN'],
  ['_KV_REST_API_TOKEN', '_UPSTASH_REDIS_REST_TOKEN'],
)

async function redis(...cmd) {
  const r = await fetch(`${REDIS_URL}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${REDIS_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify([cmd]),
  })
  if (!r.ok) throw new Error(`Redis ${r.status}: ${await r.text().catch(() => '')}`)
  const [res] = await r.json()
  if (res.error) throw new Error(res.error)
  return res.result
}

// ─── Backends e contingência ─────────────────────────────────────────────────
// Supabase continua sendo a fonte principal. Quando Upstash também está
// configurado, cada alteração é espelhada nele. Se o Supabase ficar indisponível,
// as leituras e gravações continuam no Upstash; as chaves alteradas ficam marcadas
// e são devolvidas ao Supabase automaticamente quando ele responder novamente.
//
// DATABASE_URL derivada do próprio projeto Supabase NÃO é reserva: ela aponta para
// o mesmo banco. Por isso o único standby independente aqui é o Redis/Upstash.
const HAS_REDIS = !!(REDIS_URL && REDIS_TOKEN)
const FIREBASE_PRIMARY = HAS_FIREBASE && (process.env.DATABASE_PRIMARY === 'firebase' || (!supabase && !getPgUrl()))
const PRIMARY_BACKEND = FIREBASE_PRIMARY ? 'firebase' : supabase ? 'supabase' : getPgUrl() ? 'pg' : HAS_REDIS ? 'redis' : null
// Enquanto Supabase ainda é o principal, toda alteração também vai para o Firebase.
// Assim a cópia inicial pode acontecer com a plataforma online sem perder mudanças.
const SHADOW_FIREBASE = HAS_FIREBASE && !FIREBASE_PRIMARY && !!(supabase || getPgUrl())
const REPLICA_BACKEND = PRIMARY_BACKEND !== 'redis' && HAS_REDIS ? 'redis' : null
const BACKEND = REPLICA_BACKEND ? `${PRIMARY_BACKEND}+redis` : PRIMARY_BACKEND
const FAILOVER_DIRTY_SET = '__aula_csharp_failover_dirty__'
const FAILOVER_TOMBSTONE_PREFIX = '__aula_csharp_failover_deleted__:'
const FAILOVER_SEEDED_KEY = '__aula_csharp_failover_seeded__'
const FAILOVER_SEED_LOCK = '__aula_csharp_failover_seed_lock__'
let lastPrimaryFailureAt = null
let lastReplicaFailureAt = null
let syncInFlight = null
let storageHealthCache = null
const STORAGE_HEALTH_CACHE_MS = 5 * 60 * 1000

function positiveNumber(value, fallback) {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

async function loadStorageHealth() {
  if (storageHealthCache && Date.now() - storageHealthCache.at < STORAGE_HEALTH_CACHE_MS) {
    return storageHealthCache.value
  }

  const configuredLimitMb = positiveNumber(process.env.SUPABASE_DATABASE_LIMIT_MB, 500)
  const supabaseHealth = {
    configured: !!(supabase || getPgUrl()),
    available: false,
    usedBytes: null,
    limitBytes: Math.round(configuredLimitMb * 1024 * 1024),
    percent: null,
    limitSource: process.env.SUPABASE_DATABASE_LIMIT_MB ? 'environment' : 'free-plan-default',
    error: null,
  }

  if (supabaseHealth.configured && getPgUrl()) {
    try {
      const result = await withPg(client => client.query(
        'SELECT SUM(pg_database_size(datname))::bigint AS bytes FROM pg_database'
      ))
      const usedBytes = Number(result.rows[0]?.bytes)
      if (Number.isFinite(usedBytes)) {
        supabaseHealth.available = true
        supabaseHealth.usedBytes = usedBytes
        supabaseHealth.percent = Math.min(100, Math.max(0, usedBytes / supabaseHealth.limitBytes * 100))
      }
    } catch (error) {
      supabaseHealth.error = String(error?.message || error)
    }
  } else if (supabaseHealth.configured) {
    supabaseHealth.error = 'Adicione DATABASE_PASSWORD para medir o tamanho do banco.'
  }

  const reserveHealth = {
    configured: HAS_REDIS,
    available: false,
    keyCount: null,
    pendingSync: null,
    error: null,
  }
  if (HAS_REDIS) {
    try {
      reserveHealth.keyCount = Number(await redis('DBSIZE')) || 0
      reserveHealth.pendingSync = REPLICA_BACKEND
        ? Number(await redis('SCARD', FAILOVER_DIRTY_SET)) || 0
        : 0
      reserveHealth.available = true
    } catch (error) {
      reserveHealth.error = String(error?.message || error)
    }
  }

  const firebaseHealth = {
    configured: HAS_FIREBASE,
    available: false,
    recordCount: null,
    collection: FIREBASE_COLLECTION,
    databaseId: FIREBASE_DATABASE_ID,
    error: FIREBASE_CONFIG_ERROR || null,
  }
  if (HAS_FIREBASE) {
    try {
      await firebaseStore.get('__aula_csharp_health_probe__')
      firebaseHealth.available = true
    } catch (error) {
      firebaseHealth.error = String(error?.message || error)
    }
  }

  const value = {
    checkedAt: new Date().toISOString(),
    activeBackend: PRIMARY_BACKEND,
    firebase: firebaseHealth,
    supabase: supabaseHealth,
    reserve: reserveHealth,
  }
  storageHealthCache = { at: Date.now(), value }
  return value
}

function tombstoneKey(key) {
  return `${FAILOVER_TOMBSTONE_PREFIX}${encodeURIComponent(key)}`
}

const startsWithAny = (key, prefixes) => prefixes.some(p => key.startsWith(p))

// O Supabase devolve no máximo 1.000 linhas por consulta e não avisa que cortou o resto. Busca
// página por página, a partir da última chave recebida, até vir uma página incompleta.
const SUPABASE_PAGE = 1000
async function listSupabaseRows(columns, prefix, skip = [], suffix = '') {
  await ensureTable()
  const rows = []
  for (let last = null; ;) {
    let query = supabase.from(TABLE).select(columns).like('key', `${prefix}%${suffix}`)
    for (const p of skip) query = query.not('key', 'like', `${p}%`)
    if (last != null) query = query.gt('key', last)
    const { data, error } = await query.order('key').limit(SUPABASE_PAGE)
    if (error) throw new Error(`Supabase list: ${error.message}`)
    rows.push(...(data || []))
    if (!data || data.length < SUPABASE_PAGE) return rows
    last = data[data.length - 1].key
  }
}

// ─── memória por versão ──────────────────────────────────────────────────────────────────────────
// A cota do Supabase conta o que SAI do banco. Cada linha tem uma versão (updated_at), que toda
// gravação troca: perguntar só a versão custa ~100 bytes, e o conteúdo só é buscado de novo quando
// ela mudou. O banco continua sendo consultado sempre, então a resposta nunca é uma cópia velha.
const memoria = new Map() // chave -> { rev, bruto, value, at }
let memoriaTamanho = 0
const MEMORIA_MAX = 24_000_000 // caracteres
const MEMORIA_ITEM_MAX = 1_000_000 // backups não entram
const MEMORIA_VALIDADE = 10 * 60_000 // linha editada à mão no painel do Supabase não troca a versão
const USA_VERSAO = PRIMARY_BACKEND === 'supabase' && !REPLICA_BACKEND

// o banco devolve "…:00.12+00:00" para o que foi gravado como "…:00.120000Z": mesma versão
export function normalizaRev(bruto) {
  const m = /^(.+?)(?:\.(\d+))?(Z|[+-]\d\d:?\d\d)$/.exec(String(bruto || ''))
  if (!m) return String(bruto || '')
  return `${Date.parse(m[1].replace(' ', 'T') + m[3]) / 1000}.${(m[2] || '').padEnd(6, '0').slice(0, 6)}`
}
// milésimos do relógio + 3 casas sorteadas: duas gravações no mesmo milésimo têm versões diferentes
function novaRev() {
  return `${new Date().toISOString().slice(0, -1)}${String(Math.floor(Math.random() * 1000)).padStart(3, '0')}Z`
}
function esquece(key) {
  const velho = memoria.get(key)
  if (velho) { memoriaTamanho -= velho.value.length; memoria.delete(key) }
}
function lembra(key, bruto, value) {
  esquece(key)
  if (!bruto || typeof value !== 'string' || value.length > MEMORIA_ITEM_MAX) return
  memoria.set(key, { rev: normalizaRev(bruto), bruto, value, at: Date.now() })
  memoriaTamanho += value.length
  for (const k of memoria.keys()) { if (memoriaTamanho <= MEMORIA_MAX) break; esquece(k) }
}
function lembrado(key, rev) {
  const m = memoria.get(key)
  if (!m || Date.now() - m.at > MEMORIA_VALIDADE || (rev != null && m.rev !== rev)) return null
  return m
}

// endereço da consulta tem limite (~16 KB no Supabase): listas de chaves vão em pedaços
async function buscaLinhas(columns, keys) {
  const pedacos = []
  let atual = [], tamanho = 0
  for (const k of keys) {
    const n = encodeURIComponent(k).length + 3
    if (atual.length && tamanho + n > 5000) { pedacos.push(atual); atual = []; tamanho = 0 }
    atual.push(k); tamanho += n
  }
  if (atual.length) pedacos.push(atual)
  const respostas = await Promise.all(pedacos.map(async lote => {
    const { data, error } = await supabase.from(TABLE).select(columns).in('key', lote)
    if (error) throw new Error(`Supabase get: ${error.message}`)
    return data || []
  }))
  return respostas.flat()
}

// lê várias chaves de uma vez: Map chave -> { value, rev } (chave que não existe fica de fora).
// "conhecidas" são as versões que o navegador já tem: se não mudou, o conteúdo nem sai do banco.
async function leVarias(keys, conhecidas = {}) {
  await ensureTable()
  // aspas e barra invertida confundem a lista do filtro: essas vão uma a uma
  const simples = keys.filter(k => !/["\\]/.test(k)), estranhas = keys.filter(k => /["\\]/.test(k))
  const out = new Map()
  const guarda = row => { lembra(row.key, row.updated_at, row.value); out.set(row.key, { value: row.value, rev: normalizaRev(row.updated_at) }) }
  const temVersao = simples.some(k => conhecidas[k] || lembrado(k))
  if (!temVersao && simples.length) for (const row of await buscaLinhas('key, value, updated_at', simples)) guarda(row)
  else if (simples.length) {
    const faltam = []
    for (const row of await buscaLinhas('key, updated_at', simples)) {
      const rev = normalizaRev(row.updated_at), m = lembrado(row.key, rev)
      if (rev && conhecidas[row.key] === rev) out.set(row.key, { value: m?.value, rev, igual: true })
      else if (rev && m) out.set(row.key, { value: m.value, rev })
      else faltam.push(row.key)
    }
    if (faltam.length) for (const row of await buscaLinhas('key, value, updated_at', faltam)) guarda(row)
  }
  await Promise.all(estranhas.map(async k => {
    const value = await primaryStore.get(k)
    if (value != null) out.set(k, { value, rev: lembrado(k)?.rev || '' })
  }))
  return out
}

// listagem que só busca o conteúdo do que mudou desde a última vez
async function listaPorVersao(prefix, suffix = '') {
  const jaTem = [...memoria.keys()].some(k => k.startsWith(prefix))
  const completa = async () => {
    const rows = await listSupabaseRows('key, value, updated_at', prefix, [], suffix)
    for (const row of rows) lembra(row.key, row.updated_at, row.value)
    return rows.map(row => ({ key: row.key, value: row.value }))
  }
  if (!jaTem) return completa()
  const rows = await listSupabaseRows('key, updated_at', prefix, [], suffix)
  const valores = new Map(), faltam = []
  for (const row of rows) {
    const m = lembrado(row.key, normalizaRev(row.updated_at))
    if (m) valores.set(row.key, m.value); else faltam.push(row.key)
  }
  if (faltam.length > 20 && faltam.length > rows.length * 0.7) return completa()
  if (faltam.some(k => /["\\]/.test(k))) return completa()
  if (faltam.length) for (const row of await buscaLinhas('key, value, updated_at', faltam)) {
    lembra(row.key, row.updated_at, row.value); valores.set(row.key, row.value)
  }
  return rows.filter(row => valores.has(row.key)).map(row => ({ key: row.key, value: valores.get(row.key) }))
}

const primaryStore = {
  async compareAndSet(key, expected, value) {
    if (PRIMARY_BACKEND === 'firebase') return firebaseStore.compareAndSet(key, expected, value)
    if (PRIMARY_BACKEND === 'supabase') {
      await ensureTable()
      if (expected == null) {
        const rev = novaRev()
        const { error } = await supabase.from(TABLE).insert({ key, value, updated_at: rev })
        if (error?.code === '23505') { esquece(key); return false }
        if (error) throw new Error('student_write_failed')
        lembra(key, rev, value)
        if (SHADOW_FIREBASE) await firestoreShadowWrite(key, value, `${new Date().toISOString()}-${randomUUID()}`)
        return true
      }
      // Confere pela VERSÃO da linha. Antes o perfil inteiro ia no endereço da consulta, e o Supabase
      // recusa endereços acima de ~16 KB: um aluno com muito código guardado não conseguia salvar.
      let bruto = memoria.get(key)?.value === expected ? memoria.get(key).bruto : null
      if (!bruto) {
        const { data: linha, error: erroLeitura } = await supabase.from(TABLE).select('value, updated_at').eq('key', key).maybeSingle()
        if (erroLeitura) throw new Error('student_write_failed')
        if (!linha || linha.value !== expected) return false
        bruto = linha.updated_at
      }
      const rev = novaRev()
      const gravacao = supabase.from(TABLE).update({ value, updated_at: rev }).eq('key', key)
      const { data, error } = await (bruto ? gravacao.eq('updated_at', bruto) : gravacao.is('updated_at', null)).select('key')
      if (error) { esquece(key); throw new Error('student_write_failed') }
      const changed = data.length > 0
      if (changed) lembra(key, rev, value); else esquece(key)
      if (changed && SHADOW_FIREBASE) await firestoreShadowWrite(key, value, `${new Date().toISOString()}-${randomUUID()}`)
      return changed
    }
    if (PRIMARY_BACKEND === 'pg') {
      const r = expected == null
        ? await withPg(c => c.query(`INSERT INTO ${TABLE}(key,value,updated_at) VALUES($1,$2,NOW()) ON CONFLICT DO NOTHING RETURNING key`, [key,value]))
        : await withPg(c => c.query(`UPDATE ${TABLE} SET value=$3,updated_at=NOW() WHERE key=$1 AND value=$2 RETURNING key`, [key,expected,value]))
      const changed = r.rowCount > 0
      if (changed && SHADOW_FIREBASE) await firestoreShadowWrite(key, value, `${new Date().toISOString()}-${randomUUID()}`)
      return changed
    }
    return Number(await redis('EVAL', `-- student-cas
      local current = redis.call('GET', KEYS[1])
      if (ARGV[1] == 'missing' and not current) or (ARGV[1] == 'present' and current == ARGV[2]) then
        redis.call('SET', KEYS[1], ARGV[3]); return 1
      end
      return 0`, 1, key, expected == null ? 'missing' : 'present', expected ?? '', value)) === 1
  },
  async set(key, value) {
    if (PRIMARY_BACKEND === 'firebase') return firebaseStore.set(key, value)
    if (PRIMARY_BACKEND === 'supabase') {
      await ensureTable()
      const rev = novaRev()
      const { error } = await supabase
        .from(TABLE)
        .upsert({ key, value, updated_at: rev }, { onConflict: 'key' })
      if (error) { esquece(key); throw new Error(`Supabase set: ${error.message}`) }
      lembra(key, rev, value)
    } else if (PRIMARY_BACKEND === 'pg') {
      await withPg(c => c.query(
        `INSERT INTO ${TABLE}(key,value,updated_at) VALUES($1,$2,NOW()) ON CONFLICT(key) DO UPDATE SET value=$2,updated_at=NOW()`,
        [key, value]
      ))
    } else {
      await redis('SET', key, value)
    }
    if (SHADOW_FIREBASE) await firestoreShadowWrite(key, value, `${new Date().toISOString()}-${randomUUID()}`)
  },

  async get(key) {
    if (PRIMARY_BACKEND === 'firebase') return firebaseStore.get(key)
    if (PRIMARY_BACKEND === 'supabase') {
      await ensureTable()
      const { data, error } = await supabase.from(TABLE).select('value, updated_at').eq('key', key).maybeSingle()
      if (error) throw new Error(`Supabase get: ${error.message}`)
      if (data) lembra(key, data.updated_at, data.value); else esquece(key)
      return data?.value ?? null
    }
    if (PRIMARY_BACKEND === 'pg') {
      const r = await withPg(c => c.query(`SELECT value FROM ${TABLE} WHERE key=$1`, [key]))
      return r.rows[0]?.value ?? null
    }
    return redis('GET', key)
  },

  // skip: começos de chave que nem chegam a sair do banco (o que sai conta na cota do Supabase)
  async listWithValues(prefix, skip = []) {
    if (PRIMARY_BACKEND === 'firebase') return (await firebaseStore.listWithValues(prefix)).filter(item => !startsWithAny(item.key, skip))
    if (PRIMARY_BACKEND === 'supabase') return listSupabaseRows('key, value', prefix, skip)
    if (PRIMARY_BACKEND === 'pg') {
      const r = await withPg(c => c.query(
        `SELECT key,value FROM ${TABLE} WHERE key LIKE $1 AND NOT (key LIKE ANY($2::text[]))`,
        [`${prefix}%`, skip.map(p => `${p}%`)]
      ))
      return r.rows.map(row => ({ key: row.key, value: row.value }))
    }
    const ks = ((await redis('KEYS', `${prefix}*`)) || []).filter(k => !startsWithAny(k, skip))
    if (!ks.length) return []
    const vals = await redis('MGET', ...ks)
    return ks.map((k, i) => ({ key: k, value: vals[i] }))
  },

  // só os nomes das chaves, sem ler o conteúdo
  async listKeys(prefix) {
    if (PRIMARY_BACKEND === 'firebase') return (await firebaseStore.listWithValues(prefix)).map(item => item.key)
    if (PRIMARY_BACKEND === 'supabase') return (await listSupabaseRows('key', prefix)).map(row => row.key)
    if (PRIMARY_BACKEND === 'pg') {
      const r = await withPg(c => c.query(`SELECT key FROM ${TABLE} WHERE key LIKE $1`, [`${prefix}%`]))
      return r.rows.map(row => row.key)
    }
    return (await redis('KEYS', `${prefix}*`)) || []
  },

  async delete(key) {
    if (PRIMARY_BACKEND === 'firebase') return firebaseStore.delete(key)
    if (PRIMARY_BACKEND === 'supabase') {
      await ensureTable()
      esquece(key)
      const { error } = await supabase.from(TABLE).delete().eq('key', key)
      esquece(key)
      if (error) throw new Error(`Supabase delete: ${error.message}`)
    } else if (PRIMARY_BACKEND === 'pg') {
      await withPg(c => c.query(`DELETE FROM ${TABLE} WHERE key=$1`, [key]))
    } else {
      await redis('DEL', key)
    }
    if (SHADOW_FIREBASE) await firestoreShadowWrite(key, '', `${new Date().toISOString()}-${randomUUID()}`, true)
  },

  async deleteByPrefix(prefix) {
    if (PRIMARY_BACKEND === 'firebase') return firebaseStore.deleteByPrefix(prefix)
    let deletedKeys = []
    if (PRIMARY_BACKEND === 'supabase') {
      await ensureTable()
      const { data, error } = await supabase.from(TABLE).delete().like('key', `${prefix}%`).select('key')
      for (const k of [...memoria.keys()]) if (k.startsWith(prefix)) esquece(k)
      if (error) throw new Error(`Supabase deleteByPrefix: ${error.message}`)
      deletedKeys = (data || []).map(row => row.key)
    } else if (PRIMARY_BACKEND === 'pg') {
      const result = await withPg(c => c.query(`DELETE FROM ${TABLE} WHERE key LIKE $1 RETURNING key`, [`${prefix}%`]))
      deletedKeys = result.rows.map(row => row.key)
    } else {
      const ks = await redis('KEYS', `${prefix}*`)
      if (ks?.length) await redis('DEL', ...ks)
      deletedKeys = ks || []
    }
    if (SHADOW_FIREBASE) {
      const revision = `${new Date().toISOString()}-${randomUUID()}`
      for (const deletedKey of deletedKeys) await firestoreShadowWrite(deletedKey, '', revision, true)
    }
  },
}

const replicaStore = {
  compareAndSet: async (key, expected, value) => Number(await redis('EVAL', `-- replica-cas
    local current = redis.call('GET', KEYS[1])
    if (ARGV[1] == 'missing' and not current) or (ARGV[1] == 'present' and current == ARGV[2]) then
      redis.call('SET', KEYS[1], ARGV[3]); return 1
    end
    return 0`, 1, key, expected == null ? 'missing' : 'present', expected ?? '', value)) === 1,
  set: async (key, value) => { await redis('SET', key, value) },
  get: async key => redis('GET', key),
  async listKeys(prefix) {
    const ks = (await redis('KEYS', `${prefix}*`)) || []
    return ks.filter(k => ![FAILOVER_DIRTY_SET, FAILOVER_SEEDED_KEY, FAILOVER_SEED_LOCK].includes(k) && !k.startsWith(FAILOVER_TOMBSTONE_PREFIX))
  },
  async listWithValues(prefix, skip = []) {
    const dataKeys = (await this.listKeys(prefix)).filter(k => !startsWithAny(k, skip))
    if (!dataKeys.length) return []
    const vals = await redis('MGET', ...dataKeys)
    return dataKeys.map((key, i) => ({ key, value: vals[i] }))
  },
  delete: async key => { await redis('DEL', key) },
  async deleteByPrefix(prefix) {
    const items = await this.listWithValues(prefix)
    if (items.length) await redis('DEL', ...items.map(item => item.key))
    return items.map(item => item.key)
  },
}

async function markReplicaDirty(key, deleted = false) {
  if (!REPLICA_BACKEND) return
  mirroredHere.delete(key)
  dirtyCheck.pending = true
  dirtyCheck.at = Date.now()
  if (deleted) await redis('SET', tombstoneKey(key), '1')
  else await redis('DEL', tombstoneKey(key))
  await redis('SADD', FAILOVER_DIRTY_SET, key)
}

async function clearReplicaDirty(key) {
  await redis('SREM', FAILOVER_DIRTY_SET, key)
  await redis('DEL', tombstoneKey(key))
}

async function mirrorValue(key, value) {
  if (!REPLICA_BACKEND) return
  try {
    if (value == null) await replicaStore.delete(key)
    else await replicaStore.set(key, value)
    await clearReplicaDirty(key)
    if (value == null) mirroredHere.delete(key)
    else rememberMirrored(key, value)
  } catch {
    lastReplicaFailureAt = new Date().toISOString()
  }
}

async function syncDirtyKeys(limit = 50) {
  if (!REPLICA_BACKEND) return { synced: 0, pending: 0 }
  if (syncInFlight) return syncInFlight
  syncInFlight = (async () => {
    const dirty = ((await redis('SMEMBERS', FAILOVER_DIRTY_SET)) || []).slice(0, limit)
    let synced = 0
    for (const key of dirty) {
      const deleted = !!(await redis('GET', tombstoneKey(key)))
      const value = deleted ? null : await replicaStore.get(key)
      if (deleted) await primaryStore.delete(key)
      else if (value != null) await primaryStore.set(key, value)
      await clearReplicaDirty(key)
      synced++
    }
    const pending = Number(await redis('SCARD', FAILOVER_DIRTY_SET)) || 0
    if (synced) lastPrimaryFailureAt = null
    dirtyCheck.pending = pending > 0
    dirtyCheck.at = Date.now()
    return { synced, pending }
  })().catch(() => {
    lastPrimaryFailureAt = new Date().toISOString()
    return { synced: 0, pending: null }
  }).finally(() => { syncInFlight = null })
  return syncInFlight
}

async function syncAllDirtyKeys() {
  let total = 0
  for (let batch = 0; batch < 50; batch++) {
    const result = await syncDirtyKeys(500)
    total += result.synced || 0
    if (!result.pending) return { synced: total, pending: result.pending }
  }
  return { synced: total, pending: Number(await redis('SCARD', FAILOVER_DIRTY_SET)) || 0 }
}

async function trySyncInBackground() {
  if (!REPLICA_BACKEND || syncInFlight) return
  if (!(await replicaMayHaveDirtyKeys())) return
  void syncDirtyKeys(20)
}

async function replicaKeyIsDirty(key) {
  if (!REPLICA_BACKEND) return false
  return Number(await redis('SISMEMBER', FAILOVER_DIRTY_SET, key)) === 1
}

// ─── economia de comandos no Redis ───────────────────────────────────────────────────────────
// Com o banco principal saudável, cada leitura gastava ~7 comandos no Redis (conferir a cópia,
// conferir/listar pendências, regravar o valor e limpar duas marcas) — o plano grátis do Upstash
// tem 500 mil comandos por mês. Três memórias por instância da função cortam quase tudo isso sem
// mudar a garantia de recuperação depois de uma queda:
//  • replicaSeededHere: a marca "cópia pronta" nunca é apagada depois de criada; basta ler uma vez.
//  • dirtyCheck: a lista de pendências só cresce quando o banco principal falha; é conferida no
//    máximo a cada 30s (e na hora, nesta instância, se ela mesma registrou uma pendência). As
//    gravações (compareAndSet) continuam conferindo sempre, chave por chave.
//  • mirroredHere: numa LEITURA, só regrava a cópia se o valor mudou desde a última vez que esta
//    instância a gravou. As gravações continuam espelhando sempre, como antes.
let replicaSeededHere = false
const DIRTY_CHECK_MS = 30000
const dirtyCheck = { at: 0, pending: true }
const mirroredHere = new Map()
const MIRRORED_MAX = 3000

async function replicaMayHaveDirtyKeys() {
  if (Date.now() - dirtyCheck.at < DIRTY_CHECK_MS) return dirtyCheck.pending
  try {
    dirtyCheck.pending = (Number(await redis('SCARD', FAILOVER_DIRTY_SET)) || 0) > 0
  } catch {
    dirtyCheck.pending = true
  }
  dirtyCheck.at = Date.now()
  return dirtyCheck.pending
}

function rememberMirrored(key, value) {
  if (mirroredHere.size >= MIRRORED_MAX) mirroredHere.delete(mirroredHere.keys().next().value)
  mirroredHere.delete(key)
  mirroredHere.set(key, value)
}

// espelho usado nas LEITURAS: a chave não está pendente (conferido antes), então só falta regravar
// o valor na cópia — e só se ele mudou desde a última gravação feita por esta instância
// Grava só se a chave NÃO estiver na lista de pendências, num passo atômico: outra instância pode
// ter aceitado uma gravação no Redis durante uma queda que esta instância ainda não viu (ela guarda
// "sem pendências" por até 30s), e esse valor não pode ser coberto pelo valor antigo do primário.
// Devolve false quando a chave está pendente — quem leu deve sincronizar e ler de novo.
const MIRROR_IF_CLEAN = `-- mirror-if-clean
    if redis.call('SISMEMBER', KEYS[2], KEYS[1]) == 1 then return 0 end
    redis.call('SET', KEYS[1], ARGV[1]); return 1`
async function mirrorOnRead(key, value) {
  if (!REPLICA_BACKEND || mirroredHere.get(key) === value) return true
  try {
    const written = Number(await redis('EVAL', MIRROR_IF_CLEAN, 2, key, FAILOVER_DIRTY_SET, value)) === 1
    if (!written) { dirtyCheck.pending = true; dirtyCheck.at = Date.now(); return false }
    rememberMirrored(key, value)
  } catch {
    lastReplicaFailureAt = new Date().toISOString()
  }
  return true
}

async function ensureReplicaSeeded() {
  if (!REPLICA_BACKEND) return false
  if (replicaSeededHere) return true
  try {
    if (await redis('GET', FAILOVER_SEEDED_KEY)) { replicaSeededHere = true; return true }
    const locked = await redis('SET', FAILOVER_SEED_LOCK, String(Date.now()), 'NX', 'EX', 60)
    if (!locked) {
      // Outra instância da função está copiando. Espera pouco; se ainda não terminou,
      // usa apenas o primário nesta chamada em vez de tratar uma réplica vazia como válida.
      for (let i = 0; i < 5; i++) {
        await new Promise(resolve => setTimeout(resolve, 150))
        if (await redis('GET', FAILOVER_SEEDED_KEY)) return true
      }
      return false
    }
    try {
      // Alterações feitas numa queda anterior são mais novas e precisam voltar antes
      // da cópia geral, para não serem substituídas pela versão antiga do primário.
      const dirty = await syncAllDirtyKeys()
      if (dirty.pending) return false
      const items = await primaryStore.listWithValues('', NOT_MIRRORED_PREFIXES)
      for (const item of items) await replicaStore.set(item.key, item.value)
      await redis('SET', FAILOVER_SEEDED_KEY, new Date().toISOString())
      replicaSeededHere = true
      return true
    } finally {
      await redis('DEL', FAILOVER_SEED_LOCK).catch(() => {})
    }
  } catch {
    lastReplicaFailureAt = new Date().toISOString()
    return false
  }
}

// Contadores passageiros (limite de requisições, tentativas de senha) mudam em TODA requisição e
// não precisam de cópia: espelhá-los gastava ~4 comandos do Redis por requisição à toa. Ficam só
// no banco principal; se ele cair, o rateLimitCheck já libera o uso normal (ver o catch dele).
const NOT_MIRRORED_PREFIXES = ['ratelimit:', 'loginfail:', 'musiccache:']
const NOT_MIRRORED = /^(ratelimit:|loginfail:|musiccache:)/

// ─── Operações resilientes ───────────────────────────────────────────────────
const store = {
  async compareAndSet(key, expected, value) {
    if (!REPLICA_BACKEND || NOT_MIRRORED.test(key)) return primaryStore.compareAndSet(key, expected, value)
    const replicaReady = await ensureReplicaSeeded()
    if (replicaReady && await replicaKeyIsDirty(key)) await syncDirtyKeys(50)
    else if (replicaReady) await trySyncInBackground()
    try {
      const changed = await primaryStore.compareAndSet(key, expected, value)
      if (changed) await mirrorValue(key, value)
      return changed
    } catch (error) {
      lastPrimaryFailureAt = new Date().toISOString()
      if (!replicaReady) throw error
      const changed = await replicaStore.compareAndSet(key, expected, value)
      if (changed) await markReplicaDirty(key)
      return changed
    }
  },
  async set(key, value) {
    if (!REPLICA_BACKEND || NOT_MIRRORED.test(key)) return primaryStore.set(key, value)
    const replicaReady = await ensureReplicaSeeded()
    if (replicaReady) await trySyncInBackground()
    try {
      await primaryStore.set(key, value)
      await mirrorValue(key, value)
    } catch (error) {
      lastPrimaryFailureAt = new Date().toISOString()
      if (!replicaReady) throw error
      await replicaStore.set(key, value)
      await markReplicaDirty(key)
    }
  },
  async get(key) {
    if (!REPLICA_BACKEND || NOT_MIRRORED.test(key)) return primaryStore.get(key)
    const replicaReady = await ensureReplicaSeeded()
    // Uma gravação feita durante a queda ainda é a versão mais nova, mesmo se o
    // Supabase acabou de voltar. Tenta sincronizá-la antes de ler o primário.
    // (Só confere chave por chave quando pode haver pendência — ver replicaMayHaveDirtyKeys.)
    const mayBeDirty = replicaReady && await replicaMayHaveDirtyKeys()
    if (mayBeDirty && await replicaKeyIsDirty(key)) await syncDirtyKeys(50)
    else if (mayBeDirty) await trySyncInBackground()
    try {
      let value = await primaryStore.get(key)
      // Não cai para uma cópia possivelmente antiga quando o primário respondeu
      // legitimamente "não existe". Se a chave estava pendente, o syncDirtyKeys acima já
      // limpou a marca; aqui só falta manter a cópia em dia.
      if (value != null && !(await mirrorOnRead(key, value))) {
        // outra instância gravou esta chave no Redis durante uma queda: leva para o primário e relê
        await syncDirtyKeys(50)
        value = await primaryStore.get(key)
      }
      return value
    } catch (error) {
      lastPrimaryFailureAt = new Date().toISOString()
      if (!replicaReady) throw error
      return replicaStore.get(key)
    }
  },
  async listWithValues(prefix, skip = []) {
    if (!REPLICA_BACKEND) return primaryStore.listWithValues(prefix, skip)
    const replicaReady = await ensureReplicaSeeded()
    // Listagens (perfis, turmas, placares) não podem omitir itens criados durante
    // a indisponibilidade. Aguarda um lote de reconciliação antes de consultar.
    if (replicaReady && await replicaMayHaveDirtyKeys()) await syncDirtyKeys(100)
    try {
      const items = await primaryStore.listWithValues(prefix, skip)
      const clean = await Promise.all(items.map(item => mirrorOnRead(item.key, item.value)))
      if (clean.every(Boolean)) return items
      await syncDirtyKeys(100)
      return await primaryStore.listWithValues(prefix, skip) // await: uma falha aqui ainda cai na cópia
    } catch (error) {
      lastPrimaryFailureAt = new Date().toISOString()
      if (!replicaReady) throw error
      return replicaStore.listWithValues(prefix, skip)
    }
  },
  async listKeys(prefix) {
    if (!REPLICA_BACKEND) return primaryStore.listKeys(prefix)
    const replicaReady = await ensureReplicaSeeded()
    if (replicaReady && await replicaMayHaveDirtyKeys()) await syncDirtyKeys(100)
    try {
      return await primaryStore.listKeys(prefix)
    } catch (error) {
      lastPrimaryFailureAt = new Date().toISOString()
      if (!replicaReady) throw error
      return replicaStore.listKeys(prefix)
    }
  },
  async delete(key) {
    if (!REPLICA_BACKEND) return primaryStore.delete(key)
    const replicaReady = await ensureReplicaSeeded()
    if (replicaReady) await trySyncInBackground()
    try {
      await primaryStore.delete(key)
      await mirrorValue(key, null)
    } catch (error) {
      lastPrimaryFailureAt = new Date().toISOString()
      if (!replicaReady) throw error
      await replicaStore.delete(key)
      await markReplicaDirty(key, true)
    }
  },
  async deleteByPrefix(prefix) {
    if (!REPLICA_BACKEND) return primaryStore.deleteByPrefix(prefix)
    const replicaReady = await ensureReplicaSeeded()
    if (replicaReady) await trySyncInBackground()
    let replicaKeys = []
    if (replicaReady) {
      try {
        replicaKeys = (await replicaStore.listWithValues(prefix)).map(item => item.key)
      } catch {
        lastReplicaFailureAt = new Date().toISOString()
      }
    }
    try {
      await primaryStore.deleteByPrefix(prefix)
    } catch (error) {
      lastPrimaryFailureAt = new Date().toISOString()
      if (!replicaReady) throw error
      const deletedKeys = replicaKeys.length
        ? (await replicaStore.deleteByPrefix(prefix), replicaKeys)
        : await replicaStore.deleteByPrefix(prefix)
      await Promise.all(deletedKeys.map(key => markReplicaDirty(key, true)))
      return
    }
    if (replicaReady) {
      try {
        await replicaStore.deleteByPrefix(prefix)
        await Promise.all(replicaKeys.map(clearReplicaDirty))
      } catch {
        // O primário já confirmou a exclusão. Uma falha só da réplica não pode
        // transformar a operação em erro nem marcar o Supabase como indisponível.
        lastReplicaFailureAt = new Date().toISOString()
      }
    }
  },
}

export async function syncReplicaFromPrimary() {
  if (!REPLICA_BACKEND) return { ok: false, reason: 'replica_not_configured' }
  const dirtyResult = await syncAllDirtyKeys()
  if (dirtyResult.pending) return { ok: false, reason: 'pending_sync', ...dirtyResult }
  const items = await primaryStore.listWithValues('', NOT_MIRRORED_PREFIXES)
  for (const item of items) await replicaStore.set(item.key, item.value)
  await redis('SET', FAILOVER_SEEDED_KEY, new Date().toISOString())
  return { ok: true, copied: items.length, ...dirtyResult }
}

// ─── limite de uso (rate limit) — usado pelo api/claude.js pra não deixar um bug em loop ou um
// uso indevido esgotar a cota de tokens da IA. O contador fica no MESMO banco de dados, pra
// funcionar mesmo com várias instâncias do servidor rodando ao mesmo tempo (padrão do Vercel) ──
export async function rateLimitCheck(bucketKey, max, windowSeconds) {
  if (!BACKEND) return true // sem banco configurado, não tem onde guardar o contador — deixa passar
  try {
    const now = Date.now()
    const raw = await store.get(bucketKey)
    let data = raw ? JSON.parse(raw) : null
    if (!data || now > data.resetAt) data = { count: 0, resetAt: now + windowSeconds * 1000 }
    data.count++
    await store.set(bucketKey, JSON.stringify(data))
    return data.count <= max
  } catch {
    return true // se o próprio rate limit falhar por algum motivo, não trava o uso normal por causa disso
  }
}

// Limite das leituras e gravações comuns: conta na memória desta instância. Guardar o contador no banco
// custava duas consultas a mais em TODO pedido. Serve só para frear um laço descontrolado; os limites
// que protegem nota, senha e IA continuam no banco (rateLimitCheck).
const contadores = new Map()
function limiteNaMemoria(bucketKey, max, windowSeconds) {
  const now = Date.now()
  let data = contadores.get(bucketKey)
  if (!data || now > data.resetAt) {
    if (contadores.size > 5000) for (const [k, v] of contadores) if (now > v.resetAt) contadores.delete(k)
    data = { count: 0, resetAt: now + windowSeconds * 1000 }
    contadores.set(bucketKey, data)
  }
  return ++data.count <= max
}

function safeStudentName(name) {
  return String(name || '').trim().replace(/\s+/g, '_').replace(/["'\/\\:]/g, '').slice(0, 80)
}

const LOBBY_STALE_MS = 45_000
function safeLobbyTurma(value) {
  return String(value || '').replace(/[^a-zA-Z0-9-]/g, '').slice(0, 80)
}
function lobbyStateKey(turma) { return `lobby:state:${turma}` }
function lobbyWaitingKey(turma, student) { return `lobby:waiting:${turma}:${student}` }
function lobbyAccessKey(turma, student) { return `lobby:access:${turma}:${student}` }
function newLobbyCycle() { return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}` }
function parseStoredObject(raw) {
  try { const value = raw ? JSON.parse(raw) : null; return value && typeof value === 'object' ? value : null } catch { return null }
}
async function getLobbyState(turma) {
  const saved = parseStoredObject(await store.get(lobbyStateKey(turma)))
  if (saved?.cycleId) return { open: saved.open === true, cycleId: String(saved.cycleId), updatedAt: Number(saved.updatedAt) || 0 }
  // Perfis especiais continuam entrando direto; as turmas de aula começam com os portões fechados.
  const initial = { open: turma === 'teste' || turma === 'linguagens', cycleId: newLobbyCycle(), updatedAt: Date.now() }
  await store.set(lobbyStateKey(turma), JSON.stringify(initial))
  return initial
}

export async function canStudentUseMusic(turmaId, studentName) {
  const turma = String(turmaId || '').replace(/[^a-zA-Z0-9-]/g, '').slice(0, 80)
  const student = safeStudentName(studentName)
  if (!turma || !student) return false
  const [profile, rawMeta, bloqueio] = await Promise.all([
    store.get(`student:${turma}:${student}`),
    store.get('teachermeta:main'),
    store.get(`musiclock:${turma}`),
  ])
  let meta = {}
  try { meta = rawMeta ? JSON.parse(rawMeta) : {} } catch {}
  return Boolean(profile && bloqueio !== '1' && meta?.musicSettings?.[turma]?.enabled)
}
// respostas guardadas da pesquisa de músicas (ver api/music-search.js)
export async function lerBuscaGuardada(gaveta) { try { return parseStoredObject(await store.get(`musiccache:${gaveta}`)) } catch { return null } }
export async function guardarBusca(gaveta, dados) { try { await store.set(`musiccache:${gaveta}`, JSON.stringify(dados)) } catch {} }
// link do YouTube → número do vídeo; qualquer outro endereço é recusado
function videoDoYouTube(endereco) {
  let url
  try { url = new URL(String(endereco || '').trim()) } catch { return '' }
  if (url.protocol !== 'https:') return ''
  const casa = url.hostname.replace(/^(www|m|music)\./, '')
  const id = casa === 'youtu.be' ? url.pathname.slice(1) : casa === 'youtube.com' ? url.searchParams.get('v') : ''
  return /^[\w-]{11}$/.test(id || '') ? id : ''
}

// ─── tentativas de login do professor — NÃO tranca de vez (a carreta inteira às vezes divide um
// único IP/roteador com a turma toda, então um bloqueio duro podia deixar o professor de verdade
// trancado fora por causa de criança curiosa chutando senha). Em vez disso, cada erro seguido
// AUMENTA o atraso da próxima tentativa, o que já torna adivinhação automatizada inviável ──
export async function loginFailCount(bucketKey) {
  if (!BACKEND) return 0
  try {
    const raw = await store.get(bucketKey)
    const data = raw ? JSON.parse(raw) : null
    if (!data || Date.now() > data.resetAt) return 0
    return data.count
  } catch {
    return 0
  }
}
export async function recordLoginFailure(bucketKey, windowSeconds) {
  if (!BACKEND) return
  try {
    const now = Date.now()
    const raw = await store.get(bucketKey)
    let data = raw ? JSON.parse(raw) : null
    if (!data || now > data.resetAt) data = { count: 0, resetAt: now + windowSeconds * 1000 }
    data.count++
    await store.set(bucketKey, JSON.stringify(data))
  } catch {}
}
export async function clearLoginFailures(bucketKey) {
  if (!BACKEND) return
  try { await store.delete(bucketKey) } catch {}
}

// ─── backup automático agendado (chamado pelo Vercel Cron via api/backup.js) — grava uma cópia
// de tudo dentro do MESMO banco, sob uma chave própria por data, e apaga sozinho os snapshots
// mais antigos além do limite. Não é backup "fora do banco" (se o banco inteiro sumir, o backup
// some junto), mas já protege contra bug/ação errada apagando ou corrompendo chaves específicas ──
const BACKUP_PREFIX = 'backup:'
// ficha com o tamanho de cada backup, para o painel mostrar a lista sem reler os backups inteiros
const BACKUP_INFO_KEY = 'backupinfo:recent'
const BACKUP_SKIP = ['versoes:', 'ratelimit:', 'musiccache:', 'ai:health', 'loginfail:', 'backup:', 'backupinfo:', 'errorlog:', 'adminlog:', 'student-summary:', 'lobby:']

// ─── log de erros de JS não tratados, mandado sozinho por qualquer sessão (aluno ou professor) —
// ver reportClientError em storage.js / o listener global em App.jsx. Uma lista só, capada nas
// últimas ERROR_LOG_MAX entradas (não precisa de uma chave por erro; ninguém consulta erro
// antigo individualmente, só a lista recente inteira) ──
const ERROR_LOG_KEY = 'errorlog:recent'
const ERROR_LOG_MAX = 50

// ─── auditoria das ações só-do-professor: toda ação que passou pela verificação de senha em
// needsTeacherAuth (apagar, travar teclado, mudar configuração de turma etc.) fica registrada aqui
// — não pra desconfiar do professor, mas pra dar visibilidade de quando alguém mais usou a senha
// (compartilhada sem querer, adivinhada, etc.) e o que foi feito com ela. Mesmo padrão de lista
// única capada do log de erros acima; nunca guarda o valor em si, só a ação/chave/IP/quando ──
const ADMIN_LOG_KEY = 'adminlog:recent'
const ADMIN_LOG_MAX = 300
// O painel consulta a sala de embarque, os apoios e os check-ins sozinho, várias vezes por minuto.
// Anotar cada consulta enchia as 300 linhas em minutos (sumindo com o que importa) e relia e regravava
// a lista inteira toda vez. Mudanças são sempre anotadas; consultas, uma vez por hora de cada lugar.
const SO_CONSULTA = new Set(['get', 'mget', 'list_with_values', 'lobby_list', 'list_music_suggestions', 'storage_health', 'get_recent_errors'])
const consultasAnotadas = new Map()
function valeRegistrar(action, key, ip) {
  if (action === 'get_admin_log') return false
  if (!SO_CONSULTA.has(action)) return true
  const id = `${action}|${key || ''}|${ip}`, now = Date.now()
  if (now - (consultasAnotadas.get(id) || 0) < 3_600_000) return false
  if (consultasAnotadas.size > 2000) consultasAnotadas.clear()
  consultasAnotadas.set(id, now)
  return true
}
async function recordAdminAction(action, key, ip) {
  try {
    const raw = await store.get(ADMIN_LOG_KEY)
    let entries = []
    try { entries = raw ? JSON.parse(raw) : [] } catch { entries = [] }
    entries.push({ action: String(action || '').slice(0, 40), key: String(key || '').slice(0, 200), ip: String(ip || '').slice(0, 60), at: Date.now() })
    if (entries.length > ADMIN_LOG_MAX) entries = entries.slice(entries.length - ADMIN_LOG_MAX)
    await store.set(ADMIN_LOG_KEY, JSON.stringify(entries))
  } catch {}
}
async function readBackupInfo() {
  try { return JSON.parse(await store.get(BACKUP_INFO_KEY)) || {} } catch { return {} }
}
// Os backups antigos nunca são lidos aqui: cada um é quase uma cópia do banco inteiro, e reler os 14
// todo dia gastava muito mais cota do que os dados da turma.
export async function createBackupSnapshot(keep = 14) {
  if (!BACKEND) return { ok: false, reason: 'no_backend' }
  const items = await store.listWithValues('', BACKUP_SKIP)
  const snapshot = JSON.stringify(Object.fromEntries(items.map(item => [item.key, item.value])))
  const key = `${BACKUP_PREFIX}${new Date().toISOString()}`
  await store.set(key, snapshot)
  const backups = (await store.listKeys(BACKUP_PREFIX)).sort()
  const toDelete = backups.slice(0, Math.max(0, backups.length - keep))
  for (const k of toDelete) await store.delete(k)
  const sizes = { ...(await readBackupInfo()), [key]: snapshot.length }
  const kept = backups.slice(toDelete.length).filter(k => sizes[k] != null)
  // sem a ficha, só o tamanho deixa de aparecer: uma falha aqui não desfaz o backup já guardado
  await store.set(BACKUP_INFO_KEY, JSON.stringify(Object.fromEntries(kept.map(k => [k, sizes[k]])))).catch(() => {})
  return { ok: true, key, keys: items.length, deleted: toDelete.length }
}
export async function listBackups() {
  if (!BACKEND) return []
  const [keys, sizes] = await Promise.all([store.listKeys(BACKUP_PREFIX), readBackupInfo()])
  // backup feito antes da ficha existir fica sem tamanho (null)
  return keys.map(key => ({ key, size: sizes[key] ?? null })).sort((a, b) => b.key.localeCompare(a.key))
}

// ─── verifica a senha do professor com o mesmo atraso crescente por tentativa errada do
// /api/auth, aplicado sempre que uma senha É de fato tentada (campo "auth" não vazio) — inclusive
// em ações que não EXIGEM senha pra funcionar, como "get" de uma chave qualquer. Sem isso, dava pra
// chutar a senha sem limite nenhum usando a redação condicional de "get" como oráculo (gabarito de
// prova/quiz/torneio some ou aparece dependendo só de acertar a senha), sem nunca cair no 403 que
// dispararia o throttle. Quando "auth" está vazio (a esmagadora maioria das leituras anônimas
// normais), devolve false na hora sem gastar nenhuma chamada a mais no banco.
async function checkTeacherAuth(ip, auth) {
  if (!auth) return false
  const bucketKey = teacherLoginFailBucket(ip)
  const fails = await loginFailCount(bucketKey)
  if (fails > 0) await new Promise(r => setTimeout(r, Math.min(400 + fails * 500, 6000)))
  const ok = isValidTeacherPassword(auth)
  if (ok) { if (fails > 0) await clearLoginFailures(bucketKey) }
  else await recordLoginFailure(bucketKey, 600)
  return ok
}

// ─── limites generosos de uso pra "set"/"get"/"delete"/"list_with_values" — essas quatro ações
// nunca tiveram NENHUM limite, mesmo sendo o coração de todo o app (autosave, polling de duelo/chefão/
// torneio, etc.), o que deixava um bug em loop (ou um script malicioso) capaz de martelar o banco sem
// nenhum freio. Os números são bem folgados de propósito — uma sala inteira de alunos compartilhando
// o wifi da escola gera bem menos que isso por minuto — servem só pra barrar um loop descontrolado.
const KV_RATE_LIMITS = { kvset: [600, 60], kvget: [1200, 60], kvdelete: [300, 60], kvlist: [300, 60] }
// leitura de uma chave do jeito que o cliente pode ver: cadastro sem data de nascimento/CPF,
// prova/quiz/torneio/duelo sem gabarito (quando não é o professor). Usada pelo 'get' e pelo 'mget'.
async function readForClient(key, authorized) {
  const value = USA_VERSAO ? (await leVarias([key])).get(key)?.value ?? null : await store.get(key)
  return ocultaParaCliente(key, value, authorized)
}
function ocultaParaCliente(key, value, authorized) {
  const raw = redactStudentValue(key, value, authorized)
  return redactDuelQuestions(key, redactTourneyConfig(key, redactQuizRoom(key, redactExamConfig(key, raw, authorized), authorized), authorized), authorized)
}
// listagens públicas que dezenas de alunos pedem o tempo todo: uma resposta vale por 8 s para todos
// (qualquer gravação feita por aqui no mesmo grupo joga a cópia fora na hora)
const LISTAS_NO_LOTE = ['partner:', 'student-summary:']
const listasCurtas = new Map()
async function listaCurta(prefix, authorized) {
  const guardada = listasCurtas.get(prefix)
  if (!authorized && guardada && Date.now() - guardada.at < 8000) return guardada.itens
  const entrada = { at: Date.now(), itens: (USA_VERSAO ? listaPorVersao(prefix) : store.listWithValues(prefix)).then(itens => itens.map(i => ({ key: i.key, value: i.value }))) }
  listasCurtas.set(prefix, entrada)
  if (listasCurtas.size > 60) listasCurtas.delete(listasCurtas.keys().next().value)
  entrada.itens.catch(() => listasCurtas.delete(prefix))
  return entrada.itens
}
function mudouLista(key) { for (const p of listasCurtas.keys()) if (String(key).startsWith(p) || p.startsWith(String(key))) listasCurtas.delete(p) }
// a batida do aluno usa ~30 chaves; o teto evita que um pedido só vire uma varredura do banco
const MGET_MAX_KEYS = 40

async function checkKvRateLimit(res, bucket, ip) {
  const [max, windowSeconds] = KV_RATE_LIMITS[bucket]
  const within = limiteNaMemoria(`ratelimit:${bucket}:${ip}`, max, windowSeconds)
  if (!within) { res.status(429).json({ error: 'rate_limited', message: 'Muitos pedidos seguidos desse mesmo lugar. Aguarde um pouco e tente de novo.' }); return false }
  return true
}

// ─── Handler ─────────────────────────────────────────────────────────────────
async function listLegacySupabaseItems() {
  if (supabase) {
    await ensureTable()
    const items = []
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase
        .from(TABLE)
        .select('key, value, updated_at')
        .order('key')
        .range(from, from + 999)
      if (error) throw new Error(`Supabase migration read: ${error.message}`)
      items.push(...(data || []).map(row => ({ key: row.key, value: row.value, updatedAt: row.updated_at || '' })))
      if (!data || data.length < 1000) break
    }
    return items
  }
  if (getPgUrl()) {
    const result = await withPg(client => client.query(`SELECT key,value,updated_at FROM ${TABLE} ORDER BY key`))
    return result.rows.map(row => ({ key: row.key, value: row.value, updatedAt: row.updated_at?.toISOString?.() || String(row.updated_at || '') }))
  }
  throw new Error('Supabase antigo não está configurado; não há origem para a migração.')
}

async function migrateLegacyDataToFirebase() {
  if (!HAS_FIREBASE) throw new Error('Configure o Firebase antes de iniciar a migração.')
  if (FIREBASE_PRIMARY) throw new Error('Migração bloqueada: o Firebase já é o banco principal.')
  const items = await listLegacySupabaseItems()
  let migrated = 0
  let skipped = 0

  const inline = []
  for (const item of items) {
    if (Buffer.byteLength(String(item.value), 'utf8') > FIREBASE_INLINE_VALUE_BYTES) {
      const existing = await firestoreFetch(firestoreDocument(item.key), { method: 'GET' }, [404])
      if (existing.status === 404) {
        const written = await firestoreSet(item.key, item.value, 'missing', { sourceRevision: item.updatedAt || '' })
        if (await firestoreConflict(written)) skipped++
        else migrated++
      } else {
        skipped++
      }
    } else {
      inline.push(item)
    }
  }

  // batchWrite avalia a precondição por documento: registros já atualizados pelo
  // dual-write são preservados em vez de serem substituídos pela cópia antiga.
  let batch = []
  let batchBytes = 0
  const flushBatch = async () => {
    if (!batch.length) return
    const result = await firestoreCreateMissing(batch)
    migrated += result.migrated
    skipped += result.skipped
    batch = []
    batchBytes = 0
  }
  for (const item of inline) {
    const estimatedBytes = Buffer.byteLength(JSON.stringify(item), 'utf8') + 2048
    if (batch.length >= 20 || batchBytes + estimatedBytes > 8 * 1024 * 1024) await flushBatch()
    batch.push(item)
    batchBytes += estimatedBytes
  }
  await flushBatch()
  return {
    ok: true,
    migrated,
    skipped,
    total: items.length,
    dualWriteActive: SHADOW_FIREBASE,
    source: 'supabase',
    destination: 'firebase',
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const { action, key, value, prefix, auth } = req.body || {}
  const ip = clientIp(req)

  const authKey = (action === 'delete_by_prefix' || action === 'list_with_values') ? prefix : key
  if (needsTeacherAuth(action, authKey)) {
    if (!(await checkTeacherAuth(ip, auth))) {
      return res.status(403).json({ error: 'forbidden', message: 'Essa ação é só do professor — senha inválida ou ausente.' })
    }
    // ação privilegiada de verdade (senha conferida agora mesmo) — registra quem fez o quê, sem
    // guardar o valor em si. "get_admin_log" fica de fora de propósito: só consultar o próprio log
    // não é uma ação administrativa que valha a pena registrar (senão cada consulta gerava uma
    // entrada nova só de olhar a lista)
    if (valeRegistrar(action, authKey, ip)) await recordAdminAction(action, authKey, ip)
  }

  if (action === 'check') {
    let pendingSync = null
    if (REPLICA_BACKEND) {
      try { pendingSync = Number(await redis('SCARD', FAILOVER_DIRTY_SET)) || 0 } catch {}
    }
    return res.json({
      configured: !!BACKEND,
      backend: BACKEND,
      primary: PRIMARY_BACKEND,
      replica: REPLICA_BACKEND,
      failoverReady: !!REPLICA_BACKEND,
      pendingSync,
      lastPrimaryFailureAt,
      lastReplicaFailureAt,
      hasSupabase: !!supabase,
      hasPg: !!getPgUrl(),
      hasRedis: HAS_REDIS,
    })
  }

  if (!BACKEND) {
    return res.status(503).json({
      error: 'storage_not_configured',
      message:
        'Banco não configurado. Adicione no Vercel (Settings → Environment Variables):\n' +
        '• Supabase: SUPABASE_URL + SUPABASE_SERVICE_KEY + DATABASE_PASSWORD\n' +
        '• Vercel KV / Upstash: KV_REST_API_URL + KV_REST_API_TOKEN',
    })
  }

  try {
    switch (action) {
      case 'lobby_join': {
        const withinLimit = limiteNaMemoria(`ratelimit:lobby:${ip}`, 900, 60)
        if (!withinLimit) return res.status(429).json({ error: 'rate_limited' })
        const turma = safeLobbyTurma(req.body?.turmaId)
        const student = safeStudentName(req.body?.studentName)
        if (!turma || !student) return res.status(400).json({ error: 'invalid_student' })
        const state = await getLobbyState(turma)
        const access = parseStoredObject(await store.get(lobbyAccessKey(turma, student)))
        const granted = state.open || access?.cycleId === state.cycleId
        const waitingKey = lobbyWaitingKey(turma, student)
        if (granted) {
          await store.delete(waitingKey)
          return res.json({ ok: true, granted: true, gateOpen: state.open })
        }
        const previous = parseStoredObject(await store.get(waitingKey))
        const now = Date.now()
        const waiting = {
          name: String(req.body?.studentName || '').trim().slice(0, 100),
          turmaId: turma,
          avatar: String(req.body?.avatar || '').slice(0, 80),
          joinedAt: previous?.cycleId === state.cycleId ? Number(previous.joinedAt) || now : now,
          lastSeen: now,
          cycleId: state.cycleId,
        }
        await store.set(waitingKey, JSON.stringify(waiting))
        return res.json({ ok: true, granted: false, gateOpen: false, joinedAt: waiting.joinedAt })
      }
      case 'purge_student_cpfs': {
        if (await store.get('privacy:cpf-purged:v1')) return res.json({ ok: true, removed: 0, alreadyDone: true })
        const items = await store.listWithValues('student:')
        let removed = 0
        for (const item of items) {
          const student = parseStoredObject(item.value)
          if (!student || !Object.hasOwn(student, 'cpf')) continue
          delete student.cpf
          await store.set(item.key, JSON.stringify(student))
          await syncStudentSummary(item.key, student)
          removed++
        }
        // Backups antigos também podem conter perfis completos. Regrava somente os valores de
        // aluno removendo CPF, sem alterar presenças, notas, códigos ou outras chaves do snapshot.
        const backups = await store.listWithValues('backup:')
        let cleanedBackups = 0
        for (const item of backups) {
          const snapshot = parseStoredObject(item.value)
          if (!snapshot) continue
          let changed = false
          for (const [snapshotKey, rawValue] of Object.entries(snapshot)) {
            if (!snapshotKey.startsWith('student:')) continue
            const student = parseStoredObject(rawValue)
            if (!student || !Object.hasOwn(student, 'cpf')) continue
            delete student.cpf
            snapshot[snapshotKey] = JSON.stringify(student)
            changed = true
          }
          if (changed) { await store.set(item.key, JSON.stringify(snapshot)); cleanedBackups++ }
        }
        await store.set('privacy:cpf-purged:v1', new Date().toISOString())
        return res.json({ ok: true, removed, cleanedBackups })
      }
      case 'lobby_leave': {
        const turma = safeLobbyTurma(req.body?.turmaId)
        const student = safeStudentName(req.body?.studentName)
        if (!turma || !student) return res.status(400).json({ error: 'invalid_student' })
        await store.delete(lobbyWaitingKey(turma, student))
        return res.json({ ok: true })
      }
      case 'lobby_list': {
        const now = Date.now()
        const items = await store.listWithValues('lobby:waiting:')
        const waiting = items.map(item => parseStoredObject(item.value)).filter(item =>
          item?.name && item?.turmaId && now - Number(item.lastSeen || 0) <= LOBBY_STALE_MS
        ).sort((a, b) => Number(a.joinedAt) - Number(b.joinedAt))
        const stateItems = await store.listWithValues('lobby:state:')
        const states = {}
        for (const item of stateItems) {
          const turma = item.key.slice('lobby:state:'.length)
          const state = parseStoredObject(item.value)
          if (turma && state?.cycleId) states[turma] = { open: state.open === true, updatedAt: Number(state.updatedAt) || 0 }
        }
        return res.json({ waiting, states, serverNow: now })
      }
      case 'lobby_set_gate': {
        const turma = safeLobbyTurma(req.body?.turmaId)
        if (!turma) return res.status(400).json({ error: 'invalid_turma' })
        const current = await getLobbyState(turma)
        const next = req.body?.open === true
          ? { ...current, open: true, updatedAt: Date.now() }
          : { open: false, cycleId: newLobbyCycle(), updatedAt: Date.now() }
        await store.set(lobbyStateKey(turma), JSON.stringify(next))
        return res.json({ ok: true, state: { open: next.open, updatedAt: next.updatedAt } })
      }
      case 'lobby_grant': {
        const turma = safeLobbyTurma(req.body?.turmaId)
        const student = safeStudentName(req.body?.studentName)
        if (!turma || !student) return res.status(400).json({ error: 'invalid_student' })
        const state = await getLobbyState(turma)
        await store.set(lobbyAccessKey(turma, student), JSON.stringify({ cycleId: state.cycleId, grantedAt: Date.now() }))
        await store.delete(lobbyWaitingKey(turma, student))
        return res.json({ ok: true })
      }
      case 'storage_health': {
        return res.json(await loadStorageHealth())
      }
      case 'migrate_to_firebase': {
        return res.json(await migrateLegacyDataToFirebase())
      }
      case 'sync_replica': {
        const result = await syncReplicaFromPrimary()
        if (!result.ok) return res.status(409).json(result)
        return res.json(result)
      }
      case 'submit_music_suggestion': {
        // com a adição direta desligada, a música do aluno vai para a fila de aprovação do professor
        const { turmaId, studentName, track } = req.body || {}
        const turmaKey = String(turmaId || '').replace(/[^a-zA-Z0-9-]/g, '').slice(0, 80)
        const title = String(track?.title || '').trim().slice(0, 100)
        const artist = String(track?.artist || '').trim().slice(0, 80)
        const student = safeStudentName(studentName)
        const video = videoDoYouTube(track?.url)
        if (!turmaKey || !title || !student || !video) return res.status(400).json({ error: 'invalid_track' })
        if (!await rateLimitCheck(`ratelimit:musicsuggestion:${turmaKey}:${student}`, 10, 600)) return res.status(429).json({ error: 'rate_limited', message: 'Muitas sugestões seguidas. Aguarde um pouco.' })
        if (!await canStudentUseMusic(turmaKey, student)) return res.status(403).json({ error: 'suggestions_disabled', message: 'A música não está liberada agora.' })
        const pending = await store.listWithValues(`musicsuggestion:${turmaKey}:`)
        if (pending.length >= 50) return res.status(409).json({ error:'suggestion_queue_full', message:'A fila de sugestões está cheia. Espere o professor olhar.' })
        const url = `https://www.youtube.com/watch?v=${video}`
        const duplicate = pending.some(item=>{try{return JSON.parse(item.value).url===url}catch{return false}})
        if (duplicate) return res.status(409).json({ error:'duplicate_suggestion', message:'Essa música já está esperando a aprovação do professor.' })
        const suggestion = { id:`${Date.now()}-${Math.random().toString(36).slice(2,10)}`, turmaId:turmaKey, studentName:student, title, artist, url, duration:String(track?.duration || '').slice(0, 9), createdAt:Date.now() }
        await store.set(`musicsuggestion:${suggestion.turmaId}:${suggestion.id}`, JSON.stringify(suggestion))
        return res.json({ ok:true })
      }
      case 'add_class_music_track': {
        const { turmaId, studentName, track } = req.body || {}
        const turma = String(turmaId || '').replace(/[^a-zA-Z0-9-]/g, '').slice(0, 80)
        const student = safeStudentName(studentName)
        const title = String(track?.title || '').trim().slice(0, 100)
        const artist = String(track?.artist || '').trim().slice(0, 80)
        const externalId = videoDoYouTube(track?.url)
        if (!turma || !student || !title || !externalId) return res.status(400).json({ error:'invalid_track' })
        if (!await rateLimitCheck(`ratelimit:classmusic:${turma}:${student}`, 12, 600)) return res.status(429).json({ error:'rate_limited', message:'Muitas músicas adicionadas. Aguarde um pouco.' })
        if (!await canStudentUseMusic(turma, student)) return res.status(403).json({ error:'student_not_found', message:'A música não está liberada agora.' })
        for (let attempt=0; attempt<8; attempt++) {
          const rawMeta = await store.get('teachermeta:main')
          let meta
          try { meta = rawMeta ? JSON.parse(rawMeta) : {} } catch { return res.status(503).json({ error:'invalid_settings' }) }
          const config = meta?.musicSettings?.[turma]
          if (!config?.enabled || !config?.studentsCanAdd) return res.status(403).json({ error:'class_add_disabled', message:'O professor não liberou adições na playlist da turma.' })
          const tracks = Array.isArray(config.tracks) ? config.tracks : []
          if (tracks.length >= 30) return res.status(409).json({ error:'playlist_full', message:'A playlist da turma chegou ao limite de 30 músicas.' })
          if (tracks.some(item => item.provider === 'youtube' && item.externalId === externalId)) return res.status(409).json({ error:'duplicate_track', message:'Essa música já está na playlist da turma.' })
          const clean = { id:`youtube:${externalId}`, provider:'youtube', externalId, title, artist, url:`https://www.youtube.com/watch?v=${externalId}`, duration:String(track?.duration || '').slice(0, 9), addedBy:student }
          const next = { ...meta, musicSettings:{ ...(meta.musicSettings || {}), [turma]:{ ...config, tracks:[...tracks, clean] } } }
          if (await store.compareAndSet('teachermeta:main', rawMeta, JSON.stringify(next))) return res.json({ ok:true, track:clean })
        }
        return res.status(409).json({ error:'concurrent_update', message:'Outra pessoa atualizou a playlist ao mesmo tempo. Tente novamente.' })
      }
      case 'list_music_suggestions': {
        const turmaId = String(req.body?.turmaId || 'sem-turno').slice(0, 80)
        const items = await store.listWithValues(`musicsuggestion:${turmaId}:`)
        return res.json({ items:items.map(item=>{try{return JSON.parse(item.value)}catch{return null}}).filter(Boolean).sort((a,b)=>a.createdAt-b.createdAt) })
      }
      case 'resolve_music_suggestion': {
        const turmaId = String(req.body?.turmaId || 'sem-turno').slice(0, 80)
        const id = String(req.body?.id || '').replace(/[^a-zA-Z0-9-]/g, '')
        if (!id) return res.status(400).json({ error:'invalid_suggestion' })
        await store.delete(`musicsuggestion:${turmaId}:${id}`)
        return res.json({ ok:true })
      }
      case 'set_attendance': {
        if (!(await checkKvRateLimit(res, 'kvset', ip))) return
        const { date, status } = req.body || {}
        const validDate = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date
        if (!String(key).startsWith('student:') || !validDate || !['present', 'absent', 'auto'].includes(status)) return res.status(400).json({ error: 'invalid_attendance' })
        for (let attempt = 0; attempt < 8; attempt++) {
          const raw = await store.get(key)
          if (raw == null) return res.status(404).json({ error: 'student_not_found' })
          const student = studentObject(raw)
          const overrides = { ...student.attendanceOverrides }
          const attendance = { ...student.attendance }
          if (status === 'auto') {
            delete overrides[date]
            // O acesso original é mantido; não se inventa presença quando não houve acesso.
            if (student.attendanceFirst?.[date]) attendance[date] = 'present'
            else delete attendance[date]
          } else overrides[date] = { status, at: Date.now() }
          student.attendanceOverrides = overrides
          student.attendance = applyAttendanceOverrides(attendance, overrides)
          if (await store.compareAndSet(key, raw, JSON.stringify(student))) {
            await syncStudentSummary(key, student)
            return res.json({ ok: true })
          }
        }
        return res.status(409).json({ error: 'student_write_conflict' })
      }
      case 'set': {
        if (!(await checkKvRateLimit(res, 'kvset', ip))) return
        if (isDuelScoreForgery(key, value)) {
          return res.status(403).json({ error: 'forbidden', message: 'A nota do duelo só pode ser gravada pelo servidor, ao corrigir as respostas.' })
        }
        if (String(key).startsWith('student:')) {
          try { studentObject(value) } catch { return res.status(400).json({ error: 'invalid_student' }) }
          const authorized = await checkTeacherAuth(ip, auth)
          const next = await saveStudentPrivate(key, value, authorized)
          if (!next) return res.status(409).json({ error: 'student_write_conflict' })
          const enviado = studentObject(value)
          const codigo = { at: next.codeAt, ...(assinatura(next.files) !== assinatura(arquivosDe(enviado)) ? { files: next.files } : {}) }
          if (!USA_VERSAO || authorized) return res.json({ ok: true, codigo })
          return res.json({ ok: true, codigo, rev: lembrado(key)?.rev, ...diferencas(key, value, next) })
        }
        await store.set(key, value)
        mudouLista(key)
        return res.json({ ok: true })
      }
      case 'get': {
        if (!(await checkKvRateLimit(res, 'kvget', ip))) return
        const authorized = await checkTeacherAuth(ip, auth)
        return res.json({ value: await readForClient(key, authorized) })
      }
      case 'save_code': {
        if (!(await checkKvRateLimit(res, 'kvset', ip))) return
        const codigo = await salvaCodigo(key, req.body?.codigo)
        return codigo ? res.json({ ok: true, codigo }) : res.status(409).json({ error: 'code_not_saved' })
      }
      case 'mget': {
        // Leitura em lote: a batida do aluno lia ~17 chaves, cada uma numa requisição (= uma
        // execução de função, uma linha de log e uma cota do limite por IP, que a escola inteira
        // divide). Aqui vão todas de uma vez, com EXATAMENTE as mesmas regras do 'get' acima:
        // chave protegida sem senha volta null e é listada em "denied" (o cliente então cai no
        // 'get' normal), e todo valor passa pelas mesmas funções de ocultação.
        if (!(await checkKvRateLimit(res, 'kvget', ip))) return
        const keys = Array.isArray(req.body?.keys) ? [...new Set(req.body.keys.filter(k => typeof k === 'string' && k && k.length <= 300))] : []
        if (!keys.length || keys.length > MGET_MAX_KEYS) return res.status(400).json({ error: 'invalid_keys', max: MGET_MAX_KEYS })
        const authorized = await checkTeacherAuth(ip, auth)
        const values = {}
        const denied = authorized ? [] : keys.filter(k => needsTeacherAuth('get', k))
        const liberadas = keys.filter(k => !denied.includes(k))
        // listas que a mesma tela também acompanha (parceiros, pontos da turma): vão junto
        const listas = (Array.isArray(req.body?.lists) ? req.body.lists : []).filter(p => LISTAS_NO_LOTE.some(l => String(p).startsWith(l))).slice(0, 12)
        const lendoListas = Promise.all(listas.map(async p => [p, await listaCurta(p, authorized)]))
        lendoListas.catch(() => {}) // se a leitura das chaves falhar antes, este erro não fica solto
        // aluno parado: só o sinal de presença (ver marcaPresenca)
        const aluno = typeof req.body?.presence === 'string' && req.body.presence.startsWith('student:') && req.body.presence.length <= 300 ? req.body.presence : null
        const extras = {}
        // o código que o aluno acabou de escrever pega carona na batida: salva a cada 20 s sem um
        // pedido a mais. Vem antes da leitura, para a resposta já sair com a versão nova
        const conhecidas = req.body?.revs && typeof req.body.revs === 'object' ? { ...req.body.revs } : {}
        if (req.body?.codigo && typeof req.body.codigo.key === 'string') {
          const dono = req.body.codigo.key
          if (USA_VERSAO && !lembrado(dono)) await leVarias([dono])
          const revAntes = lembrado(dono)?.rev
          const codigo = await salvaCodigo(dono, req.body.codigo).catch(() => null)
          const revDepois = lembrado(dono)?.rev
          extras.codigo = codigo
          // o navegador só não tinha o próprio código novo: não precisa baixar o perfil de volta
          if (codigo && revDepois && conhecidas[dono] && conhecidas[dono] === revAntes) { conhecidas[dono] = revDepois; extras.codigo = { ...codigo, encaixa: true } }
        }
        if (USA_VERSAO) {
          const ficha = aluno && studentSummaryKey(aluno)
          const lidas = await leVarias([...new Set([...liberadas, ...(ficha ? [ficha] : [])])], conhecidas)
          const revs = {}, same = []
          for (const k of liberadas) {
            const linha = lidas.get(k)
            if (linha?.rev) revs[k] = linha.rev
            if (linha?.igual) same.push(k)
            else values[k] = ocultaParaCliente(k, linha?.value ?? null, authorized)
          }
          Object.assign(extras, { revs, same })
          if (ficha) extras.presence = await marcaPresenca(aluno, lidas.get(ficha)?.value)
        } else {
          await Promise.all(liberadas.map(async k => { values[k] = await readForClient(k, authorized) }))
          if (aluno) extras.presence = await marcaPresenca(aluno, await store.get(studentSummaryKey(aluno)))
        }
        if (listas.length) extras.lists = Object.fromEntries((await lendoListas).map(([p, itens]) => [p, itens.map(i => ({ key: i.key, value: ocultaParaCliente(i.key, i.value, authorized) }))]))
        return res.json({ values, denied, ...extras })
      }
      case 'grade_exam': {
        // corrige a prova no SERVIDOR: o aluno manda só as respostas que escolheu (nunca o
        // gabarito), o servidor lê a config completa (com "correct") direto do banco — sem passar
        // pelo redactExamConfig acima, que é só pra respostas de "get" — calcula a nota e devolve
        // só o número final. Mesma fórmula que existia no cliente antes desta correção: 10 pontos
        // por acerto, descontando 10 por saída de aba registrada (anti-cola).
        // limite de tentativas: a nota devolvida diz QUANTAS respostas acertou (não QUAIS) — sem
        // um limite aqui, alguém poderia enviar respostas repetidas vezes mudando uma de cada vez
        // pra descobrir o gabarito inteiro só olhando a nota subir ou descer. O limite é POR IP, e
        // toda uma sala de aula no mesmo wifi da escola compartilha o mesmo IP (como o comentário
        // de KV_RATE_LIMITS já explica) — com 15 por 10min pra turma INTEIRA, bastava metade da
        // turma enviar a prova quase junto (ex: quando o professor encerra e cada aluno pendente
        // tenta 2x, mais o heartbeat de 12s tentando de novo sozinho pra quem falhar) pra travar o
        // resto da turma sem nota nenhuma, presos em 429 até o resto dos 10 minutos passar.
        const withinLimit = await rateLimitCheck(`ratelimit:gradeexam:${ip}`, 300, 600)
        if (!withinLimit) return res.status(429).json({ error: 'rate_limited', message: 'Muitas tentativas seguidas de enviar a prova. Aguarde um pouco e tente de novo.' })
        const { shift, answers, exits } = req.body || {}
        const raw = await store.get(`exam:config:${shift || 'all'}`)
        if (!raw) return res.status(404).json({ error: 'exam_not_found' })
        let config
        try { config = JSON.parse(raw) } catch { return res.status(500).json({ error: 'exam_config_corrupted' }) }
        const questions = Array.isArray(config.questions) ? config.questions : []
        // defesa em profundidade: se alguma questão foi gerada pela IA sem gabarito válido (correct
        // fora do range de opts), ela nunca conta pra nota nem pro total — sem isso ela zeraria a
        // chance de TODOS os alunos acertarem essa questão, mesmo já validando na criação da prova
        const isValidQuestion = (q) => q && Array.isArray(q.opts) && q.opts.length >= 2 && Number.isInteger(q.correct) && q.correct >= 0 && q.correct < q.opts.length
        const validQuestions = questions.filter(isValidQuestion)
        let pts = 0
        questions.forEach((q, i) => { if (isValidQuestion(q) && answers && answers[i] === q.correct) pts++ })
        const rawScore = pts * 10
        const penalty = Math.min(rawScore, Math.max(0, Number(exits) || 0) * 10)
        const finalScore = rawScore - penalty
        return res.json({ finalScore, raw: rawScore, total: validQuestions.length })
      }
      case 'grade_tourney_round': {
        // mesma ideia do grade_exam: o aluno manda só as respostas escolhidas (nunca o gabarito) —
        // aqui em índice ORIGINAL da alternativa, não da posição embaralhada que ele viu na tela
        // (o embaralhamento é só cosmético no cliente, feito sem precisar saber qual é a certa) —
        // o servidor lê a rodada de verdade direto do banco (sem passar pelo redactTourneyConfig,
        // que é só pra "get") e devolve só a pontuação, nunca "correta".
        // torneio é evento de turma INTEIRA respondendo junto — mesmo risco de IP compartilhado
        // do wifi da escola explicado no grade_exam logo acima, com o mesmo ajuste de limite
        const withinLimit = await rateLimitCheck(`ratelimit:gradetourney:${ip}`, 300, 600)
        if (!withinLimit) return res.status(429).json({ error: 'rate_limited', message: 'Muitas tentativas seguidas de enviar o torneio. Aguarde um pouco e tente de novo.' })
        const { tourneyId, round, picks, turmaId } = req.body || {}
        const raw = await store.get(`tourney:config:${turmaId || 'sem-turno'}`)
        if (!raw) return res.status(404).json({ error: 'tourney_not_found' })
        let config
        try { config = JSON.parse(raw) } catch { return res.status(500).json({ error: 'tourney_config_corrupted' }) }
        // rodada precisa ser exatamente a que está valendo AGORA — evita nota de uma rodada velha
        // (já avançada) ou de um torneio anterior (id diferente) ser aceita como se fosse a atual
        if (config.id !== tourneyId || config.round !== round) {
          return res.status(409).json({ error: 'stale_round', message: 'Essa rodada não é mais a atual.' })
        }
        const questions = Array.isArray((config.questions || {})[round]) ? config.questions[round] : []
        let score = 0
        questions.forEach((q, i) => { if (picks && picks[i] === q.correta) score++ })
        return res.json({ score, total: questions.length })
      }
      case 'grade_duel': {
        // mesma ideia do grade_exam/grade_tourney_round: o aluno manda só as respostas escolhidas
        // (nunca o gabarito) — o servidor acha o duelo pela dupla de nomes, lê a config completa
        // direto do banco (sem passar pelo redactDuelQuestions acima, que é só pra "get"/
        // "list_with_values") e devolve só a pontuação, nunca "correct". O MERGE (resposta + nota +
        // status) também é gravado aqui, no servidor, com a config PRISTINE (não a redigida) — se o
        // merge fosse feito no cliente (ler com "get", já sem "correct", e regravar o documento
        // inteiro por cima), a segunda pessoa a responder perderia o gabarito de vez, porque a
        // primeira já teria regravado o duelo sem os "correct" nas perguntas.
        // vários pares duelando ao mesmo tempo na mesma sala compartilham o mesmo IP do wifi da
        // escola — mesmo ajuste do grade_exam, pra não travar a turma toda por causa de um só IP
        const withinLimit = await rateLimitCheck(`ratelimit:gradeduel:${ip}`, 300, 600)
        if (!withinLimit) return res.status(429).json({ error: 'rate_limited', message: 'Muitas tentativas seguidas de enviar o duelo. Aguarde um pouco e tente de novo.' })
        const { shift, from, to, myName, answers } = req.body || {}
        const dKey = duelKeyFor(shift, from, to)
        const raw = await store.get(dKey)
        if (!raw) return res.status(404).json({ error: 'duel_not_found' })
        let config
        try { config = JSON.parse(raw) } catch { return res.status(500).json({ error: 'duel_corrupted' }) }
        if (myName !== config.from && myName !== config.to) {
          return res.status(403).json({ error: 'not_a_player', message: 'Você não faz parte desse duelo.' })
        }
        const scoreField = myName === config.from ? 'scoreFrom' : 'scoreTo'
        const answersField = myName === config.from ? 'answersFrom' : 'answersTo'
        const questions = Array.isArray(config.questions) ? config.questions : []
        // já respondeu esse duelo antes: devolve a nota já registrada em vez de recalcular — sem
        // isso, dava pra reenviar respostas diferentes só pra ver a nota mudar e ir adivinhando
        // o gabarito aos poucos, mesmo dentro do limite de tentativas acima
        if (config[scoreField] != null) return res.json({ score: config[scoreField], total: questions.length, already: true })
        let score = 0
        questions.forEach((q, i) => { if (answers && answers[i] === q.correct) score++ })
        // essa checagem lá em cima não fecha a janela entre VÁRIAS requisições concorrentes do MESMO
        // aluno com respostas DIFERENTES (fácil de automatizar): todas passam no "já respondeu" antes
        // de qualquer uma escrever, cada uma calcularia e devolveria a nota da SUA combinação de
        // respostas, dando pra comparar notas de tentativas paralelas e ir deduzindo o gabarito. Por
        // isso o merge relê o documento a cada tentativa e só grava se AINDA não tiver sido gravado
        // por essa altura — se outra requisição concorrente já gravou primeiro, mantém o valor dela.
        const { ok, merged } = await writeMergedWithRetry(
          dKey,
          (c) => {
            if (c[scoreField] != null) return c
            const m = { ...c, [answersField]: answers || {}, [scoreField]: score }
            if (m.scoreFrom != null && m.scoreTo != null) m.status = 'done'
            return m
          },
          // não basta conferir "ficou gravado algo" — se outra requisição concorrente também achou
          // scoreField vazio (leu ANTES desta escrever) e escreveu por cima logo depois desta, o
          // valor final pode não ser o que ESTA tentativa acabou de gravar. Comparando contra o que
          // ESTA tentativa pretendia (merged), uma sobrescrita alheia é detectada e força um retry —
          // que na próxima volta relê o valor já gravado por quem venceu e para de tentar escrever
          (fresh, merged) => fresh[scoreField] === merged[scoreField]
        )
        if (!ok) return res.status(409).json({ error: 'duel_grade_conflict', message: 'Muita gente respondendo ao mesmo tempo — tente enviar de novo.' })
        // devolve a nota que REALMENTE ficou gravada (pode ser a de outra requisição concorrente do
        // mesmo aluno que chegou primeiro, não necessariamente a desta chamada)
        return res.json({ score: merged[scoreField], total: questions.length })
      }
      case 'grade_team_duel': {
        // vários times duelando ao mesmo tempo na mesma sala compartilham o mesmo IP do wifi da
        // escola — mesmo ajuste do grade_exam, pra não travar a turma toda por causa de um só IP
        const withinLimit = await rateLimitCheck(`ratelimit:gradeteamduel:${ip}`, 300, 600)
        if (!withinLimit) return res.status(429).json({ error: 'rate_limited', message: 'Muitas tentativas seguidas de enviar o duelo em dupla. Aguarde um pouco e tente de novo.' })
        const { shift, names, myName, answers } = req.body || {}
        const tKey = teamDuelKeyFor(shift, names)
        const raw = await store.get(tKey)
        if (!raw) return res.status(404).json({ error: 'duel_not_found' })
        let config
        try { config = JSON.parse(raw) } catch { return res.status(500).json({ error: 'duel_corrupted' }) }
        if (!(config.players || []).some(p => p.name === myName)) {
          return res.status(403).json({ error: 'not_a_player', message: 'Você não faz parte desse duelo.' })
        }
        const questions = Array.isArray(config.questions) ? config.questions : []
        if (config.scores && config.scores[myName] != null) {
          return res.json({ score: config.scores[myName], total: questions.length, already: true })
        }
        let score = 0
        questions.forEach((q, i) => { if (answers && answers[i] === q.correct) score++ })
        // mesmo cuidado do grade_duel: só grava se ESTE aluno ainda não tiver nota registrada NA
        // RELEITURA de cada tentativa (não só na checagem lá em cima) — fecha a janela de várias
        // requisições concorrentes do mesmo aluno com respostas diferentes tentando comparar notas
        const { ok, merged } = await writeMergedWithRetry(
          tKey,
          (c) => {
            if (c.scores && c.scores[myName] != null) return c
            const scores = { ...(c.scores || {}), [myName]: score }
            const answersMap = { ...(c.answers || {}), [myName]: answers || {} }
            const allDone = (c.players || []).every(p => scores[p.name] != null)
            return { ...c, scores, answers: answersMap, status: allDone ? 'done' : c.status }
          },
          // mesmo raciocínio do grade_duel: compara contra o que ESTA tentativa pretendia gravar
          // (merged), não só "existe alguma nota" — detecta quando outra requisição concorrente do
          // mesmo aluno sobrescreveu por cima entre o nosso "set" e a releitura, e força um retry
          (fresh, merged) => fresh.scores?.[myName] === merged.scores?.[myName]
        )
        if (!ok) return res.status(409).json({ error: 'duel_grade_conflict', message: 'Muita gente respondendo ao mesmo tempo — tente enviar de novo.' })
        return res.json({ score: merged.scores[myName], total: questions.length })
      }
      case 'log_error': {
        // qualquer sessão (aluno ou professor) pode registrar um erro — sem senha, porque o
        // objetivo é justamente pegar erro de quem nem sabe que precisa avisar o professor.
        // Rate limit generoso: protege contra um bug em loop enchendo o banco de milhares de
        // registros iguais, sem travar o uso normal (um erro de verdade não repete toda hora).
        const withinLimit = await rateLimitCheck(`ratelimit:logerror:${ip}`, 30, 600)
        if (!withinLimit) return res.json({ ok: false, reason: 'rate_limited' })
        const { message, stack, url: pageUrl, role } = req.body || {}
        const raw = await store.get(ERROR_LOG_KEY)
        let entries = []
        try { entries = raw ? JSON.parse(raw) : [] } catch { entries = [] }
        entries.push({
          message: String(message || '').slice(0, 500),
          stack: String(stack || '').slice(0, 1500),
          url: String(pageUrl || '').slice(0, 200),
          role: String(role || 'anon').slice(0, 20),
          at: Date.now(),
        })
        if (entries.length > ERROR_LOG_MAX) entries = entries.slice(entries.length - ERROR_LOG_MAX)
        await store.set(ERROR_LOG_KEY, JSON.stringify(entries))
        return res.json({ ok: true })
      }
      case 'get_recent_errors': {
        // senha já verificada acima (needsTeacherAuth trata "get_recent_errors" como sempre
        // protegida, com o mesmo atraso crescente das outras ações só-do-professor)
        const raw = await store.get(ERROR_LOG_KEY)
        let entries = []
        try { entries = raw ? JSON.parse(raw) : [] } catch { entries = [] }
        return res.json({ errors: entries.slice().reverse() })
      }
      case 'get_admin_log': {
        // senha já verificada acima — mesma proteção de "get_recent_errors"
        const raw = await store.get(ADMIN_LOG_KEY)
        let entries = []
        try { entries = raw ? JSON.parse(raw) : [] } catch { entries = [] }
        return res.json({ actions: entries.slice().reverse() })
      }
      case 'list_with_values': {
        if (!(await checkKvRateLimit(res, 'kvlist', ip))) return
        // prefixo vazio é o botão "Baixar backup completo": leva os dados da turma, sem as cópias
        // automáticas (14 cópias dos mesmos dados estouravam o tamanho máximo da resposta)
        const skip = prefix === '' ? ['backup:', 'backupinfo:', 'ratelimit:', 'ai:health'] : []
        const suffix = String(req.body?.suffix || '').replace(/[%_*\\]/g, '').slice(0, 80)
        const porVersao = USA_VERSAO && prefix && !String(prefix).startsWith('backup')
        const items = (porVersao ? await listaPorVersao(prefix, suffix) : await store.listWithValues(prefix, skip)).filter(i => i.key.endsWith(suffix))
        const authorized = await checkTeacherAuth(ip, auth)
        return res.json({ items: items.map(i => ({ key: i.key, value: redactDuelQuestions(i.key, redactStudentValue(i.key, i.value, authorized), authorized) })) })
      }
      case 'delete': {
        if (!(await checkKvRateLimit(res, 'kvdelete', ip))) return
        await store.delete(key)
        if (String(key).startsWith('student:')) { await store.delete(studentSummaryKey(key)); await store.delete(versoesKey(key)) }
        mudouLista(key)
        return res.json({ ok: true })
      }
      case 'delete_by_prefix': {
        if (!(await checkKvRateLimit(res, 'kvdelete', ip))) return
        await store.deleteByPrefix(prefix)
        listasCurtas.clear()
        if (String(prefix).startsWith('student:')) {
          await store.deleteByPrefix(`${STUDENT_SUMMARY_PREFIX}${String(prefix).slice('student:'.length)}`)
          await store.deleteByPrefix(versoesKey(prefix))
        }
        return res.json({ ok: true })
      }
      default: return res.status(400).json({ error: `Unknown action: ${action}` })
    }
  } catch (e) {
    return res.status(500).json({ error: String(e?.message || e) })
  }
}
