import { useState, useEffect, useLayoutEffect, useRef } from "react";
import { NyxDisplay as NyxRobot } from "./NyxDisplay.jsx";

// ════════════════════════════════════════════════════════════════════════════
//  TOUR GUIADO DO NYX  (destaca cada área da tela do aluno)
// ════════════════════════════════════════════════════════════════════════════
// A ordem segue a tela: cabeçalho, aula, coluna da direita e, no fim, o menu de cima para baixo.
// Passo cujo alvo nem sempre existe (como a Central de músicas) é retirado em App.jsx (studentTourSteps).
export const TOUR_STEPS = [
  { sel:'[data-tour="perfil"]',   emoji:"👤", title:"Seu painel",            text:"Aqui ficam seu avatar, seu nome, sua turma e quantos dias seguidos você veio. O lápis no avatar serve para trocar de personagem." },
  { sel:'[data-tour="status-ia"]',emoji:"💡", title:"Estado do Nyx",         text:"Verde quer dizer que eu estou pronto para ajudar. Se eu sair do ar, você pode continuar escrevendo: seu código continua guardado." },
  { sel:'.dashboard-sidebar, .nav-aluno-celular', emoji:"🧭", title:"O menu", text:"Tudo está em quatro partes: Painel, Aprender, Explorar e Perfil. Toque no nome de uma parte para abrir uma página com o que tem nela." },
  { sel:'[data-tour="atividade-atual"]',emoji:"▶️",title:"Aula de hoje",     text:"Mostra o conteúdo do dia, há quanto tempo você está na aula, as linhas que escreveu e os seus pontos Nyx. O botão Início leva para a página inicial." },
  { sel:'[data-tour="arquivos"]', emoji:"📄", title:"Seus arquivos",         text:"Crie quantos arquivos .cs quiser. Eles fazem parte do mesmo projeto e funcionam juntos, como no VS Code!" },
  { sel:'[data-tour="analisar"]', emoji:"✨", title:"Analisar código",       text:"Quer que eu confira? Toque aqui. Se houver erro, eu mostro a linha e deixo você tentar antes de dar a dica e a correção." },
  { sel:'[data-tour="editor"]',   emoji:"📝", title:"Seu editor de código",  text:"É aqui que você escreve seus programas em C#. Ele colore o código e fecha chaves, parênteses e aspas sozinho!" },
  { sel:'[data-tour="versoes"]',  emoji:"🕘", title:"Versões anteriores",    text:"Seu código é salvo sozinho, e ao lado aparece se já foi salvo. Apagou sem querer? Escolha aqui um horário para ver e recuperar como ele estava." },
  { sel:'[data-tour="terminal"]', emoji:"⌨️", title:"Executar seu projeto",  text:"Toque em dotnet run para rodar o programa. Se ele fizer uma pergunta, responda no mesmo lugar. Na Sala de Linguagens, esta área vira a prévia de HTML, CSS e JavaScript, ou explica como rodar o PHP." },
  { sel:'[data-tour="nyx"]',      emoji:"🤖", title:"Eu, o Nyx!",            text:"Clique em mim uma, duas ou três vezes, ou segure: cada toque tem uma resposta. Eu também reajo ao seu código e às suas notas." },
  { sel:'.student-companion-tabs button:last-child', emoji:"🐾", title:"Seu personagem e seu companheiro", text:"Em Meu perfil ficam o seu personagem e o seu pet. Clique no pet para ver uma reação, e duas vezes para a reação especial." },
  { sel:'[data-tour="ajuda"]',    emoji:"✋", title:"Precisa de ajuda?",      text:"Travou em alguma coisa? Clique aqui: seu nome acende na tela do professor e ele vem te ajudar. Logo abaixo, você pode pedir um parceiro." },
  { sel:'[data-tour="turma"]',    emoji:"📚", title:"Seu estudo",             text:"Próximos passos, seu desempenho e o tutorial de teclado. Num dia mais difícil, toque em Preciso de um ajuste hoje para deixar a aula mais confortável." },
  { sel:'[data-tour="caderno"]',  emoji:"📒", title:"Seu caderno",           text:"Os resumos, as atividades e as provas que o professor envia chegam aqui. Também é o lugar das suas anotações." },
  { sel:'[data-tour="novidades"]',emoji:"🔔", title:"Novidades",             text:"Recados do professor, lembretes importantes e o que mudou na plataforma." },
  { sel:'[data-tour="feedback-aula"]',emoji:"💬", title:"Feedback da aula",  text:"Dê uma nota para a aula e, se quiser, deixe um recado para o professor." },
  { sel:'[data-tour="sites-turma"]',emoji:"🔗", title:"Sites da turma",      text:"Os links que o professor separou para a turma. Cada um abre em uma nova aba." },
  { sel:'[data-tour="musica-turma"]',emoji:"🎵", title:"Central de músicas", text:"Pesquise músicas, ouça a playlist da turma e monte a sua. O som continua enquanto você programa, e o professor pode pausar a música da turma." },
  { sel:'[data-tour="missoes"]',  emoji:"☀️", title:"Missões de hoje",       text:"Pequenas ideias do que fazer hoje. Não valem nota, e ninguém perde nada se não completar." },
  { sel:'[data-tour="jornada"]',  emoji:"🗺️", title:"Jornada",               text:"O mapa de tudo o que você já estudou. Use para relembrar as aulas anteriores." },
  { sel:'[data-tour="games"]',    emoji:"🎮", title:"Jogos",                 text:"Duelo, Duelo em Dupla e Corrida de Digitação, para jogar com os colegas." },
  { sel:'[data-tour="santuario"]',emoji:"🌙", title:"Santuário Lunar",       text:"Um espaço tranquilo, com jogos rápidos na Sala de Desafios, a Jornada da Turma e pesquisas no Mundo Vivo." },
  { sel:'[data-tour="conhecimento"]', emoji:"🧠", title:"Testar conhecimento", text:"Perguntas só sobre o que você já viu nas aulas. Não vale nota." },
  { sel:'[data-tour="desafio-livre"]', emoji:"🏗️", title:"Desafio livre",    text:"Conte o que gostaria de construir, e eu organizo um plano simples, passo a passo." },
  { sel:'[data-tour="perfil-jornada"]', emoji:"🌌", title:"Meu perfil",      text:"Seu progresso em um só lugar. Aqui você troca o personagem e o pet, e cria o link para mostrar seu progresso à família." },
  { sel:'[data-tour="conquistas"]',emoji:"🎖️", title:"Conquistas",           text:"Suas ações na plataforma desbloqueiam medalhas. Algumas ficam escondidas, esperando você descobrir." },
  { sel:'[data-tour="loja"], [data-tour-grupo="profile"]',     emoji:"🎁", title:"Loja do Nyx",            text:"Troque seus pontos por aparências e acessórios para mim. O que você compra é seu para sempre, e dá para usar dois acessórios de cada categoria." },
  { sel:'[data-tour="ranking"]',  emoji:"📊", title:"Ranking da turma",      text:"Os cinco melhores desempenhos: notas das atividades, prova e poucos erros no código. Gastar pontos na loja não muda sua posição." },
  { sel:'[data-tour="hall"], [data-tour-grupo="profile"]',     emoji:"🏆", title:"Hall da Fama",          text:"Veja quem se destacou nas cidades por onde a carreta já passou antes de chegar aqui!" },
  { sel:'[data-tour="tema"]',     emoji:"🎨", title:"Tema e cores",          text:"Em Ajustes, escolha a cara do site: floresta, fundo do mar, taverna e outros. Também dá para usar o tema claro ou a cor que você quiser." },
  { sel:'[data-tour="acessibilidade"]', emoji:"♿", title:"Deixe do seu jeito", text:"Também em Ajustes: letras maiores, silenciar os sons, tela cheia e, quando o professor libera, a voz que lê para você." },
  { sel:'.platform-status-bar',   emoji:"🌕", title:"Hora, clima e lua",     text:"Embaixo ficam a hora, o clima e a bateria. Toque na lua para ver a fase de hoje e as próximas datas." },
  { sel:'[data-tour="repetir-tour"]',emoji:"🧭",title:"Repetir o tour",       text:"Esqueceu onde alguma coisa fica? Toque aqui para rever tudo quando quiser. Boa aula!" },
];

