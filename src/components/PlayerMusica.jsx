import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, ListMusic, LoaderCircle, Lock, Music, Pause, Play, SkipBack, SkipForward, Volume1, Volume2, VolumeX, X } from "lucide-react";
import { capaDe } from "../lib/classMusic.js";
import { alternar, anterior, avisoDoVideo, escolher, faixaAtual, lerPlayer, mudarVolume, parar, proxima, recolher, tocandoAgora, usePlayer } from "../lib/playerMusica.js";

const CASA = "https://www.youtube-nocookie.com";
const endereco = (id, { tocar, tempo }) => `${CASA}/embed/${id}?${new URLSearchParams({ enablejsapi:"1", autoplay:tocar ? "1" : "0", start:String(Math.floor(tempo)), playsinline:"1", rel:"0", origin:window.location.origin })}`;
const relogio = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

// Player do site inteiro. O vídeo do YouTube continua sempre no mesmo lugar da página: recolher só muda
// o tamanho, porque tirar o vídeo da tela (ou movê-lo) interromperia o som.
// A regra de segurança do site não deixa carregar o script do YouTube; a conversa é por mensagens.
export function PlayerMusica() {
  const p = usePlayer();
  const faixa = faixaAtual(p);
  const tocando = tocandoAgora(p), pequeno = p.recolhido || p.central;
  const quadro = useRef(null), ligado = useRef(false), jaTocou = useRef(false), noVideo = useRef("");
  const [src, setSrc] = useState("");
  const [verFila, setVerFila] = useState(false);
  const [voz, setVoz] = useState(false);

  const manda = (func, ...args) => quadro.current?.contentWindow?.postMessage(JSON.stringify({ event:"command", func, args }), CASA);

  // qual vídeo está no quadro
  useEffect(() => {
    const e = lerPlayer(), atual = faixaAtual(e);
    jaTocou.current = false;
    if (!atual || e.suspenso) { ligado.current = false; noVideo.current = ""; setSrc(""); return; }
    const tocar = tocandoAgora(e);
    if (ligado.current) manda(tocar ? "loadVideoById" : "cueVideoById", atual.externalId, e.tempo);
    else setSrc(endereco(atual.externalId, { tocar, tempo:e.tempo }));
    noVideo.current = atual.externalId;
  }, [p.pedido, p.suspenso]);

  useEffect(() => {
    let pula;
    const ouve = ev => {
      if (ev.origin !== CASA || ev.source !== quadro.current?.contentWindow) return;
      let m; try { m = typeof ev.data === "string" ? JSON.parse(ev.data) : ev.data; } catch { return; }
      if (!m?.event) return;
      if (!ligado.current) {
        ligado.current = true;
        for (const nome of ["onStateChange", "onError"]) manda("addEventListener", nome);
        manda("setVolume", lerPlayer().volume);
        manda(tocandoAgora() ? "playVideo" : "pauseVideo"); // o botão pode ter mudado enquanto ele abria
        // trocou de música antes de o vídeo responder: põe a certa
        const atual = faixaAtual();
        if (atual && atual.externalId !== noVideo.current) manda("loadVideoById", atual.externalId, 0);
      }
      const info = m.info;
      const situacao = m.event === "onStateChange" ? info : info?.playerState;
      // o erro pode ter acontecido antes de a conversa começar: aí ele vem junto dos dados do vídeo
      const dados = info?.videoData, falhou = dados?.errorCode && dados.video_id === noVideo.current && lerPlayer().estado === "carregando";
      if (m.event === "onError" || falhou) {
        clearTimeout(pula);
        if (avisoDoVideo("erro")) pula = setTimeout(proxima, 2500);
        return;
      }
      if (situacao === 1) { clearTimeout(pula); if (!jaTocou.current || lerPlayer().estado !== "tocando") avisoDoVideo("tocando"); jaTocou.current = true; }
      else if (situacao === 2 && jaTocou.current) avisoDoVideo("pausado");
      // "acabou" só vale uma vez por música: o YouTube repete o aviso
      else if (situacao === 0 && jaTocou.current) { jaTocou.current = false; avisoDoVideo("fim"); return; }
      if (jaTocou.current && Number.isFinite(info?.currentTime)) avisoDoVideo("tempo", { tempo:Math.floor(info.currentTime), duracao:Math.floor(info.duration || lerPlayer().duracao) });
    };
    window.addEventListener("message", ouve);
    return () => { window.removeEventListener("message", ouve); clearTimeout(pula); };
  }, []);

  // o vídeo só começa a avisar depois de ser chamado, e pode demorar a acordar
  useEffect(() => {
    if (!src) return;
    ligado.current = false;
    const iv = setInterval(() => { if (ligado.current) clearInterval(iv); else quadro.current?.contentWindow?.postMessage(JSON.stringify({ event:"listening", id:"musica", channel:"widget" }), CASA); }, 300);
    return () => clearInterval(iv);
  }, [src]);

  // botões de tocar e pausar (daqui ou de qualquer outra tela)
  useEffect(() => { if (ligado.current) manda(p.estado === "pausado" ? "pauseVideo" : "playVideo"); }, [p.estado === "pausado"]);
  // o navegador às vezes não deixa o som começar sozinho: volta para o botão de tocar
  useEffect(() => {
    if (p.estado !== "carregando" || p.suspenso) return;
    const t = setTimeout(() => avisoDoVideo("pausado"), 12000);
    return () => clearTimeout(t);
  }, [p.estado, p.pedido, p.suspenso]);
  // enquanto o site lê o resumo em voz alta, a música fica baixinha
  useEffect(() => {
    if (!faixa || !("speechSynthesis" in window)) return;
    const iv = setInterval(() => setVoz(window.speechSynthesis.speaking), 500);
    return () => { clearInterval(iv); setVoz(false); };
  }, [!faixa]);
  useEffect(() => { if (ligado.current) manda("setVolume", voz ? Math.round(p.volume * .2) : p.volume); }, [p.volume, voz]);
  useEffect(() => () => parar(), []); // saiu da conta: silêncio

  if (!faixa || p.suspenso === "prova") return null;
  if (p.suspenso) return <aside className="player-musica aviso" role="status"><Lock size={18} aria-hidden="true"/><span><b>Música bloqueada pelo professor</b><small>Ela volta quando for liberada.</small></span></aside>;

  const IconeVolume = p.volume === 0 ? VolumeX : p.volume < 50 ? Volume1 : Volume2;
  const comandos = <div className="pm-comandos">
    <button type="button" aria-label="Música anterior" onClick={anterior}><SkipBack size={20} fill="currentColor"/></button>
    <button type="button" className="pm-tocar" aria-label={tocando ? "Pausar música" : "Tocar música"} onClick={alternar}>{p.estado === "carregando" ? <LoaderCircle size={22} className="pm-gira"/> : tocando ? <Pause size={22} fill="currentColor"/> : <Play size={22} fill="currentColor"/>}</button>
    <button type="button" aria-label="Próxima música" onClick={proxima}><SkipForward size={20} fill="currentColor"/></button>
  </div>;

  return <aside className={`player-musica${pequeno ? " recolhido" : ""}${p.central ? " na-central" : ""}`} aria-label="Player de música">
    {!pequeno && <header>
      <span>{p.origem || "Tocando agora"}</span>
      <button type="button" aria-label="Recolher player" onClick={() => recolher(true)}><ChevronDown size={20}/></button>
      <button type="button" aria-label="Parar e fechar a música" onClick={parar}><X size={20}/></button>
    </header>}
    <div className="pm-video">{src ? <iframe ref={quadro} title={`Vídeo: ${faixa.title}`} src={src} allow="autoplay; encrypted-media; picture-in-picture; fullscreen"/> : <Music size={22} aria-hidden="true"/>}</div>
    <div className="pm-faixa"><b title={faixa.title}>{faixa.title}</b><small role={p.erro ? "alert" : undefined} className={p.erro ? "pm-erro" : undefined}>{p.erro || faixa.artist || "YouTube"}</small></div>
    {!pequeno && <div className="pm-tempo">
      <input type="range" aria-label="Posição da música" min="0" max={p.duracao || 1} value={Math.min(p.tempo, p.duracao || 1)} disabled={!p.duracao} aria-valuetext={`${relogio(p.tempo)} de ${relogio(p.duracao)}`}
        style={{ "--cheio":`${p.duracao ? p.tempo / p.duracao * 100 : 0}%` }} onChange={e => { const s = Number(e.target.value); avisoDoVideo("tempo", { tempo:s, duracao:p.duracao }); manda("seekTo", s, true); }}/>
      <span>{relogio(p.tempo)}</span><span>{p.duracao ? relogio(p.duracao) : faixa.duration || ""}</span>
    </div>}
    {comandos}
    {pequeno
      ? (p.central ? <button type="button" aria-label="Parar e fechar a música" onClick={parar}><X size={20}/></button>
        : <button type="button" aria-label="Abrir player" onClick={() => recolher(false)}><ChevronUp size={20}/></button>)
      : <div className="pm-rodape">
          <label><IconeVolume size={18} aria-hidden="true"/><input type="range" aria-label="Volume da música" min="0" max="100" value={p.volume} style={{ "--cheio":`${p.volume}%` }} onChange={e => mudarVolume(Number(e.target.value))}/></label>
          {p.fila.length > 1 && <button type="button" aria-expanded={verFila} onClick={() => setVerFila(v => !v)}><ListMusic size={18} aria-hidden="true"/>{p.indice + 1} de {p.fila.length}</button>}
        </div>}
    {!pequeno && verFila && p.fila.length > 1 && <ol className="pm-fila">{p.fila.map((f, i) => <li key={f.id}><button type="button" aria-current={i === p.indice ? "true" : undefined} onClick={() => escolher(i)}><img src={capaDe(f)} alt="" loading="lazy"/><span>{f.title}</span></button></li>)}</ol>}
  </aside>;
}
