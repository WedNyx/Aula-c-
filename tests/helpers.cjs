// Utilitários compartilhados pelos testes end-to-end (Playwright contra `vite preview`).
// Cada teste cria sua própria página com setupPage(), que já vem com o /api/kv, /api/auth e
// /api/claude mockados (o app inteiro roda 100% no navegador, sem precisar de banco de verdade).

const fs = require('fs');
const { chromium } = require('playwright');

const BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:4173';
const TEACHER_PASSWORD = 'M1n3cr@ft2006';

// alguns ambientes de execução já vêm com um Chromium pré-instalado num caminho fixo (não é o
// build que o Playwright baixaria sozinho) — se existir, usa ele; senão deixa o Playwright achar
// o navegador do jeito normal dele (ex: depois de `npx playwright install`, como no CI)
const LOCAL_CHROMIUM = '/opt/pw-browsers/chromium';
function launchBrowser(opts = {}) {
  return chromium.launch(fs.existsSync(LOCAL_CHROMIUM) ? { executablePath: LOCAL_CHROMIUM, ...opts } : opts);
}

let pass = 0, fail = 0;
const results = [];
function check(name, cond, extra) {
  if (cond) { pass++; results.push({ name, ok: true }); console.log(`✅ ${name}`); }
  else { fail++; results.push({ name, ok: false, extra }); console.log(`❌ ${name}${extra ? ' | ' + extra : ''}`); }
}
function summary(label) {
  console.log(`\n=== ${label}: ${pass}/${pass + fail} passed ===`);
  return fail === 0;
}
function resetCounters() { pass = 0; fail = 0; results.length = 0; }

// mock genérico do /api/claude: fareja o prompt e devolve o formato de JSON que cada chamada
// espera (perguntas de atividade vs. resumo de aula vs. genérico) — o mesmo em todos os testes
function mockClaudeBody(prompt) {
  const p = String(prompt || '');
  if (p.includes('"questions"')) {
    return JSON.stringify({ questions: Array.from({ length: 4 }, (_, i) => ({ q: `Pergunta de teste ${i + 1}?`, opts: ['A', 'B', 'C', 'D'], correct: 0 })) });
  }
  // continuação de resumo (buildContinuationSummaryRequest) — schema sem "intro", só "secoes"+"dica";
  // devolve um título RECONHECÍVEL e diferente do resumo "do zero" abaixo, pra dar pra distinguir
  // nos testes se o caminho de continuação (mesmo dia OU ponte de dias) foi o que realmente rodou
  if (p.includes('CONTINUAÇÃO do resumo')) {
    return JSON.stringify({ secoes: [{ emoji: '🌉', titulo: 'Conceito Novo Depois da Falta', explicacao: 'Isso é novo.', exemplo: 'int y = 2;' }], dica: 'Continue de onde parou!' });
  }
  if (p.includes('"secoes"')) {
    return JSON.stringify({ intro: 'Você aprendeu bastante hoje!', secoes: [{ emoji: '💡', titulo: 'Variáveis', explicacao: 'Guardam valores.', exemplo: 'int x = 1;' }], dica: 'Continue praticando!', encorajamento: 'Mandou bem!' });
  }
  // mesclagem do código enviado pelo professor com o que o aluno já tinha escrito (doSendClassCode
  // + tick() em App.jsx): extrai o trecho "o aluno já tinha escrito" do prompt e devolve ele
  // MANTIDO (mesmo formato de um merge de verdade), só acrescentando um marcador reconhecível —
  // simula a IA "completando o que falta sem apagar nada"
  if (p.includes('"files"')) {
    const m = p.match(/Este aluno JÁ tinha escrito isto no perfil dele[^:]*:\n([\s\S]*?)\n\nCrie a versão final/);
    const alunoBlock = m ? m[1] : '';
    const fm = alunoBlock.match(/\/\/ ===== (.+?) =====\n([\s\S]*)/);
    const fname = fm ? fm[1] : 'Program.cs';
    const fcode = (fm ? fm[2] : alunoBlock).trimEnd();
    return JSON.stringify({ files: [{ name: fname, code: `${fcode}\n// [MOCK] completado pelo Nyx com o que faltava` }] });
  }
  return JSON.stringify({ ok: true, frases: ['Aprendeu C# de verdade.'] });
}

