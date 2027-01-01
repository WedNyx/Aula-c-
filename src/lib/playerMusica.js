import { useSyncExternalStore } from 'react'
import { tocavel } from './classMusic.js'

// Estado do player de música. Fica fora das telas de propósito: trocar de página, abrir o resumo ou
// fechar a central não interrompe o som. Quem desenha e comanda o vídeo é PlayerMusica.jsx.
const guardado = (chave, padrao) => { try { return localStorage.getItem(chave) ?? padrao } catch { return padrao } }
const guarda = (chave, valor) => { try { localStorage.setItem(chave, String(valor)) } catch {} }

const VAZIO = { fila: [], indice: 0, origem: '', estado: 'parado', tempo: 0, duracao: 0, erro: '', pedido: 0, falhas: 0 }
let estado = {
  ...VAZIO,
  volume: Math.min(100, Math.max(0, Number(guardado('musica:volume', 60)) || 0)),
  recolhido: guardado('musica:recolhido', '1') === '1', // começa pequeno para não cobrir o código
  central: false, // com a central aberta o player vira a barra de baixo dela
  suspenso: '', // 'bloqueada' | 'prova': o som para e o vídeo sai da tela até liberar
  playlists: null, // o que o aluno pode tocar agora (ver publicarPlaylists)
}
const ouvintes = new Set()
function muda(parte) { estado = { ...estado, ...parte }; ouvintes.forEach(f => f()) }

export const lerPlayer = () => estado
const assina = f => { ouvintes.add(f); return () => ouvintes.delete(f) }
// passe um seletor que devolva um valor simples ou uma parte do estado (nunca um objeto novo)
export function usePlayer(seletor = e => e) { return useSyncExternalStore(assina, () => seletor(estado)) }
export const faixaAtual = (e = estado) => e.fila[e.indice] || null
export const tocandoAgora = (e = estado) => !e.suspenso && (e.estado === 'tocando' || e.estado === 'carregando')

function vaiPara(indice, extra = {}) { muda({ indice, estado: 'carregando', tempo: 0, duracao: 0, erro: '', pedido: estado.pedido + 1, ...extra }) }

export function tocarLista(tracks, { inicio = null, origem = '', aleatorio = false } = {}) {
  if (estado.suspenso) return false
  let fila = tracks.filter(tocavel)
  if (!fila.length) return false
  if (aleatorio) {
    fila = [...fila]
    for (let i = fila.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [fila[i], fila[j]] = [fila[j], fila[i]] }
  }
  vaiPara(Math.max(0, inicio == null ? 0 : fila.findIndex(f => f.id === inicio)), { fila, origem, falhas: 0 })
  return true
}
export function alternar() {
  if (estado.suspenso || !estado.fila.length) return
  muda({ estado: tocandoAgora() ? 'pausado' : 'tocando', erro: '' })
}
export function pausar() { if (tocandoAgora()) muda({ estado: 'pausado' }) }
export function proxima() { if (!estado.suspenso && estado.fila.length) vaiPara((estado.indice + 1) % estado.fila.length) }
// como nos players conhecidos: no meio da música volta ao começo dela; logo no início, vai para a anterior
export function anterior() {
  if (estado.suspenso || !estado.fila.length) return
  vaiPara(estado.tempo > 4 ? estado.indice : (estado.indice - 1 + estado.fila.length) % estado.fila.length)
}
export function escolher(indice) { if (!estado.suspenso && estado.fila[indice]) vaiPara(indice, { falhas: 0 }) }
export function parar() { muda({ ...VAZIO, pedido: estado.pedido + 1 }) }
export function recolher(sim) { guarda('musica:recolhido', sim ? 1 : 0); muda({ recolhido: sim }) }
export function mudarVolume(v) { guarda('musica:volume', v); muda({ volume: v }) }
export function suspender(motivo) {
  if (motivo === estado.suspenso) return
  muda({ suspenso: motivo, ...(motivo && estado.fila.length ? { estado: 'pausado' } : {}) })
}
export function centralAberta(sim) { muda({ central: sim }) }
export function publicarPlaylists(playlists) { muda({ playlists }) }

// ── avisos que vêm do vídeo ──
export function avisoDoVideo(tipo, valor) {
  if (!estado.fila.length || estado.suspenso) return
  if (tipo === 'tempo') { if (valor.tempo !== estado.tempo || valor.duracao !== estado.duracao) muda(valor) }
  else if (tipo === 'tocando') muda({ estado: 'tocando', erro: '', falhas: 0 })
  else if (tipo === 'pausado') { if (estado.estado !== 'pausado') muda({ estado: 'pausado' }) }
  else if (tipo === 'fim') { if (estado.fila.length > 1) proxima(); else muda({ estado: 'pausado', tempo: 0 }) }
  else if (tipo === 'erro') {
    const falhas = estado.falhas + 1
    muda({ estado: 'pausado', falhas, erro: 'Esse vídeo não pode tocar aqui.' })
    return falhas < estado.fila.length // dá para tentar a próxima?
  }
}
