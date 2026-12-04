import {
  NotebookPen, Sparkles, MessageSquareHeart, Link2, Sun, Map, Gamepad2, MoonStar, Brain, Hammer, MonitorUp,
  Trophy, UserRound, Gift, ChartNoAxesColumn, Crown, Music, Compass,
} from "lucide-react";

// Os blocos guardam só o nome do ícone (dados.js); aqui ele vira o desenho do Lucide.
const ICONES = {
  NotebookPen, Sparkles, MessageSquareHeart, Link2, Sun, Map, Gamepad2, MoonStar, Brain, Hammer, MonitorUp,
  Trophy, UserRound, Gift, ChartNoAxesColumn, Crown, Music, Compass,
};

export function Icone({ nome, size = 22, ...resto }) {
  const C = ICONES[nome] || Sparkles;
  return <C size={size} aria-hidden="true" {...resto} />;
}