// mesma derivação de chave usada em src/storage.js / api/kv.js pra "duel:"/"teamduel:"
function safeNameMock(name) { return String(name || '').trim().replace(/\s+/g, '_').replace(/["'\/\\:]/g, ''); }
function duelKeyForMock(shift, nameA, nameB) {
  const [x, y] = [safeNameMock(nameA), safeNameMock(nameB)].sort();
  return `duel:${shift || 'sem-turno'}:${x}__${y}`;
}
function teamDuelKeyForMock(shift, names) {
  const sorted = (names || []).map(safeNameMock).sort();
  return `teamduel:${shift || 'sem-turno'}:${sorted.join('__')}`;
}
// mesma redação do servidor de verdade (redactDuelQuestions em api/kv.js): esconde "correct" das
// perguntas de um duelo/duelo em dupla — o mock replica isso pra testar o fluxo completo
function redactDuelCorrectMock(v) {
  try {
    const obj = JSON.parse(v);
    if (!Array.isArray(obj.questions)) return v;
    obj.questions = obj.questions.map(q => { const { correct, ...rest } = q || {}; return rest; });
    return JSON.stringify(obj);
  } catch { return v; }
}

// mesma lógica de applyAttendanceOverrides (src/lib/classroomUpdates.js): uma correção manual do
// professor tem prioridade sobre qualquer valor calculado automaticamente
function applyAttendanceOverridesMock(attendance, overrides) {
  const result = { ...(attendance || {}) };
  for (const [day, correction] of Object.entries(overrides || {})) {
    if (correction?.status === 'present' || correction?.status === 'absent') result[day] = correction.status;
  }
  return result;
}
// mesma proteção de saveStudentPrivate em api/kv.js: um "set" de student:... nunca pode apagar
// attendanceOverrides (só a ação dedicada set_attendance pode criar/remover essas correções) nem
// desfazer, via um autosave desatualizado, uma correção manual que o professor já tinha salvo —
// sem replicar isso aqui, um teste podia "confirmar" uma proteção que só existe no servidor de
// verdade, nunca sendo exercitada de fato contra o comportamento real do app
function saveStudentPrivateMock(kvStore, key, value) {
  const incoming = JSON.parse(value);
  const current = kvStore.has(key) ? JSON.parse(kvStore.get(key)) : null;
  const next = { ...incoming };
  next.attendanceOverrides = current?.attendanceOverrides || {};
  next.attendanceFirst = { ...incoming.attendanceFirst, ...current?.attendanceFirst };
  next.attendance = applyAttendanceOverridesMock({ ...current?.attendance, ...incoming.attendance }, next.attendanceOverrides);
  // mesma proteção de saveStudentPrivate em api/kv.js: uma atividade por data aceita uma única
  // tentativa (fase "activity" de tela cheia OU respondida direto do Caderno) — o que já chegou
  // ao banco vence autosave velho/envio concorrente, preservando nota e pontos já concedidos
  next.activityAttempts = { ...(incoming.activityAttempts || {}), ...(current?.activityAttempts || {}) };
  next.activityResults = { ...(incoming.activityResults || {}), ...(current?.activityResults || {}) };
  const datas = campo => Object.keys(incoming[campo] || {}).map(date => Boolean(current?.[campo]?.[date]));
  const jaGravadas = [...datas('activityAttempts'), ...datas('activityResults')];
  if (jaGravadas.length && jaGravadas.every(Boolean)) {
    next.nyxPoints = current.nyxPoints;
    next.scoreHistory = { ...(incoming.scoreHistory || {}), ...(current.scoreHistory || {}) };
    next.score = current.score;
    next.doneAt = current.doneAt;
  }
  kvStore.set(key, JSON.stringify(next));
}

// mesmos campos de studentSummary() em api/kv.js
const STUDENT_SUMMARY_FIELDS = [
  'name', 'shift', 'avatar', 'joinedAt', 'createdAt', 'lastSeen', 'phase', 'score', 'doneAt',
  'nyxPoints', 'hasError', 'feedback', 'helpAt', 'wantsPartner', 'selfSupport', 'errorAt',
  'errorMsg', 'examReady', 'examScore', 'examDone', 'examAppeal', 'typingBest', 'duelWins',
  'tourneyAnswer', 'portfolioPublic', 'portfolioActivatedAt',
  'quizJoin', 'quizAnswers', 'examExits', 'examScoreRaw',
];

// cria um kvStore (Map) em memória compartilhável entre chamadas do mesmo teste, e liga as rotas
// mockadas numa página do Playwright já criada
// leitura de uma chave como o servidor entrega ao navegador (gabarito da prova e do duelo somem
// sem a senha do professor — ver redactExamConfig/redactDuelQuestions em api/kv.js)
function readMockFrom(kvStore, key, auth) {
  let v = kvStore.has(key) ? kvStore.get(key) : null;
  if (v != null && String(key).startsWith('exam:config:') && auth !== TEACHER_PASSWORD) {
    try {
      const obj = JSON.parse(v);
      if (Array.isArray(obj.questions)) obj.questions = obj.questions.map(q => { const { correct, ...rest } = q || {}; return rest; });
      v = JSON.stringify(obj);
    } catch {}
  }
  if (v != null && (String(key).startsWith('duel:') || String(key).startsWith('teamduel:')) && auth !== TEACHER_PASSWORD) {
    v = redactDuelCorrectMock(v);
  }
  return v;
}

async function mockRoutes(page, kvStore, opts = {}) {
  const readMock = (key, auth) => readMockFrom(kvStore, key, auth);
  const listMock = (prefix, auth) => {
    if (prefix === 'student-summary:') {
      // o servidor de verdade (syncStudentSummary em api/kv.js) regrava a projeção pequena de cada
      // aluno sempre que o perfil muda; aqui ela é derivada na hora dos perfis student: do teste
      return [...kvStore.entries()].filter(([k]) => k.startsWith('student:')).map(([key, value]) => {
        let student = {}; try { student = JSON.parse(value) || {}; } catch {}
        const summary = Object.fromEntries(STUDENT_SUMMARY_FIELDS.filter(f => Object.hasOwn(student, f)).map(f => [f, student[f]]));
        return { key: 'student-summary:' + key.slice('student:'.length), value: JSON.stringify(summary) };
      });
    }
    return [...kvStore.entries()].filter(([k]) => k.startsWith(prefix || '')).map(([key, value]) => ({
      key,
      value: (String(key).startsWith('duel:') || String(key).startsWith('teamduel:')) && auth !== TEACHER_PASSWORD ? redactDuelCorrectMock(value) : value,
    }));
  };
  const jsErrors = [];
  page.on('pageerror', e => jsErrors.push(e.message));
  // por padrão os testes simulam o aluno que já está na aula (editor aberto), como quem recarrega
  // a página no meio da aula. O teste da página inicial passa { telaInicial: true } para ver a
  // entrada de verdade pela página inicial.
  if (!opts.telaInicial) await page.addInitScript(() => { try { sessionStorage.setItem('aula-csharp:tela-aluno', 'aula'); } catch {} });

  // nada sai para a internet: no CI os players do YouTube/Spotify, fontes e APIs públicas
  // carregavam de verdade e o player do YouTube soltava "A network error occurred." na página
  // (aqui no ambiente local esses sites já ficam bloqueados, por isso o teste só falhava no CI)
  await page.route(url => !/^(localhost|127\.0\.0\.1)$/.test(url.hostname) && /^https?:$/.test(url.protocol), route => route.abort());

  await page.route('**/api/kv', async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    const { action, key, value, prefix, auth, shift, answers, exits, message, url: errUrl, role, tourneyId, round, picks, turmaId, from, to, myName, names, studentName, track, date, status } = body;
    let out;
    if (action === 'check') out = { configured: true };
    else if (action === 'log_error') {
      const list = kvStore.has('errorlog:recent') ? JSON.parse(kvStore.get('errorlog:recent')) : [];
      list.push({ message: String(message || ''), url: String(errUrl || ''), role: String(role || 'anon'), at: Date.now() });
      kvStore.set('errorlog:recent', JSON.stringify(list));
      out = { ok: true };
    }
    else if (action === 'get_recent_errors') {
      out = auth === TEACHER_PASSWORD
        ? { errors: (kvStore.has('errorlog:recent') ? JSON.parse(kvStore.get('errorlog:recent')) : []).slice().reverse() }
        : { errors: [] };
    }
    else if (action === 'set') {
      if (String(key).startsWith('student:')) saveStudentPrivateMock(kvStore, key, value);
      else kvStore.set(key, value);
      out = { ok: true };
    }
    // mesma lógica de set_attendance em api/kv.js: correção manual do professor vira uma
    // "attendanceOverrides[date]" que tem prioridade sobre o cálculo automático, e é reaplicada
    // em cima da presença atual (nunca sobrescreve o objeto attendance inteiro do zero)
    else if (action === 'set_attendance') {
      const student = kvStore.has(key) ? JSON.parse(kvStore.get(key)) : null;
      if (!student) { out = { error: 'student_not_found' }; }
      else {
        const overrides = { ...student.attendanceOverrides };
        const attendance = { ...student.attendance };
        if (status === 'auto') {
          delete overrides[date];
          if (student.attendanceFirst?.[date]) attendance[date] = 'present';
          else delete attendance[date];
        } else overrides[date] = { status, at: Date.now() };
        student.attendanceOverrides = overrides;
        student.attendance = applyAttendanceOverridesMock(attendance, overrides);
        kvStore.set(key, JSON.stringify(student));
        out = { ok: true };
      }
    }
    else if (action === 'get') {
      out = { value: readMock(key, auth) };
    }
    else if (action === 'mget') {
      // leitura em lote, igual ao servidor de verdade (mesmas redações do 'get' acima)
      const keys = Array.isArray(body.keys) ? body.keys : [];
      out = { values: Object.fromEntries(keys.map(k => [k, readMock(k, auth)])), denied: [] };
      if (Array.isArray(body.lists)) out.lists = Object.fromEntries(body.lists.map(p => [p, listMock(p, auth)]));
      // sinal de presença (marcaPresenca em api/kv.js): aqui a ficha pequena é derivada do perfil
      if (body.presence) {
        const aluno = kvStore.has(body.presence) ? JSON.parse(kvStore.get(body.presence)) : null;
        if (aluno) kvStore.set(body.presence, JSON.stringify({ ...aluno, lastSeen: Date.now() }));
        out.presence = !!aluno;
      }
    }
    else if (action === 'grade_exam') {
      const raw = kvStore.get(`exam:config:${shift || 'all'}`);
      if (!raw) out = { error: 'exam_not_found' };
      else {
        const config = JSON.parse(raw);
        const questions = Array.isArray(config.questions) ? config.questions : [];
        let pts = 0;
        questions.forEach((q, i) => { if (answers && answers[i] === q.correct) pts++; });
        const rawScore = pts * 10;
        const penalty = Math.min(rawScore, Math.max(0, Number(exits) || 0) * 10);
        out = { finalScore: rawScore - penalty, raw: rawScore, total: questions.length };
      }
    }
    else if (action === 'grade_tourney_round') {
      // mesma lógica do servidor de verdade (api/kv.js): lê a rodada por TURMA, nunca devolve "correta"
      const raw = kvStore.get(`tourney:config:${turmaId || 'sem-turno'}`);
      if (!raw) out = { error: 'tourney_not_found' };
      else {
        const config = JSON.parse(raw);
        if (config.id !== tourneyId || config.round !== round) out = { error: 'stale_round' };
        else {
          const questions = Array.isArray((config.questions || {})[round]) ? config.questions[round] : [];
          let score = 0;
          questions.forEach((q, i) => { if (picks && picks[i] === q.correta) score++; });
          out = { score, total: questions.length };
        }
      }
    }
    else if (action === 'grade_duel') {
      // mesma lógica do servidor de verdade (api/kv.js): acha o duelo pela dupla de nomes, nunca
      // devolve "correct" — só a pontuação. O merge (resposta + nota + status) é gravado AQUI, com
      // a config PRISTINE (não a redigida), igual o servidor de verdade faz.
      const dKey = duelKeyForMock(shift, from, to);
      const raw = kvStore.get(dKey);
      if (!raw) out = { error: 'duel_not_found' };
      else {
        const config = JSON.parse(raw);
        if (myName !== config.from && myName !== config.to) out = { error: 'not_a_player' };
        else {
          const scoreField = myName === config.from ? 'scoreFrom' : 'scoreTo';
          const answersField = myName === config.from ? 'answersFrom' : 'answersTo';
          const questions = Array.isArray(config.questions) ? config.questions : [];
          if (config[scoreField] != null) out = { score: config[scoreField], total: questions.length, already: true };
          else {
            let score = 0;
            questions.forEach((q, i) => { if (answers && answers[i] === q.correct) score++; });
            const merged = { ...config, [answersField]: answers || {}, [scoreField]: score };
            if (merged.scoreFrom != null && merged.scoreTo != null) merged.status = 'done';
            kvStore.set(dKey, JSON.stringify(merged));
            out = { score, total: questions.length };
          }
        }
      }
    }
    else if (action === 'grade_team_duel') {
      const tKey = teamDuelKeyForMock(shift, names);
      const raw = kvStore.get(tKey);
      if (!raw) out = { error: 'duel_not_found' };
      else {
        const config = JSON.parse(raw);
        if (!(config.players || []).some(p => p.name === myName)) out = { error: 'not_a_player' };
        else {
          const questions = Array.isArray(config.questions) ? config.questions : [];
          if (config.scores && config.scores[myName] != null) out = { score: config.scores[myName], total: questions.length, already: true };
          else {
            let score = 0;
            questions.forEach((q, i) => { if (answers && answers[i] === q.correct) score++; });
            const scores = { ...(config.scores || {}), [myName]: score };
            const answersMap = { ...(config.answers || {}), [myName]: answers || {} };
            const allDone = (config.players || []).every(p => scores[p.name] != null);
            const merged = { ...config, scores, answers: answersMap, status: allDone ? 'done' : config.status };
            kvStore.set(tKey, JSON.stringify(merged));
            out = { score, total: questions.length };
          }
        }
      }
    }
    // sugestão de música do aluno (fila de moderação do professor, ver ClassMusicSettings/StudentMusicHub)
    // — mesmo formato do servidor de verdade (api/kv.js), simplificado (sem rate limit/duplicata)
    else if (action === 'submit_music_suggestion') {
      const turma = String(turmaId || 'sem-turno').replace(/[^a-zA-Z0-9-]/g, '');
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const suggestion = { id, turmaId: turma, studentName: String(studentName || '').trim(), title: String(track?.title || '').trim(), artist: String(track?.artist || '').trim(), url: String(track?.url || ''), duration: track?.duration, createdAt: Date.now() };
      kvStore.set(`musicsuggestion:${turma}:${id}`, JSON.stringify(suggestion));
      out = { ok: true };
    }
    else if (action === 'add_class_music_track') {
      const turma = String(turmaId || '').replace(/[^a-zA-Z0-9-]/g, '');
      const meta = JSON.parse(kvStore.get('teachermeta:main') || '{}');
      const config = meta.musicSettings?.[turma];
      if (!config?.enabled || !config.studentsCanAdd) out = { ok: false, message: 'O professor não liberou adições na playlist da turma.' };
      else { config.tracks = [...(config.tracks || []), { ...track, addedBy: studentName }]; kvStore.set('teachermeta:main', JSON.stringify(meta)); out = { ok: true }; }
    }
    else if (action === 'list_music_suggestions') {
      const turma = String(turmaId || 'sem-turno').slice(0, 80);
      const items = [...kvStore.entries()].filter(([k]) => k.startsWith(`musicsuggestion:${turma}:`)).map(([, v]) => { try { return JSON.parse(v); } catch { return null; } }).filter(Boolean).sort((a, b) => a.createdAt - b.createdAt);
      out = { items };
    }
    else if (action === 'resolve_music_suggestion') {
      const turma = String(turmaId || 'sem-turno').slice(0, 80);
      kvStore.delete(`musicsuggestion:${turma}:${body.id}`);
      out = { ok: true };
    }
    else if (action === 'delete') { kvStore.delete(key); out = { ok: true }; }
    else if (action === 'delete_by_prefix') { let n = 0; for (const k of [...kvStore.keys()]) if (k.startsWith(prefix || '')) { kvStore.delete(k); n++; } out = { ok: true, deleted: n }; }
    else if (action === 'list_with_values') out = { items: listMock(prefix, auth).filter(i => i.key.endsWith(body.suffix || '')) };
    else if (action && action.startsWith('lobby_')) out = mockLobby(kvStore, body);
    else out = { ok: true };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out) });
  });
  await page.route('**/api/auth', async (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: b.password === TEACHER_PASSWORD }) });
  });
  await page.route('**/api/shift-auth', async (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    const expected = { teste: 'T3steSystem', linguagens: 'MultiLang2026' }[b.shiftId];
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: !!expected && b.password === expected }) });
  });
  await page.route('**/api/claude', async (route) => {
    if (route.request().method() === 'GET') { await route.fulfill({ status: 200, contentType: 'application/json', body: '{"configured":true}' }); return; }
    const body = JSON.parse(route.request().postData() || '{}');
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ content: [{ text: mockClaudeBody(body.prompt) }] }) });
  });
  await page.route('**/api/backup**', async (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('list') === '1') { await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ backups: [] }) }); return; }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, key: 'backup:now', keys: 0, deleted: 0 }) });
  });
  await page.route('**fonts.googleapis.com/**', route => route.abort());
  await page.route('**fonts.gstatic.com/**', route => route.abort());
  page.setDefaultTimeout(20000);
  return jsErrors;
}

