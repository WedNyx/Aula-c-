// Barra do topo da tela da aula, no visual da "mesa virtual" do PRG System (tela "Aula ao vivo" do
// /prototipo): volta para o Início, mostra que a aula está ao vivo, a turma, o conteúdo de hoje,
// há quanto tempo o aluno está programando e os números da atividade.
import { NumeroVivo } from "./NumeroVivo.jsx";
import { useEffect, useState } from "react";
import { ArrowLeft, Timer } from "lucide-react";
import "../pecas.css";

// cronômetro com o próprio relógio: só ele redesenha a cada segundo, não a tela inteira
function Cronometro({ desde }) {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setAgora(Date.now()), 1000); return () => clearInterval(t); }, []);
  const seg = Math.max(0, Math.floor((agora - desde) / 1000));
  const h = Math.floor(seg / 3600), m = Math.floor(seg / 60) % 60, s = seg % 60;
  const dois = n => String(n).padStart(2, "0");
  return <span className="chip" title="Tempo nesta aula"><Timer size={14} aria-hidden="true" /> {h ? `${h}:${dois(m)}` : dois(m)}:{dois(s)}</span>;
}

export function ClassTopBar({ turmaLabel, topic, fileName, lines, points, language, since, onBack, calm }) {
  return (
    <header data-tour="atividade-atual" className="vidro mesa-topo mesa-topo-app" aria-label="Aula ao vivo">
      {onBack && <button type="button" className="botao pequeno fantasma" onClick={onBack}><ArrowLeft size={16} aria-hidden="true" /> Início</button>}
      <div className="titulo-aula">
        <span className="ao-vivo"><i aria-hidden="true" style={calm ? { animation: "none" } : undefined} />Aula ao vivo</span>
        <h1>{[turmaLabel, topic || `Continue em ${fileName}`].filter(Boolean).join(" · ")}</h1>
      </div>
      <Cronometro desde={since} />
      <span style={{ flex: 1 }} />
      <span className="chip"><b>{lines}</b> {lines === 1 ? "linha" : "linhas"}</span>
      <span className="chip" style={{ color: "var(--ouro-claro)" }}><b><NumeroVivo valor={points} /></b> pontos Nyx</span>
      <span className="chip"><b>{language}</b></span>
    </header>
  );
}
