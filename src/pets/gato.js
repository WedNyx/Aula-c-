// Gato: medidas de cada desenho e a coreografia de cada reação. Só conta, sem desenhar.
// Os desenhos ficam em public/pets/gato/, em 420x560, com as patas na mesma altura.
import { clamp, suave, pulso, mistura } from './contas.js';
const { sin, abs, PI, max } = Math, TAU = PI * 2;

// pontos: os mesmos lugares do corpo em todas as poses; é por eles que uma pose se transforma na outra.
// olhoE olhoD nariz orelhaE orelhaD queixo | patas E D | quadril E D | ombro E cotovelo D | rabo: raiz meio ponta | lombo | alto da cabeça | bochechas
const pontos = (...v) => v;

const POSES = {
  sentado: {
    fechado: true,
    pontos: pontos([145, 210], [240, 207], [193, 232], [80, 66], [298, 58], [193, 280], [168, 518], [230, 518], [75, 470], [290, 470], [125, 335], [240, 440], [298, 490], [342, 445], [318, 392], [268, 332], [180, 108], [65, 215], [318, 212]),
    cabeca: { eixo: [192, 292] }, orelhas: [[110, 140, 80, 66], [262, 135, 298, 58]],
    rabo: { linha: [[296, 490], [325, 480], [343, 447], [339, 415], [318, 393]], raio: 36 }, pecas: ['rabo'], sombra: [190, 150],
    olhos: [[139, 33, 184, 18, 234, -19, 198, 13, 1, 145, 210], [243, 32, 181, 20, 230, -19, 195, 11, -4, 236, 207]], placa: [198, 300, 336],
  },
  contente: {
    pontos: pontos([141, 203], [244, 200], [190, 222], [68, 76], [298, 68], [192, 282], [160, 518], [220, 518], [65, 470], [287, 470], [122, 335], [232, 440], [294, 492], [342, 455], [322, 405], [266, 332], [178, 113], [65, 213], [322, 208]),
    cabeca: { eixo: [190, 295] }, orelhas: [[102, 150, 68, 76], [262, 142, 298, 68]],
    rabo: { linha: [[290, 495], [322, 486], [343, 458], [340, 428], [320, 406]], raio: 36 }, pecas: ['rabo'], sombra: [185, 150], placa: [193, 300, 336],
  },
  miando: {
    pontos: pontos([128, 196], [218, 196], [168, 205], [72, 76], [275, 70], [170, 284], [145, 518], [205, 518], [78, 470], [276, 462], [115, 335], [222, 440], [288, 466], [345, 438], [325, 386], [250, 332], [170, 112], [58, 212], [298, 205]),
    cabeca: { eixo: [172, 296] }, orelhas: [[105, 148, 72, 76], [240, 142, 275, 70]],
    rabo: { linha: [[286, 466], [322, 460], [346, 436], [342, 407], [324, 388]], raio: 36 }, pecas: ['rabo'], sombra: [180, 145], placa: [176, 300, 340],
  },
  lambendo: {
    pontos: pontos([152, 250], [238, 236], [195, 277], [92, 86], [265, 58], [200, 300], [170, 515], [237, 515], [128, 470], [328, 450], [150, 370], [245, 440], [318, 490], [300, 512], [272, 520], [305, 340], [190, 112], [112, 238], [335, 208]),
    cabeca: { eixo: [246, 312] }, orelhas: [[125, 155, 92, 86], [270, 138, 265, 58]], sombra: [225, 130],
  },
  espreguica: {
    empina: true,
    pontos: pontos([125, 344], [203, 352], [152, 360], [116, 236], [290, 256], [155, 405], [95, 515], [170, 520], [85, 480], [345, 380], [105, 445], [240, 480], [300, 178], [330, 95], [232, 78], [255, 192], [185, 282], [85, 375], [272, 398]),
    cabeca: { c: [180, 340], r: [170, 140], eixo: [195, 410] }, orelhas: [[125, 310, 116, 236], [262, 325, 290, 256]],
    rabo: { linha: [[300, 180], [322, 140], [325, 95], [303, 58], [265, 55], [230, 78]], raio: 42 }, sombra: [215, 160],
  },
  cacando: {
    rebola: [250, 500],
    pontos: pontos([137, 421], [221, 421], [178, 455], [94, 272], [276, 272], [180, 478], [105, 515], [240, 515], [85, 490], [312, 400], [95, 480], [262, 488], [285, 240], [335, 165], [235, 150], [225, 246], [182, 304], [74, 404], [308, 398]),
    cabeca: { c: [180, 380], r: [400, 400], eixo: [182, 465] }, orelhas: [[118, 345, 94, 272], [252, 345, 276, 272]],
    rabo: { linha: [[272, 238], [310, 212], [334, 172], [318, 125], [282, 108], [245, 130]], raio: 40 }, pecas: ['cabeca'], sombra: [200, 150],
    olhos: [[137, 27, 399, 10, 443, -14, 424, 0, 0, 142, 421], [223, 28, 400, 10, 443, -14, 424, 0, 0, 219, 421]],
  },
  dormindo: {
    molda: 0.3,
    pontos: pontos([135, 448], [205, 408], [178, 453], [40, 400], [215, 285], [182, 470], [80, 495], [130, 500], [62, 455], [385, 440], [78, 360], [205, 450], [378, 480], [280, 505], [150, 500], [335, 322], [130, 325], [92, 440], [255, 365]),
    cabeca: { c: [150, 385], r: [150, 140], eixo: [185, 470] }, orelhas: [[85, 412, 40, 400], [198, 345, 215, 285]],
    rabo: { linha: [[378, 478], [330, 505], [265, 508], [205, 503], [150, 497]], raio: 30 }, sombra: [215, 180], dorso: [300, 420, 190],
  },
  triste: {
    fechado: true,
    pontos: pontos([162, 290], [250, 280], [203, 318], [75, 256], [345, 216], [205, 342], [185, 515], [240, 515], [138, 480], [318, 470], [145, 392], [262, 440], [332, 472], [346, 500], [285, 510], [300, 365], [215, 145], [102, 296], [322, 268]),
    cabeca: { eixo: [216, 348] }, orelhas: [[120, 228, 75, 256], [292, 205, 345, 216]],
    rabo: { linha: [[335, 470], [345, 498], [322, 518], [285, 512]], raio: 24 }, sombra: [235, 130], placa: [219, 350, 378],
    olhos: [[160, 26, 264, 8, 309, -10, 303, -8, -3, 166, 290], [250, 31, 257, 6, 300, -12, 293, -10, -4, 246, 279]],
  },
};

