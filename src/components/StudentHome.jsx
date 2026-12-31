// Página inicial do aluno com a estética do PRG System (a tela "Início" do /prototipo, agora com
// os dados de verdade). O Início mostra só o essencial; os blocos de Aprender, Explorar e Perfil
// abrem numa página própria (group) quando o aluno clica no nome do grupo no menu. São os MESMOS
// itens da barra lateral (studentSidebarGroups no App), com o mesmo onClick.
import { useEffect, useRef } from "react";
import { ChevronRight, ArrowLeft, ArrowRight, Flame } from "lucide-react";
import { ItemIcon } from "./TituloJanela.jsx";
export { ItemIcon };
import { Avatar, PET_FILES, avatarPresetSrc } from "./Avatar.jsx";
import { IconeConquista } from "./IconeConquista.jsx";
import { caminhoIluminado } from "../lib/lua.ts";
import { highlight } from "../lib/highlight.jsx";
import { NyxPrismaOrbital } from "./NyxPrismaOrbital.jsx";
import "../pecas.css";
import "../inicio.css";

// uma frase por item, para o bloco explicar o que tem lá dentro
const DESCRICOES = {
  notebook: "Suas anotações e os resumos das aulas.",
  notifications: "O que mudou na plataforma e os recados do Nyx.",
  feedback: "Conte ao professor como foi a aula de hoje.",
  sites: "Os links que o professor separou para a turma.",
  music: "A trilha que está tocando na aula.",
  missions: "Pequenos desafios do dia, valendo pontos.",
  trail: "O mapa de tudo o que você já aprendeu e do que vem por aí.",
  games: "Duelos, corrida de digitação e desafios.",
  sanctuary: "Um cantinho calmo para respirar e voltar com foco.",
  knowledge: "Perguntas rápidas sobre o que já vimos.",
  "free-build": "Crie o que quiser e o Nyx te ajuda a planejar.",
  profile: "Seu avatar, seu pet e o seu cantinho na plataforma.",
  achievements: "Medalhas que você ganhou programando.",
  shop: "Troque seus pontos por itens para o Nyx e o seu avatar.",
  ranking: "Quem mais somou pontos na turma.",
  hall: "Os destaques de todas as turmas.",
  tour: "Mostra de novo como a plataforma funciona.",
};
// blocos grandes, com capa em degradê (os "lugares" para explorar)
const COM_CAPA = new Set(["trail", "games"]);
const CAPAS = [
  "linear-gradient(135deg,#3b2470,#7a3b8f 55%,#1b1530)", "linear-gradient(135deg,#1e3a5f,#4b3b8f 60%,#16122a)",
  "linear-gradient(135deg,#4a1d3f,#8f3b6b 55%,#1b1530)", "linear-gradient(135deg,#1f4a45,#3b5f8f 60%,#16122a)",
  "linear-gradient(135deg,#5a3a14,#8f5b3b 55%,#1b1530)", "linear-gradient(135deg,#2b2470,#3b7a8f 60%,#16122a)",
];
const capaDe = nome => CAPAS[([...nome].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 0) >>> 0) % CAPAS.length];

const FRASES_NYX = [
  "Todo programador já esqueceu um ponto e vírgula. Hoje é dia de lembrar dele.",
  "Errar o código faz parte: é o compilador te ensinando.",
  "Um passo de cada vez: primeiro ler, depois comparar, depois mostrar.",
  "Código bom é código que você entende amanhã.",
  "Travou? Lê a mensagem de erro com calma: ela quase sempre diz a linha.",
];

// "12/38" vira barra de progresso; texto curto vira selo
function parseBadge(badge) {
  if (badge == null || badge === "") return {};
  const m = String(badge).match(/^(\d+)\/(\d+)$/);
  if (m) return { progresso: [Number(m[1]), Number(m[2])] };
  return { selo: String(badge) };
}