// Percurso mais curto para quem monta o programa com blocos. Evita apresentar o editor de texto,
// criação de arquivos e recursos competitivos antes de ensinar o caminho essencial da atividade.
export const GUIDED_TOUR_STEPS = [
  { sel:'[data-tour="perfil"]', emoji:"👤", title:"Seu espaço", text:"Aqui ficam seu nome, seu avatar e os controles principais. Tudo o que você montar fica guardado no seu perfil." },
  { sel:'[data-tour="atividade-atual"]', emoji:"▶️", title:"Continue de onde parou", text:"Este cartão leva você de volta aos blocos e mostra seu progresso. Use Continuar atividade sempre que quiser voltar ao programa." },
  { sel:'[data-tour="guided-blocks"]', emoji:"🧩", title:"Escolha um bloco", text:"Clique em um bloco para acrescentar uma ação ao programa. Alguns blocos fazem uma pergunta simples antes de entrar." },
  { sel:'[data-tour="guided-lessons"]', emoji:"🎮", title:"Aprenda um truque", text:"Peça uma explicação com exemplo de jogo. Se a IA ou a internet não estiver disponível, a plataforma usa uma lição preparada." },
  { sel:'[data-tour="guided-program"]', emoji:"📜", title:"Organize o programa", text:"Os blocos aparecem aqui na ordem em que vão funcionar. Use as setas ou arraste para mudar a ordem, e o X para retirar um bloco." },
  { sel:'[data-tour="guided-actions"]', emoji:"✨", title:"Peça uma conferência", text:"Quando seu programa estiver pronto, peça ao Nyx para conferir. Ele mostra o que está certo e explica possíveis ajustes." },
  { sel:'[data-tour="terminal"]', emoji:"⌨️", title:"Veja o programa funcionar", text:"No terminal, digite dotnet run e aperte Enter. Se o programa fizer uma pergunta, digite a resposta no mesmo lugar." },
  { sel:'[data-tour="nyx"]', emoji:"🤖", title:"Nyx e seu perfil", text:"Neste espaço você encontra o Nyx, seu avatar e seu pet. As explicações também podem ser ouvidas em voz alta quando esse apoio estiver disponível." },
  { sel:'[data-tour="ajuda"]', emoji:"✋", title:"Peça ajuda", text:"Se ficar difícil continuar, clique aqui. Seu nome vai aparecer para o professor, que saberá que você precisa de ajuda." },
  { sel:'[data-tour="repetir-tour"]', emoji:"🧭", title:"Pode rever quando quiser", text:"Este botão repete essas orientações. Você não precisa decorar tudo agora: avance no seu ritmo." },
];

