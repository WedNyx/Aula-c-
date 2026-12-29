// Temas do site. O aluno guarda o dele no perfil (campo "theme"); o professor, neste aparelho.
// As cores saem de --giro/--sat (src/tokens.css) e a imagem de fundo de --tema-pc/--tema-cel.
import { hexToRgb } from "./colors.ts";

export interface Tema { id: string; nome: string; descricao: string; mini: string }
const foto = (id: string) => `url(/temas/${id}-mini.webp) center / cover`;
export const TEMAS: Tema[] = [
  { id: "dark", nome: "Noite lunar", descricao: "O tema da plataforma, com a lua de hoje no céu", mini: "url(/temas/lunar.svg) 80% 20% / cover" },
  { id: "sonhos", nome: "Estrelinhas sonhadoras", descricao: "Estrelas sorridentes em nuvens roxas", mini: foto("sonhos") },
  { id: "algodao", nome: "Nuvens de algodão", descricao: "Pôr do sol cor-de-rosa", mini: foto("algodao") },
  { id: "lua", nome: "Lua cheia", descricao: "Noite azul com nuvens escuras", mini: foto("lua") },
  { id: "carmesim", nome: "Céu carmesim", descricao: "Horizonte vermelho sobre o campo", mini: foto("carmesim") },
  { id: "celestial", nome: "Grimório celestial", descricao: "Anil com constelações douradas", mini: "url(/temas/celestial.svg) center / 200px auto, linear-gradient(160deg, #1b1446, #2a1650)" },
  { id: "prisma", nome: "Prisma", descricao: "Um feixe de luz que vira arco-íris", mini: foto("prisma") },
  { id: "floresta", nome: "Floresta encantada", descricao: "Árvores antigas e cogumelos que brilham", mini: foto("floresta") },
  { id: "mar", nome: "Fundo do mar", descricao: "Ruínas submersas e corais", mini: foto("mar") },
  { id: "taverna", nome: "Taverna", descricao: "Lareira acesa, velas e lanternas", mini: foto("taverna") },
  { id: "sombrio", nome: "Sombrio", descricao: "Castelo sob a lua vermelha", mini: foto("sombrio") },
  { id: "classico", nome: "Noite clássica", descricao: "Escuro e liso, o mais leve de todos", mini: "radial-gradient(ellipse at 85% 0%, #322044 0%, transparent 60%), #100d1c" },
];
const COM_IMAGEM = new Set(TEMAS.map(t => t.id).filter(id => id !== "dark"));

/** Matiz (graus) e intensidade de uma cor no espaço OKLCH, o mesmo que a paleta usa. */
export function matizDe(hex: string): { matiz: number; croma: number } {
  const [r, g, b] = hexToRgb(hex).map(v => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { matiz: (Math.atan2(B, A) * 180 / Math.PI + 360) % 360, croma: Math.hypot(A, B) };
}

let aplicado = "dark";
const ouvintes = new Set<() => void>();
export const assinarTema = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };
export const temaAplicado = (): string => aplicado;

/** Baixa a imagem do tema antes da troca, para o fundo não piscar vazio (espera no máximo 1,2 s). */
export function prepararTema(id: string): Promise<unknown> {
  if (!COM_IMAGEM.has(id) || id === "classico") return Promise.resolve();
  const img = new Image();
  img.src = id === "celestial" ? "/temas/celestial.svg" : `/temas/${id}-${innerWidth / innerHeight <= 4 / 5 ? "cel" : "pc"}.webp`;
  return Promise.race([img.decode().catch(() => null), new Promise(r => setTimeout(r, 1200))]);
}

/** Veste a página inteira com um tema: id da lista ou uma cor "#rrggbb" (que pinta também cartões e botões). */
export function aplicarTema(tema?: string | null): void {
  const { dataset, style } = document.documentElement;
  aplicado = tema || "dark";
  ouvintes.forEach(f => f());
  if (tema && COM_IMAGEM.has(tema)) dataset.tema = tema; else if (tema === "light") dataset.tema = "claro"; else delete dataset.tema;
  const vars = ["--giro", "--sat", "--cartao-giro", "--cartao-sat"];
  if (tema && /^#[0-9a-f]{6}/i.test(tema)) {
    const { matiz, croma } = matizDe(tema.slice(0, 7));
    const giro = String(Math.round(matiz - 296)), sat = String(Math.min(1.1, +(croma / 0.13).toFixed(2)));
    [giro, sat, giro, sat].forEach((v, i) => style.setProperty(vars[i], v));
  } else vars.forEach(v => style.removeProperty(v));
}
