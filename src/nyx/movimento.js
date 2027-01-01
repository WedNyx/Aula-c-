// Coreografia do Nyx: dada a reação e o tempo, devolve a posição do corpo e o rosto. Sem estado e sem sorteio.
const { sin, cos, abs, PI, exp } = Math;
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const suave = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mola = (t, f = 15, d = 6) => t < 0 ? 0 : exp(-d * t) * cos(f * t);      // balanço que vai morrendo
const volta = t => 1 - (1 - clamp(t)) ** 3;                                    // chega rápido e assenta
const salto = (t, a, d) => { const u = (t - a) / d; return u > 0 && u < 1 ? 4 * u * (1 - u) : 0; };
const pancada = (t, a) => t < a ? 0 : mola(t - a, 20, 8);                       // amassa ao cair

// pose usada, duração e, se vier, passos com outra pose [a partir de, pose]
export const REACOES = {
  acenar: { pose: 'acenando', dura: 3.2 }, explicar: { pose: 'acenando', dura: 4.2 }, pensar: { pose: 'pensando', dura: 4.2 }, comemorar: { pose: 'comemorando', dura: 3.2 },
  superfeliz: { pose: 'estrela', dura: 4 }, preocupar: { pose: 'preocupado', dura: 3.2 }, triste: { pose: 'triste', dura: 4.4 }, dormir: { pose: 'dormindo', dura: 5.6 },
  procurar: { pose: 'lupa', dura: 4 }, digitar: { pose: 'notebook', dura: 4.4 }, chegar: { pose: 'voando', dura: 3, passos: [[0, 'voando'], [.95, 'chegando']] }, sair: { pose: 'voando', dura: 2 },
  coracao: { pose: 'parado', dura: 3 }, girar: { pose: 'parado', dura: 1.5 }, tonto: { pose: 'parado', dura: 2.6 },
  analisar: { pose: 'pensando', dura: 1e6 }, cochilar: { pose: 'dormindo', dura: 1e6 }, // sem fim: só param com solta()
  susto: { pose: 'parado', dura: 2.2 }, sorrir: { pose: 'parado', dura: 2.6 },
};
const TROCA = .13; // tempo encolhendo antes de trocar de pose

