import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { TEMAS } from "./dados.js";
import { CentralAluno } from "./CentralAluno.jsx";
import { AulaAoVivo } from "./AulaAoVivo.jsx";
import { MesaProfessor } from "./MesaProfessor.jsx";

const AvisoContexto = createContext(() => {});
// Mostra um aviso curto embaixo da tela ("no app de verdade, isso abre…"): o protótipo é só visual.
export const useAviso = () => useContext(AvisoContexto);

const TELAS = [
  { id: "central", nome: "Início do aluno" },
  { id: "aula", nome: "Aula ao vivo (aluno)" },
  { id: "mesa", nome: "Mesa do professor" },
];

// Gerador simples com semente fixa: as estrelas ficam no mesmo lugar a cada visita.
function semente(n) { let s = n; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

function Ceu() {
  const estrelas = useMemo(() => {
    const r = semente(42);
    return Array.from({ length: 140 }, (_, i) => ({ x: r() * 100, y: r() * 78, t: r() < .12 ? 1.8 : r() * 1.1 + .4, brilha: i % 9 === 0, atraso: r() * 4 }));
  }, []);
  // duas constelações: a "chave { }" e o "ponto e vírgula" — um aceno para o C# no céu
  const constelacoes = [
    [[8, 14], [16, 22], [23, 18], [30, 26], [36, 20]],
    [[78, 58], [84, 52], [90, 60], [85, 67], [78, 58]],
  ];
  return (
    <div className="ceu" aria-hidden="true">
      <svg className="camada" viewBox="0 0 100 100" preserveAspectRatio="none">
        {constelacoes.map((pts, i) => (
          <polyline key={i} points={pts.map(p => p.join(",")).join(" ")} fill="none" stroke="#cbbcf0" strokeOpacity=".22" strokeWidth=".08" vectorEffect="non-scaling-stroke" />
        ))}
      </svg>
      <svg className="camada" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice">
        {estrelas.map((e, i) => (
          <circle key={i} cx={e.x} cy={e.y} r={e.t * .09} fill={e.t > 1.5 ? "#f3e6bf" : "#ffffff"} opacity={e.brilha ? 1 : .55}
            className={e.brilha ? "estrela-brilho" : undefined} style={e.brilha ? { animationDelay: `${e.atraso}s` } : undefined} />
        ))}
      </svg>
      <svg className="lua" viewBox="0 0 200 200">
        <defs>
          <radialGradient id="luaCor" cx="40%" cy="40%" r="70%">
            <stop offset="0" stopColor="#f3e6bf" /><stop offset=".6" stopColor="#d9bf85" /><stop offset="1" stopColor="#b8955a" />
          </radialGradient>
          <mask id="luaCrescente"><rect width="200" height="200" fill="#fff" /><circle cx="128" cy="78" r="78" fill="#000" /></mask>
        </defs>
        <circle cx="100" cy="100" r="90" fill="url(#luaCor)" mask="url(#luaCrescente)" />
      </svg>
      <svg className="colinas" viewBox="0 0 1440 220" preserveAspectRatio="none">
        <path d="M0 120 C240 70 420 150 700 110 S1160 60 1440 120 V220 H0Z" style={{ fill: "oklch(.17 calc(.04 * var(--sat)) calc(290 + var(--giro)) / .9)" }} />
        <path d="M0 165 C300 120 520 190 820 160 S1250 130 1440 170 V220 H0Z" style={{ fill: "oklch(.13 calc(.03 * var(--sat)) calc(288 + var(--giro)))" }} />
      </svg>
    </div>
  );
}

export function Prototipo() {
  const inicial = () => { const h = window.location.hash.replace("#", ""); return TELAS.some(t => t.id === h) ? h : "central"; };
  const [tela, setTela] = useState(inicial);
  const [tema, setTema] = useState(() => { try { return localStorage.getItem("prototipo-tema") || ""; } catch { return ""; } });
  const [aviso, setAviso] = useState(null);

  useEffect(() => {
    if (tema) document.documentElement.dataset.tema = tema; else delete document.documentElement.dataset.tema;
    try { localStorage.setItem("prototipo-tema", tema); } catch { /* navegador sem armazenamento: o tema só vale nesta visita */ }
  }, [tema]);
  useEffect(() => { window.history.replaceState(null, "", "#" + tela); window.scrollTo({ top: 0 }); }, [tela]);
  // links diretos (…/prototipo/#mesa) e o botão voltar do navegador também trocam de tela
  useEffect(() => { const ao = () => setTela(inicial()); window.addEventListener("hashchange", ao); return () => window.removeEventListener("hashchange", ao); }, []);
  useEffect(() => { if (!aviso) return; const t = setTimeout(() => setAviso(null), 3400); return () => clearTimeout(t); }, [aviso]);

  const avisar = useCallback(texto => setAviso({ texto, id: Date.now() }), []);

  return (
    <AvisoContexto.Provider value={avisar}>
      <Ceu />
      <div className="proto-barra">
        <strong>Protótipo visual</strong>
        <span style={{ color: "var(--texto-3)" }}>dados de exemplo · nada aqui é salvo</span>
        <span className="espaco" />
        <div className="proto-abas" role="tablist" aria-label="Telas do protótipo">
          {TELAS.map(t => <button key={t.id} type="button" role="tab" aria-selected={tela === t.id} className="proto-aba" onClick={() => setTela(t.id)}>{t.nome}</button>)}
        </div>
        <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          Tema
          <select value={tema} onChange={e => setTema(e.target.value)}>
            {TEMAS.map(t => <option key={t.id} value={t.id}>{t.nome}</option>)}
          </select>
        </label>
      </div>
      {tela === "central" && <CentralAluno irPara={setTela} />}
      {tela === "aula" && <AulaAoVivo irPara={setTela} />}
      {tela === "mesa" && <MesaProfessor irPara={setTela} />}
      {aviso && <div className="toast" role="status" key={aviso.id}>{aviso.texto}</div>}
    </AvisoContexto.Provider>
  );
}
