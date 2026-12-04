import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, DoorOpen, Lock, LockOpen, Send, BookOpenCheck, ClipboardList, Music, MousePointerClick, Hand, X, Users, Timer } from "lucide-react";
import { Avatar } from "../components/Avatar.jsx";
import { highlight } from "../lib/highlight.jsx";
import { ALUNOS, ESTADOS, MISSAO } from "./dados.js";
import { useAviso } from "./Prototipo.jsx";

// trechos que um aluno "vai digitando" durante a demonstração (simula o canal ao vivo)
const DIGITACAO = "\nelse\n{\n    Console.WriteLine(\"Menor\");\n}";

function CartaoAluno({ aluno, selecionado, digitando, onClick }) {
  const est = ESTADOS[aluno.estado];
  return (
    <button type="button" className="vidro cartao-aluno" aria-pressed={selecionado} onClick={onClick}>
      <span className="borda-estado" style={{ background: est.cor }} aria-hidden="true" />
      <div className="cab">
        <span className="avatar-mini"><Avatar cfg={aluno.avatar} size={36} /></span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="nome">{aluno.nome}</div>
          <span className="chip" style={{ color: est.cor, marginTop: 3 }}><span className="bolinha" />{est.rotulo}</span>
        </div>
        <span style={{ color: "var(--texto-3)", fontSize: 12 }}>{aluno.codigo.split("\n").length} linhas</span>
      </div>
      <div className={"mini-codigo" + (digitando ? " digitando" : "")}>{highlight(aluno.codigo, aluno.erroLinha ? [aluno.erroLinha - 1] : [], "Program.cs")}</div>
    </button>
  );
}

