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
const CULTURE_LINE = 'System.Globalization.CultureInfo.DefaultThreadCurrentCulture = System.Threading.Thread.CurrentThread.CurrentCulture = new System.Globalization.CultureInfo("pt-BR"); '
// troca comentários, textos e caracteres por espaços (mesmo tamanho), para achar o Main de verdade
function maskCommentsAndStrings(code) {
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
    if (end >= 0) { out += blank(code.slice(i, end)); i = end }
    else { out += c; i++ }
  }
  return out
}

// campo static que roda primeiro na classe do Main: cobre o construtor static e os outros campos static
// dessa classe (que rodam antes do próprio Main), como double.Parse("1,5") num inicializador
const CULTURE_FIELD = 'static readonly object __aulaCultura = System.Globalization.CultureInfo.DefaultThreadCurrentCulture = System.Threading.Thread.CurrentThread.CurrentCulture = new System.Globalization.CultureInfo("pt-BR"); '
const CULTURE_TOUCH = 'System.GC.KeepAlive(__aulaCultura); '
const MAIN_RE = /\bstatic\s+(?:async\s+)?(?:void|int|Task(?:\s*<\s*int\s*>)?)\s+Main\s*\([^)]*\)\s*\{/g
const TYPE_RE = /\b(class|struct|record)\b[^;{}()=]*$/

export function withBrazilianCulture(code) {
  const masked = maskCommentsAndStrings(code)
  // todos os Main (um dentro de #if false não atrapalha: o ativo também recebe a troca)
  const inserts = []
  const mains = [...masked.matchAll(MAIN_RE)]
  if (mains.length) {
    // chaves abertas até cada Main: a mais interna que abre uma classe/struct/record é a classe do Main
    const typeOpenings = new Set()
    for (const main of mains) {
      const stack = []
      for (let i = 0; i < main.index; i++) {
        if (masked[i] === '{') stack.push(TYPE_RE.test(masked.slice(Math.max(0, i - 200), i)) ? i : -1)
        else if (masked[i] === '}') stack.pop()
      }
      const typeBrace = [...stack].reverse().find(at => at >= 0)
      if (typeBrace !== undefined && !typeOpenings.has(typeBrace)) { typeOpenings.add(typeBrace); inserts.push({ at: typeBrace + 1, text: CULTURE_FIELD }) }
      // o Main só "toca" no campo (garante que ele rodou) e não troca a cultura de novo:
      // se o construtor static escolheu outra cultura (InvariantCulture...), a escolha do aluno fica
      inserts.push({ at: main.index + main[0].length, text: typeBrace !== undefined ? CULTURE_TOUCH : CULTURE_LINE })
    }
    return applyInserts(code, inserts)
  }
  // sem Main: comandos de nível superior (Console.WriteLine(...) direto no arquivo).
  // A troca entra no começo do primeiro comando, na mesma linha, depois dos using (mesmo os da mesma linha).
  const DIRECTIVE = /^\s*(?:global\s+)?using\s+(?:static\s+)?[\w.]+(?:\s*=\s*[\w.<>, ]+)?\s*;/
  let offset = 0
  for (const line of masked.split('\n')) {
    let rest = line
    let skipped = 0
    for (let m = DIRECTIVE.exec(rest); m; m = DIRECTIVE.exec(rest)) { skipped += m[0].length; rest = rest.slice(m[0].length) }
    const isDirective = /^\s*$/.test(rest) || /^\s*(#|extern\s+alias\b)/.test(rest)
    if (!isDirective) {
      // arquivo que começa com declaração (classe, namespace...) não tem comandos soltos para receber a troca
      if (/^\s*(namespace|class|struct|record|interface|enum|delegate|public|internal|private|protected|abstract|sealed|partial|file|readonly|unsafe|static)\b/.test(rest) || /^\s*\[/.test(rest)) return code
      return applyInserts(code, [{ at: offset + skipped + rest.search(/\S/), text: CULTURE_LINE }])
    }
    offset += line.length + 1
  }
  return code
}

function applyInserts(code, inserts) {
  let out = code
  for (const { at, text } of [...inserts].sort((a, b) => b.at - a.at)) out = out.slice(0, at) + text + out.slice(at)
  return out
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
  const code = withBrazilianCulture(combineCsharpFiles(safeFiles(files, sourceCode)))
  if (!code.trim()) return res.status(400).json({ error: 'empty_code', message: 'Escreva algum código antes de executar.' })
  if (Buffer.byteLength(code, 'utf8') > CODE_LIMIT) return res.status(413).json({ error: 'code_too_large', message: 'O projeto ultrapassa o limite de 50 KB.' })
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
