import { useState } from "react";
import { House, Radio, Search, PanelLeftClose, PanelLeftOpen, ChevronRight, Play, Flame, Star, FileCode2, LayoutGrid, UserRound, MoonStar } from "lucide-react";
import { Avatar } from "../components/Avatar.jsx";
import { NyxPrismaOrbital } from "../components/NyxPrismaOrbital.jsx";
import { EU, GRUPOS, CONQUISTAS_RECENTES, NOVIDADES, FRASES_NYX, ALUNOS } from "./dados.js";
import { Icone } from "./Icone.jsx";
import { useAviso } from "./Prototipo.jsx";

// Capas em degradê para os blocos grandes (sem imagem): cada um ganha uma cor fixa pelo nome, como no PRG.
const CAPAS = [
  "linear-gradient(135deg,#3b2470,#7a3b8f 55%,#1b1530)", "linear-gradient(135deg,#1e3a5f,#4b3b8f 60%,#16122a)",
  "linear-gradient(135deg,#4a1d3f,#8f3b6b 55%,#1b1530)", "linear-gradient(135deg,#1f4a45,#3b5f8f 60%,#16122a)",
  "linear-gradient(135deg,#5a3a14,#8f5b3b 55%,#1b1530)", "linear-gradient(135deg,#2b2470,#3b7a8f 60%,#16122a)",
];
const capaDe = nome => CAPAS[([...nome].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 0) >>> 0) % CAPAS.length];

function Bloco({ item }) {
  const avisar = useAviso();
  const abrir = () => avisar(`No app de verdade, "${item.nome}" abre aqui. No protótipo é só o visual.`);
  const selo = item.selo && <span className={"selo" + (item.selo.includes("pts") ? " ouro" : "")}>{item.selo}</span>;
  const progresso = item.progresso && (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--texto-3)", marginBottom: 5 }}>
        <span>{item.progresso[0]} de {item.progresso[1]}</span><span>{Math.round(item.progresso[0] / item.progresso[1] * 100)}%</span>
      </div>
      <div className="barra-progresso"><span style={{ width: `${item.progresso[0] / item.progresso[1] * 100}%` }} /></div>
    </div>
  );
  if (item.capa) {
    return (
      <button type="button" className="vidro bloco capa" onClick={abrir}>
        <div className="imagem" style={{ background: capaDe(item.nome) }}>
          <Icone nome={item.icone} />
          {selo && <span style={{ position: "absolute", top: 10, left: 10, zIndex: 1 }}>{selo}</span>}
        </div>
        <div className="corpo">
          <div className="topo"><h3>{item.nome}</h3><ChevronRight size={18} className="seta" aria-hidden="true" /></div>
          <p>{item.desc}</p>
          {progresso}
        </div>
      </button>
    );
  }
  return (
    <button type="button" className="vidro bloco" onClick={abrir}>
      <div className="topo"><span className="icone-caixa"><Icone nome={item.icone} /></span>{selo}</div>
      <div className="topo"><h3>{item.nome}</h3><ChevronRight size={18} className="seta" aria-hidden="true" /></div>
      <p>{item.desc}</p>
      {progresso}
    </button>
  );
}

