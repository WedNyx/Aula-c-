import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { RotateCcw, X } from "lucide-react";
import { getCodeVersions } from "../storage.js";
import { codeSig } from "../lib/codeBackup.ts";
import { CodeBlock } from "./CodeEditor.jsx";
import { TituloJanela } from "./TituloJanela.jsx";

const quando = at => {
  const d = new Date(at), hoje = new Date(), ontem = new Date(Date.now() - 86400000);
  const hora = d.toLocaleTimeString("pt-BR", { hour:"2-digit", minute:"2-digit" });
  const dia = d.toDateString() === hoje.toDateString() ? "Hoje" : d.toDateString() === ontem.toDateString() ? "Ontem" : d.toLocaleDateString("pt-BR", { weekday:"short", day:"2-digit", month:"2-digit" });
  return `${dia}, ${hora}`;
};
const linhas = files => files.reduce((n, f) => n + String(f.code || "").split("\n").filter(l => l.trim()).length, 0);

// Versões anteriores do código (o servidor guarda as últimas 15). Serve para o aluno e para o professor.
export function VersoesCodigo({ shift, name, atual, onUsar, onClose, doAluno = false }) {
  const [versoes, setVersoes] = useState(undefined); // undefined = lendo, null = falhou
  const [aberta, setAberta] = useState(0);
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    let vivo = true;
    setVersoes(undefined);
    getCodeVersions(shift, name).then(v => { if (vivo) { setVersoes(v && v.filter(x => codeSig(x.files) !== codeSig(atual))); setAberta(0); } });
    return () => { vivo = false; };
  }, [shift, name, tentativa]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const esc = e => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  const v = versoes?.[aberta];
  return createPortal(
    <div className="versoes-fundo" onClick={onClose}>
      <section className="versoes-janela pop" role="dialog" aria-modal="true" aria-labelledby="versoes-titulo" onClick={e => e.stopPropagation()}>
        <header>
          <div><TituloJanela icone="code" id="versoes-titulo">Versões anteriores</TituloJanela><p>{doAluno ? "O código deste aluno" : "Seu código"} fica guardado aqui conforme muda. Escolha um horário para ver como estava.</p></div>
          <button type="button" className="botao pequeno fantasma" onClick={onClose} aria-label="Fechar" autoFocus><X size={16} aria-hidden="true" /></button>
        </header>
        {versoes === undefined && <p className="versoes-aviso" role="status">Procurando as versões…</p>}
        {versoes === null && <div className="versoes-aviso" role="alert"><p>Não consegui buscar agora. Confira a internet.</p><button type="button" className="botao pequeno" onClick={() => setTentativa(t => t + 1)}>Tentar de novo</button></div>}
        {versoes?.length === 0 && <p className="versoes-aviso">Ainda não há versões guardadas. Elas aparecem conforme o código muda durante a aula.</p>}
        {v && <div className="versoes-corpo">
          <ul>{versoes.map((x, i) => <li key={`${x.at}-${i}`}><button type="button" aria-pressed={i === aberta} onClick={() => setAberta(i)}><b>{quando(x.at)}</b><small>{linhas(x.files)} {linhas(x.files) === 1 ? "linha" : "linhas"}{x.files.length > 1 ? ` · ${x.files.length} arquivos` : ""}</small></button></li>)}</ul>
          <div className="versoes-previa">
            <div className="versoes-codigo">{v.files.map((f, i) => <div key={i}>{v.files.length > 1 && <h5>{f.name}</h5>}<CodeBlock code={f.code || "(vazio)"} filename={f.name || "Program.cs"} compact wrap /></div>)}</div>
            <footer><small>O código de agora também fica guardado, então dá para voltar atrás.</small><button type="button" className="botao primario" onClick={() => onUsar(v.files.map(f => ({ name:f.name || "Program.cs", code:String(f.code || "") })))}><RotateCcw size={16} aria-hidden="true" /> Usar esta versão</button></footer>
          </div>
        </div>}
      </section>
    </div>, document.body);
}
