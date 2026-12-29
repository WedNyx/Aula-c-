// Página inicial do aluno com a estética do PRG System (a tela "Início" do /prototipo, agora com
// os dados de verdade). O Início mostra só o essencial; os blocos de Aprender, Explorar e Perfil
// abrem numa página própria (group) quando o aluno clica no nome do grupo no menu. São os MESMOS
// itens da barra lateral (studentSidebarGroups no App), com o mesmo onClick.
import { useEffect, useRef } from "react";
import {
  NotebookPen, Sparkles, MessageSquareHeart, Link2, Sun, Map, Gamepad2, MoonStar, Brain, Hammer,
  Trophy, UserRound, Gift, ChartNoAxesColumn, Crown, Music, Compass, House, Radio, ChevronRight,
  ArrowLeft, Play, Flame, Star, Users, ClipboardList, BookOpen, Code2, CalendarDays, BookOpenCheck,
  PartyPopper, BellRing, StickyNote, Rocket, ChartLine, Keyboard, FileChartColumn, Wrench,
} from "lucide-react";
import { Avatar } from "./Avatar.jsx";
import { NyxPrismaOrbital } from "./NyxPrismaOrbital.jsx";
import "../pecas.css";

// ícone de linha (Lucide) de cada item da navegação (aluno e professor), pelo id do item
const ICONES = {
  inicio: House, aula: Radio,
  notebook: NotebookPen, notifications: Sparkles, feedback: MessageSquareHeart, sites: Link2, music: Music,
  missions: Sun, trail: Map, games: Gamepad2, sanctuary: MoonStar, knowledge: Brain, "free-build": Hammer,
  profile: UserRound, achievements: Trophy, shop: Gift, ranking: ChartNoAxesColumn, hall: Crown, tour: Compass,
  "next-steps": Rocket, performance: ChartLine, keyboard: Keyboard,
  // painel do professor
  monitor: Users, attendance: ClipboardList, lessons: BookOpen, code: Code2, calendar: CalendarDays,
  materials: BookOpenCheck, quiz: PartyPopper, reminders: BellRing, notes: StickyNote, reports: FileChartColumn, maintenance: Wrench,
};
export function ItemIcon({ id, size = 18, ...rest }) {
  const C = ICONES[id] || Sparkles;
  return <C size={size} aria-hidden="true" {...rest} />;
}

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
  "Todo programador já esqueceu um ponto e vírgula. Hoje é dia de lembrar dele. 🌙",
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

export function StudentHome({
  name, avatar, nyxPoints = 0, streak = 0, fileName = "Program.cs", lines = 0, hasCode = false,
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

  return (
    <div className="inicio-aluno" style={{ maxWidth: 1180, margin: "0 auto", padding: "18px 14px 120px" }}>
      <section className="heroi" aria-labelledby="inicio-boas-vindas">
        <span className="anel" style={{ width: 260, height: 260, right: -60, top: -90 }} aria-hidden="true" />
        <span className="anel" style={{ width: 170, height: 170, right: -10, top: -40, borderStyle: "dashed" }} aria-hidden="true" />
        <div className="conteudo-heroi">
          <p className="etiqueta ouro">Sua próxima missão começa aqui</p>
          <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 10 }}>
            {avatar && <span style={{ borderRadius: "50%", overflow: "hidden", border: "2px solid var(--ouro)", flex: "none", display: "inline-flex" }}><Avatar cfg={avatar} size={58} /></span>}
            <h1 id="inicio-boas-vindas" style={{ marginTop: 0 }}>Que bom te ver, {firstName}!</h1>
          </div>
          <p className="frase">“{frase}” — Nyx</p>
          <div className="acoes">
            <button type="button" className={"botao primario" + (calm ? "" : " pulso")} onClick={onGoToClass}><Play size={16} aria-hidden="true" /> Ir para a aula</button>
          </div>
        </div>
        <div className="nyx-heroi" aria-hidden="true"><NyxPrismaOrbital state="idle" size={150} showName={false} /></div>
      </section>

      <div className="aviso-aula" role="status">
        <span className="ponto-vivo" aria-hidden="true" />
        <div style={{ flex: 1, minWidth: 220 }}>
          <strong>{turmaLabel ? `Aula da turma ${turmaLabel}` : "Aula de hoje"}</strong>
          <p style={{ color: "var(--texto-2)", fontSize: 14 }}>
            {todayTopic ? `Conteúdo de hoje: ${todayTopic}` : recap || "O editor está pronto para você programar."}
          </p>
        </div>
      </div>

      <div className="continuar">
        <button type="button" className="vidro" onClick={onGoToClass} style={{ textAlign: "left", cursor: "pointer", color: "inherit" }}>
          <p className="etiqueta">Continuar de onde parou</p>
          <strong style={{ display: "block", marginTop: 8, fontSize: 17 }}>{fileName}</strong>
          <p style={{ color: "var(--texto-3)", fontSize: 13.5, marginTop: 4 }}>
            {hasCode ? `${lines} ${lines === 1 ? "linha" : "linhas"} guardadas. Continue de onde parou.` : "O arquivo está vazio, pronto para o código de hoje."}
          </p>
        </button>
        <div className="vidro">
          <p className="etiqueta"><Flame size={14} aria-hidden="true" /> Sequência</p>
          <p className="numero">{streak} {streak === 1 ? "aula" : "aulas"}</p>
          <p style={{ color: "var(--texto-3)", fontSize: 13 }}>seguidas com presença</p>
        </div>
        <div className="vidro">
          <p className="etiqueta"><Star size={14} aria-hidden="true" /> Pontos do Nyx</p>
          <p className="numero">{nyxPoints}</p>
          <p style={{ color: "var(--texto-3)", fontSize: 13 }}>nível {nivel} · faltam {faltam} para o {nivel + 1}</p>
        </div>
      </div>

      {(recentAchievements.length > 0 || releases.length > 0) && (
        <>
          <div className="linha-titulo"><h2>Por dentro da turma</h2><span className="divisoria" aria-hidden="true" /></div>
          <p className="linha-sub">Suas últimas conquistas e o que há de novo.</p>
          <div className="duas-colunas">
            <div className="vidro lista-simples">
              <p className="etiqueta ouro">Conquistas recentes</p>
              {recentAchievements.length ? recentAchievements.map(c => (
                <div key={c.id} className="linha"><span style={{ fontSize: 26 }} aria-hidden="true">{c.emoji}</span><div><b>{c.label}</b><br /><small>{c.desc}</small></div></div>
              )) : <p style={{ color: "var(--texto-3)", fontSize: 13.5 }}>Sua primeira medalha está a um código de distância.</p>}
            </div>
            <div className="vidro lista-simples">
              <p className="etiqueta">Novidades</p>
              {releases.map(r => (
                <div key={r.version} className="linha"><span className="selo">v{r.version}</span><div><b>{r.title}</b><br /><small>{(r.highlights && r.highlights[0]) || (r.changes && r.changes[0])}</small></div></div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
