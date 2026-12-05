import { rateLimitCheck } from './kv.js'
import { clientIp } from './_ip.js'
import { captureServerError } from './_sentry.js'

const DEFAULT_URL = 'https://judge0-ce.p.rapidapi.com'
const CODE_LIMIT = 50 * 1024
const STDIN_LIMIT = 10 * 1024
const REQUEST_TIMEOUT_MS = 9000
const POLL_ATTEMPTS = 12
const POLL_DELAY_MS = 450
let cachedCsharp = null

function config() {
  return {
    url: (process.env.JUDGE0_API_URL || DEFAULT_URL).replace(/\/$/, ''),
    host: process.env.JUDGE0_API_HOST || 'judge0-ce.p.rapidapi.com',
    key: process.env.JUDGE0_API_KEY || '',
  }
}

function headers({ host, key }) {
  return { 'Content-Type': 'application/json', 'X-RapidAPI-Key': key, 'X-RapidAPI-Host': host }
}

const encode = value => Buffer.from(String(value || ''), 'utf8').toString('base64')
function decode(value) {
  if (value == null || value === '') return null
  try { return Buffer.from(value, 'base64').toString('utf8') } catch { return String(value) }
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

function safeFiles(files, sourceCode) {
  if (Array.isArray(files)) return files.filter(file => file && typeof file.name === 'string' && typeof file.code === 'string').slice(0, 20).map(file => ({ name: file.name.replace(/[^a-zA-Z0-9_.-]/g, '_'), code: file.code }))
  return [{ name: 'Program.cs', code: String(sourceCode || '') }]
}

// A execução simples recebe um arquivo. Para as aulas atuais, reunimos os arquivos
// trazendo os `using` para o topo; projetos complexos ganharão modo ZIP depois.
function combineCsharpFiles(files) {
  const usings = new Set()
  const bodies = []
  for (const file of files) {
    const body = file.code.replace(/^\s*(global\s+)?using\s+[^;]+;\s*$/gm, line => { usings.add(line.trim()); return '' })
    bodies.push(`// ===== ${file.name} =====\n${body.trim()}`)
  }
  return [...usings, '', ...bodies].join('\n')
}

// Cultura pt-BR também no servidor: o terminal do navegador mostra 3,5 e R$ 10,50, como um
// "dotnet run" num computador em português, e o Judge0 (Linux) mostraria 3.5. A troca de cultura
// entra logo depois da chave de abertura do Main, na mesma linha, para não mudar a numeração das linhas.
// global:: para que uma variável do aluno chamada "System" não atrapalhe
const CULTURE_LINE = 'global::System.Globalization.CultureInfo.DefaultThreadCurrentCulture = global::System.Threading.Thread.CurrentThread.CurrentCulture = new global::System.Globalization.CultureInfo("pt-BR"); '
// troca comentários, textos e caracteres por espaços (mesmo tamanho), para achar o Main de verdade
function maskCommentsAndStrings(code, { keepStrings = false } = {}) {
  let out = ''
  let i = 0
  const blank = text => text.replace(/[^\n]/g, ' ')
  while (i < code.length) {
    const c = code[i], next = code[i + 1]
    let end = -1
    if (c === '/' && next === '/') { end = code.indexOf('\n', i); if (end < 0) end = code.length }
    else if (c === '/' && next === '*') { end = code.indexOf('*/', i + 2); end = end < 0 ? code.length : end + 2 }
    else if (c === '"' || c === "'" || ((c === '@' || c === '$') && (next === '"' || ((next === '@' || next === '$') && code[i + 2] === '"')))) {
      let j = i
      let verbatim = false
      while (code[j] === '@' || code[j] === '$') { if (code[j] === '@') verbatim = true; j++ }
      const quote = code[j]
      j++
      while (j < code.length) {
        if (verbatim && code[j] === '"' && code[j + 1] === '"') { j += 2; continue }
        if (!verbatim && code[j] === '\\') { j += 2; continue }
        if (code[j] === quote) { j++; break }
        if (!verbatim && code[j] === '\n') break
        j++
      }
      end = j
    }
    if (end >= 0) { const piece = code.slice(i, end); out += keepStrings && !(c === '/' && (next === '/' || next === '*')) ? piece : blank(piece); i = end }
    else { out += c; i++ }
  }
  return out
}

// campo static que roda primeiro na classe do Main: cobre o construtor static e os outros campos static
// dessa classe (que rodam antes do próprio Main), como double.Parse("1,5") num inicializador
// (só troca se ninguém trocou antes: DefaultThreadCurrentCulture ainda vazio. Assim uma classe auxiliar com
// um método chamado Main, inicializada depois, não desfaz a cultura que o programa escolheu)
const CULTURE_FIELD = 'static readonly object __aulaCultura = global::System.Globalization.CultureInfo.DefaultThreadCurrentCulture ?? (' + CULTURE_LINE.trim().replace(/;$/, '') + '); '
const CULTURE_TOUCH = 'global::System.GC.KeepAlive(__aulaCultura); '
// Main com corpo { ... } ou com => (static void Main() => Console.WriteLine(3.5);)
const MAIN_RE = /\bstatic\s+(async\s+)?(void|int|(?:(?:global::)?System\s*\.\s*Threading\s*\.\s*Tasks\s*\.\s*)?Task(?:\s*<\s*int\s*>)?)\s+Main\s*\([^)]*\)\s*(\{|=>)/g
const TYPE_RE = /\b(class|struct|record)\b[^;{}()=]*$/

// trechos desligados por #if (e as próprias linhas #...) viram espaços: o compilador não vê esse código
function maskInactiveRegions(masked) {
  const defined = new Set()
  // avalia a condição do #if (nomes, true/false, !, &&, ||, ==, !=, parênteses) sem eval
  const evalCond = expr => {
    const tokens = expr.match(/\|\||&&|==|!=|!|\(|\)|[A-Za-z_]\w*|\S/g) || []
    let i = 0
    const primary = () => {
      const t = tokens[i++]
      if (t === '!') return !primary()
      if (t === '(') { const v = or(); i++; return v }
      if (t === 'true') return true
      if (t === 'false') return false
      if (t && /^[A-Za-z_]\w*$/.test(t)) return defined.has(t)
      throw new Error('condição desconhecida')
    }
    const eq = () => { let v = primary(); while (tokens[i] === '==' || tokens[i] === '!=') { const op = tokens[i++]; const r = primary(); v = op === '==' ? v === r : v !== r } return v }
    const and = () => { let v = eq(); while (tokens[i] === '&&') { i++; v = eq() && v } return v }
    const or = () => { let v = and(); while (tokens[i] === '||') { i++; v = and() || v } return v }
    try { const v = or(); return i === tokens.length ? v : true } catch { return true } // não entendeu: considera ligada
  }
  const stack = [] // { parentActive, taken, active }
  const active = () => (stack.length ? stack[stack.length - 1].active : true)
  return masked.split('\n').map(line => {
    const m = /^\s*#\s*(\w+)\s*(.*)$/.exec(line)
    if (m) {
      const [, dir, arg] = m
      if (dir === 'define' && active()) defined.add(arg.trim())
      else if (dir === 'undef' && active()) defined.delete(arg.trim())
      else if (dir === 'if') { const on = active() && evalCond(arg); stack.push({ parentActive: active(), taken: on, active: on }) }
      else if (dir === 'elif' && stack.length) { const top = stack[stack.length - 1]; const on = top.parentActive && !top.taken && evalCond(arg); top.active = on; top.taken ||= on }
      else if (dir === 'else' && stack.length) { const top = stack[stack.length - 1]; top.active = top.parentActive && !top.taken; top.taken = true }
      else if (dir === 'endif') stack.pop()
      return line.replace(/[^\n]/g, ' ')
    }
    return active() ? line : line.replace(/[^\n]/g, ' ')
  }).join('\n')
}

export function withBrazilianCulture(code) {
  const masked = maskInactiveRegions(maskCommentsAndStrings(code))
  // todos os Main (um dentro de #if false não atrapalha: o ativo também recebe a troca)
  const mains = [...masked.matchAll(MAIN_RE)]
  if (mains.length) {
    const inserts = []
    // uma passada só pelo código: em cada Main, a chave aberta mais interna que abre uma classe/struct/record é a classe do Main
    const stack = []
    const typeOpenings = new Set()
    let k = 0
    for (let i = 0; i <= masked.length && k < mains.length; i++) {
      while (k < mains.length && mains[k].index === i) {
        const main = mains[k++]
        let typeBrace
        for (let j = stack.length - 1; j >= 0; j--) if (stack[j] >= 0) { typeBrace = stack[j]; break }
        if (typeBrace !== undefined && !typeOpenings.has(typeBrace)) { typeOpenings.add(typeBrace); inserts.push({ at: typeBrace + 1, text: CULTURE_FIELD }) }
        // o Main só "toca" no campo (garante que ele rodou) e não troca a cultura de novo:
        // se o construtor static escolheu outra cultura (InvariantCulture...), a escolha do aluno fica
        const first = typeBrace !== undefined ? CULTURE_TOUCH : CULTURE_LINE
        const bodyStart = main.index + main[0].length
        if (main[3] === '{') inserts.push({ at: bodyStart, text: first })
        else {
          // corpo com =>: vira { troca; return? expressão; } na mesma linha
          const end = endOfExpression(masked, bodyStart)
          if (end < 0) continue
          const isThrow = /^\s*throw\b/.test(masked.slice(bodyStart, end))
          const returnsValue = !isThrow && main[2] !== 'void' && !(main[1] && /Task$/.test(main[2]))
          inserts.push({ at: bodyStart - 2, remove: 2, text: '{ ' + first + (returnsValue ? 'return ' : '') })
          inserts.push({ at: end + 1, text: ' }' })
        }
      }
      if (i === masked.length) break
      if (masked[i] === '{') stack.push(TYPE_RE.test(masked.slice(Math.max(0, i - 200), i)) ? i : -1)
      else if (masked[i] === '}') stack.pop()
    }
    // comandos soltos no arquivo também podem existir junto de uma classe com Main (que nem é o ponto de entrada)
    const top = topLevelInsert(code)
    if (top) inserts.push(top)
    return applyInserts(code, inserts)
  }
  const top = topLevelInsert(code)
  return top ? applyInserts(code, [top]) : code
}

// comandos de nível superior (Console.WriteLine(...) direto no arquivo):
// a troca entra no começo do primeiro comando, na mesma linha, depois dos using (mesmo os da mesma linha)
function topLevelInsert(code) {
  // sem comentários e sem trechos desligados por #if, mas com os textos: um comando que começa com "texto"
  // fica todo depois da troca, e um comentário que termina antes dele fica antes da troca
  const visible = maskInactiveRegions(maskCommentsAndStrings(code, { keepStrings: true }))
  // pula espaços, using (mesmo quebrados em várias linhas), extern alias e atributos [assembly: ...] / [module: ...];
  // o que vier depois é o primeiro comando. Os using e atributos são lidos com os textos apagados
  // (um "]" dentro de um texto do atributo não fecha o atributo); os espaços, com os textos visíveis
  const blanked = maskInactiveRegions(maskCommentsAndStrings(code))
  const SPACE = /^\s+/
  const DIRECTIVE = /^(?:(?:global\s+)?using\s+(?:static\s+)?[\w.:\s]+?(?:=\s*[\w.:<>,\[\]\s]+?)?\s*;|extern\s+alias\s+\w+\s*;|\[\s*(?:assembly|module)\s*:[^\]]*\])/
  let pos = 0
  for (;;) {
    const m = SPACE.exec(visible.slice(pos)) || DIRECTIVE.exec(blanked.slice(pos))
    if (!m || !m[0].length) break
    pos += m[0].length
  }
  if (pos >= visible.length) return null
  const rest = visible.slice(pos)
  // arquivo que começa com declaração (classe, namespace...) não tem comandos soltos para receber a troca
  // (modificadores seguidos de função, como "static void Print() { }", são função local: o programa começa ali)
  if (/^(?:(?:public|internal|private|protected|abstract|sealed|partial|file|readonly|unsafe|static|new|ref)\s+)*(?:namespace|class|struct|record|interface|enum|delegate)\b/.test(rest) || rest.startsWith('[')) return null
  return { at: pos, text: CULTURE_LINE }
}

