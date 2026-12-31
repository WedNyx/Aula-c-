// Avisos do professor no Discord. Cada canal tem o próprio webhook, guardado só no servidor
// (variáveis da Vercel): quem tem o endereço consegue escrever no canal, então ele nunca vai pro
// navegador nem pro log. Canal sem endereço fica desligado, sem atrapalhar nada.
//
// Regras: um aviso nunca pode atrasar ou derrubar o salvamento do aluno, e vai só o necessário
// (primeiro nome, inicial do sobrenome e turma). O motivo de uma falta pode falar de saúde, então
// fica só no painel.
const CANAIS = {
  feedback: 'DISCORD_FEEDBACK_URL',
  notas: 'DISCORD_NOTAS_URL',
  pedidos: 'DISCORD_PEDIDOS_URL',
  avisos: 'DISCORD_AVISOS_URL',
}
export const NOTA_BAIXA = 60 // abaixo disso avisa; é onde o site começa a chamar a nota de "Bom"
const RECENTE_MS = 15 * 60 * 1000 // registro antigo restaurado ou reenviado não vira aviso novo
const COR = { feedback: 0xfbbf24, notas: 0xf87171, pedidos: 0x60a5fa, avisos: 0xa78bfa }

function enderecoDoCanal(canal) {
  const valor = String(process.env[CANAIS[canal]] || '').trim()
  if (!valor) return { estado: 'desligado' }
  try {
    const url = new URL(valor)
    const doDiscord = url.protocol === 'https:' && ['discord.com', 'discordapp.com', 'canary.discord.com', 'ptb.discord.com'].includes(url.hostname)
    if (doDiscord && /^\/api\/webhooks\/\d+\/[\w-]+\/?$/.test(url.pathname)) return { estado: 'ligado', url: url.origin + url.pathname }
  } catch {}
  return { estado: 'endereco_errado' }
}

