import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, LoaderCircle, Lock, Music, Pause, Play, Plus, Search, Shuffle, Trash2, X } from "lucide-react";
import { capaDe, tocavel } from "../lib/classMusic.js";
import { searchMusic } from "../lib/musicSearch.js";
import { alternar, faixaAtual, tocandoAgora, tocarLista, usePlayer } from "../lib/playerMusica.js";

// Peças da Central de músicas, usadas na tela do aluno e no painel do professor.

function Capa({ track }) {
  const [falhou, setFalhou] = useState(false);
  const capa = capaDe(track);
  return capa && !falhou ? <img src={capa} alt="" loading="lazy" width="320" height="180" onError={() => setFalhou(true)}/> : <span className="mus-semcapa"><Music size={22} aria-hidden="true"/></span>;
}

// capa clicável: toca a lista a partir desta música, ou pausa se ela já estiver tocando
function CapaTocar({ track, lista, origem }) {
  const atual = usePlayer(e => faixaAtual(e)?.externalId === track.externalId), som = usePlayer(tocandoAgora), bloqueada = usePlayer(e => !!e.suspenso);
  const tocando = atual && som;
  return <button type="button" className="mus-capa" disabled={bloqueada || !tocavel(track)} data-tocando={tocando || undefined}
    aria-label={`${tocando ? "Pausar" : "Tocar"} ${track.title}`} onClick={() => atual ? alternar() : tocarLista(lista, { inicio:track.id, origem })}>
    <Capa track={track}/>
    <span className="mus-play">{tocando ? <Pause size={20} fill="currentColor"/> : <Play size={20} fill="currentColor"/>}</span>
    {track.duration && <span className="mus-duracao">{track.duration}</span>}
  </button>;
}

function Linha({ track, lista, origem, detalhe, destaque, children, abaixo }) {
  const atual = usePlayer(e => tocavel(track) && faixaAtual(e)?.externalId === track.externalId);
  return <li className={`mus-linha${destaque ? " destaque" : ""}${tocavel(track) ? "" : " antiga"}`} data-atual={atual || undefined}>
    <CapaTocar track={track} lista={lista} origem={origem}/>
    <div className="mus-texto"><b title={track.title}>{track.title}</b><small>{detalhe ?? track.artist}</small></div>
    <div className="mus-acoes">{children}</div>
    {abaixo}
  </li>;
}

// "Adicionar": quem usa escolhe em qual playlist a música entra
function Adicionar({ track, destinos, lista, origem, destaque }) {
  const [aberto, setAberto] = useState(false), [enviando, setEnviando] = useState(""), [retorno, setRetorno] = useState(null);
  const escolhe = async d => {
    setEnviando(d.id); setRetorno(null);
    const r = await d.adicionar(track);
    setEnviando(""); setRetorno({ ok:r.ok, texto:r.ok ? d.feito : r.message || "Não consegui salvar agora. Tente de novo." });
    if (r.ok) setAberto(false);
  };
  const abaixo = (aberto || retorno) && <div className="mus-destinos">
    {aberto && <><span>Adicionar em qual playlist?</span>{destinos.map(d => <button key={d.id} type="button" disabled={!!enviando || d.tem(track)} onClick={() => escolhe(d)}>
      {d.tem(track) ? <Check size={16} aria-hidden="true"/> : enviando === d.id ? <LoaderCircle size={16} className="pm-gira" aria-hidden="true"/> : <d.icone size={16} aria-hidden="true"/>}{d.nome}{d.tem(track) ? " (já está)" : ""}</button>)}</>}
    {retorno && <p role="status" data-ok={retorno.ok}>{retorno.texto}</p>}
  </div>;
  return <Linha track={track} lista={lista} origem={origem} destaque={destaque} abaixo={abaixo}>
    <button type="button" className="mus-botao" aria-expanded={aberto} onClick={() => { setAberto(v => !v); setRetorno(null); }}><Plus size={18} aria-hidden="true"/>Adicionar<span className="so-leitor"> {track.title}</span></button>
  </Linha>;
}

