// Coreografia das reações: recebe o tempo e devolve a posição do corpo. Só conta, sem desenhar.
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const suave = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const { sin, abs, PI } = Math, TAU = PI * 2;
const mistura = (a, b, f) => a + (b - a) * f;
// sobe de a até b, segura, e desce de c até d
export const pulso = (t, a, b, c, d) => suave(a, b, t) * (1 - suave(c, d, t));
const estala = x => { const t = clamp(x) - 1, c = 1.5; return 1 + (c + 1) * t ** 3 + c * t ** 2; };

export const DURACAO = { acenar: 3.4, sorrir: 2.8, pensar: 3.8, comemorar: 3.2, feliz: 3.6, cochilar: 4.8, triste: 4.8 };

const piscada = T => {
  const p = T % 3.3;
  if (p < 0.22) return sin(p / 0.22 * PI);
  return p > 0.34 && p < 0.5 && Math.floor(T / 3.3) % 3 === 1 ? sin((p - 0.34) / 0.16 * PI) : 0;
};

/** t: segundos desde o começo da reação; T: relógio geral (respiração, piscada). */
export function posicao(reacao, t, T, deperto = false) {
  const olhar = T % 7;
  const p = {
    pose: 'parada', some: 0, estica: 0, zoom: 1, brilho: -1, confete: -1, lagrimas: 0, sono: 0, ideia: 0, mao: 0,
    respira: sin(T * TAU / 3.6), cabeca: 1.3 * sin(T * 0.9), inclina: 0.5 * sin(T * 0.62), pisca: piscada(T + 1.4),
    olhoX: 2.6 * (pulso(olhar, 1.8, 2, 3, 3.2) - pulso(olhar, 4.4, 4.6, 5.5, 5.7)), olhoY: 0, pulo: 0, aperta: 0, boca: 0,
  };
  // boca: 0 a da pose, 1 meio aberta (logo antes e logo depois de uma pose de boca aberta), 2 séria
  const meiaBoca = (abre, volta) => { if ((t >= abre - 0.1 && t < abre) || (t >= volta && t < volta + 0.12)) p.boca = 1; };
  const fecha = (...v) => { p.pisca = Math.max(p.pisca, ...v); };

  if (reacao === 'acenar') {
    const na = t >= 0.3 && t < 2.95; if (na) p.pose = 'acenando';
    meiaBoca(0.3, 2.95); if (t >= 1.75 && t < 2.95) p.boca = 1;
    p.aperta = 0.7 * pulso(t, 0, 0.17, 0.22, 0.32) - 0.65 * pulso(t, 0.28, 0.3, 0.38, 0.58) + 0.18 * pulso(t, 0.54, 0.64, 0.67, 0.84) + 0.6 * pulso(t, 2.92, 2.96, 3, 3.2);
    p.mao = sin((t - 0.45) * TAU * 1.9) * pulso(t, 0.42, 0.62, 2.55, 2.85);
    p.cabeca += na ? 1.8 * sin((t - 0.55) * TAU * 0.95) * pulso(t, 0.4, 0.7, 2.5, 2.9) : -3 * suave(0, 0.28, t) * (1 - suave(3, 3.3, t));
    fecha(pulso(t, 0.18, 0.26, 0.32, 0.4), pulso(t, 2.85, 2.93, 3, 3.1));
  }
  if (reacao === 'comemorar') {
    let aperta = 0;
    for (const s of [0.36, 1.11, 1.86]) {
      const u = (t - s) / 0.55; if (u > 0 && u < 1) p.pulo = Math.max(p.pulo, 4 * u * (1 - u));
      aperta += pulso(t, s - 0.22, s - 0.06, s - 0.03, s + 0.07) - 0.55 * pulso(t, s, s + 0.1, s + 0.16, s + 0.3) + 0.65 * pulso(t, s + 0.5, s + 0.57, s + 0.6, s + 0.72);
    }
    const na = t >= 0.36 && t < 2.66; if (na) p.pose = 'comemorando';
    meiaBoca(0.36, 2.66);
    p.aperta = clamp(aperta + 0.5 * pulso(t, 2.62, 2.67, 2.72, 2.95), -0.6, 1);
    p.mao = sin(t * TAU * 3.2) * pulso(t, 0.4, 0.55, 2.4, 2.6); p.cabeca = na ? 1.6 * sin(t * 8.4) : 0; p.confete = t - 0.42;
    fecha(pulso(t, 0.18, 0.3, 0.36, 0.42), pulso(t, 2.6, 2.66, 2.72, 2.86));
  }
  if (reacao === 'sorrir') {
    if (t >= 0.24 && t < 2.45) { p.pose = 'sorrindo'; p.cabeca += 2.4 * pulso(t, 0.3, 0.6, 1.9, 2.3); }
    p.aperta = 0.6 * pulso(t, 0, 0.12, 0.18, 0.28) - 0.65 * pulso(t, 0.23, 0.24, 0.3, 0.5) + 0.2 * pulso(t, 0.42, 0.55, 0.56, 0.72)
      + 0.3 * pulso(t, 0.95, 1.05, 1.08, 1.25) + 0.3 * pulso(t, 1.4, 1.5, 1.53, 1.7) + 0.45 * pulso(t, 2.43, 2.46, 2.5, 2.7);
    meiaBoca(0.24, 2.45); p.brilho = t - 0.34; fecha(pulso(t, 0.1, 0.2, 0.26, 0.3), pulso(t, 2.38, 2.44, 2.5, 2.66));
  }
  if (reacao === 'pensar') {
    const olha = suave(0, 0.2, t) * (1 - suave(3.45, 3.7, t));
    if (t >= 0.32 && t < 3.45) { p.pose = 'pensando'; p.inclina = 2.2 * sin((t - 0.32) * 1.9); }
    if (t >= 0.2 && t < 3.6) p.boca = 2;
    p.ideia = suave(0.3, 0.9, t) * (1 - suave(3, 3.45, t));
    p.aperta = 0.55 * pulso(t, 0, 0.16, 0.24, 0.34) - 0.45 * pulso(t, 0.31, 0.32, 0.38, 0.58) + 0.16 * pulso(t, 0.5, 0.64, 0.66, 0.82) + 0.4 * pulso(t, 3.43, 3.46, 3.5, 3.7);
    p.olhoX = mistura(p.olhoX, 3, olha); p.olhoY = -2.4 * olha; fecha(pulso(t, 0.24, 0.3, 0.34, 0.4), pulso(t, 3.4, 3.44, 3.48, 3.6));
  }
  if (reacao === 'cochilar') {
    if (t >= 1.05 && t < 4.1) { p.pose = 'cochilando'; p.inclina = 1.8 * sin((t - 1.05) * 1.7); }
    else p.cabeca += 7 * (t < 2 ? suave(0.2, 1.05, t) : 1 - suave(4.1, 4.45, t));
    fecha(pulso(t, 0.2, 0.45, 0.5, 0.7) * 0.8, t < 1.05 ? suave(0.75, 0.98, t) : 1 - suave(4.3, 4.5, t));
    if (t >= 0.35 && t < 4.4) p.boca = 2;
    p.respira = 2 * sin(t * TAU / 2.6); p.sono = pulso(t, 1.3, 1.8, 3.7, 4.1);
    p.aperta = 0.45 * suave(0.3, 1.05, t) * (t < 1.05 ? 1 : 0) - 0.3 * pulso(t, 1.04, 1.05, 1.12, 1.4) + 0.35 * pulso(t, 4.08, 4.11, 4.15, 4.4);
  }
  if (reacao === 'feliz') {
    const na = t >= 0.34 && t < 3.1; if (na) p.pose = 'feliz';
    meiaBoca(0.34, 3.1);
    fecha(pulso(t, 0.14, 0.24, 0.34, 0.4), pulso(t, 3, 3.08, 3.14, 3.3));
    p.aperta = suave(0.02, 0.24, t) * (t < 0.34 ? 1 : 0) + 0.7 * pulso(t, 3.08, 3.11, 3.15, 3.4);
    if (na && deperto) {
      const v = pulso(t, 0.5, 0.75, 2.6, 3);
      p.zoom = (0.8 + 0.2 * estala((t - 0.34) / 0.38) + 0.025 * pulso(t, 0.8, 2.4, 2.5, 2.85)) * (1 - 0.2 * suave(2.88, 3.1, t));
      p.aperta = 0; p.estica = 0.02 * abs(sin(t * 8.5)) * v; p.inclina = 0.6 * sin(t * 8.5) * v; p.some = suave(2.86, 3.08, t);
    } else if (na) {
      const v = pulso(t, 0.42, 0.6, 2.75, 3), q = abs(sin(t * TAU * 1.15));
      p.zoom = 0.86 + 0.14 * estala((t - 0.34) / 0.38); p.pulo = 0.34 * q * v; p.inclina = 2.4 * sin(t * TAU * 1.15) * v;
      p.aperta = 0.32 * (1 - suave(0, 0.35, q)) * v - 0.45 * pulso(t, 0.33, 0.34, 0.4, 0.6);
    }
    if (deperto && t >= 3.1) p.some = 1 - suave(3.1, 3.26, t);
    p.confete = t - 0.4; p.brilho = t - 0.45;
  }
  if (reacao === 'triste') {
    // sentar e levantar mudam demais a silhueta: some e reaparece na troca
    p.some = pulso(t, 0.74, 0.9, 0.9, 1.08) + pulso(t, 4.02, 4.2, 4.2, 4.42);
    if (t >= 0.9 && t < 4.2) {
      const soluco = pulso(t, 2.1, 2.18, 2.22, 2.32) + pulso(t, 2.38, 2.46, 2.5, 2.62);
      p.pose = 'triste'; p.respira = 0; p.inclina = 1.1 * sin(t * 1.4); p.lagrimas = pulso(t, 1.4, 1.7, 3.8, 4.15);
      p.estica = 0.12 * (1 - suave(0.9, 1.3, t)) - 0.04 * pulso(t, 1.2, 1.34, 1.38, 1.6) + 0.008 * sin(t * TAU / 2.4) + 0.014 * soluco;
    } else {
      const e = t < 0.9 ? suave(0, 0.85, t) : 1 - suave(4.2, 4.7, t);
      p.cabeca += 8 * e; p.aperta = 0.9 * e; fecha(e > 0.55 ? suave(0.5, 0.85, e) : e * 0.5); p.olhoX = 0; p.olhoY = 2 * e; if (e > 0.1) p.boca = 2;
    }
  }
  return p;
}