export function MesaProfessor({ irPara }) {
  const avisar = useAviso();
  const [salaAberta, setSalaAberta] = useState(true);
  const [tecladosTravados, setTecladosTravados] = useState(false);
  const [filtro, setFiltro] = useState("todos");
  const [alunos, setAlunos] = useState(ALUNOS);
  const [foco, setFoco] = useState(null);
  const [digitandoIdx, setDigitandoIdx] = useState(4);
  const [fila, setFila] = useState([{ nome: "Carla Dias", ha: "2 min", motivo: "não sei converter a idade" }, { nome: "Heitor Alves", ha: "agora", motivo: "erro na linha 6" }]);

  // um aluno digitando ao vivo: no app de verdade isso chega pelo canal em tempo real, sem o painel perguntar ao servidor
  useEffect(() => {
    if (tecladosTravados || digitandoIdx < 0) return;
    let pos = 0;
    const t = setInterval(() => {
      pos++;
      setAlunos(lista => lista.map((a, i) => i !== digitandoIdx ? a : { ...a, codigo: ALUNOS[i].codigo + DIGITACAO.slice(0, pos) }));
      if (pos >= DIGITACAO.length) { clearInterval(t); setAlunos(l => l.map((a, i) => i !== digitandoIdx ? a : { ...a, estado: "pronto" })); setDigitandoIdx(-1); }
    }, 180);
    return () => clearInterval(t);
  }, [digitandoIdx, tecladosTravados]);

  const contagem = useMemo(() => Object.fromEntries(Object.keys(ESTADOS).map(k => [k, alunos.filter(a => a.estado === k).length])), [alunos]);
  const visiveis = filtro === "todos" ? alunos : alunos.filter(a => a.estado === filtro);
  const alunoFoco = foco != null ? alunos.find(a => a.nome === foco) : null;

  return (
    <main className="mesa-prof">
      <header className="vidro mesa-topo">
        <button type="button" className="botao pequeno fantasma" onClick={() => irPara("central")}><ArrowLeft size={16} aria-hidden="true" /> Voltar</button>
        <div className="titulo-aula">
          <span className="ao-vivo"><i aria-hidden="true" />{salaAberta ? "Sala aberta" : "Sala fechada"}</span>
          <h1>Mesa do professor · Matutino</h1>
        </div>
        <span className="chip"><Users size={14} aria-hidden="true" /> {alunos.length} na sala</span>
        <span className="chip"><Timer size={14} aria-hidden="true" /> 23 min de aula</span>
        <span style={{ flex: 1 }} />
        <button type="button" role="switch" aria-checked={salaAberta} className="interruptor" onClick={() => { setSalaAberta(v => !v); avisar(salaAberta ? "Portões fechados: quem chegar agora espera na Sala de Embarque." : "Portões abertos: todos entram direto no editor."); }}>
          <span className="trilho" aria-hidden="true" /><DoorOpen size={16} aria-hidden="true" /> Portões abertos
        </button>
      </header>

      <section className="vidro" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 12 }} aria-label="Controles da aula">
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
          <p className="etiqueta ouro" style={{ marginRight: 6 }}>Missão: {MISSAO.titulo}</p>
          <span style={{ flex: 1 }} />
          <div className="controles">
            <button type="button" className={"botao pequeno" + (tecladosTravados ? " ouro" : "")} onClick={() => { setTecladosTravados(v => !v); avisar(tecladosTravados ? "Teclados liberados para todos." : "Teclados travados: todos olham para a lousa. Chega na hora, sem esperar 4 segundos."); }}>
              {tecladosTravados ? <LockOpen size={15} aria-hidden="true" /> : <Lock size={15} aria-hidden="true" />} {tecladosTravados ? "Liberar teclados" : "Travar teclados"}
            </button>
            <button type="button" className="botao pequeno" onClick={() => avisar("Envia um código para todos; o Nyx mescla com o que cada um já escreveu.")}><Send size={15} aria-hidden="true" /> Enviar código</button>
            <button type="button" className="botao pequeno" onClick={() => avisar("Libera o resumo da aula para a turma toda de uma vez.")}><BookOpenCheck size={15} aria-hidden="true" /> Liberar resumo</button>
            <button type="button" className="botao pequeno" onClick={() => avisar("Abre a prova para a turma.")}><ClipboardList size={15} aria-hidden="true" /> Iniciar prova</button>
            <button type="button" className="botao pequeno" onClick={() => avisar("Toca a música da aula para todos.")}><Music size={15} aria-hidden="true" /> Música</button>
          </div>
        </div>
        <div className="resumo-turma" role="group" aria-label="Filtrar alunos">
          <button type="button" className="proto-aba" aria-selected={filtro === "todos"} onClick={() => setFiltro("todos")}>Todos · {alunos.length}</button>
          {Object.entries(ESTADOS).map(([k, e]) => (
            <button key={k} type="button" className="proto-aba" aria-selected={filtro === k} onClick={() => setFiltro(k)}>
              <span style={{ color: e.cor }}>●</span> {e.rotulo.replace(" há 4 min", "")} · {contagem[k]}
            </button>
          ))}
        </div>
      </section>

      <div className="foco-aluno">
        <div style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
          {alunoFoco && (
            <section className="vidro" style={{ overflow: "hidden" }} aria-label={"Código de " + alunoFoco.nome}>
              <div className="editor-cabecalho">
                <span className="avatar-mini"><Avatar cfg={alunoFoco.avatar} size={36} /></span>
                <h2 style={{ fontSize: 17 }}>{alunoFoco.nome}</h2>
                <span className="chip" style={{ color: ESTADOS[alunoFoco.estado].cor }}><span className="bolinha" />{ESTADOS[alunoFoco.estado].rotulo}</span>
                <span style={{ flex: 1 }} />
                <button type="button" className="botao pequeno" onClick={() => setFoco(null)} aria-label="Fechar"><X size={15} aria-hidden="true" /></button>
              </div>
              <p style={{ padding: "8px 14px 0", color: "var(--texto-3)", fontSize: 13 }}><MousePointerClick size={14} aria-hidden="true" style={{ verticalAlign: -2 }} /> Clique numa linha para apontar para ela na tela do aluno.</p>
              <div style={{ fontFamily: "var(--mono)", fontSize: 13.5, lineHeight: "1.6em", padding: "10px 0", background: "#0b0a12", margin: 12, borderRadius: 12, whiteSpace: "pre", overflowX: "auto" }}>
                {alunoFoco.codigo.split("\n").map((linha, i) => (
                  <div key={i} role="button" tabIndex={0} onClick={() => avisar(`👆 ${alunoFoco.nome.split(" ")[0]} vê o seu aceno na linha ${i + 1}.`)}
                    onKeyDown={e => { if (e.key === "Enter") avisar(`👆 ${alunoFoco.nome.split(" ")[0]} vê o seu aceno na linha ${i + 1}.`); }}
                    style={{ display: "flex", cursor: "pointer", background: alunoFoco.erroLinha === i + 1 ? "#f8717126" : undefined }}>
                    <span style={{ width: 42, textAlign: "right", paddingRight: 12, color: "#6b6880", userSelect: "none" }}>{i + 1}</span>
                    <span>{highlight(linha || " ", [], "Program.cs")}</span>
                  </div>
                ))}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, padding: "0 14px 14px" }}>
                <button type="button" className="botao pequeno primario" onClick={() => avisar("A dica aparece no balão do Nyx, na tela do aluno.")}>💬 Mandar uma dica</button>
                <button type="button" className="botao pequeno" onClick={() => avisar("Abre o código do aluno no seu editor para mostrar na lousa.")}>Mostrar na lousa</button>
              </div>
            </section>
          )}
          <div className="grade-alunos">
            {visiveis.map(a => {
              const i = alunos.indexOf(a);
              return <CartaoAluno key={a.nome} aluno={a} selecionado={foco === a.nome} digitando={!tecladosTravados && i === digitandoIdx} onClick={() => setFoco(a.nome)} />;
            })}
          </div>
        </div>

        <aside style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <section className="vidro fila-ajuda" aria-label="Fila de ajuda">
            <p className="etiqueta ouro"><Hand size={14} aria-hidden="true" /> Fila de ajuda · {fila.length}</p>
            {fila.length === 0 && <p style={{ color: "var(--texto-3)", fontSize: 14 }}>Ninguém esperando. 🎉</p>}
            {fila.map((f, i) => {
              const a = alunos.find(x => x.nome === f.nome);
              return (
                <div key={f.nome} style={{ display: "flex", gap: 10, alignItems: "center" }}>
                  <b style={{ color: "var(--ouro-claro)", width: 18 }}>{i + 1}º</b>
                  <span className="avatar-mini"><Avatar cfg={a.avatar} size={36} /></span>
                  <div style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 14 }}>{f.nome}</b><br /><small style={{ color: "var(--texto-3)" }}>{f.motivo} · {f.ha}</small></div>
                  <button type="button" className="botao pequeno" onClick={() => { setFoco(f.nome); setFila(l => l.filter(x => x.nome !== f.nome)); }}>Atender</button>
                </div>
              );
            })}
          </section>
          <section className="vidro fila-ajuda" aria-label="Como funciona">
            <p className="etiqueta">Como esta tela funciona</p>
            <p style={{ color: "var(--texto-2)", fontSize: 13.5 }}>Igual à mesa do PRG System: tudo o que os alunos digitam chega aqui na hora, por um canal ao vivo. O painel não fica perguntando ao servidor a cada poucos segundos, então gasta muito menos.</p>
          </section>
        </aside>
      </div>
    </main>
  );
}