const REACOES = [
  { id: 'carinho', nome: 'Carinho', dura: 4 }, { id: 'miar', nome: 'Miar', dura: 2.9 }, { id: 'banho', nome: 'Tomar banho', dura: 5 },
  { id: 'espreguicar', nome: 'Espreguiçar', dura: 4.4 }, { id: 'cacar', nome: 'Caçar a luz', dura: 5.4 }, { id: 'comemorar', nome: 'Comemorar', dura: 3.7 },
  { id: 'dormir', nome: 'Dormir', dura: 7 }, { id: 'triste', nome: 'Triste', dura: 5.6 },
];
// [quando começa a se transformar, pose, quanto demora]
const CAMINHO = {
  carinho: [[0.2, 'contente', 0.3], [3.5, 'sentado', 0.3]],
  miar: [[0.3, 'miando', 0.2], [1.2, 'sentado', 0.2], [1.52, 'miando', 0.18], [2.15, 'sentado', 0.26]],
  banho: [[0.25, 'lambendo', 0.42], [4.35, 'sentado', 0.42]],
  espreguicar: [[0.35, 'espreguica', 0.55], [3.3, 'sentado', 0.6]],
  cacar: [[0.95, 'cacando', 0.45], [3.02, 'contente', 0.4], [4.95, 'sentado', 0.3]],
  comemorar: [[0.3, 'miando', 0.18], [2.75, 'contente', 0.24], [3.3, 'sentado', 0.3]],
  dormir: [[0.9, 'dormindo', 0.5], [5.9, 'sentado', 0.5]],
  triste: [[0.3, 'triste', 0.8], [4.6, 'sentado', 0.7]],
};