// tour do painel do professor — acionado por um botão (Mais → Refazer tour), não aparece sozinho. Cada
// passo diz em qual aba (tab) o professor precisa estar: ao avançar, o painel MUDA de aba sozinho antes de
// destacar o elemento, então quem faz o tour vê o conteúdo de verdade, não só o botão de fora. A ordem é a
// do menu. Mantenho essa lista atualizada sempre que uma função nova entra no painel do professor.
export const TEACHER_TOUR_STEPS = [
  { tab:"monitor", sel:'[data-tour-prof="monitor"]',      emoji:"👥", title:"Monitoramento",        text:"Sua tela principal. Mostra a turma em tempo real: quem pediu ajuda, quem está com dificuldade, as notas e o que cada um está fazendo." },
  { tab:"monitor", sel:'[data-tour-prof="turma"]',        emoji:"🔀", title:"Filtro de turma",       text:"Escolha qual turma ver: Todas, Manhã, Tarde, Turma de Teste ou Sala de Linguagens. Vale para quase todo o painel." },
  { tab:"monitor", sel:'[data-tour-prof="situacao"]',     emoji:"👀", title:"Situação",              text:"Veja rapidinho quem vai bem e quem está com dificuldade, sem trocar de página. Quem pede ajuda aparece também em \"Quem precisa de você\", por ordem de chegada." },
  { tab:"monitor", sel:'[data-tour-prof="monitor-grid"]', emoji:"🧩", title:"Cartões dos alunos",    text:"Cada cartão mostra avatar, nome, pontos, atividade e situação. Aqui também ficam Analisar turma e Bloquear música, que para o som da turma na hora." },
  { tab:"monitor", sel:'[data-tour-prof="student-code-editor"], .teacher-student-menu', emoji:"✏️", title:"Corrigir código à distância", text:"Abra o menu ••• do aluno e escolha Ver detalhes. Em Editar código, o que você salva chega ao editor dele. Em Versões anteriores, você recupera um código que o aluno perdeu." },
  { tab:"monitor", sel:'[data-tour-prof="chamada"]',      emoji:"📋", title:"Chamada rápida",        text:"Presença de hoje, por turno, atualizada sozinha. Dá para marcar na mão (dia de filme, sem computador) e abrir o tutorial de teclado para todo mundo de uma vez." },
  { tab:"monitor", sel:'[data-tour-prof="conteudo-auto"]',emoji:"📖", title:"Conteúdo de hoje",      text:"O nome do conteúdo do dia, que os alunos veem no Início e você vê no calendário. A IA pode criar a partir do código que você escreveu." },
  { tab:"attendance", sel:'[data-tour-prof="attendance-body"]', emoji:"🗒️", title:"Lista de chamada", text:"A frequência completa. Escolha a data e o turno e dê ou tire presença: sua correção vale mais que os acessos. Voltar ao automático desfaz a sua decisão." },
  { tab:"monitor", sel:'[data-tour-prof="lessons"]',      emoji:"🗂️", title:"Minhas aulas",          text:"Sua biblioteca: guarde o código de uma aula com um nome e use de novo quando quiser." },
  { tab:"code", sel:'[data-tour-prof="code-info"]',       emoji:"👨‍💻", title:"Meu código",           text:"Escreva o código de exemplo do dia. Ele vira o \"código da turma\" que os alunos recebem. Cada turno tem o seu, e dá para reaproveitar uma aula salva." },
  { tab:"calendar", sel:'[data-tour-prof="calendar-body"]',  emoji:"📅", title:"Calendário",          text:"Dias em verde tiveram aula. Eles são marcados sozinhos quando há alunos online, e você pode marcar ou desmarcar com um clique. O 📖 mostra quais já têm conteúdo." },
  { tab:"calendar", sel:'[data-tour-prof="horario"]',        emoji:"🕐", title:"Horário da turma",     text:"Defina início, fim e intervalo de cada turno. O perfil dos alunos é liberado e bloqueado sozinho, na hora certa." },
  { tab:"calendar", sel:'[data-tour-prof="cidade"]',         emoji:"📍", title:"Cidade e Hall da Fama", text:"Registre em qual cidade a carreta está. Ao mudar de cidade, encerre aqui: os destaques vão para o Hall da Fama, o relatório de despedida é baixado e as datas de nascimento são apagadas." },
  { tab:"calendar", sel:'[data-tour-prof="backup"]',         emoji:"💾", title:"Backup automático",     text:"Toda madrugada é guardada uma cópia de segurança de tudo. Confira aqui as últimas, ou faça uma agora." },
  { tab:"calendar", sel:'[data-tour-prof="relatorio"]',      emoji:"📑", title:"Relatório de Comprovação", text:"O relatório oficial do fim do mês, com nome, nota e anexos de cada aluno. Baixa em Word, pronto para editar." },
  { tab:"feedback", sel:'[data-tour-prof="feedback-body"]',  emoji:"💬", title:"Feedback",             text:"As notas de 1 a 5 e os recados que os alunos deixam sobre cada aula, dos mais novos para os mais antigos." },
  { tab:"materials", sel:'[data-tour-prof="resumo-ritmo"]', emoji:"✍️", title:"Resumos e atividades", text:"Escreva você mesmo, ou peça uma primeira versão para a IA. Revise e envie: chega no Caderno dos alunos. Apagar um resumo daqui não apaga a cópia que eles já receberam." },
  { tab:"exam", sel:'[data-tour-prof="exam"]', emoji:"🏆", title:"Provas", text:"Monte a prova na mão ou com IA, com uma prova para cada turno. Ao criar, os alunos têm 30 minutos de revisão antes do início automático. Você também pode começar antes." },
  { tab:"quiz", sel:'[data-tour-prof="quiz-body"]',         emoji:"🎉", title:"Quiz ao vivo",          text:"Escolha um tema pronto ou crie o seu, defina o tempo por pergunta e crie a sala. Os alunos entram com o código, e o placar aparece na hora." },
  { tab:"sites", sel:'[data-tour-prof="sites"]', emoji:"🔗", title:"Sites da turma", text:"Cadastre um endereço HTTPS, escolha a turma e libere o atalho. O link aparece no menu dos alunos." },
  { tab:"music", sel:'[data-tour-prof="music"]', emoji:"🎵", title:"Música da turma", text:"Libere a música por turma e pesquise no YouTube. Com um clique em Bloquear agora, o som de toda a turma para em segundos. Os alunos podem pôr músicas direto na playlist da turma ou mandar para você aprovar." },
  { tab:"reminders", sel:'[data-tour-prof="reminders"]',   emoji:"🔔", title:"Avisos programados",   text:"Crie lembretes para você ou para uma turma, com data, horário e por quantos dias o aviso se repete." },
  { tab:"monitor", sel:'[data-tour-prof="notes"]',         emoji:"📝", title:"Anotações",            text:"Seu bloco de notas da aula. Só você vê." },
  { tab:"reports", sel:'[data-tour-prof="exportar"]',     emoji:"📊", title:"Planilha e material de estudo", text:"Planilha do Excel com notas e presenças, e um PDF com o código e as explicações do dia." },
  { tab:"reports", sel:'[data-tour-prof="boletim"]',      emoji:"💌", title:"Boletim pros responsáveis", text:"Um PDF com uma página por aluno, em linguagem simples para a família: presenças, o que aprendeu e um recado do Nyx." },
  { tab:"reports", sel:'[data-tour-prof="retro"]',        emoji:"🎁", title:"Retrospectiva do mês",  text:"Libere no fim do mês, e cada aluno vê uma tela especial com os números dele." },
  { tab:"maintenance", sel:'[data-tour-prof="maintenance"]', emoji:"🔧", title:"Manutenção", text:"Conexão, erros recentes, ações com a sua senha e o botão para baixar o backup completo. Se a conexão tiver problema, aparece um aviso aqui e no Monitoramento." },
  { tab:"monitor", sel:'[data-tour="saude-ia"]',          emoji:"📡", title:"Saúde da IA",           text:"O Gemini é a IA principal do Nyx. Nemotron e Laguna são as reservas. Verde é resposta normal, e vermelho é falha na última tentativa." },
  { tab:"monitor", sel:'[data-tour-prof="telao"]',        emoji:"🖥️", title:"Telão",                 text:"Tela cheia para projetar para a turma: ranking, meta coletiva e combos ao vivo." },
  { tab:"monitor", sel:'[data-tour-prof="apoio-professor"]', emoji:"🧩", title:"Meus apoios", text:"Deixe o seu painel mais calmo, com leitura mais fácil, mais contraste ou botões maiores. Vale só neste aparelho." },
  { tab:"monitor", sel:'[data-tour-prof="tema-professor"]', emoji:"🎨", title:"Tema e cores", text:"Escolha a cara do seu painel. O tema fica salvo neste aparelho e não muda o dos alunos." },
  { tab:"monitor", sel:'[data-tour-prof="reset"]',        emoji:"🔄", title:"Resetar turma",         text:"Zera o dia da turma escolhida, para começar uma aula nova do zero. O site pede confirmação antes." },
  { tab:"monitor", sel:'[data-tour="versao"]', emoji:"🔖", title:"Versão da plataforma", text:"Clique no número da versão para ver o que mudou em cada atualização." },
  { tab:"monitor", sel:'[data-tour="chat-prof"]',         emoji:"💬", title:"Fale comigo!",          text:"Tire dúvidas rápidas sobre a turma, ou use comandos especiais, como zek (chama a atenção de todos) e zeker (bloqueia duelos)." },
  { tab:"monitor", sel:'[data-tour-prof="sair"]',         emoji:"🚪", title:"Sair",                  text:"A saída também fica em Mais, junto com Refazer tour, para quando você quiser relembrar algo. Bom trabalho! 🚀" },
];

