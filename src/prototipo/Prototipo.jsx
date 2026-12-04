import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { TEMAS } from "./dados.js";
import { CentralAluno } from "./CentralAluno.jsx";
import { AulaAoVivo } from "./AulaAoVivo.jsx";
import { MesaProfessor } from "./MesaProfessor.jsx";
import { CeuNoturno as Ceu } from "../components/CeuNoturno.jsx";

const AvisoContexto = createContext(() => {});
// Mostra um aviso curto embaixo da tela ("no app de verdade, isso abre…"): o protótipo é só visual.
export const useAviso = () => useContext(AvisoContexto);

const TELAS = [
  { id: "central", nome: "Início do aluno" },
  { id: "aula", nome: "Aula ao vivo (aluno)" },
  { id: "mesa", nome: "Mesa do professor" },
];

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
