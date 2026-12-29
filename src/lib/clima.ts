// O clima de Brasília que a faixa de baixo já consulta, guardado num lugar só para o resto do site usar:
// a cor da barra de cima e o lembrete de água.

export interface ClimaAgora { temperature_2m?: number; apparent_temperature?: number; relative_humidity_2m?: number; weather_code?: number; is_day?: number }
export type Ceu = "limpo" | "nuvens" | "chuva";
export type Temperatura = "quente" | "ameno" | "frio";

export const QUENTE = 28; // °C de sensação térmica
export const FRIO = 17;
export const SECO = 30; // % de umidade do ar: daqui para baixo a Defesa Civil já pede atenção

export function ceuDoCodigo(codigo?: number): Ceu {
  if (codigo == null || codigo <= 1) return "limpo";
  return codigo >= 51 ? "chuva" : "nuvens";
}
export function sensacao(c?: ClimaAgora | null): number | null {
  const v = c?.apparent_temperature ?? c?.temperature_2m;
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}
export function umidade(c?: ClimaAgora | null): number | null {
  const v = c?.relative_humidity_2m;
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}
export function temperaturaDe(c?: ClimaAgora | null): Temperatura {
  const v = sensacao(c);
  return v == null ? "ameno" : v >= QUENTE ? "quente" : v <= FRIO ? "frio" : "ameno";
}

let atual: ClimaAgora | null = null;
const ouvintes = new Set<() => void>();
export function publicarClima(c: ClimaAgora | null): void {
  atual = c;
  const html = document.documentElement.dataset;
  if (c) {
    html.clima = `${c.is_day === 0 ? "noite" : "dia"}-${ceuDoCodigo(c.weather_code)}`;
    html.temperatura = temperaturaDe(c);
  } else { delete html.clima; delete html.temperatura; }
  ouvintes.forEach(f => f());
}
export const assinarClima = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };
export const climaAtual = (): ClimaAgora | null => atual;
