// Lua de verdade: a fase é calculada pela data, sem internet (a ideia veio do PRG System).
// Usa a posição média da lua e do sol mais os principais desvios (Meeus); o erro fica em torno de uma hora.
const CICLO = 29.530588853; // dias entre duas luas novas, em média
const J2000 = Date.UTC(2000, 0, 1, 12);
const DIA = 86_400_000;

export interface Fase { id: string; nome: string; frase: string }
export const FASES: Fase[] = [
  { id: "nova", nome: "Lua nova", frase: "Céu escuro: boa noite para começar um projeto do zero." },
  { id: "crescente", nome: "Lua crescente", frase: "Um fio de luz: todo programa grande começa com uma linha." },
  { id: "quarto-crescente", nome: "Quarto crescente", frase: "Meia lua subindo: o código começa a fazer sentido." },
  { id: "crescente-gibosa", nome: "Crescente gibosa", frase: "Quase cheia: falta pouco para tudo funcionar." },
  { id: "cheia", nome: "Lua cheia", frase: "Lua cheia: cuidado com lobisomens e bugs selvagens." },
  { id: "minguante-gibosa", nome: "Minguante gibosa", frase: "A luz começa a recuar: hora de revisar o que você aprendeu." },
  { id: "quarto-minguante", nome: "Quarto minguante", frase: "Meia lua descendo: organize o código antes da próxima jornada." },
  { id: "minguante", nome: "Lua minguante", frase: "Última luz: salve tudo e descanse, um novo ciclo vem aí." },
];

const sen = (graus: number) => Math.sin(graus * Math.PI / 180);
/** Quanto do ciclo já passou: 0 = nova, .25 = quarto crescente, .5 = cheia, .75 = quarto minguante. */
export function fracaoDoCiclo(ms: number): number {
  const T = (ms - J2000) / DIA / 36525;
  const D = 297.8501921 + 445267.1114034 * T, sol = 357.5291092 + 35999.0502909 * T, lua = 134.9633964 + 477198.8675055 * T;
  const angulo = D + 6.289 * sen(lua) - 2.1 * sen(sol) + 1.274 * sen(2 * D - lua) + 0.658 * sen(2 * D) + 0.214 * sen(2 * lua) + 0.11 * sen(D);
  return (((angulo / 360) % 1) + 1) % 1;
}
/** Quando a lua chega de novo a uma fração do ciclo, depois de `ms`. */
function proximaVez(alvo: number, ms: number): Date {
  let t = ms + (((alvo - fracaoDoCiclo(ms) + 1) % 1) || 1) * CICLO * DIA;
  for (let k = 0; k < 5; k++) {
    const falta = ((alvo - fracaoDoCiclo(t) + 1.5) % 1) - 0.5;
    t += falta * CICLO * DIA;
  }
  return new Date(t);
}

export interface InfoLua {
  fracao: number; iluminada: number; crescendo: boolean; fase: Fase; proximaCheia: Date;
  /** As próximas 4 fases principais, em ordem de data. */
  proximas: { fase: Fase; data: Date }[];
}

export function infoLua(data: Date = new Date()): InfoLua {
  const fracao = fracaoDoCiclo(data.getTime());
  const iluminada = (1 - Math.cos(2 * Math.PI * fracao)) / 2;
  // 8 fases; as principais (nova, quartos, cheia) valem cerca de 1 dia em volta do momento exato
  const perto = [0, 0.25, 0.5, 0.75, 1].findIndex(m => Math.abs(fracao - m) * CICLO <= 1);
  const i = perto >= 0 ? (perto * 2) % 8 : Math.floor(fracao * 4) * 2 + 1;
  const ate = (alvo: number) => proximaVez(alvo, data.getTime());
  const proximas = [0, 0.25, 0.5, 0.75].map(m => ({ fase: FASES[m * 8], data: ate(m) })).sort((a, b) => a.data.getTime() - b.data.getTime());
  return { fracao, iluminada, crescendo: fracao < 0.5, fase: FASES[i], proximaCheia: ate(0.5), proximas };
}

/** Caminho SVG da parte acesa num círculo de raio r em (0,0), como se vê no Brasil (crescente acesa à esquerda). */
export function caminhoIluminado(fracao: number, r: number): string {
  const k = Math.cos(2 * Math.PI * fracao); // 1 = nova, -1 = cheia
  const s = fracao < 0.5 ? 0 : 1; // lado aceso: 0 = esquerda
  const termo = k > 0 ? 1 - s : s;
  const f = (n: number) => +n.toFixed(2);
  return `M0 ${f(-r)} A${f(r)} ${f(r)} 0 0 ${s} 0 ${f(r)} A${f(Math.abs(k) * r)} ${f(r)} 0 0 ${termo} 0 ${f(-r)}Z`;
}
