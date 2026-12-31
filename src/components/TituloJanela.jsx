import {
  Bandage, BellRing, BookOpen, BookOpenCheck, Brain, Bug, Bus, CalendarDays, ChartLine, ChartNoAxesColumn, ClipboardList, Code2, Compass, Crown, Download, Eye, FileChartColumn, FileSpreadsheet, FileText, Flag, Flame, Gamepad2, Gift, Hammer, Handshake, House, Keyboard, Link2, Mail, Map, MapPin, Medal, MessageSquareHeart, Mic, MoonStar, Music, NotebookPen, Palette, PartyPopper, PenLine, PlugZap, Radio, Rocket, Save, School, Send, ShieldCheck, SlidersHorizontal, Smile, Sparkles, StickyNote, Sun, Swords, Trophy, UserRound, UserRoundX, Users, Wrench,
} from "lucide-react";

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
  // janelas que não têm item no menu
  boletim: Mail, retro: Gift, conexao: PlugZap, erros: Bug, administrativas: ShieldCheck, conteudo: BookOpen, comuns: Bandage, planilha: FileSpreadsheet,
  torneio: Medal, aquecimento: Flame, humor: Smile,
  cor: Palette, voz: Mic, duelo: Swords, dupla: Handshake, digitacao: Flag, falta: UserRoundX, situacao: Eye, pdf: FileText, importar: Download,
  escrever: PenLine, enviar: Send, apoios: SlidersHorizontal, cidade: MapPin, viagem: Bus, backup: Save, discord: BellRing, turmas: School,
};
export function ItemIcon({ id, size = 18, ...rest }) {
  const C = ICONES[id] || Sparkles;
  return <C size={size} aria-hidden="true" {...rest} />;
}

// Título de janela e de página: sempre a mesma cor e fonte, com o MESMO ícone de linha do menu.
// (Antes cada janela tinha um degradê próprio, que ainda transformava o emoji numa mancha.)
export function TituloJanela({ icone, nivel = 2, id, children }) {
  const H = `h${nivel}`;
  return <H id={id} className="titulo-janela"><ItemIcon id={icone} size={nivel === 4 ? 16 : 20} /><span>{children}</span></H>;
}