function Bloco({ item }) {
  const { selo, progresso } = parseBadge(item.badge);
  const seloEl = selo && <span className="selo">{selo}</span>;
  const barra = progresso && progresso[1] > 0 && (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--texto-3)", marginBottom: 5 }}>
        <span>{progresso[0]} de {progresso[1]}</span><span>{Math.round(progresso[0] / progresso[1] * 100)}%</span>
      </div>
      <div className="barra-progresso"><span style={{ width: `${progresso[0] / progresso[1] * 100}%` }} /></div>
    </div>
  );
  const desc = DESCRICOES[item.id];
  if (COM_CAPA.has(item.id)) {
    return (
      <button type="button" className="vidro bloco capa" onClick={item.onClick} disabled={item.disabled}>
        <div className="imagem" style={{ background: capaDe(item.label) }}>
          <ItemIcon id={item.id} size={54} />
          {seloEl && <span style={{ position: "absolute", top: 10, left: 10, zIndex: 1 }}>{seloEl}</span>}
        </div>
        <div className="corpo">
          <div className="topo"><h2>{item.label}</h2><ChevronRight size={18} className="seta" aria-hidden="true" /></div>
          {desc && <p>{desc}</p>}
          {barra}
        </div>
      </button>
    );
  }
  return (
    <button type="button" className="vidro bloco" onClick={item.onClick} disabled={item.disabled}>
      <div className="topo"><span className="icone-caixa"><ItemIcon id={item.id} size={22} /></span>{seloEl}</div>
      <div className="topo"><h2>{item.label}</h2><ChevronRight size={18} className="seta" aria-hidden="true" /></div>
      {desc && <p>{desc}</p>}
      {barra}
    </button>
  );
}

const DESCRICOES_GRUPO = {
  learn: "O que você precisa para a aula de hoje.",
  explore: "Jogos, desafios e lugares para praticar no seu ritmo.",
  profile: "Seu perfil, suas conquistas e a turma toda.",
};

// as últimas linhas do código do aluno, com o número de cada uma
const LINHAS_A_VISTA = 7;
function trechoFinal(code) {
  const linhas = String(code || "").replace(/\s+$/, "").split("\n");
  const inicio = Math.max(0, linhas.length - LINHAS_A_VISTA);
  return { inicio, texto: linhas.slice(inicio).join("\n"), quantas: linhas.length - inicio };
}

// lua que enche conforme os pontos se aproximam do próximo nível
function LuaDoNivel({ parte }) {
  // a parte acesa do disco é igual à parte do nível já feita
  const fase = Math.acos(1 - 2 * Math.min(1, Math.max(0, parte))) / (2 * Math.PI);
  return (
    <svg viewBox="-50 -50 100 100" width="58" height="58" aria-hidden="true">
      <circle r="45" fill="#2a2140" stroke="var(--ouro)" strokeWidth="2" />
      {parte > 0 && <path d={caminhoIluminado(fase, 45)} fill="var(--ouro-claro)" />}
      <g fill="#8a6d33" opacity=".28"><circle cx="-14" cy="-16" r="9" /><circle cx="13" cy="5" r="6" /><circle cx="-9" cy="20" r="5" /><circle cx="17" cy="-22" r="4" /></g>
    </svg>
  );
}

// o aluno, o pet e o Nyx de pé em cima do código
function Personagens({ avatar }) {
  const pet = PET_FILES[avatar?.pet];
  return (
    <div className="personagens" aria-hidden="true">
      <div className="nyx"><NyxPrismaOrbital state="idle" size={132} showName={false} /></div>
      {avatar?.render3d
        ? <img className="aluno" src={avatarPresetSrc(avatar.render3d)} alt="" />
        : avatar && <span className="aluno-rosto"><Avatar cfg={{ ...avatar, pet: "" }} size={104} /></span>}
      {pet && <img className="pet" src={`/pets/${pet}.png`} alt="" />}
    </div>
  );
}