export function PesquisaMusicas({ quem, destinos, inicial = "", children }) {
  const [texto, setTexto] = useState(inicial), [busca, setBusca] = useState(null), [erro, setErro] = useState(""), [carregando, setCarregando] = useState(false);
  const pedido = useRef(0);
  const procura = async q => {
    const termo = q.trim(), n = ++pedido.current;
    if (termo.length < 2) return;
    setCarregando(true); setErro("");
    try { const tracks = await searchMusic(termo, quem); if (n === pedido.current) setBusca({ termo, tracks }); }
    catch (e) { if (n === pedido.current) { setBusca(null); setErro(e.message); } }
    finally { if (n === pedido.current) setCarregando(false); }
  };
  useEffect(() => { if (inicial) procura(inicial); }, []);
  const origem = busca ? /^https?:/.test(busca.termo) ? "Pesquisa" : `Pesquisa: ${busca.termo}` : "";
  return <div className="mus-pesquisa">
    <form role="search" onSubmit={e => { e.preventDefault(); procura(texto); }}>
      <Search size={20} aria-hidden="true"/>
      <input type="text" aria-label="Pesquisar música" placeholder="Música, artista ou link do YouTube" maxLength={200} value={texto} onChange={e => setTexto(e.target.value)}/>
      {texto && <button type="button" className="mus-limpa" aria-label="Limpar pesquisa" onClick={() => { pedido.current++; setTexto(""); setBusca(null); setErro(""); setCarregando(false); }}><X size={18}/></button>}
      <button type="submit" disabled={carregando || texto.trim().length < 2}>{carregando ? "Procurando" : "Pesquisar"}</button>
    </form>
    {erro && <p role="alert" className="mus-aviso">{erro}</p>}
    {carregando ? <ul className="mus-lista" aria-label="Procurando">{[0, 1, 2, 3].map(i => <li key={i} className="mus-linha espera"><span className="mus-capa"/><div className="mus-texto"><b/><small/></div></li>)}</ul>
      : busca ? busca.tracks.length
        ? <ul className="mus-lista" aria-label="Resultados da pesquisa">{busca.tracks.map((t, i) => <Adicionar key={t.id} track={t} destinos={destinos} lista={busca.tracks} origem={origem} destaque={i === 0 && busca.tracks.length > 1}/>)}</ul>
        : <p className="mus-vazio">Nada encontrado para “{busca.termo}”. Tente só o nome da música ou do artista.</p>
      : children}
  </div>;
}

// fileira de capas (aparece antes de pesquisar)
export function Vitrine({ titulo, tracks, origem }) {
  const lista = tracks.filter(tocavel);
  if (!lista.length) return null;
  return <section className="mus-vitrine"><h3>{titulo}</h3><ul>{lista.slice(0, 8).map(t => <li key={t.id}><CapaTocar track={t} lista={lista} origem={origem}/><b title={t.title}>{t.title}</b><small>{t.artist}</small></li>)}</ul></section>;
}