// o texto vem do aluno: sem isso ele poderia formatar, esconder um link ou marcar todo mundo
export const textoSeguro = (texto, max) => {
  const t = String(texto ?? '').replace(/\s+/g, ' ').trim()
  return (t.length > max ? t.slice(0, max - 1) + '…' : t).replace(/([\\*_~`|>[\]()#<@-])/g, '\\$1')
}

export function nomeCurto(nome) {
  const partes = String(nome || '').trim().split(/\s+/).filter(Boolean)
  if (!partes.length) return 'Aluno'
  return partes.length > 1 ? `${partes[0]} ${partes.at(-1)[0].toUpperCase()}.` : partes[0]
}
const nomeDaTurma = turma => {
  const t = String(turma || '').replace(/[-_]+/g, ' ').trim()
  return t ? t[0].toUpperCase() + t.slice(1) : 'Sem turma'
}
const dia = data => /^\d{4}-\d{2}-\d{2}$/.test(data) ? `${data.slice(8)}/${data.slice(5, 7)}` : textoSeguro(data, 20)

// compara o que estava salvo com o que acabou de ser salvo e diz o que é novidade pro professor
export function novidadesDoAluno(antes, depois, agora = Date.now()) {
  if (!antes || !depois) return [] // cadastro novo ou restaurado de backup: nada aconteceu agora
  const recente = at => Number(at) > agora - RECENTE_MS
  const quem = `${textoSeguro(nomeCurto(depois.name), 40)} · ${textoSeguro(nomeDaTurma(depois.shift), 40)}`
  const avisos = []

  const fb = depois.classFeedback
  if (fb && recente(fb.at) && Number(fb.at) > Number(antes.classFeedback?.at || 0)) {
    const estrelas = Math.max(0, Math.min(5, Math.round(Number(fb.rating) || 0)))
    avisos.push({ canal: 'feedback', titulo: quem, texto: `${'★'.repeat(estrelas)}${'☆'.repeat(5 - estrelas)}\n${textoSeguro(fb.text, 1000) || 'Sem comentário escrito.'}` })
  }

  for (const campo of ['activityResults', 'activityAttempts']) {
    for (const [data, r] of Object.entries(depois[campo] || {})) {
      if (antes[campo]?.[data] || !r || !recente(r.submittedAt)) continue
      if (!Object.hasOwn(depois.scoreHistory || {}, data)) continue // vistoria fora da aula: não vale nota
      const nota = Number(r.score)
      if (!Number.isFinite(nota) || nota >= NOTA_BAIXA) continue
      const certas = Number.isInteger(r.correct) && Number.isInteger(r.total) ? ` (${r.correct} de ${r.total} certas)` : ''
      avisos.push({ canal: 'notas', titulo: quem, texto: `Atividade de ${dia(data)}: nota ${nota}${certas}` })
    }
  }

  // a versão do Modo Guiado não vale nota; a nota mudada depois pelo professor também não avisa
  if (depois.examDone && !antes.examDone && !depois.examGuidedMode && depois.examScore != null && Number(depois.examScore) < NOTA_BAIXA) {
    const saidas = Number(depois.examExits) || 0
    avisos.push({ canal: 'notas', titulo: quem, texto: `Prova: nota ${Number(depois.examScore)}${saidas ? `, com ${saidas} ${saidas === 1 ? 'saída' : 'saídas'} da tela` : ''}` })
  }

  for (const [data, j] of Object.entries(depois.justifications || {})) {
    if (j?.status !== 'pending' || !recente(j.at) || antes.justifications?.[data]?.at === j.at) continue
    avisos.push({ canal: 'pedidos', titulo: quem, texto: `Justificou a falta de ${dia(data)}. O motivo está no painel.` })
  }
  const revisao = depois.examAppeal
  if (revisao?.status === 'pending' && recente(revisao.at) && antes.examAppeal?.at !== revisao.at) {
    avisos.push({ canal: 'pedidos', titulo: quem, texto: 'Pediu revisão da nota da prova.' })
  }
  return avisos
}

const esperar = ms => new Promise(r => setTimeout(r, ms))

export async function enviarAoDiscord({ canal, titulo, texto }, tentativas = 4) {
  const destino = enderecoDoCanal(canal)
  if (destino.estado !== 'ligado') return destino.estado
  const body = JSON.stringify({
    username: 'Nyx',
    allowed_mentions: { parse: [] },
    embeds: [{ title: String(titulo).slice(0, 250), description: String(texto).slice(0, 4000), color: COR[canal], timestamp: new Date().toISOString() }],
  })
  for (let i = 0; i < tentativas; i++) {
    try {
      const r = await fetch(destino.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout(5000) })
      if (r.ok) return 'ligado'
      // turma inteira entregando junto: o Discord pede pra esperar um pouquinho e tentar de novo
      if (r.status === 429) { await esperar(Math.min(5000, Math.max(300, (Number(r.headers.get('retry-after')) || 1) * 1000))); continue }
      if (r.status < 500) return r.status === 401 || r.status === 404 ? 'endereco_errado' : 'falhou'
    } catch {}
    if (i < tentativas - 1) await esperar(500 * (i + 1))
  }
  return 'falhou'
}

// Entrega em segundo plano: na Vercel a função segue viva até terminar, sem o aluno esperar.
// É o mesmo contrato do pacote @vercel/functions, sem trazer a dependência só pra isso.
export async function avisar(avisos, podeEnviar = async () => true) {
  const ligados = avisos.filter(a => enderecoDoCanal(a.canal).estado === 'ligado')
  if (!ligados.length) return
  const entrega = (async () => {
    for (const aviso of ligados) if (await podeEnviar(aviso)) await enviarAoDiscord(aviso)
  })().catch(e => console.warn('discord_falhou', e?.name || 'erro'))
  const contexto = globalThis[Symbol.for('@vercel/request-context')]?.get?.()
  if (contexto?.waitUntil) contexto.waitUntil(entrega)
  else await entrega
}

export async function testarDiscord() {
  const canais = Object.keys(CANAIS)
  const estados = await Promise.all(canais.map(canal => enviarAoDiscord({ canal, titulo: 'Tudo certo por aqui', texto: `Os avisos de ${canal} da Aula de C# vão chegar neste canal.` }, 2)))
  return Object.fromEntries(canais.map((canal, i) => [canal, estados[i]]))
}
