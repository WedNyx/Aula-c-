import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { PASTA, IMAGENS } from "../nyx/imagens.js";
import "../nyx/nyx.css";

// computador sem placa de vídeo: volta ao desenho antigo, que tem as mesmas skins e acessórios
const NyxPrismaOrbital = lazy(() => import("./NyxPrismaOrbital.jsx").then(m => ({ default: m.NyxPrismaOrbital })));

const VAZIO = { skin: null, head: null, head2: null, face: null, face2: null, neck: null, neck2: null, hand: null, hand2: null, shield: null, shield2: null, costas: null, costas2: null };
const ROTULO = { idle: "Pronto para ajudar", thinking: "Analisando...", success: "Tudo certo!", error: "Encontrei algo!" };
const ROTULO_SKIN = {
  skinPrismaOrbital: "Nyx Prisma Orbital", skinOrbita: "Nyx Órbita", skinGuardiao: "Nyx Guardião", skinAurora: "Nyx Aurora", skinLuaNova: "Nyx Lua Nova", skinMare: "Nyx Maré", skinConstelacao: "Nyx Constelação",
  skinLunar: "Tem novidade para você!", skinEclipse: "Recursos de IA em pausa",
};
// o que ele faz quando o estado muda, e com que rosto fica até mudar de novo
const MOMENTO = { thinking: "analisar", success: "comemorar", error: "preocupar" };
const REPOUSO = { success: "alegria", error: "preocupado", superfeliz: "alegria", comemorar: "alegria", sorrir: "sorrindo" };
const PARADO = { thinking: ["pensando", "pensando"], success: ["parado", "sorrindo"], error: ["preocupado", "preocupado"] };
const RETRATO = { digitar: ["notebook", "determinado"], procurar: ["lupa", "determinado"], superfeliz: ["estrela", "estrela"], triste: ["triste", "triste"], comemorar: ["comemorando", "alegria"], acenar: ["acenando", "sorrindo"], explicar: ["acenando", "sorrindo"], sorrir: ["parado", "sorrindo"] };
const TOQUE = { single: "acenar", double: "girar", triple: "tonto", hold: "coracao" };
const SEM_FIM = new Set(["digitar", "procurar", "explicar"]);
const COCHILO = 4 * 60 * 1000;

const querCalma = () => Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || document.querySelector(".calm"));
// atrás da abertura do site ninguém vê o Nyx, e carregá-lo ali faz a abertura engasgar: ele espera ela sair
const semAbertura = async (vale) => { while (vale() && document.querySelector(".cinematic-intro")) await new Promise(r => setTimeout(r, 120)); };
// e só começa quando a página termina de montar: até lá quem aparece é a imagem parada
const comFolga = () => new Promise(r => window.requestIdleCallback ? requestIdleCallback(r, { timeout: 2500 }) : setTimeout(r, 400));
const aparelhoFraco = () => document.documentElement.dataset.motion === "reduced";

/**
 * O Nyx da plataforma.
 * state: idle | thinking | ok | error. Cada mudança vira uma reação.
 * reacao: reação própria da tela (acenar, digitar, superfeliz, triste...). "digitar", "procurar" e "explicar" continuam até mudar.
 * parado: só um retrato. Abaixo de 60 px ele já é sempre retrato.
 * dorme: cochila quando ninguém mexe na página por alguns minutos.
 */
