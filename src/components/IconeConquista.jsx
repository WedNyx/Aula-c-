import {
  Award, BadgeCheck, Backpack, BookOpenCheck, Brain, CalendarCheck, CalendarDays, CircleDollarSign, Coffee, Coins, Crown, Flag, Flame, Gem, Globe,
  GraduationCap, Hammer, Handshake, Keyboard, Languages, Medal, Palette, PenLine, Rocket, Sandwich, ScrollText, Shield, ShoppingBag, Skull, Sparkles,
  Star, Swords, Target, Trash2, Trophy, Zap,
} from "lucide-react";

// desenho de cada conquista no mesmo traço dos ícones do site (o emoji muda de aparência em cada aparelho)
const ICONES = {
  "primeira-atividade": Medal, "nota-cem": BadgeCheck, "tres-100": Star, "codigo-limpo": Sparkles, "atividades-5": PenLine, "atividades-15": BookOpenCheck,
  "prova-mestre": GraduationCap, "prova-100": Target, "sequencia-3": Flame, "sequencia-7": Flame, "sequencia-14": Flame,
  "presencas-5": CalendarCheck, "presencas-15": CalendarDays, "cem-linhas": ScrollText, "combo-5": Zap, "combo-8": Rocket,
  "pontos-10": CircleDollarSign, "pontos-50": Coins, "pontos-100": Gem, "pontos-250": Crown, comprador: ShoppingBag, colecionador: Backpack,
  duelista: Swords, "duelista-3": Trophy, "dupla-imbativel": Handshake, "livre-pensador": Hammer, "primeira-pagina": Globe, poliglota: Languages,
  artista: Palette, "teclado-mestre": Keyboard, espartano: Shield, tesouro: Skull, "segredo-pirata": Skull, "segredo-sanduiche": Sandwich,
  "segredo-cafe": Coffee, "segredo-42": Sparkles, "segredo-rm": Trash2, "todos-segredos": Trophy, "campeao-torneio": Flag, autodidata: Brain,
};
export function IconeConquista({ id, size = 20 }) {
  const C = ICONES[id] || Award;
  return <span className="medalha" aria-hidden="true"><C size={size} strokeWidth={1.75} /></span>;
}
