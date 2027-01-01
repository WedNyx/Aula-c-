// Cérebro do Nyx: dois modelos que o aluno/professor escolhe na hora (botões no app —
// Gemini/Nemotron/Laguna), com Google Gemini como IA principal para as outras features do
// sistema (chat, terminal, provas, resumos) que não pedem um modelo específico.
// NVIDIA Nemotron e Anthropic Claude são reservas automáticas caso o Gemini falhe.
// A resposta é sempre normalizada para o formato { content: [{ text: "..." }] },
// para que o restante do app (App.jsx) não precise saber qual provedor respondeu.

import { rateLimitCheck } from './kv.js'
import { clientIp } from './_ip.js'

const GEMINI_KEY = process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY || ''
// O Google aposenta modelos (o gemini-2.5-flash passou a dar 404 em contas novas e deixou o Nyx
// mudo). Por isso é uma fila: se um modelo não existe mais, está sem cota ou fora do ar, a mesma
// chamada tenta o próximo. GEMINI_MODEL, se configurado, só entra na frente.
const GEMINI_MODELS = [...new Set([process.env.GEMINI_MODEL, 'gemini-3.5-flash-lite', 'gemini-3.8-flash'].map(m => String(m || '').trim()).filter(Boolean))]
const geminiAposentados = new Set() // modelos que já deram 404 nesta instância
const GEMINI_BASE_URL = (process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '')

