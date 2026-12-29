import { useEffect, useState, useSyncExternalStore } from "react";
import { assinarClima, ceuDoCodigo, climaAtual } from "../lib/clima.ts";
import { DesenhoLua } from "./Lua.jsx";

const Nuvem = () => <svg viewBox="0 0 120 50"><path d="M22 46a16 16 0 0 1 2-32 24 24 0 0 1 44-4 18 18 0 0 1 28 12 12.5 12.5 0 0 1 4 24Z" fill="currentColor" /></svg>;
const horaDeBrasilia = () => Number(new Date().toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: "America/Sao_Paulo" })) % 24;

/** O céu vivo atrás do nome e dos botões da barra de cima: sol ou lua na posição da hora, nuvens, chuva e estrelas. */
export function CeuDaBarra() {
  const clima = useSyncExternalStore(assinarClima, climaAtual);
  const [hora, setHora] = useState(horaDeBrasilia);
  useEffect(() => { const id = setInterval(() => setHora(horaDeBrasilia()), 5 * 60_000); return () => clearInterval(id); }, []);
  if (!clima) return null;
  const noite = clima.is_day === 0, ceu = ceuDoCodigo(clima.weather_code);
  // o sol e a lua atravessam a barra da esquerda para a direita ao longo do dia ou da noite
  const caminho = Math.max(0, Math.min(1, (noite ? (hora + 6) % 24 : hora - 6) / 12));
  return <div className={`ceu-barra ${noite ? "noite" : "dia"} ${ceu}`} aria-hidden="true">
    {ceu !== "chuva" && <span className="ceu-astro" style={{ left: `${28 + caminho * 26}%` }}>{noite ? <DesenhoLua data={new Date()} tamanho={34} decorativa /> : <i />}</span>}
    {noite && ceu === "limpo" && <>{[[24, 30], [31, 68], [39, 22], [47, 74], [56, 34], [63, 62], [70, 24]].map(([x, y], i) => <b key={x} style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${-i * .9}s` }} />)}<em /></>}
    {ceu !== "limpo" && [0, 1, 2].map(i => <span key={i} className="ceu-nuvem"><Nuvem /></span>)}
    {ceu === "chuva" && <><span className="ceu-chuva" /><span className="ceu-chuva longe" /></>}
  </div>;
}