// a luzinha que ele caça
const luz = t => {
  const some = suave(3.3, 3.42, t); if (t < 0.1 || some >= 1) return null;
  const para = suave(2.1, 2.5, t), x = mistura(210 + 185 * sin(t * 2.5 - 0.5), 196, para), y = mistura(500 - 120 * abs(sin(t * 2.5 + 0.6)) * (1 - suave(0.8, 1.3, t)), 545, suave(1.2, 1.6, t));
  return { x: x + 1.5 * sin(t * 31), y, o: suave(0.1, 0.3, t) * (1 - some) };
};

const piscada = T => { const p = T % 4.3; if (p < 0.24) return sin(p / 0.24 * PI); return p > 0.36 && p < 0.54 && Math.floor(T / 4.3) % 3 === 1 ? sin((p - 0.36) / 0.18 * PI) : 0; };
// orelha: dois tremeliques rápidos, de vez em quando, uma de cada vez
const treme = (T, cada, em) => { const o = T % cada - em; return o > 0 && o < 0.42 ? sin(o / 0.42 * PI * 4) * sin(o / 0.42 * PI) : 0; };

function posicao(acao, t, T) {
  const ol = T % 8.2;
  const p = {
    de: 'sentado', para: 'sentado', u: 1, x: 0, pulo: 0, aperta: 0, gira: 0, cabeca: 1.5 * sin(T * 0.85), cabX: 0, cabY: 0, orelhaE: -14 * treme(T, 6.1, 2.2), orelhaD: 14 * treme(T, 7.7, 5),
    rabo: 15 * sin(T * 1.55), raboFase: 1.5, respira: sin(T * TAU / 3.2), pisca: piscada(T + 2), empina: 0, membro: 0, olhoX: 4.5 * (pulso(ol, 1.6, 1.75, 2.9, 3.05) - pulso(ol, 5, 5.15, 6.3, 6.45)), olhoY: 0, pupila: 0,
    rebola: 0, coracao: 0, sono: 0, miado: -1, confete: -1, brilho: -1, luz: null,
  };
  const caminho = CAMINHO[acao]; if (!caminho) return p;
  for (const [a, pose, d] of caminho) if (t >= a) { p.de = p.para; p.para = pose; p.u = clamp((t - a) / d); }
  const dura = REACOES.find(r => r.id === acao).dura, f = suave(0, 0.3, t) * (1 - suave(dura - 0.3, dura, t)), m = (k, v, g = f) => { p[k] = mistura(p[k], v, g); };
  // cada troca de pose: abaixa antes, estica no meio e assenta no fim
  for (const [a, , d] of caminho) p.aperta += 0.5 * pulso(t, a - 0.16, a - 0.02, a + d * 0.15, a + d * 0.45) - 0.28 * pulso(t, a + d * 0.3, a + d * 0.55, a + d * 0.7, a + d) + 0.3 * pulso(t, a + d * 0.85, a + d + 0.05, a + d + 0.08, a + d + 0.28);
  m('olhoX', 0);

  if (acao === 'carinho') { // esfrega a cabeça na mão e ronrona
    const r = pulso(t, 0.5, 0.9, 3, 3.45), w = (t - 0.5) * 2.5;
    p.pisca = max(p.pisca, pulso(t, 0.06, 0.22, 0.4, 0.55), pulso(t, 3.45, 3.52, 3.72, 3.95)); p.cabeca += r * 11 * sin(w); p.cabX = r * 9 * sin(w - 0.3); p.cabY = r * (5 + 5 * abs(sin(w)));
    p.gira = r * 1.5 * sin(w - 0.5); p.x = r * 0.7 * sin(t * 62); m('rabo', 20 * sin(t * 3)); m('orelhaE', -9); m('orelhaD', 9); p.coracao = pulso(t, 0.6, 1, 3, 3.6);
  }
  if (acao === 'miar') { // dois miados: levanta o queixo e joga a voz para a frente
    const v = pulso(t, 0.45, 0.58, 1.05, 1.3) + 0.85 * pulso(t, 1.66, 1.76, 2, 2.25);
    p.cabeca += -5 * v; p.cabY -= 6 * v; p.aperta -= 0.28 * v; p.x = 0.8 * v * sin(t * 50); m('orelhaE', 7 * v); m('orelhaD', -7 * v); m('rabo', 14 * sin(t * 4)); p.miado = t; p.pisca = pulso(t, 0.14, 0.24, 0.3, 0.4);
  }
  if (acao === 'banho') { // lambidas ritmadas, com uma pausa no meio
    const r = pulso(t, 0.75, 0.95, 2.2, 2.4) + pulso(t, 2.7, 2.9, 4, 4.3), w = (t - 0.75) * TAU * 1.75;
    p.pisca = max(pulso(t, 0.1, 0.3, 0.55, 0.7), pulso(t, 4.3, 4.45, 4.72, 4.9)); p.cabeca += r * 4.2 * sin(w); p.cabY = r * (6 * sin(w) - 2); p.cabX = r * 3.5 * sin(w + 1.1); p.gira = 0.8 * r * sin(w - 0.6); m('orelhaE', 4 * sin(w) * r); m('orelhaD', -4 * sin(w) * r);
  }
  if (acao === 'espreguicar') { // afunda a frente, empina atrás, segura tremendo e solta
    const s = pulso(t, 0.85, 1.7, 2.75, 3.25);
    p.pisca = max(pulso(t, 0.1, 0.3, 0.6, 0.8), pulso(t, 3.25, 3.4, 3.85, 4.1)); p.empina = s; p.x = 0.9 * sin(t * 48) * pulso(t, 1.6, 1.9, 2.4, 2.7); p.cabeca = -5 * s + 1.5 * sin(t * 2); p.cabY = 7 * s; m('rabo', 9 * sin(t * 2.6) - 8 * s); m('orelhaE', -8 * s); m('orelhaD', 8 * s);
  }
  if (acao === 'cacar') { // vê a luz, abaixa, rebola e dá o bote
    const l = luz(t), rb = pulso(t, 1.9, 2.25, 2.75, 2.9), bote = (t - 3) / 0.46, seg = f * (1 - suave(2.95, 3.05, t)); p.luz = l; p.pisca = pulso(t, 2.94, 3.02, 3.4, 3.5);
    if (l) { m('olhoX', clamp((l.x - 195) * 0.045, -7, 7), seg); m('olhoY', clamp((l.y - 330) * 0.03, -3, 5), seg); p.cabeca = mistura(p.cabeca, clamp((l.x - 195) * 0.045, -8, 8), seg); p.cabX = seg * clamp((l.x - 195) * 0.035, -7, 7); }
    p.pupila = seg * 0.9; p.rebola = rb * sin(t * 21); m('rabo', 20 * sin(t * (t < 2 ? 3 : 7)), seg); p.aperta += 0.55 * suave(1.5, 2.3, t) * (1 - suave(2.98, 3.06, t)); m('orelhaE', 5, seg); m('orelhaD', -5, seg);
    if (bote > 0 && bote < 1) { p.pulo = 4 * bote * (1 - bote) * 105; p.aperta -= 0.75 * sin(bote * PI); } p.aperta += 0.95 * pulso(t, 3.42, 3.5, 3.54, 3.85); p.brilho = t - 3.42; if (t > 3.5) { p.cabeca += 5 * sin((t - 3.5) * 3) * pulso(t, 3.6, 3.9, 4.7, 4.95); m('rabo', 24 * sin(t * 5), pulso(t, 3.5, 3.8, 4.8, 5.1)); }
    p.pisca = max(p.pisca, pulso(t, 4.9, 4.96, 5.16, 5.35));
  }
  if (acao === 'comemorar') { // três pulos de alegria
    for (const [s, h] of [[0.42, 70], [1.14, 105], [1.86, 80]]) { const u = (t - s) / 0.52; if (u > 0 && u < 1) { p.pulo = 4 * u * (1 - u) * h; p.aperta -= 0.5 * sin(u * PI); } p.aperta += 0.75 * pulso(t, s - 0.16, s - 0.05, s, s + 0.08) + 0.7 * pulso(t, s + 0.48, s + 0.54, s + 0.57, s + 0.7); }
    const a = pulso(t, 0.4, 0.6, 2.3, 2.6); p.gira = 5 * sin((t - 0.42) * PI / 0.72) * a; p.cabeca += -4 * a; m('rabo', 30 * sin(t * 11)); m('orelhaE', -6 * sin(t * 9) * a); m('orelhaD', 6 * sin(t * 9) * a); p.confete = t - 0.5; p.pisca = max(pulso(t, 0.14, 0.24, 0.3, 0.4), pulso(t, 2.66, 2.74, 2.85, 3), pulso(t, 3.25, 3.32, 3.5, 3.68));
  }
  if (acao === 'dormir') { // os olhos pesam, ele se enrola e respira fundo
    p.pisca = max(p.pisca * (t < 0.1 ? 1 : 0), 0.75 * pulso(t, 0.05, 0.3, 0.4, 0.55), suave(0.55, 0.85, t) * (1 - suave(6.45, 6.8, t))); m('cabY', 6 * pulso(t, 0.1, 0.8, 1, 1.4)); m('respira', 1.5 * sin((t - 1.5) * TAU / 2.5)); p.sono = pulso(t, 1.9, 2.4, 5.4, 5.9);
    m('rabo', 7 * sin(t * 1.3)); m('cabeca', 0.8 * sin((t - 1.5) * TAU / 2.5)); p.orelhaE = 0; p.orelhaD = 16 * treme(t, 9, 3.7); p.aperta += 0.35 * pulso(t, 6.5, 6.6, 6.65, 6.9) - 0.25 * pulso(t, 6.6, 6.75, 6.8, 7);
  }
  if (acao === 'triste') { // baixa a cabeça, as orelhas caem, suspira e pisca devagar
    const s = pulso(t, 2.5, 3, 3.1, 3.9); m('cabeca', 1.6 * sin(t * 1.1)); m('cabY', 2 - 4 * s); m('respira', 1.2 * sin(t * 1.7) + 1.6 * s); m('rabo', 6 * sin(t * 1.4)); p.orelhaE = p.orelhaD = 0; p.pisca = max(pulso(t, 0.25, 0.5, 0.6, 0.85), pulso(t, 1.7, 1.95, 2.05, 2.35), pulso(t, 3.5, 3.8, 3.95, 4.25), pulso(t, 4.75, 4.9, 5.05, 5.3)); m('olhoX', -3 * pulso(t, 1.1, 1.4, 3, 3.4)); m('olhoY', 2.5);
    p.aperta = 0.4 * p.aperta + 0.1 * f;
  }
  return p;
}

// o que ele faz em cada situação da aula, e o que aparece escrito
const TOQUES = [
  ['carinho', 'Ele adorou o carinho!'], ['miar', 'Miau!'], ['banho', 'Hora do banho de gato!'], ['espreguicar', 'Ele deu aquela espreguiçada!'],
];
const SITUACOES = {
  special: 'cacar', complete: 'comemorar', success: 'comemorar', error: 'miar', help: 'miar', 'mood:otimo': 'comemorar', 'mood:feliz': 'comemorar', 'mood:bem': 'carinho', 'mood:calmo': 'carinho',
  'mood:neutro': 'banho', 'mood:curioso': 'cacar', 'mood:ansioso': 'carinho', 'mood:cansado': 'dormir', 'mood:confuso': 'miar', 'mood:triste': 'triste', 'mood:dificil': 'triste',
};

export const GATO = { id: 'gato', poses: POSES, reacoes: REACOES, posicao, toques: TOQUES, situacoes: SITUACOES, sozinho: ['banho', 'espreguicar'], voz: [[0.45, 1.25], [1.66, 2.25]] };
