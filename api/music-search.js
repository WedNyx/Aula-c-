import { createHash } from 'node:crypto'
import { isValidTeacherPassword } from './_teacherAuth.js'
import { clientIp } from './_ip.js'
import { canStudentUseMusic, lerBuscaGuardada, guardarBusca, rateLimitCheck } from './kv.js'

const YOUTUBE_KEY = process.env.YOUTUBE_API_KEY || ''
const API = 'https://www.googleapis.com/youtube/v3'
// Cada busca nova gasta 100 dos 10.000 pontos diários do YouTube (umas 100 buscas por dia para todo mundo).
// Por isso a resposta fica guardada: a turma inteira pode procurar a mesma música gastando uma busca só.
const VALIDADE_MS = 14 * 24 * 3600 * 1000
const GAVETAS = 400 // o lugar é reaproveitado, então o banco nunca enche
const BUSCAS_NOVAS_POR_DIA = 15 // por aluno

function cleanText(value, max = 120) {
  return String(value || '').replace(/<[^>]*>/g, '').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&amp;/gi, '&').replace(/\s+/g, ' ').trim().slice(0, max)
}
// PT4M13S → 4:13
export function duracao(iso) {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(String(iso || ''))
  if (!m) return ''
  const [d, h, min, s] = m.slice(1).map(n => Number(n || 0))
  const horas = d * 24 + h
  if (!horas && !min && !s) return ''
  return horas ? `${horas}:${String(min).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${min}:${String(s).padStart(2, '0')}`
}
export function idDoLink(texto) {
  let url
  try { url = new URL(String(texto || '').trim()) } catch { return '' }
  if (!/^https?:$/.test(url.protocol)) return ''
  const casa = url.hostname.replace(/^(www|m|music)\./, '')
  const id = casa === 'youtu.be' ? url.pathname.slice(1).split('/')[0]
    : casa === 'youtube.com' ? url.searchParams.get('v') || url.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]+)/)?.[1] || ''
    : ''
  return /^[\w-]{11}$/.test(id) ? id : ''
}

const erro = (status, message, code = 'provider_error') => Object.assign(new Error(message), { status, code })
async function youtube(caminho, params) {
  const response = await fetch(`${API}/${caminho}?${new URLSearchParams({ ...params, key:YOUTUBE_KEY })}`, { signal:AbortSignal.timeout(10000) })
  const data = await response.json().catch(() => ({}))
  if (response.ok) return data
  const motivo = data?.error?.errors?.[0]?.reason || ''
  if (response.status === 429 || /quota|rateLimit/i.test(motivo)) throw erro(503, 'As pesquisas do YouTube de hoje acabaram. Cole o link do vídeo aqui que eu encontro a música.', 'quota')
  console.error(`[musica] YouTube respondeu ${response.status} ${motivo}`)
  throw erro(502, 'O YouTube não respondeu agora. Tente de novo em instantes.')
}
function faixa(id, snippet, duration = '') {
  const url = `https://www.youtube.com/watch?v=${id}`
  return { id:`youtube:${id}`, provider:'youtube', externalId:id, title:cleanText(snippet?.title, 100), artist:cleanText(snippet?.channelTitle, 80).replace(/ - (Topic|Tema)$/i, ''), duration, url }
}
// só fica o que pode tocar dentro do site e não tem restrição de idade
const podeTocar = video => video?.status?.embeddable !== false && video?.contentDetails?.contentRating?.ytRating !== 'ytAgeRestricted'

async function porLink(id) {
  const { items } = await youtube('videos', { part:'snippet,contentDetails,status', id })
  const video = items?.[0]
  if (!video) throw erro(404, 'Não encontrei esse vídeo. Confira o link.', 'not_found')
  if (!podeTocar(video)) throw erro(422, 'Esse vídeo não pode tocar aqui no site. Escolha outro.', 'not_allowed')
  return [faixa(id, video.snippet, duracao(video.contentDetails?.duration))]
}
async function porNome(query) {
  const { items } = await youtube('search', {
    part:'snippet', type:'video', videoCategoryId:'10', maxResults:'15', safeSearch:'strict',
    videoEmbeddable:'true', regionCode:'BR', relevanceLanguage:'pt', q:query,
  })
  const achados = (items || []).filter(item => item?.id?.videoId)
  if (!achados.length) return []
  // a busca não traz a duração; esta segunda consulta custa só 1 ponto. Se falhar, a lista vai sem ela
  const detalhes = new Map()
  try { for (const v of (await youtube('videos', { part:'contentDetails,status', id:achados.map(i => i.id.videoId).join(',') })).items || []) detalhes.set(v.id, v) } catch {}
  return achados
    .filter(i => !detalhes.size || podeTocar(detalhes.get(i.id.videoId)))
    .map(i => faixa(i.id.videoId, i.snippet, duracao(detalhes.get(i.id.videoId)?.contentDetails?.duration)))
}

export default async function handler(req, res) {
  if (req.method === 'GET') return res.json({ youtube:!!YOUTUBE_KEY })
  if (req.method !== 'POST') return res.status(405).json({ error:'method_not_allowed' })
  const teacher = isValidTeacherPassword(req.body?.auth)
  const student = teacher ? false : await canStudentUseMusic(req.body?.turmaId, req.body?.studentName)
  if (!teacher && !student) return res.status(403).json({ error:'forbidden', message:'A música não está liberada agora.' })
  const query = cleanText(req.body?.query, 200)
  if (query.length < 2) return res.status(400).json({ error:'invalid_query', message:'Digite pelo menos duas letras.' })
  const link = idDoLink(query)
  if (!link && /^https?:\/\//i.test(query)) return res.status(400).json({ error:'invalid_link', message:'Só consigo usar links do YouTube.' })
  // a turma toda sai pela mesma internet, então o limite é por aluno, e não por endereço
  const quem = teacher ? `prof:${clientIp(req)}` : `${req.body.turmaId}:${req.body.studentName}`.slice(0, 160)
  if (!(await rateLimitCheck(`ratelimit:music-search:${quem}`, teacher ? 30 : 12, 60))) return res.status(429).json({ error:'rate_limited', message:'Muitas pesquisas seguidas. Espere um minuto.' })
  const termo = link || query.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const gaveta = parseInt(createHash('sha1').update(termo).digest('hex').slice(0, 8), 16) % GAVETAS
  try {
    const guardada = await lerBuscaGuardada(gaveta)
    if (guardada?.termo === termo && Date.now() - guardada.em < VALIDADE_MS) return res.json({ query, tracks:guardada.tracks })
    if (!YOUTUBE_KEY) throw erro(503, 'A pesquisa ainda não foi configurada pelo professor.', 'missing_api_key')
    if (!teacher && !link && !(await rateLimitCheck(`ratelimit:music-dia:${quem}`, BUSCAS_NOVAS_POR_DIA, 86400))) return res.status(429).json({ error:'rate_limited', message:'Você já pesquisou bastante hoje. Use as playlists ou cole o link do vídeo.' })
    const tracks = link ? await porLink(link) : await porNome(query)
    if (tracks.length) await guardarBusca(gaveta, { termo, em:Date.now(), tracks })
    return res.json({ query, tracks })
  } catch (error) {
    return res.status(error.status || 500).json({ error:error.code || 'provider_error', message:error.status ? error.message : 'Não consegui pesquisar agora. Tente de novo.' })
  }
}