export function ListaMusicas({ nome, tracks, vazio, mostrarQuem, onRemover, onProcurar, acoes }) {
  const bloqueada = usePlayer(e => !!e.suspenso);
  const boas = tracks.filter(tocavel);
  if (!tracks.length) return <p className="mus-vazio">{vazio}</p>;
  return <section className="mus-playlist">
    <header>
      <div className="mus-mosaico" data-n={Math.min(4, boas.length) === 4 ? 4 : 1} aria-hidden="true">{(boas.length >= 4 ? boas.slice(0, 4) : boas.slice(0, 1)).map(t => <Capa key={t.id} track={t}/>)}{!boas.length && <Music size={30}/>}</div>
      <div><h3>{nome}</h3><p>{tracks.length} {tracks.length === 1 ? "música" : "músicas"}</p>
        <div className="mus-tocar">
          <button type="button" className="principal" disabled={bloqueada || !boas.length} onClick={() => tocarLista(boas, { origem:nome })}><Play size={18} fill="currentColor" aria-hidden="true"/>Tocar</button>
          <button type="button" disabled={bloqueada || boas.length < 2} onClick={() => tocarLista(boas, { origem:nome, aleatorio:true })}><Shuffle size={18} aria-hidden="true"/>Aleatório</button>
        </div></div>
    </header>
    <ul className="mus-lista">{tracks.map(t => <Linha key={t.id} track={t} lista={boas} origem={nome}
      detalhe={tocavel(t) ? [t.artist, mostrarQuem && t.addedBy && t.addedBy !== "professor" && `por ${t.addedBy.replaceAll("_", " ")}`].filter(Boolean).join(" · ") : "Link antigo, não toca mais"}>
      {!tocavel(t) && onProcurar && <button type="button" className="mus-botao" onClick={() => onProcurar(`${t.title} ${t.artist}`.trim())}><Search size={16} aria-hidden="true"/>Procurar de novo</button>}
      {acoes?.(t)}
      {onRemover && <button type="button" className="mus-icone" aria-label={`Remover ${t.title}`} onClick={() => onRemover(t)}><Trash2 size={18}/></button>}
    </Linha>)}</ul>
  </section>;
}

export function AbasMusica({ abas, aba, onTroca }) {
  return <nav className="mus-abas" aria-label="Seções de música">{abas.map(a => <button key={a.id} type="button" aria-current={aba === a.id ? "true" : undefined} onClick={() => onTroca(a.id)}><a.icone size={17} aria-hidden="true"/>{a.nome}{a.total ? <i>{a.total}</i> : null}</button>)}</nav>;
}

// Botão que aparece em todo resumo: o aluno escolhe qual playlist vai tocar enquanto lê
export function BotaoTocarMusica() {
  const playlists = usePlayer(e => e.playlists), suspenso = usePlayer(e => e.suspenso), faixa = usePlayer(faixaAtual), tocando = usePlayer(tocandoAgora), origem = usePlayer(e => e.origem);
  const [aberto, setAberto] = useState(false);
  if (!playlists) return null;
  if (suspenso) return <p className="mus-resumo travada"><Lock size={16} aria-hidden="true"/>Música bloqueada pelo professor</p>;
  const opcoes = [{ id:"turma", nome:"Playlist da turma", tracks:playlists.turma }, { id:"minha", nome:"Minha playlist", tracks:playlists.minha }].map(o => ({ ...o, tracks:o.tracks.filter(tocavel) }));
  return <div className="mus-resumo">
    <div className="mus-resumo-topo">
      <button type="button" aria-expanded={aberto} onClick={() => setAberto(v => !v)}><Music size={17} aria-hidden="true"/>{faixa ? "Trocar playlist" : "Tocar música"}<ChevronDown size={16} aria-hidden="true"/></button>
      {faixa && <button type="button" className="mus-agora" aria-label={tocando ? "Pausar música" : "Continuar música"} onClick={alternar}>{tocando ? <Pause size={16} fill="currentColor"/> : <Play size={16} fill="currentColor"/>}<span>{faixa.title}</span></button>}
    </div>
    {aberto && <div className="mus-opcoes">
      {opcoes.map(o => <button key={o.id} type="button" disabled={!o.tracks.length} data-atual={(faixa && origem === o.nome) || undefined} onClick={() => { tocarLista(o.tracks, { origem:o.nome }); setAberto(false); }}>
        {o.tracks.length ? <Capa track={o.tracks[0]}/> : <span className="mus-semcapa"><Music size={18} aria-hidden="true"/></span>}<span><b>{o.nome}</b><small>{o.tracks.length ? `${o.tracks.length} ${o.tracks.length === 1 ? "música" : "músicas"}` : "Ainda vazia"}</small></span></button>)}
      <button type="button" className="mus-procura" onClick={() => { setAberto(false); playlists.abrir(); }}><Search size={17} aria-hidden="true"/>Pesquisar outra música</button>
    </div>}
  </div>;
}
