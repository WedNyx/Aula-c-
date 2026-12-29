import { useEffect, useId, useRef, useState } from "react";
import { caminhoIluminado, infoLua } from "../lib/lua.ts";
import "../lua.css";

const PASSO = 10 * 60_000;
export function useDataDaLua() {
  const [t, setT] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setT(Date.now()), PASSO); return () => clearInterval(id); }, []);
  return t;
}

const CRATERAS = [[-18, -22, 9], [14, -8, 12], [-8, 18, 7], [22, 24, 6], [-30, 4, 5], [4, 34, 4], [30, -28, 5]];

/** Desenho da lua na fase de uma data. `contorno`: tamanho pequeno, para a lua nova não sumir. */
export function DesenhoLua({ data, tamanho = 120, brilho = false, contorno = false, className, decorativa = false }) {
  const id = useId().replace(/[^\w]/g, "");
  const i = infoLua(data), r = 48, aceso = caminhoIluminado(i.fracao, r);
  const crateras = cor => CRATERAS.map(([x, y, cr], k) => <circle key={k} cx={x} cy={y} r={cr} fill={cor} />);
  return (
    <svg viewBox="-60 -60 120 120" width={tamanho} height={tamanho} className={className}
      {...(decorativa ? { "aria-hidden": true } : { role: "img", "aria-label": `${i.fase.nome}, ${Math.round(i.iluminada * 100)}% iluminada` })}>
      <defs>
        <radialGradient id={"l" + id} cx="35%" cy="35%" r="75%"><stop offset="0" stopColor="#fff8e1" /><stop offset=".6" stopColor="#ffe3a3" /><stop offset="1" stopColor="#e8b65a" /></radialGradient>
        <radialGradient id={"g" + id}><stop offset=".55" stopColor="#ffd98a" stopOpacity=".45" /><stop offset="1" stopColor="#ffd98a" stopOpacity="0" /></radialGradient>
        <clipPath id={"c" + id}><path d={aceso} /></clipPath>
      </defs>
      {brilho && <circle r="60" fill={`url(#g${id})`} opacity={0.25 + i.iluminada * 0.75} />}
      <circle r={r} fill={contorno ? "#3f3366" : "#2a2140"} stroke={contorno ? "#c5a7ff" : "#5b4a7a"} strokeOpacity={contorno ? 0.85 : 0.6} strokeWidth={contorno ? 5 : 1} />
      {!contorno && <g opacity=".35">{crateras("#1c1630")}</g>}
      <path d={aceso} fill={`url(#l${id})`} />
      {!contorno && <g clipPath={`url(#c${id})`} opacity=".45">{crateras("#e2b866")}</g>}
    </svg>
  );
}

const dataCurta = d => d.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" });

/** Botão da lua de hoje (fica na faixa de baixo) e o calendário lunar que ele abre. */
export function LuaDeHoje() {
  const t = useDataDaLua();
  const [aberta, setAberta] = useState(false);
  const botao = useRef(null), painel = useRef(null);
  useEffect(() => {
    if (!aberta) return undefined;
    const fora = e => { if (!painel.current?.contains(e.target) && !botao.current?.contains(e.target)) setAberta(false); };
    // na fase de captura: o Esc fecha só a lua, não a janela que estiver aberta atrás dela
    const esc = e => { if (e.key === "Escape") { e.stopPropagation(); setAberta(false); botao.current?.focus(); } };
    document.addEventListener("pointerdown", fora); document.addEventListener("keydown", esc, true);
    return () => { document.removeEventListener("pointerdown", fora); document.removeEventListener("keydown", esc, true); };
  }, [aberta]);
  const hoje = new Date(t), i = infoLua(hoje);
  const dias = Math.round((i.proximaCheia.getTime() - t) / 86_400_000);
  return <>
    <button type="button" ref={botao} className="lua-botao" onClick={() => setAberta(a => !a)} aria-expanded={aberta} aria-haspopup="dialog"
      aria-label={`Lua de hoje: ${i.fase.nome}. Abrir calendário lunar`} title={`${i.fase.nome} · ${Math.round(i.iluminada * 100)}% iluminada`}>
      <DesenhoLua data={hoje} tamanho={18} contorno decorativa /><b>{i.fase.nome}</b>
    </button>
    {aberta && <div ref={painel} role="dialog" aria-label="Calendário lunar" className="lua-painel">
      <DesenhoLua data={hoje} tamanho={112} brilho decorativa />
      <h2>{i.fase.nome}</h2>
      <p>{Math.round(i.iluminada * 100)}% iluminada, {i.crescendo ? "crescendo" : "diminuindo"}</p>
      {i.fase.id !== "cheia" && <p>{dias <= 0 ? "Lua cheia hoje" : dias === 1 ? "Lua cheia amanhã" : `Lua cheia em ${dias} dias`}</p>}
      <p className="lua-frase">{i.fase.frase}</p>
      <h3>Próximas fases</h3>
      <ul>{i.proximas.map(p => <li key={p.fase.id}>
        <DesenhoLua data={new Date(p.data.getTime() + 3600_000)} tamanho={24} contorno decorativa />
        <span>{p.fase.nome}</span><time dateTime={p.data.toISOString()}>{dataCurta(p.data)}</time>
      </li>)}</ul>
      <small>Calculado pela data, como se vê no Brasil.</small>
    </div>}
  </>;
}