// o alvo do passo: o item visível na tela ou, se ele mora dentro de um menu (celular), o botão do menu
function acharAlvo(sel) {
  const visivel = el => el.getClientRects().length > 0;
  const direto = [...document.querySelectorAll(sel)].find(visivel);
  if (direto) return direto;
  for (const [, id] of sel.matchAll(/data-tour(?:-prof)?="([^"]+)"/g)) {
    const menu = [...document.querySelectorAll(`[data-tour-menu~="${id}"]`)].find(visivel);
    if (menu) return menu;
  }
  return null;
}

export function TourOverlay({ step, onNext, steps = TOUR_STEPS, canSpeak = false, speaking = false, onSpeak, onStop }) {
  const [rect, setRect] = useState(null);
  const [dica, setDica] = useState("");
  const caixaRef = useRef(null);
  const [altura, setAltura] = useState(190);
  useLayoutEffect(() => { if (caixaRef.current) setAltura(caixaRef.current.offsetHeight); }, [step, dica]);
  // "smooth" só na troca de passo (anel desliza bonito de um elemento pro outro);
  // depois disso vira instantâneo, pro anel ficar GRUDADO no elemento quando a página rola
  const [smooth, setSmooth] = useState(true);
  const s = steps[step];
  useEffect(() => {
    const el = acharAlvo(s.sel);
    setDica(el?.dataset.tourDica || "");
    if (!el) { setRect(null); return; }
    setSmooth(true);
    el.scrollIntoView({ block:"center" });
    let raf, t2;
    // mede o elemento a cada frame: se a página rolar ou o layout mudar, o anel acompanha na hora
    const track = () => {
      const r = el.getBoundingClientRect();
      setRect(prev => (prev && Math.abs(prev.top-r.top)<0.5 && Math.abs(prev.left-r.left)<0.5 && Math.abs(prev.width-r.width)<0.5 && Math.abs(prev.height-r.height)<0.5)
        ? prev : { top:r.top, left:r.left, width:r.width, height:r.height, bottom:r.bottom });
      raf = requestAnimationFrame(track);
    };
    const t = setTimeout(() => {
      track();
      t2 = setTimeout(() => setSmooth(false), 350); // terminou o deslize do passo → passa a colar no scroll
    }, 150);
    return () => { clearTimeout(t); clearTimeout(t2); cancelAnimationFrame(raf); };
  }, [step, s.sel]);
  const vw = typeof window !== "undefined" ? window.innerWidth : 1000;
  const faixa = typeof document !== "undefined" ? document.querySelector(".platform-status-bar")?.offsetHeight || 0 : 0;
  const vh = (typeof window !== "undefined" ? window.innerHeight : 800) - faixa; // a faixa de baixo fica livre
  // embaixo do alvo se couber; senão em cima; se não couber em nenhum lado, encostada embaixo
  const below = rect ? rect.bottom + altura + 26 < vh : true;
  const tipTop = !rect ? vh/2 - altura/2 : below ? rect.bottom + 14 : rect.top - altura - 16 > 8 ? rect.top - altura - 16 : Math.max(8, vh - altura - 40);
  const tipLeft = rect ? Math.max(12, Math.min(rect.left + rect.width/2 - 170, vw - 356)) : 20;
  return (
    <div style={{ position:"fixed", inset:0, zIndex: rect && rect.top >= vh - 2 ? 7100 : 990 }}>
      {rect
        ? <div style={{ position:"fixed", top:rect.top-6, left:rect.left-6, width:rect.width+12, height:rect.height+12, borderRadius:14, border:"3px solid var(--roxo)", boxShadow:"0 0 0 9999px rgba(11,6,20,.78), 0 0 24px #c084fc88", transition: smooth ? "all .3s ease" : "none", pointerEvents:"none" }} />
        : <div style={{ position:"fixed", inset:0, background:"rgba(11,6,20,.78)" }} />}
      <div className="pop" key={step} ref={caixaRef} style={{ position:"fixed", top:tipTop, left:tipLeft, width:340, maxWidth:"calc(100vw - 24px)", background:"linear-gradient(180deg,var(--superficie-3),var(--superficie-2))", border:"1px solid #c084fc66", borderRadius:16, padding:"14px 16px", boxShadow:"0 18px 50px rgba(0,0,0,.6)" }}>
        <div style={{ display:"flex", gap:10, alignItems:"flex-start" }}>
          <div style={{ flexShrink:0, marginTop:-6 }}><NyxRobot state="idle" reacao="explicar" size={64} showName={false} /></div>
          <div>
            <div style={{ fontWeight:800, color:"var(--texto)", fontSize:14.5 }}>{s.emoji} {s.title}</div>
            <p style={{ color:"var(--texto-2)", fontSize:13, lineHeight:1.6, margin:"6px 0 0" }}>{s.text}</p>
            {dica && <p style={{ color:"var(--ouro-claro)", fontSize:13, fontWeight:700, lineHeight:1.5, margin:"6px 0 0" }}>{dica}</p>}
          </div>
        </div>
        {/* sem botão de pular: quem inicia o tour vê a sala inteira, passo a passo */}
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", gap:8, marginTop:12 }}>
          <span style={{ color:"var(--texto-4)", fontSize:12 }}>{step+1}/{steps.length}</span>
          <div style={{ display:"flex", alignItems:"center", gap:7 }}>
            {canSpeak && <button type="button" aria-label={speaking ? "Parar leitura desta orientação" : "Ouvir esta orientação"} onClick={()=>speaking ? onStop?.() : onSpeak?.(`${s.title}. ${s.text}`)} style={{ background:"var(--superficie)", border:"1px solid #22d3ee", borderRadius:10, color:"#a5f3fc", fontWeight:800, padding:"7px 11px", cursor:"pointer", fontSize:13 }}>{speaking ? "⏹ Parar" : "🔊 Ouvir"}</button>}
            <button onClick={()=>{ onStop?.(); onNext(); }} style={{ background:"linear-gradient(135deg,var(--roxo),#9333ea)", border:"none", borderRadius:10, color:"#fff", fontWeight:800, padding:"7px 16px", cursor:"pointer", fontSize:13 }}>{step === steps.length-1 ? "Entendi! 🚀" : "Próximo →"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