export function CentralAluno({ irPara }) {
  const avisar = useAviso();
  const [recolhida, setRecolhida] = useState(false);
  const [ativo, setAtivo] = useState("inicio");
  const frase = FRASES_NYX[new Date().getDate() % FRASES_NYX.length];
  const colegas = ALUNOS.length - 1;

  const irParaGrupo = id => {
    setAtivo(id);
    document.getElementById("grupo-" + id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="central">
      <aside className={"lateral" + (recolhida ? " recolhida" : "")} aria-label="Menu do aluno">
        <div className="marca"><MoonStar size={26} aria-hidden="true" /><span>Aula de C#</span></div>
        <button type="button" className="item" aria-current={ativo === "inicio" ? "page" : undefined} onClick={() => { setAtivo("inicio"); window.scrollTo({ top: 0, behavior: "smooth" }); }} title="Início">
          <House size={20} aria-hidden="true" /><span className="texto-lateral">Início</span>
        </button>
        <button type="button" className="item" onClick={() => irPara("aula")} title="Aula ao vivo">
          <Radio size={20} aria-hidden="true" style={{ color: "var(--ok)" }} /><span className="texto-lateral">Aula ao vivo</span>
        </button>
        {GRUPOS.map(g => (
          <div key={g.id}>
            <div className="grupo-rotulo">{g.titulo}</div>
            {g.itens.map(item => (
              <button key={item.id} type="button" className="item" title={item.nome}
                aria-current={ativo === item.id ? "page" : undefined}
                onClick={() => { setAtivo(item.id); avisar(`No app de verdade, "${item.nome}" abre aqui.`); }}>
                <Icone nome={item.icone} size={20} /><span className="texto-lateral">{item.nome}</span>
              </button>
            ))}
          </div>
        ))}
        <div style={{ marginTop: "auto", paddingTop: 12, borderTop: "1px solid var(--borda)" }}>
          <button type="button" className="item" onClick={() => avisar("A busca (Ctrl+K) acha qualquer bloco, arquivo ou conquista.")} title="Buscar">
            <Search size={20} aria-hidden="true" /><span className="texto-lateral">Buscar</span>
          </button>
          <button type="button" className="item" onClick={() => setRecolhida(r => !r)} aria-label={recolhida ? "Abrir o menu lateral" : "Recolher o menu lateral"}>
            {recolhida ? <PanelLeftOpen size={20} aria-hidden="true" /> : <PanelLeftClose size={20} aria-hidden="true" />}<span className="texto-lateral">Recolher menu</span>
          </button>
        </div>
      </aside>

      <main className="conteudo">
        <section className="heroi" aria-labelledby="boas-vindas">
          <span className="anel" style={{ width: 260, height: 260, right: -60, top: -90 }} aria-hidden="true" />
          <span className="anel" style={{ width: 170, height: 170, right: -10, top: -40, borderStyle: "dashed" }} aria-hidden="true" />
          <div className="conteudo-heroi">
            <p className="etiqueta ouro">Sua próxima missão começa aqui</p>
            <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 10 }}>
              <span style={{ borderRadius: "50%", overflow: "hidden", border: "2px solid var(--ouro)", flex: "none" }}><Avatar cfg={EU.avatar} size={58} /></span>
              <h1 id="boas-vindas" style={{ marginTop: 0 }}>Que bom te ver, {EU.apelido}!</h1>
            </div>
            <p className="frase">“{frase}” — Nyx</p>
            <div className="acoes">
              <button type="button" className="botao primario pulso" onClick={() => irPara("aula")}><Play size={16} aria-hidden="true" /> Entrar na aula ao vivo</button>
              <button type="button" className="botao" onClick={() => avisar("Abre o editor no arquivo onde você parou.")}><FileCode2 size={16} aria-hidden="true" /> Continuar Program.cs</button>
              <button type="button" className="botao fantasma" onClick={() => avisar("A busca (Ctrl+K) acha qualquer bloco, arquivo ou conquista.")}><Search size={16} aria-hidden="true" /> Buscar</button>
            </div>
          </div>
          <div className="nyx-heroi"><NyxPrismaOrbital state="idle" size={150} showName={false} /></div>
        </section>

        <div className="aviso-aula" role="status">
          <span className="ponto-vivo" aria-hidden="true" />
          <div style={{ flex: 1, minWidth: 220 }}>
            <strong>O professor abriu a aula do Matutino</strong>
            <p style={{ color: "var(--texto-2)", fontSize: 14 }}>{colegas} colegas já estão na sala · Missão de hoje: maior ou menor de idade</p>
          </div>
          <button type="button" className="botao ouro pequeno" onClick={() => irPara("aula")}>Entrar agora <ChevronRight size={16} aria-hidden="true" /></button>
        </div>

        <div className="continuar">
          <div className="vidro">
            <p className="etiqueta">Continuar de onde parou</p>
            <h3 style={{ marginTop: 8, fontSize: 17 }}>Program.cs · Maior ou menor de idade</h3>
            <p style={{ color: "var(--texto-3)", fontSize: 13.5, marginTop: 4 }}>Você parou no passo 3 de 4: comparar com if/else.</p>
            <div className="barra-progresso" style={{ marginTop: 12 }}><span style={{ width: "62%" }} /></div>
          </div>
          <div className="vidro">
            <p className="etiqueta"><Flame size={14} aria-hidden="true" /> Sequência</p>
            <p className="numero">{EU.sequencia} aulas</p>
            <p style={{ color: "var(--texto-3)", fontSize: 13 }}>seguidas com código enviado</p>
          </div>
          <div className="vidro">
            <p className="etiqueta"><Star size={14} aria-hidden="true" /> Pontos do Nyx</p>
            <p className="numero">{EU.pontos}</p>
            <p style={{ color: "var(--texto-3)", fontSize: 13 }}>nível {EU.nivel} · faltam 60 para o 8</p>
          </div>
        </div>

        {GRUPOS.map(g => (
          <section key={g.id} id={"grupo-" + g.id} aria-labelledby={"titulo-" + g.id} style={{ scrollMarginTop: 60 }}>
            <div className="linha-titulo"><h2 id={"titulo-" + g.id}>{g.titulo}</h2><span className="divisoria" aria-hidden="true" /></div>
            <p className="linha-sub">{g.descricao}</p>
            <div className="grade-blocos">{g.itens.map(item => <Bloco key={item.id} item={item} />)}</div>
          </section>
        ))}

        <div className="linha-titulo"><h2>Por dentro da turma</h2><span className="divisoria" aria-hidden="true" /></div>
        <p className="linha-sub">Suas últimas conquistas e o que há de novo.</p>
        <div className="duas-colunas">
          <div className="vidro lista-simples">
            <p className="etiqueta ouro">Conquistas recentes</p>
            {CONQUISTAS_RECENTES.map(c => (
              <div key={c.nome} className="linha"><span style={{ fontSize: 26 }} aria-hidden="true">{c.emoji}</span><div><b>{c.nome}</b><br /><small>{c.quando}</small></div></div>
            ))}
          </div>
          <div className="vidro lista-simples">
            <p className="etiqueta">Novidades</p>
            {NOVIDADES.map(n => (
              <div key={n.titulo} className="linha"><span className="selo">v{n.versao}</span><div><b>{n.titulo}</b><br /><small>{n.texto}</small></div></div>
            ))}
          </div>
        </div>
      </main>

      <nav className="vidro barra-inferior" aria-label="Atalhos do celular">
        <button type="button" aria-current="page"><House size={20} aria-hidden="true" />Início</button>
        <button type="button" onClick={() => irPara("aula")}><Radio size={20} aria-hidden="true" />Aula</button>
        <button type="button" onClick={() => irParaGrupo("explorar")}><LayoutGrid size={20} aria-hidden="true" />Explorar</button>
        <button type="button" onClick={() => irParaGrupo("voce")}><UserRound size={20} aria-hidden="true" />Você</button>
      </nav>
    </div>
  );
}