export function posicao(r, t, T, fecha = null) {
  const R = REACOES[r], p = { pose: 'parado', x: 0, pulo: 0, estica: 0, inclina: 0, cabeca: 0, braco: [0, 0], orelha: 0, rosto: 'normal', olhaX: 0, olhaY: 0, fala: 0, giro: 0, some: 0, efeito: null, e: 0, sombra: 1 };
  // vida parada: respira, olha para os lados, mexe a orelha
  p.respira = sin(T * 2.1); p.inclina = 1.1 * sin(T * .9); p.cabeca = 1.5 * sin(T * 1.15 + .6);
  const o = T % 9; p.olhaX = 8 * (suave(3, 3.25, o) - suave(4.3, 4.5, o)) - 8 * (suave(6, 6.25, o) - suave(7.2, 7.4, o)); p.cabeca += p.olhaX * .25;
  p.orelha = 9 * (salto(T % 5.3, 2, .16) + salto(T % 5.3, 2.22, .16));
  if (!R) return p;
  const fim = R.dura, u = t - TROCA, sai = suave(fim - TROCA, fim, t), dentro = u >= 0;
  p.estica = t < TROCA ? -.16 * suave(0, TROCA, t) : .15 * mola(u, 17, 7) - .14 * sai;
  if (!dentro) { p.cabeca *= .3; if (fecha) p.pose = fecha; return p; }
  p.pose = R.pose; p.olhaX = 0; p.e = u; p.orelha *= .5;
  const viva = suave(0, .25, u) * (1 - suave(fim - .5, fim - .1, t));
  switch (r) {
    case 'acenar': p.braco[0] = (-9 + 17 * sin(u * 11)) * viva; p.cabeca = 4 * sin(u * 5.5) * viva; p.inclina = 2.5 * sin(u * 5.5 - .6) * viva; p.rosto = u > 1.55 && u < 2.25 ? 'piscadela' : 'sorrindo'; break;
    case 'explicar': p.braco[0] = (5 * sin(u * 3.4) + 6 * sin(u * 5.9)) * viva; p.cabeca = (3 * sin(u * 2.6) + 1.6 * sin(u * 7)) * viva; p.rosto = 'falando'; p.fala = viva * clamp(.15 + .5 * sin(u * 15) + .35 * sin(u * 8.7 + 1)) * suave(-.75, -.45, sin(u * 2.3 + .6)); p.olhaX = 6 * sin(u * 1.7); break;
    case 'analisar': case 'pensar': { const ideia = r === 'pensar' && u > 2.9; p.cabeca = ideia ? 5 * mola(u - 2.9) : 4 * sin(u * 1.6) * viva; p.rosto = ideia ? 'surpreso' : 'pensando'; p.olhaX = ideia ? 0 : 5 * sin(u * 1.9) - 3; p.pulo = ideia ? .28 * salto(u, 2.95, .34) : 0; p.estica += ideia ? -.08 * pancada(u, 3.29) : 0; p.orelha = ideia ? 14 * mola(u - 2.9) : p.orelha; p.efeito = ideia ? 'ideia' : 'reticencias'; p.e = ideia ? u - 2.9 : u; break; }
    case 'comemorar': { const s = [[0, .58, 1], [.68, .52, .8], [1.3, .46, .55], [1.86, .4, .3]]; let a = 0; for (const [i, d, h] of s) { p.pulo += h * salto(u, i, d); a += pancada(u, i + d) * h; } p.estica += -.13 * a; p.inclina = 6 * sin(u * 5.2) * viva; p.cabeca = 4 * sin(u * 5.2 - .7) * viva; p.braco = [(-10 + 15 * sin(u * 13)) * viva, (10 + 15 * sin(u * 13 + 1)) * viva]; p.rosto = 'alegria'; p.orelha = 10 * sin(u * 13) * viva; p.efeito = 'confete'; break; }
    case 'superfeliz': p.pulo = .6 * salto(u, .1, .5) + .4 * salto(u, .74, .44) + .2 * salto(u, 1.3, .36); p.estica += -.12 * (pancada(u, .6) + .7 * pancada(u, 1.18) + .4 * pancada(u, 1.66)); p.cabeca = 5 * sin(u * 3.6) * viva; p.inclina = 3.5 * sin(u * 3.6 - .5) * viva; p.rosto = u > 2.5 ? 'coracao' : 'estrela'; p.orelha = 8 * sin(u * 9) * viva; p.efeito = 'brilhos'; break;
    case 'preocupar': p.x = 2.6 * sin(u * 34) * (1 - suave(.25, .9, u)) + 1.1 * sin(u * 26) * viva; p.cabeca = 6 * sin(u * 4.6) * viva; p.rosto = 'preocupado'; p.orelha = -9 * viva; p.olhaX = 7 * sin(u * 4.6); p.efeito = 'suor'; break;
    case 'triste': p.respira = 1.5 * sin(u * 1.7); p.cabeca = (3 + 1.6 * sin(u * 1.7)) * viva; p.inclina = .8 * sin(u * 1.7); p.orelha = -15 * suave(0, .7, u); p.rosto = 'triste'; p.mole = suave(0, .6, u); break;
    case 'cochilar': case 'dormir': { const acorda = r === 'dormir' && u > 4.5; p.respira = 2.4 * sin(u * 1.9); p.estica += .018 * sin(u * 1.9); p.cabeca = acorda ? 4 * mola(u - 4.5) : 1.5 * sin(u * 1.9 - .6); p.inclina = 0; p.rosto = acorda ? 'surpreso' : u < .7 ? 'sonolento' : 'dormindo'; p.orelha = acorda ? 16 * mola(u - 4.5) : 10 * salto(u, 2.6, .18); p.efeito = acorda ? null : 'sono'; break; }
    case 'procurar': p.x = 20 * sin(u * 1.9) * viva; p.inclina = 4.5 * sin(u * 1.9) * viva; p.cabeca = 5 * sin(u * 1.9 - .5) * viva; p.rosto = u > 2.9 ? 'surpreso' : 'determinado'; p.olhaX = 9 * sin(u * 1.9 + .5); p.olhaY = 4; p.pulo = .2 * salto(u, 2.95, .3); p.efeito = u > 2.9 ? 'achou' : null; p.e = u - 2.9; break;
    case 'digitar': p.treme = viva; p.cabeca = 2 * sin(u * 2.2) * viva; p.rosto = u > 3.3 ? 'alegria' : 'determinado'; p.olhaX = 9 * ((u * .9) % 1 * 2 - 1) * (u < 3.3 ? 1 : 0); p.olhaY = 9; p.orelha = 5 * salto(u % 1.1, .4, .15); p.efeito = 'codigo'; break;
    case 'chegar': { const v = volta(u / .82); if (u < .82) { p.some = 1 - suave(.02, .22, u); p.x = -340 * (1 - v); p.pulo = .55 + .5 * sin(v * PI) - .25 * v; p.giro = -12 * (1 - v); p.inclina = 0; p.rosto = 'sorrindo'; p.efeito = 'rastro'; p.estica = .06 * (1 - v); } else { const w = u - .82; p.pose = w < .86 ? 'chegando' : 'parado'; p.pulo = .3 * (1 - clamp(w / .2) ** 2) + .32 * salto(w, .42, .42); p.estica += -.15 * (pancada(w, .2) + .7 * pancada(w, .84)); p.braco = [(-6 + 13 * sin(w * 12)) * viva, (6 + 13 * sin(w * 12 + .8)) * viva]; p.cabeca = 4 * sin(w * 6) * viva; p.rosto = 'sorrindo'; p.efeito = 'brilhos'; p.e = w; } break; }
    case 'sair': { const a = clamp(u / 1.5), k = a * a * a; p.x = -26 * suave(0, .3, u) * (1 - suave(.3, .5, u)) + 420 * k; p.pulo = .25 + .8 * k; p.giro = -14 * k; p.rosto = u < .7 ? 'piscadela' : 'sorrindo'; p.efeito = 'rastro'; p.estica = .1 * k; p.some = suave(.72, .98, a); break; }
    case 'coracao': p.rosto = 'coracao'; p.cabeca = 6 * sin(u * 3.4) * viva; p.inclina = 4 * sin(u * 3.4 - .5) * viva; p.orelha = 6 * sin(u * 7) * viva; p.efeito = 'coracoes'; break;
    case 'girar': p.giro = 360 * suave(.05, .95, u); p.pulo = .45 * salto(u, .05, .9); p.estica += -.1 * pancada(u, .95); p.rosto = 'sorrindo'; break;
    case 'tonto': p.cabeca = 9 * sin(u * 5.5) * viva; p.inclina = 6 * sin(u * 5.5 - .6) * viva; p.x = 5 * sin(u * 5.5 - 1) * viva; p.rosto = 'confuso'; p.orelha = 8 * sin(u * 9) * viva; break;
    case 'susto': p.rosto = 'surpreso'; p.pulo = .5 * salto(u, 0, .4); p.estica += -.1 * pancada(u, .4); p.orelha = 18 * mola(u, 20, 5); break;
    case 'sorrir': p.rosto = 'sorrindo'; p.cabeca = 5 * sin(u * 3) * viva; p.orelha = 9 * sin(u * 12) * (1 - suave(.3, .9, u)); break;
  }
  if (r === 'chegar') p.estica = u < .82 ? p.estica : p.estica - .14 * sai;
  return p;
}