// fim da expressão de um corpo "=>": o ";" fora de parênteses, colchetes e chaves
function endOfExpression(masked, from) {
  let depth = 0
  for (let i = from; i < masked.length; i++) {
    const c = masked[i]
    if (c === '(' || c === '[' || c === '{') depth++
    else if (c === ')' || c === ']' || c === '}') { if (depth === 0) return -1; depth-- }
    else if (c === ';' && depth === 0) return i
  }
  return -1
}

function applyInserts(code, inserts) {
  const sorted = [...inserts].sort((a, b) => a.at - b.at)
  const parts = []
  let pos = 0
  for (const { at, text, remove = 0 } of sorted) { parts.push(code.slice(pos, at), text); pos = at + remove }
  parts.push(code.slice(pos))
  return parts.join('')
}

async function judgeFetch(path, options = {}) {
  const cfg = config()
  const response = await fetch(`${cfg.url}${path}`, { ...options, headers: { ...headers(cfg), ...(options.headers || {}) }, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(data?.message || data?.error || `Judge0 respondeu ${response.status}`)
    error.status = response.status
    throw error
  }
  return data
}

function compareVersions(left, right) {
  const parse = value => String(value).match(/\d+(?:\.\d+)*/)?.[0]?.split('.').map(Number) || [0]
  const a = parse(left)
  const b = parse(right)
  for (let index = 0; index < Math.max(a.length, b.length); index++) {
    const difference = (b[index] || 0) - (a[index] || 0)
    if (difference) return difference
  }
  return 0
}

async function csharpLanguage() {
  if (cachedCsharp) return cachedCsharp
  const languages = await judgeFetch('/languages')
  const candidates = Array.isArray(languages) ? languages.filter(item => /^C#\s*\(/i.test(String(item?.name || ''))) : []
  candidates.sort((a, b) => compareVersions(a.name, b.name))
  if (!candidates[0]) throw Object.assign(new Error('Esta instância do Judge0 não oferece C#.'), { status: 503 })
  cachedCsharp = candidates[0]
  return cachedCsharp
}

function publicResult(data, mode) {
  return {
    success: Number(data.status?.id) === 3,
    status: data.status?.description || 'Resultado desconhecido',
    statusId: data.status?.id || null,
    stdout: mode === 'build' ? null : decode(data.stdout),
    stderr: decode(data.stderr),
    compileOutput: decode(data.compile_output),
    message: decode(data.message),
    time: data.time ?? null,
    memory: data.memory ?? null,
    buildOnly: mode === 'build',
  }
}

function errorResponse(error) {
  if (error?.name === 'TimeoutError') return { code: 504, body: { error: 'judge0_timeout', message: 'O executor demorou demais para responder.' } }
  if (error?.status === 401 || error?.status === 403) return { code: 503, body: { error: 'judge0_auth', message: 'O Judge0 ainda precisa ser configurado pelo professor.' } }
  if (error?.status === 429) return { code: 429, body: { error: 'judge0_limit', message: 'O limite temporário de execuções foi atingido. Aguarde um pouco.' } }
  return { code: error?.status || 502, body: { error: 'judge0_unavailable', message: 'O executor de código está temporariamente indisponível.' } }
}

export default async function handler(req, res) {
  if (req.method === 'GET') {
    if (!config().key) return res.json({ configured: false })
    try {
      const language = await csharpLanguage()
      return res.json({ configured: true, available: true, language: { id: language.id, name: language.name } })
    } catch (error) {
      return res.status(errorResponse(error).code).json({ configured: true, available: false })
    }
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' })
  if (!config().key) return res.status(503).json({ error: 'missing_api_key', message: 'O Judge0 ainda não está configurado.' })
  if (!(await rateLimitCheck(`ratelimit:judge0:${clientIp(req)}`, 30, 60))) return res.status(429).json({ error: 'rate_limited', message: 'Muitas execuções seguidas. Aguarde um minuto.' })

  const { files, sourceCode, stdin = '', language = 'csharp', mode = 'run' } = req.body || {}
  if (language !== 'csharp') return res.status(400).json({ error: 'language_not_allowed', message: 'Nesta primeira versão, apenas C# está liberado.' })
  if (!['run', 'build'].includes(mode)) return res.status(400).json({ error: 'invalid_mode' })
  const combined = combineCsharpFiles(safeFiles(files, sourceCode))
  if (!combined.trim()) return res.status(400).json({ error: 'empty_code', message: 'Escreva algum código antes de executar.' })
  // o limite vale antes da troca de cultura: código grande demais nem chega a ser reescrito
  if (Buffer.byteLength(combined, 'utf8') > CODE_LIMIT) return res.status(413).json({ error: 'code_too_large', message: 'O projeto ultrapassa o limite de 50 KB.' })
  const code = withBrazilianCulture(combined)
  if (Buffer.byteLength(String(stdin), 'utf8') > STDIN_LIMIT) return res.status(413).json({ error: 'stdin_too_large', message: 'A entrada ultrapassa o limite de 10 KB.' })

  try {
    const csharp = await csharpLanguage()
    const submission = await judgeFetch('/submissions?base64_encoded=true&wait=false', {
      method: 'POST',
      body: JSON.stringify({ source_code: encode(code), language_id: csharp.id, stdin: encode(stdin), cpu_time_limit: 2, cpu_extra_time: 0.5, wall_time_limit: 5, memory_limit: 128000, max_file_size: 1024, max_processes_and_or_threads: 20, enable_network: false }),
    })
    if (!submission.token) throw new Error('Judge0 não devolveu o token da execução.')
    for (let attempt = 0; attempt < POLL_ATTEMPTS; attempt++) {
      if (attempt) await sleep(POLL_DELAY_MS)
      const result = await judgeFetch(`/submissions/${encodeURIComponent(submission.token)}?base64_encoded=true&fields=stdout,stderr,compile_output,message,status,time,memory`)
      if (![1, 2].includes(Number(result.status?.id))) return res.json(publicResult(result, mode))
    }
    return res.status(504).json({ error: 'execution_timeout', message: 'A execução ainda não terminou. Tente novamente.' })
  } catch (error) {
    captureServerError(error, { route: 'execute-code', provider: 'judge0' })
    const response = errorResponse(error)
    return res.status(response.code).json(response.body)
  }
}