export function StudentHome({
  name, avatar, nyxPoints = 0, streak = 0, fileName = "Program.cs", lines = 0, hasCode = false, code = "",
  todayTopic, recap, turmaLabel, group = null, onBackHome, recentAchievements = [], releases = [],
  onGoToClass, calm = false,
}) {
  const firstName = String(name || "").trim().split(/\s+/)[0] || "programador(a)";
  const frase = FRASES_NYX[new Date().getDate() % FRASES_NYX.length];
  const nivel = Math.max(1, Math.floor(nyxPoints / 50) + 1);
  const faltam = nivel * 50 - nyxPoints;

  // ao abrir um grupo, o leitor de tela e o teclado vão para o título da página nova
  const tituloGrupo = useRef(null);
  useEffect(() => { if (group?.id) tituloGrupo.current?.focus({ preventScroll: true }); }, [group?.id]);

  if (group) return (
    <div className="inicio-aluno" style={{ maxWidth: 1180, margin: "0 auto", padding: "18px 14px 120px" }}>
      <button type="button" className="botao fantasma pequeno" onClick={onBackHome}><ArrowLeft size={15} aria-hidden="true" /> Voltar ao Início</button>
      <h1 className="titulo-grupo" ref={tituloGrupo} tabIndex={-1}>{group.label}</h1>
      {DESCRICOES_GRUPO[group.id] && <p className="linha-sub">{DESCRICOES_GRUPO[group.id]}</p>}
      <div className="grade-blocos" data-resto={group.items.length % 3}>{group.items.map(item => <Bloco key={item.id} item={item} />)}</div>
    </div>
  );

  const trecho = trechoFinal(code);
  return (
    <div className="inicio-aluno" style={{ maxWidth: 1180, margin: "0 auto", padding: "18px 14px 120px" }}>
      <section className="cena" aria-labelledby="inicio-boas-vindas">
        <div className="cena-texto">
          <h1 id="inicio-boas-vindas">Que bom te ver, {firstName}!</h1>
          <p className="hoje">
            {todayTopic
              ? <>{turmaLabel ? `Hoje a turma ${turmaLabel} estuda` : "Na aula de hoje"} <strong>{todayTopic}</strong></>
              : recap || "O editor está pronto para você programar."}
          </p>
          <button type="button" className="ir-aula" onClick={onGoToClass}>Ir para a aula <ArrowRight size={18} aria-hidden="true" /></button>
        </div>

        <div className="cena-codigo">
          <div className="palco">
            <p className="fala">{frase}</p>
            <Personagens avatar={avatar} />
          </div>
          <button type="button" className="folha-codigo" onClick={onGoToClass} aria-label={`Continuar no arquivo ${fileName}, ${lines} ${lines === 1 ? "linha" : "linhas"}`}>
            <span className="folha-topo"><b>{fileName}</b><span>{hasCode ? `${lines} ${lines === 1 ? "linha guardada" : "linhas guardadas"}` : "arquivo vazio"}</span></span>
            <span className="folha-linhas">
              <span className="numeros">{Array.from({ length: hasCode ? trecho.quantas : 1 }, (_, i) => <i key={i}>{trecho.inicio + i + 1}</i>)}</span>
              <span className="codigo">{hasCode ? highlight(trecho.texto, null, fileName) : <em>Escreva aqui a primeira linha de hoje</em>}</span>
            </span>
            <span className="folha-fim">{hasCode ? "Continuar de onde parou" : "Começar a escrever"} <ArrowRight size={15} aria-hidden="true" /></span>
          </button>
        </div>

        <dl className="andamento">
          <div>
            <LuaDoNivel parte={(nyxPoints - (nivel - 1) * 50) / 50} />
            <dt>{nyxPoints} {nyxPoints === 1 ? "ponto" : "pontos"} do Nyx</dt>
            <dd>{faltam === 1 ? "Falta 1" : `Faltam ${faltam}`} para a lua encher e você chegar ao nível {nivel + 1}</dd>
          </div>
          <div>
            <Flame size={34} strokeWidth={1.5} aria-hidden="true" />
            <dt>{streak} {streak === 1 ? "aula seguida" : "aulas seguidas"}</dt>
            <dd>{streak > 0 ? "Venha na próxima para continuar a sequência" : "Sua sequência começa na próxima presença"}</dd>
          </div>
        </dl>
      </section>

      <div className="resumo-inicio">
        <section aria-labelledby="inicio-conquistas">
          <h2 id="inicio-conquistas">Suas últimas conquistas</h2>
          {recentAchievements.length ? <ul>{recentAchievements.map(c => (
            <li key={c.id}><IconeConquista id={c.id} /><div><b>{c.label}</b><p>{c.desc}</p></div></li>
          ))}</ul> : <p className="vazio">Sua primeira medalha chega quando você enviar uma atividade no Caderno.</p>}
        </section>
        {releases.length > 0 && <section aria-labelledby="inicio-novidades">
          <h2 id="inicio-novidades">O que mudou no site</h2>
          <ul>{releases.map(r => (
            <li key={r.version}><div><b>{r.title}</b><p>{(r.highlights && r.highlights[0]) || (r.changes && r.changes[0])}</p></div></li>
          ))}</ul>
        </section>}
      </div>
    </div>
  );
}