const NVIDIA_KEY = process.env.NVIDIA_API_KEY || ''
const NVIDIA_MODEL = process.env.NVIDIA_MODEL || ''
const NVIDIA_BASE_URL = (process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1').replace(/\/$/, '')

// Laguna (poolside/laguna-xs-2.1:free) via OpenRouter — mesmo formato OpenAI-compatible.
const OPENROUTER_KEY = process.env.OPENROUTER_API_KEY || ''
const OPENROUTER_MODEL = process.env.OPENROUTER_MODEL || 'poolside/laguna-xs-2.1:free'

const ANTHROPIC_KEY = process.env.ANTHROPIC_API_KEY || ''

// provedor usado quando ninguém pede um modelo específico (chat do Nyx, terminal, provas, resumos...)
// — Gemini primeiro; depois mantém os provedores que já existiam como reserva.
const PROVIDER = GEMINI_KEY ? 'gemini' : (NVIDIA_KEY && NVIDIA_MODEL ? 'nvidia' : (ANTHROPIC_KEY ? 'anthropic' : null))

const DEFAULT_SYSTEM =
  'Você é um robô assistente de programação para alunos iniciantes de C#. Responda sempre em português brasileiro simples e encorajador.'

// Modelos "-ultra-" / "-super-" da Nemotron têm modo de raciocínio (thinking).
// Ativamos e reservamos parte do orçamento de tokens só para o raciocínio,
// garantindo que sobre espaço suficiente para a resposta final.
const NVIDIA_REASONING = /nemotron-3|reasoning|-r1/i.test(NVIDIA_MODEL)

// nenhum dos providers abaixo tinha timeout próprio: se o provedor gratuito simplesmente NÃO
// respondesse (sem erro nenhum, só travado), o fetch ficava pendurado até a Vercel matar a função
// inteira pelo maxDuration (vercel.json) — e aí quem chamou nunca recebia um JSON de erro de
// verdade, só a página de erro da própria plataforma (o "Não consegui falar com o Nyx agora" cru
// que aparecia pro professor). Timeout POR TENTATIVA garante que sempre sobre um JSON de erro
// normal pra responder, com folga pra ainda tentar o próximo provedor da fila dentro do maxDuration.
const DEFAULT_TIMEOUT_MS = 25000

// alguns modelos (principalmente os "de raciocínio") passaram a rejeitar o parâmetro temperature
// ("'temperature' is deprecated for this model") — quando for esse o erro específico, quem chama
// tenta de novo sem esse campo, em vez de deixar a chamada falhar sempre pra esse modelo
function isTemperatureError(e) {
  return !!(e && e.status && /temperature/i.test(e.message || ''))
}

// callNvidiaRaw/callNvidia/callOpenRouter podem se rechamar sozinhas (retry sem temperature, retry
// sem modo de raciocínio) — cada retentativa usava um NOVO AbortSignal.timeout(timeoutMs) do zero,
// então "N tentativas × timeoutMs" podia passar muito do maxDuration da função (vercel.json),
// principalmente quando também existe uma 2ª perna (Anthropic de reserva) na MESMA chamada — a
// Vercel matava a função no meio e quem chamou só via a página de erro crua da plataforma, o mesmo
// sintoma que o timeout por tentativa foi criado pra evitar. Em vez de um "timeoutMs" fixo repetido
// a cada tentativa, cada retentativa recebe o que SOBROU até um prazo-limite ÚNICO compartilhado
// (deadlineAt, um instante absoluto) — o tempo total de todas as tentativas juntas nunca passa do
// orçamento original, com um piso mínimo pra retentativa não nascer já fadada a estourar na hora.
const MIN_RETRY_TIMEOUT_MS = 3000
function timeoutFromDeadline(deadlineAt) {
  if (!deadlineAt) return DEFAULT_TIMEOUT_MS
  return Math.max(MIN_RETRY_TIMEOUT_MS, deadlineAt - Date.now())
}

const modelosGemini = () => {
  const vivos = GEMINI_MODELS.filter(m => !geminiAposentados.has(m))
  return vivos.length ? vivos : GEMINI_MODELS
}

async function callGeminiModel(model, { prompt, system, temperature, max_tokens, deadlineAt, semRaciocinio }) {
  const limite = Math.min(Number(max_tokens) || 2000, 6000)
  // Gemini 3 em diante: o controle é thinkingLevel (temperature foi aposentado), e o raciocínio
  // gasta do mesmo limite da resposta — a folga evita resposta cortada ou vazia.
  const novo = !/^gemini-[12](\.|-)/.test(model)
  const response = await fetch(`${GEMINI_BASE_URL}/models/${encodeURIComponent(model)}:generateContent`, {
    method:'POST',
    headers:{ 'Content-Type':'application/json', 'x-goog-api-key':GEMINI_KEY },
    body:JSON.stringify({
      systemInstruction:{ parts:[{ text:system || DEFAULT_SYSTEM }] },
      contents:[{ role:'user', parts:[{ text:String(prompt || '') }] }],
      generationConfig:novo
        ? { maxOutputTokens:limite + 2048, ...(semRaciocinio ? {} : { thinkingConfig:{ thinkingLevel:'low' } }) }
        : { maxOutputTokens:limite, temperature:typeof temperature === 'number' ? temperature : 0.2 },
    }),
    signal:AbortSignal.timeout(timeoutFromDeadline(deadlineAt)),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const message = data?.error?.message || `Gemini API error ${response.status}`
    if (novo && !semRaciocinio && response.status === 400 && /thinking/i.test(message)) {
      return callGeminiModel(model, { prompt, system, temperature, max_tokens, deadlineAt, semRaciocinio:true })
    }
    throw Object.assign(new Error(message), { status:response.status })
  }
  const text = (data?.candidates?.[0]?.content?.parts || []).filter(part => !part?.thought).map(part => part?.text || '').join('')
  if (!text) throw Object.assign(new Error('O Gemini não devolveu texto nesta tentativa.'), { status:502 })
  return { content:[{ type:'text', text }] }
}

async function callGemini({ timeoutMs, ...args }) {
  const deadlineAt = Date.now() + (timeoutMs || DEFAULT_TIMEOUT_MS)
  let primeiroErro
  for (const model of modelosGemini()) {
    if (primeiroErro && deadlineAt - Date.now() < MIN_RETRY_TIMEOUT_MS) break
    try {
      return await callGeminiModel(model, { ...args, deadlineAt })
    } catch (e) {
      if (e.status === 404) geminiAposentados.add(model)
      if (!primeiroErro || primeiroErro.status === 404) primeiroErro = e
      // chave errada ou pedido inválido falharia igual nos outros; demora (sem status) já gastou o tempo
      if (![404, 429, 500, 502, 503].includes(e.status)) break
    }
  }
  throw primeiroErro
}

async function callNvidiaRaw({ prompt, system, temperature, max_tokens, reasoning, deadlineAt, skipTemperature }) {
  const finalMaxTokens = Math.min(Number(max_tokens) || 2000, 6000)
  const body = {
    model: NVIDIA_MODEL,
    messages: [
      { role: 'system', content: system || DEFAULT_SYSTEM },
      { role: 'user', content: prompt },
    ],
    top_p: 0.95,
    max_tokens: finalMaxTokens,
    stream: false,
  }
  if (!skipTemperature) body.temperature = typeof temperature === 'number' ? temperature : 0.2
  if (reasoning) {
    // Equivalente ao `extra_body` do SDK Python: os campos vão soltos no JSON,
    // não aninhados — é assim que a API da NVIDIA espera recebê-los.
    body.chat_template_kwargs = { enable_thinking: true }
    body.reasoning_budget = Math.max(512, Math.floor(finalMaxTokens * 0.5))
  }

  const resp = await fetch(`${NVIDIA_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${NVIDIA_KEY}`,
      Accept: 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutFromDeadline(deadlineAt)),
  })
  const data = await resp.json().catch(() => ({}))
  if (!resp.ok) {
    const msg = data?.error?.message || data?.message || `NVIDIA API error ${resp.status}`
    const err = Object.assign(new Error(msg), { status: resp.status })
    if (!skipTemperature && isTemperatureError(err)) {
      return callNvidiaRaw({ prompt, system, temperature, max_tokens, reasoning, deadlineAt, skipTemperature: true })
    }
    throw err
  }
  // O texto final vem em message.content; message.reasoning_content (se vier)
  // é só o "pensamento" interno do modelo e não deve aparecer para o aluno.
  const text = data?.choices?.[0]?.message?.content || ''
  return { content: [{ type: 'text', text }] }
}

