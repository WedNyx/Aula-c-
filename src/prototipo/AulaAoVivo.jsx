import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, Eye, Play, Sparkles, Hand, Users, Send, Timer, FileCode2, Plus, Megaphone } from "lucide-react";
import { VSEditor } from "../components/CodeEditor.jsx";
import { Avatar } from "../components/Avatar.jsx";
import { NyxPrismaOrbital } from "../components/NyxPrismaOrbital.jsx";
import { ALUNOS, CODIGO_INICIAL, MISSAO } from "./dados.js";
import { useAviso } from "./Prototipo.jsx";

const LINHA_PX = 21;      // 14px × 1.5 no editor real (CodeEditor.jsx)
const TOPO_TEXTO_PX = 12; // padding de cima da área de texto do editor real
const LINHA_ACENO = 7;    // o professor aponta para o if

// Simulação só para o protótipo: responde à missão do dia. O interpretador de C# de verdade entra depois.
function simular(codigo, idade) {
  if (!/int\.Parse\s*\(\s*Console\.ReadLine\(\)\s*\)/.test(codigo)) return ["⚠ Faltou ler a idade com int.Parse(Console.ReadLine())."];
  const n = Number(idade);
  if (!Number.isFinite(n)) return ["Unhandled exception. System.FormatException: The input string was not in a correct format."];
  return [n >= 18 ? "Você é maior de idade!" : `Faltam ${18 - n} anos para os 18.`];
}