export function NyxVivo({ state = "idle", size = 100, showName = true, gear, onInteract, reacao = null, parado = false, dorme = false }) {
  const st = state === "ok" ? "success" : MOMENTO[state] ? state : "idle";
  const G = { ...VAZIO, ...(gear || {}) };
  // Lunar e Eclipse são avisos: só aparecem com o Nyx tranquilo, porque acertar ou errar é mais urgente
  const aviso = G.skin === "skinLunar" || G.skin === "skinEclipse";
  const skin = aviso && st !== "idle" ? G.skinPropria || null : G.skin;
  const chave = JSON.stringify({ ...G, skin });
  const caixa = useRef(null), ator = useRef(null), toque = useRef({ n: 0, em: 0 }), agora = useRef({});
  const [modo, setModo] = useState("espera"); // espera → vivo | retrato | antigo
  const [pronto, setPronto] = useState(false);
  const [calma, setCalma] = useState(querCalma);
  const quieto = parado || size < 60 || calma;
  agora.current = { st, reacao, chave };

  const age = (r, estado) => {
    const a = ator.current; if (!a) return;
    clearInterval(toque.current.repete);
    a.repousa(REPOUSO[r] || (r ? null : REPOUSO[estado]) || null);
    const faz = r || MOMENTO[estado];
    if (!faz) { if (a.nyx.reacao === "analisar" || a.nyx.reacao === "cochilar" || SEM_FIM.has(a.nyx.reacao)) a.solta(); else if (a.nyx.pedida === "analisar") a.nyx.pedida = null; return; }
    a.reage(faz).catch(() => {});
    if (SEM_FIM.has(faz)) toque.current.repete = setInterval(() => { if (!a.nyx.reacao && !a.nyx.pedida) a.reage(faz).catch(() => {}); }, 60);
  };

  // Nyx animado
  useEffect(() => {
    // na primeira montagem a tela calma ainda não existia quando o estado foi lido: confere de novo antes de animar
    if (!quieto && querCalma()) { setCalma(true); return undefined; }
    if (quieto) { setModo("retrato"); return undefined; }
    let vivo = true, eu = null; setModo("espera"); caixa.current.querySelectorAll("canvas").forEach(c => c.remove());
    const tela = document.createElement("canvas"), l = Math.round(Math.min(900, Math.max(420, size * 1.8667 * (window.devicePixelRatio || 1))));
    tela.width = l; tela.height = Math.round(l * 580 / 560); tela.setAttribute("aria-hidden", "true"); caixa.current.append(tela);
    semAbertura(() => vivo).then(comFolga).then(() => import("../nyx/palco.js")).then(async ({ Ator, adianta }) => {
      if (!vivo) return;
      const usada = agora.current.chave, entrada = agora.current.reacao;
      try { eu = new Ator(tela, JSON.parse(usada), { leve: aparelhoFraco(), aoDesenhar: () => vivo && setPronto(true) }); }
      catch { setModo("antigo"); return; }
      await eu.entra(entrada); if (!vivo) return;
      ator.current = eu; setModo("vivo"); if (agora.current.chave !== usada) eu.veste(JSON.parse(agora.current.chave));
      if (entrada !== "chegar" || agora.current.reacao !== entrada) age(agora.current.reacao, agora.current.st);
      if (onInteract) setTimeout(() => vivo && adianta(["pensando", "comemorando", "preocupado"]), 2500);
    }).catch(() => {});
    return () => { vivo = false; clearInterval(toque.current.repete); ator.current = null; eu?.sai(); tela.remove(); setPronto(false); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quieto, size]);

  // Nyx parado: um desenho por mudança
  useEffect(() => {
    if (modo !== "retrato") return undefined;
    let vivo = true; const tela = document.createElement("canvas"), l = Math.round(Math.max(size < 60 ? 200 : 420, size * 1.8667 * (window.devicePixelRatio || 1)));
    tela.width = l; tela.height = Math.round(l * 580 / 560); tela.setAttribute("aria-hidden", "true");
    const [pose, rosto] = RETRATO[reacao] || PARADO[st] || ["parado", "normal"];
    import("../nyx/palco.js").then(({ retrato }) => vivo && retrato(tela, JSON.parse(chave), pose, rosto)).then(() => {
      if (!vivo) return; caixa.current.querySelectorAll("canvas").forEach(c => c.remove()); caixa.current.append(tela); setPronto(true);
    }).catch(e => { if (vivo && /WebGL/.test(e?.message)) setModo("antigo"); });
    return () => { vivo = false; };
  }, [modo, chave, st, reacao, size]);

  useEffect(() => { ator.current?.veste(JSON.parse(chave)); }, [chave]);
  const primeira = useRef(true);
  useEffect(() => {
    if (primeira.current) { primeira.current = false; return; }
    if (Date.now() - toque.current.em < 500 && st !== "idle") return; // a mudança veio do próprio toque
    age(reacao, st);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st, reacao]);

  // o modo calmo pode ser ligado ou desligado com a página aberta
  useEffect(() => { const t = setInterval(() => setCalma(querCalma()), 2000); return () => clearInterval(t); }, []);

  // cochilo
  useEffect(() => {
    if (!dorme || modo !== "vivo") return undefined;
    let ultima = Date.now(), dormindo = false;
    const mexeu = () => { ultima = Date.now(); if (dormindo) { dormindo = false; if (ator.current?.nyx.reacao === "cochilar") ator.current.solta(); } };
    const sinais = ["pointermove", "pointerdown", "keydown", "wheel"]; sinais.forEach(s => window.addEventListener(s, mexeu, { passive: true }));
    const relogio = setInterval(() => { const a = ator.current; if (!dormindo && a && !a.leve && !a.nyx.reacao && agora.current.st === "idle" && Date.now() - ultima > COCHILO) { dormindo = true; a.reage("cochilar").catch(() => {}); } }, 5000);
    return () => { clearInterval(relogio); sinais.forEach(s => window.removeEventListener(s, mexeu)); };
  }, [dorme, modo]);

  // clique, clique duplo, triplo e segurar: 280 ms separam um do outro
  const interage = kind => {
    toque.current.em = Date.now(); onInteract?.(kind);
    const a = ator.current; if (a && a.nyx.reacao !== "analisar") a.reage(TOQUE[kind]).catch(() => {});
  };
  const aoApertar = () => { const q = toque.current; q.longo = false; clearTimeout(q.segura); q.segura = setTimeout(() => { q.longo = true; q.n = 0; clearTimeout(q.conta); interage("hold"); }, 520); };
  const aoSoltar = () => { const q = toque.current; clearTimeout(q.segura); if (q.longo) { q.longo = false; return; } q.n += 1; clearTimeout(q.conta); q.conta = setTimeout(() => { const n = q.n; q.n = 0; interage(n >= 3 ? "triple" : n === 2 ? "double" : "single"); }, 280); };
  const aoCancelar = () => { clearTimeout(toque.current.segura); toque.current.longo = false; };
  useEffect(() => () => { clearTimeout(toque.current.conta); clearTimeout(toque.current.segura); }, []);

  if (modo === "antigo") return <Suspense fallback={null}><NyxPrismaOrbital state={state} size={size} showName={showName} gear={{ ...G, skin }} onInteract={onInteract} /></Suspense>;

  const botao = (parado || size < 60) && !onInteract ? { "aria-hidden": true } : {
    role: "button", tabIndex: 0, "aria-label": "Interagir com o Nyx", onPointerDown: aoApertar, onPointerUp: aoSoltar, onPointerCancel: aoCancelar, onPointerLeave: aoCancelar,
    onKeyDown: e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); interage("single"); } },
  };
  return (
    <div style={{ textAlign: "center", display: "inline-block" }}>
      <div ref={caixa} className={`nyx-vivo${pronto ? " nyx-pronto" : ""}${modo === "retrato" ? " nyx-flutua" : ""}`} data-nyx={st} data-skin={skin || undefined} style={{ "--nyx": `${size}px` }} {...botao}>
        {(reacao !== "chegar" || calma) && <img src={`${PASTA}/retrato.webp${IMAGENS}`} alt="" width="560" height="580" draggable={false} />}
      </div>
      {showName && (
        <>
          <div style={{ fontWeight: 900, fontSize: 15, letterSpacing: 3, color: "var(--roxo)", marginTop: 2 }}>NYX</div>
          <div style={{ fontSize: 11.5, color: "var(--texto-3)", marginTop: 1 }}>{ROTULO_SKIN[skin] || ROTULO[st]}</div>
        </>
      )}
    </div>
  );
}