async function callNvidia(args) {
  if (!NVIDIA_REASONING) return callNvidiaRaw({ ...args, reasoning: false })
  try {
    return await callNvidiaRaw({ ...args, reasoning: true })
  } catch (e) {
    // chat_template_kwargs/reasoning_budget não são padrão OpenAI — se a NVIDIA
    // rejeitar esses campos (400/422) para este modelo, tenta de novo sem eles
    // em vez de deixar o Nyx inteiro fora do ar por causa do modo de raciocínio.
    // só retenta nesse caso específico: um timeout (sem status) NÃO deve retentar aqui, senão
    // dobra o tempo perdido esperando um provedor que já não respondeu a primeira vez
    if (e.status !== 400 && e.status !== 422) throw e
    return callNvidiaRaw({ ...args, reasoning: false })
  }
}

async function callOpenRouter({ prompt, system, temperature, max_tokens, deadlineAt, skipTemperature }) {
  const body = {
    model: OPENROUTER_MODEL,
    messages: [
      { role: 'system', content: system || DEFAULT_SYSTEM },
      { role: 'user', content: prompt },
    ],
    max_tokens: Math.min(Number(max_tokens) || 2000, 4000),
  }
  if (!skipTemperature) body.temperature = typeof temperature === 'number' ? temperature : 0.2

  const resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${OPENROUTER_KEY}`,
      // recomendado pela OpenRouter para identificar a origem das chamadas (não obrigatório p/ funcionar)
      'HTTP-Referer': 'https://aula-c.vercel.app',
      'X-Title': 'Aula de C# — Nyx',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutFromDeadline(deadlineAt)),
  })
  const data = await resp.json().catch(() => ({}))
  if (!resp.ok) {
    const msg = data?.error?.message || data?.message || `OpenRouter API error ${resp.status}`
    const err = Object.assign(new Error(msg), { status: resp.status })
    if (!skipTemperature && isTemperatureError(err)) {
      return callOpenRouter({ prompt, system, temperature, max_tokens, deadlineAt, skipTemperature: true })
    }
    throw err
  }
  const text = data?.choices?.[0]?.message?.content || ''
  return { content: [{ type: 'text', text }] }
}

async function callAnthropic({ prompt, system, max_tokens, timeoutMs }) {
  const resp = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': ANTHROPIC_KEY,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-sonnet-5',
      max_tokens: Math.min(Number(max_tokens) || 2000, 4000),
      // o Sonnet 5 recusa temperature com erro 400; sem raciocínio, responde dentro do tempo da reserva
      thinking: { type: 'disabled' },
      system: system || DEFAULT_SYSTEM,
      messages: [{ role: 'user', content: prompt }],
    }),
    signal: AbortSignal.timeout(timeoutMs || DEFAULT_TIMEOUT_MS),
  })
  const data = await resp.json().catch(() => ({}))
  if (!resp.ok) {
    const msg = data?.error?.message || `Anthropic API error ${resp.status}`
    throw Object.assign(new Error(msg), { status: resp.status })
  }
  return data // já vem no formato { content: [{ text }] }
}

// chamada de um modelo ESPECÍFICO, escolhido na hora pelo aluno/professor (botão Nemotron ou Laguna) —
// aqui não tem troca automática pra outro provedor: se o modelo escolhido não estiver configurado ou
// falhar, o erro sobe direto pra tela, porque a pessoa escolheu ESSE modelo de propósito.
async function callExplicitProvider(provider, args) {
  const withDeadline = { ...args, deadlineAt: Date.now() + DEFAULT_TIMEOUT_MS }
  if (provider === 'gemini') {
    if (!GEMINI_KEY) throw Object.assign(new Error('Gemini ainda não está configurado: falta GEMINI_API_KEY no Vercel.'), { status:503, missingKey:true })
    return callGemini({ ...args, timeoutMs:DEFAULT_TIMEOUT_MS })
  }
  if (provider === 'laguna') {
    if (!OPENROUTER_KEY) {
      throw Object.assign(new Error('Laguna ainda não está configurado: falta OPENROUTER_API_KEY no Vercel.'), { status: 503, missingKey: true })
    }
    return callOpenRouter(withDeadline)
  }
  if (!(NVIDIA_KEY && NVIDIA_MODEL)) {
    throw Object.assign(new Error('Nemotron ainda não está configurado: falta NVIDIA_API_KEY e NVIDIA_MODEL no Vercel.'), { status: 503, missingKey: true })
  }
  return callNvidia(withDeadline)
}

export default async function handler(req, res) {
  // GET: verifica se alguma IA está configurada (sem gastar tokens)
  if (req.method === 'GET') {
    return res.json({
      configured: !!PROVIDER || !!OPENROUTER_KEY,
      provider: PROVIDER,
      hasGemini: !!GEMINI_KEY,
      geminiModel: GEMINI_KEY ? modelosGemini()[0] : null,
      hasNvidiaKey: !!NVIDIA_KEY,
      hasNvidiaModel: !!NVIDIA_MODEL,
      hasOpenRouter: !!OPENROUTER_KEY,
      hasAnthropic: !!ANTHROPIC_KEY,
    })
  }

  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  // limite de uso: generoso de propósito, porque a carreta inteira costuma compartilhar um único IP
  // (um roteador só pra turma toda) — a ideia é barrar um bug em loop ou abuso, não o uso normal
  const ip = clientIp(req)
  const withinLimit = await rateLimitCheck(`ratelimit:claude:${ip}`, 90, 60)
  if (!withinLimit) {
    return res.status(429).json({ error: 'rate_limited', message: 'Muitos pedidos seguidos pro Nyx desse mesmo lugar. Aguarde um minuto e tente de novo.' })
  }

  const { prompt, system, temperature, max_tokens, provider } = req.body || {}

  // botão Nemotron ou botão Laguna: modelo específico escolhido pela pessoa, sem troca automática
  // (o cliente é quem decide se/quando recorre à Anthropic como último recurso — ver provider === 'anthropic')
  if (provider === 'gemini' || provider === 'nvidia' || provider === 'laguna') {
    try {
      const data = await callExplicitProvider(provider, { prompt, system, temperature, max_tokens })
      return res.json(data)
    } catch (e) {
      if (e.missingKey) return res.status(503).json({ error: 'missing_api_key', message: e.message })
      return res.status(e.status || 500).json({ error: String(e.message || e) })
    }
  }

  // último recurso explícito (Sonnet 5): só usado pelo cliente depois que Nemotron E Laguna já
  // falharam de verdade — assim o aluno não fica travado com o Nyx "reconectando" esperando os
  // modelos gratuitos voltarem, mas o gasto pago só entra quando os gratuitos realmente caem juntos
  if (provider === 'anthropic') {
    if (!ANTHROPIC_KEY) {
      return res.status(503).json({ error: 'missing_api_key', message: 'ANTHROPIC_API_KEY ainda não está configurada no Vercel.' })
    }
    try {
      const data = await callAnthropic({ prompt, system, temperature, max_tokens })
      return res.json(data)
    } catch (e) {
      return res.status(e.status || 500).json({ error: String(e.message || e) })
    }
  }

  // sem escolha explícita (chat do Nyx, terminal, provas, resumos...): comportamento automático de sempre
  if (!PROVIDER) {
    const hint = NVIDIA_KEY && !NVIDIA_MODEL
      ? 'NVIDIA_API_KEY está configurada, mas falta NVIDIA_MODEL (copie o nome exato do modelo em build.nvidia.com).'
      : 'Nenhuma IA configurada. Adicione no Vercel (Settings → Environment Variables):\n' +
        '• GEMINI_API_KEY (Google AI Studio), ou\n' +
        '• ANTHROPIC_API_KEY (console.anthropic.com), ou\n' +
        '• NVIDIA_API_KEY + NVIDIA_MODEL (build.nvidia.com)'
    return res.status(503).json({ error: 'missing_api_key', message: hint })
  }

  try {
    // quando existe uma 2ª perna possível (Anthropic de reserva) dentro desta MESMA chamada
    // de função, reserva metade do maxDuration pra cada uma — senão a 1ª tentativa hipoteticamente
    // travada consome o orçamento inteiro (vercel.json) e a reserva nunca chega a rodar
    const hasBackupLeg = (PROVIDER === 'gemini' && (!!(NVIDIA_KEY && NVIDIA_MODEL) || !!ANTHROPIC_KEY)) || (PROVIDER === 'nvidia' && !!ANTHROPIC_KEY)
    const primaryTimeout = PROVIDER === 'gemini' && hasBackupLeg ? 10000 : (hasBackupLeg ? 14000 : DEFAULT_TIMEOUT_MS)
    const primaryDeadline = Date.now() + primaryTimeout
    const data = PROVIDER === 'anthropic'
      ? await callAnthropic({ prompt, system, temperature, max_tokens, timeoutMs: primaryTimeout })
      : PROVIDER === 'gemini'
        ? await callGemini({ prompt, system, temperature, max_tokens, timeoutMs:primaryTimeout })
        : await callNvidia({ prompt, system, temperature, max_tokens, deadlineAt: primaryDeadline })
    return res.json(data)
  } catch (e) {
    // Gemini principal: tenta Nemotron e depois Anthropic, sem expor a troca ao aluno.
    if (PROVIDER === 'gemini' && NVIDIA_KEY && NVIDIA_MODEL) {
      try {
        return res.json(await callNvidia({ prompt, system, temperature, max_tokens, deadlineAt:Date.now() + (ANTHROPIC_KEY ? 10000 : 18000) }))
      } catch (nvidiaError) {
        if (ANTHROPIC_KEY) {
          try { return res.json(await callAnthropic({ prompt, system, temperature, max_tokens, timeoutMs:8000 })) }
          catch (anthropicError) { return res.status(anthropicError.status || 500).json({ error:String(anthropicError.message || anthropicError) }) }
        }
        return res.status(nvidiaError.status || 500).json({ error:String(nvidiaError.message || nvidiaError) })
      }
    }
    if (PROVIDER === 'gemini' && ANTHROPIC_KEY) {
      try { return res.json(await callAnthropic({ prompt, system, temperature, max_tokens, timeoutMs:14000 })) }
      catch (backupError) { return res.status(backupError.status || 500).json({ error:String(backupError.message || backupError) }) }
    }
    // Se a NVIDIA falhar, usa a Anthropic configurada como reserva.
    if (PROVIDER === 'nvidia' && ANTHROPIC_KEY) {
      try {
        const data = await callAnthropic({ prompt, system, temperature, max_tokens, timeoutMs: 14000 })
        return res.json(data)
      } catch (e2) {
        return res.status(e2.status || 500).json({ error: String(e2.message || e2) })
      }
    }
    return res.status(e.status || 500).json({ error: String(e.message || e) })
  }
}