// 🚪 Sala de Embarque (mesmas regras do api/kv.js). Diferença proposital: nos testes os portões
// começam ABERTOS, pra todo teste que só quer chegar ao painel do aluno passar direto. Pra testar a
// própria sala, feche a turma antes: kv.set('lobby:state:matutino', JSON.stringify({ open:false, cycleId:'c1' }))
const lobbyTurma = v => String(v || '').replace(/[^a-zA-Z0-9-]/g, '').slice(0, 80);
const lobbyStudent = v => String(v || '').trim().replace(/\s+/g, '_').replace(/["'\/\\:]/g, '').slice(0, 80);
function mockLobby(kvStore, body) {
  const parse = raw => { try { return raw ? JSON.parse(raw) : null; } catch { return null; } };
  const turma = lobbyTurma(body.turmaId), student = lobbyStudent(body.studentName);
  const stateOf = t => parse(kvStore.get(`lobby:state:${t}`)) || { open: true, cycleId: 'teste-inicial', updatedAt: 0 };
  switch (body.action) {
    case 'lobby_join': {
      const state = stateOf(turma);
      const access = parse(kvStore.get(`lobby:access:${turma}:${student}`));
      if (state.open || access?.cycleId === state.cycleId) {
        kvStore.delete(`lobby:waiting:${turma}:${student}`);
        return { ok: true, granted: true, gateOpen: !!state.open };
      }
      const prev = parse(kvStore.get(`lobby:waiting:${turma}:${student}`));
      const now = Date.now();
      const waiting = { name: String(body.studentName || '').trim(), turmaId: turma, avatar: String(body.avatar || ''), joinedAt: prev?.joinedAt || now, lastSeen: now, cycleId: state.cycleId };
      kvStore.set(`lobby:waiting:${turma}:${student}`, JSON.stringify(waiting));
      return { ok: true, granted: false, gateOpen: false, joinedAt: waiting.joinedAt };
    }
    case 'lobby_leave': kvStore.delete(`lobby:waiting:${turma}:${student}`); return { ok: true };
    case 'lobby_list': {
      const waiting = [...kvStore.entries()].filter(([k]) => k.startsWith('lobby:waiting:')).map(([, v]) => parse(v)).filter(Boolean).sort((a, b) => a.joinedAt - b.joinedAt);
      const states = {};
      for (const [k, v] of kvStore.entries()) if (k.startsWith('lobby:state:')) { const st = parse(v); if (st) states[k.slice(12)] = { open: st.open === true, updatedAt: st.updatedAt || 0 }; }
      return { waiting, states, serverNow: Date.now() };
    }
    case 'lobby_set_gate': {
      const cur = stateOf(turma);
      const next = body.open === true ? { ...cur, open: true, updatedAt: Date.now() } : { open: false, cycleId: `ciclo-${Date.now()}`, updatedAt: Date.now() };
      kvStore.set(`lobby:state:${turma}`, JSON.stringify(next));
      return { ok: true, state: { open: next.open, updatedAt: next.updatedAt } };
    }
    case 'lobby_grant': {
      kvStore.set(`lobby:access:${turma}:${student}`, JSON.stringify({ cycleId: stateOf(turma).cycleId, grantedAt: Date.now() }));
      kvStore.delete(`lobby:waiting:${turma}:${student}`);
      return { ok: true };
    }
    default: return { ok: true };
  }
}

// a Sala de Embarque mostra "Portais liberados!" por ~0,85s antes de abrir o painel: espera ela
// sumir antes de seguir (sem isso, o teste procurava o editor enquanto a sala ainda estava na tela)
async function passLobby(page, timeout = 8000) {
  const lobby = page.locator('.classroom-lobby');
  try { await lobby.waitFor({ state: 'attached', timeout: 2500 }); } catch { return false; }
  await lobby.waitFor({ state: 'detached', timeout });
  return true;
}

// entra de vez na sala do aluno: passa pela Sala de Embarque e fecha as janelas que abrem por cima
// do painel (Santuário Lunar, check-in de humor). Antes, cada teste tinha a própria cópia desse laço
// rodando num tempo fixo — quando a Sala de Embarque demorava um pouco mais, o laço rodava cedo
// demais, não achava nada, e as janelas apareciam DEPOIS cobrindo o botão que o teste ia clicar.
async function closeStudentOverlays(page) {
  if (await passLobby(page)) await page.waitForTimeout(1000); // o painel acabou de montar
  await fecharJanelasDeEntrada(page);
}
async function fecharJanelasDeEntrada(page) {
  // o Santuário é carregado sob demanda: numa máquina lenta (CI) ele abre só depois do check-in,
  // então espera um pouco por ele antes de dar a tela como livre
  let quiet = 0;
  for (let i = 0; i < 20 && quiet < 3; i++) {
    const closeSanctuary = page.locator('[aria-label="Fechar Santuário Lunar"]');
    const skipCheckin = page.locator('button:has-text("Pular hoje")');
    if (await closeSanctuary.count()) { await closeSanctuary.click({ force: true }); await page.waitForTimeout(300); quiet = 0; continue; }
    if (await skipCheckin.count()) { await skipCheckin.click({ force: true }); await page.waitForTimeout(300); quiet = 0; continue; }
    // "Carregando…" cobrindo a tela = o Santuário ainda está chegando: não conta como tela livre
    const carregando = await page.locator('[role="status"]:text-is("Carregando…")').count();
    if (carregando || await page.locator('.lunar-overlay').count()) quiet = 0; else quiet++;
    await page.waitForTimeout(400);
  }
}

// atalho: cria o teachermeta padrão (allowWeekend:true pra nunca cair na trava de horário durante
// o teste, não importa que dia da semana for quando o CI rodar)
function baseKvStore(extra = {}) {
  const kv = new Map();
  kv.set('teachermeta:main', JSON.stringify({ city: 'Sobradinho', classDays: [], contentNames: {}, allowWeekend: true, schedule: { matutino: { start: '', end: '' }, vespertino: { start: '', end: '' } }, ...extra }));
  return kv;
}

// login rápido do professor, já na tela do painel
async function loginTeacher(page) {
  await page.goto(BASE_URL + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(700);
  await page.click('text=Professor');
  await page.waitForTimeout(400);
  await page.fill('input[placeholder="Senha do professor"]', TEACHER_PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1200);
}

// cria um perfil de aluno novo e passa por todas as telas de primeiro acesso (preferências do
// Nyx, apresentação, tour guiado sem botão de pular, check-in de humor) até a sala abrir de vez
async function loginNewStudent(page, name) {
  await page.goto(BASE_URL + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(700);
  await page.click('text=Aluno');
  await page.waitForTimeout(500);
  await page.fill('input[placeholder="Seu nome completo"]', name);
  await page.click('button:has-text("Avançar")'); // passo 1 (nome/nascimento/CPF) → passo 2 (personalizar o boneco)
  await page.waitForTimeout(400);
  // passo 2 é o AvatarStudio3D, em duas etapas próprias: escolher avatar → "Escolher meu
  // companheiro →" (avança pro pet, NÃO cria o perfil ainda) → escolher pet → "Salvar meu perfil →"
  // (só aí dispara onDone/cria o perfil de verdade)
  await page.click('button:has-text("Escolher meu companheiro")');
  await page.waitForTimeout(300);
  await page.click('button:has-text("Salvar meu perfil")');
  await passLobby(page);
  await page.waitForTimeout(1200);
  for (let i = 0; i < 45; i++) {
    const doneBtn = page.locator('button:has-text("Entendi! 🚀")');
    const nextBtn = page.locator('button:has-text("Próximo →")');
    const introBtn = page.locator('button:has-text("Conhecer minha sala!")');
    const prefsBtn = page.locator('button:has-text("Continuar →")');
    const skipCheckin = page.locator('button:has-text("Pular hoje")');
    const closeSanctuary = page.locator('[aria-label="Fechar Santuário Lunar"]');
    if (await closeSanctuary.count()) { await closeSanctuary.click({ force: true }); await page.waitForTimeout(300); }
    else if (await doneBtn.count()) { await doneBtn.click(); await page.waitForTimeout(300); }
    else if (await nextBtn.count()) { await nextBtn.click(); await page.waitForTimeout(120); }
    else if (await introBtn.count()) { await introBtn.click(); await page.waitForTimeout(300); }
    else if (await prefsBtn.count()) { await prefsBtn.click(); await page.waitForTimeout(300); }
    else if (await skipCheckin.count()) { await skipCheckin.click(); await page.waitForTimeout(300); }
    else break;
  }
  await fecharJanelasDeEntrada(page); // aluno novo: o Santuário só abre depois do tour
}

module.exports = { BASE_URL, TEACHER_PASSWORD, launchBrowser, check, summary, resetCounters, mockRoutes, baseKvStore, loginTeacher, loginNewStudent, passLobby, closeStudentOverlays, mockClaudeBody };