export function AulaAoVivo({ irPara }) {
  const avisar = useAviso();
  const [codigo, setCodigo] = useState(CODIGO_INICIAL);
  const [nyx, setNyx] = useState("idle");
  const [falaNyx, setFalaNyx] = useState("Oi, Ana! A missão de hoje é sobre if/else. Quando quiser, clique em Executar ou me peça uma análise. 🌙");
  const [aceno, setAceno] = useState(false);
  const [topoAceno, setTopoAceno] = useState(null);
  const [terminal, setTerminal] = useState({ estado: "parado", linhas: [] });
  const [entrada, setEntrada] = useState("");
  const [pediuAjuda, setPediuAjuda] = useState(false);
  const [segundos, setSegundos] = useState(23 * 60 + 14);
  const editorRef = useRef(null);

  // o professor "acena" para uma linha alguns segundos depois de entrar (é o ping da mesa do PRG)
  useEffect(() => { const t = setTimeout(() => setAceno(true), 3500); return () => clearTimeout(t); }, []);
  useEffect(() => { if (!aceno) return; const t = setTimeout(() => setAceno(false), 9000); return () => clearTimeout(t); }, [aceno]);
  useEffect(() => { const t = setInterval(() => setSegundos(s => s + 1), 1000); return () => clearInterval(t); }, []);

  // posição do aceno medida no editor real, acompanhando a rolagem do texto
  useLayoutEffect(() => {
    if (!aceno) return;
    const caixa = editorRef.current; const ta = caixa?.querySelector("textarea");
    if (!caixa || !ta) return;
    const medir = () => setTopoAceno(ta.getBoundingClientRect().top - caixa.getBoundingClientRect().top + TOPO_TEXTO_PX + (LINHA_ACENO - 1) * LINHA_PX - ta.scrollTop);
    medir();
    ta.addEventListener("scroll", medir);
    window.addEventListener("resize", medir);
    return () => { ta.removeEventListener("scroll", medir); window.removeEventListener("resize", medir); };
  }, [aceno]);

  const executar = () => {
    setTerminal({ estado: "esperando", linhas: [{ tipo: "cmd", texto: "dotnet run" }, { tipo: "saida", texto: "Qual é a sua idade? " }] });
    setEntrada("");
  };
  const enviarEntrada = e => {
    e.preventDefault();
    const saida = simular(codigo, entrada);
    setTerminal(t => ({ estado: "fim", linhas: [...t.linhas.slice(0, -1), { tipo: "saida", texto: "Qual é a sua idade? " + entrada }, ...saida.map(s => ({ tipo: "saida", texto: s })), { tipo: "ok", texto: "✔ Programa terminou." }] }));
  };
  const analisar = () => {
    setNyx("thinking"); setFalaNyx("Deixa eu ver seu código…");
    setTimeout(() => { setNyx("success"); setFalaNyx("Ficou ótimo! Você leu a idade, converteu com int.Parse e usou if/else. Desafio extra: e se a pessoa digitar uma letra? 😉"); }, 1600);
  };

  const mm = String(Math.floor(segundos / 60)).padStart(2, "0"), ss = String(segundos % 60).padStart(2, "0");
  const presentes = ALUNOS.slice(0, 6);

  return (
    <main className="mesa">
      <header className="vidro mesa-topo">
        <button type="button" className="botao pequeno fantasma" onClick={() => irPara("central")}><ArrowLeft size={16} aria-hidden="true" /> Início</button>
        <div className="titulo-aula">
          <span className="ao-vivo"><i aria-hidden="true" />Aula ao vivo</span>
          <h1>Matutino · if/else</h1>
        </div>
        <span className="chip"><Timer size={14} aria-hidden="true" /> {mm}:{ss}</span>
        <span style={{ flex: 1 }} />
        <span className="chip" style={{ color: "var(--ouro-claro)" }}><Eye size={14} aria-hidden="true" /> O professor está acompanhando</span>
        <div className="presenca" aria-label={`${ALUNOS.length} pessoas na sala`}>
          {presentes.map(a => <span key={a.nome} className="rosto" title={a.nome}><Avatar cfg={a.avatar} size={30} /></span>)}
          <span className="rosto mais">+{ALUNOS.length - presentes.length}</span>
        </div>
      </header>

      <div style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
        <section className="vidro missao" aria-label="Missão da aula">
          <span className="icone-caixa" style={{ color: "var(--ouro-claro)" }}><Megaphone size={22} aria-hidden="true" /></span>
          <div style={{ minWidth: 0 }}>
            <p className="etiqueta ouro">Missão do professor</p>
            <h2 style={{ fontSize: 19, marginTop: 4 }}>{MISSAO.titulo}</h2>
            <p style={{ color: "var(--texto-2)", fontSize: 14, marginTop: 4 }}>{MISSAO.descricao}</p>
            <ol>{MISSAO.passos.map((p, i) => <li key={p} className={i < 2 ? "feito" : undefined}><b>{i < 2 ? "✓" : i + 1}</b>{p}</li>)}</ol>
          </div>
        </section>

        <section className="vidro editor-cartao" aria-label="Editor de código">
          <div className="editor-cabecalho">
            <span className="arquivo-aba"><FileCode2 size={15} aria-hidden="true" /> Program.cs</span>
            <button type="button" className="botao pequeno fantasma" onClick={() => avisar("Cria um arquivo novo, igual ao app de hoje.")}><Plus size={15} aria-hidden="true" /> Novo arquivo</button>
            <span style={{ flex: 1 }} />
            <button type="button" className="botao pequeno" onClick={analisar}><Sparkles size={15} aria-hidden="true" /> Analisar com o Nyx</button>
            <button type="button" className="botao pequeno primario" onClick={executar}><Play size={15} aria-hidden="true" /> Executar</button>
          </div>
          <div className="editor-corpo" ref={editorRef}>
            <VSEditor value={codigo} onChange={setCodigo} filename="Program.cs" />
            {aceno && topoAceno != null && (
              <>
                <div className="ping-linha" style={{ top: topoAceno }} aria-hidden="true"><span className="ping-anel" style={{ top: 1 }} /></div>
                <div className="ping-balao" role="status" style={{ top: topoAceno - 34 }}>👆 Professor: olha esse if aqui, ficou muito bom!</div>
              </>
            )}
          </div>
          <div className="terminal" aria-live="polite" aria-label="Terminal">
            {terminal.linhas.length === 0 && <span style={{ color: "var(--texto-3)" }}>Clique em ▶ Executar para rodar o programa. O terminal pergunta e você responde aqui mesmo.</span>}
            {terminal.linhas.map((l, i) => (
              <div key={i} className={l.tipo === "ok" ? "ok" : undefined}>
                {l.tipo === "cmd" ? <><span className="prompt">aluno@aula:~$</span> {l.texto}</> : l.texto}
                {terminal.estado === "esperando" && i === terminal.linhas.length - 1 && (
                  <form onSubmit={enviarEntrada} style={{ display: "inline" }}>
                    <label className="so-leitor" htmlFor="entrada-terminal">Resposta para o programa</label>
                    <input id="entrada-terminal" autoFocus value={entrada} onChange={e => setEntrada(e.target.value)} inputMode="numeric" />
                    <button type="submit" className="so-leitor">Enviar</button>
                  </form>
                )}
              </div>
            ))}
          </div>
          <div className="terminal-barra">
            <span className="chip"><span className="bolinha" style={{ color: "var(--ciano)" }} /> Simulação do protótipo</span>
            <span style={{ color: "var(--texto-3)", fontSize: 12.5 }}>O interpretador de C# no navegador entra numa etapa seguinte.</span>
          </div>
        </section>
      </div>

      <aside className="coluna-nyx" aria-label="Nyx e a turma">
        <div className="vidro">
          <div className="nyx-caixa"><NyxPrismaOrbital state={nyx} size={150} /></div>
          <div className="balao-nyx" role="status" style={{ marginTop: 12 }}>{falaNyx}</div>
        </div>
        <div className="vidro acoes-coluna">
          <button type="button" className={"botao" + (pediuAjuda ? "" : " ouro")} onClick={() => { setPediuAjuda(true); avisar("Pedido enviado! Você entrou na fila de ajuda do professor (posição 2)."); }} disabled={pediuAjuda}>
            <Hand size={16} aria-hidden="true" /> {pediuAjuda ? "Na fila de ajuda · 2º" : "Pedir ajuda ao professor"}
          </button>
          <button type="button" className="botao" onClick={() => avisar("O Nyx sorteia um colega que já terminou para te ajudar.")}><Users size={16} aria-hidden="true" /> Chamar um parceiro</button>
          <button type="button" className="botao" onClick={() => avisar("Envia seu código para o professor ver e comentar.")}><Send size={16} aria-hidden="true" /> Entregar a missão</button>
        </div>
        <div className="vidro chat-turma">
          <p className="etiqueta">Recados da aula</p>
          <div className="msg"><span aria-hidden="true">📣</span><span><b>Professor:</b> quem terminar, tenta o desafio extra do Nyx!</span></div>
          <div className="msg"><span aria-hidden="true">🏆</span><span><b>Davi Rocha</b> terminou a missão.</span></div>
          <div className="msg"><span aria-hidden="true">🌙</span><span><b>Nyx:</b> 4 colegas já passaram do passo 3.</span></div>
        </div>
      </aside>
    </main>
  );
}
