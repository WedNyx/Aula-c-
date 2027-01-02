// Cachorro: medidas de cada desenho e a coreografia de cada reação. Só conta, sem desenhar.
// Os desenhos ficam em public/pets/cachorro/, em 420x560, com as patas na mesma altura.
import { clamp, suave, pulso, mistura } from './contas.js';
const { sin, cos, abs, PI, max } = Math, TAU = PI * 2;

// pontos: os mesmos lugares do corpo em todas as poses; é por eles que uma pose se transforma na outra.
// olhoE olhoD nariz orelhaE orelhaD queixo | patas E D | quadril E D | ombro E D | rabo: raiz meio ponta | lado das orelhas E D | alto da cabeça | medalha | lombo
const pontos = (...v) => v;

const POSES = {
  sentado: {
    fechado: true,
    pontos: pontos([160, 143], [254, 133], [213, 180], [110, 240], [313, 226], [213, 236], [175, 522], [247, 522], [82, 455], [318, 450], [125, 320], [296, 320], [318, 490], [358, 450], [338, 385], [54, 170], [357, 148], [208, 42], [211, 296], [300, 400]),
    cabeca: { eixo: [212, 262] }, orelhas: [[100, 95, 100, 238, 24], [312, 90, 318, 225, 24]],
    rabo: { linha: [[316, 490], [340, 476], [356, 450], [356, 415], [338, 386]], raio: 30 }, pecas: ['rabo'], sombra: [200, 150],
    olhos: [[160, 26, 117, 20, 168, -19, 146, 9, -3, 166, 143], [254, 25, 108, 20, 158, -19, 136, 8, -3, 249, 133]], placa: [211, 262, 296],
  },
  contente: {
    pontos: pontos([154, 140], [250, 132], [207, 163], [105, 242], [304, 230], [205, 236], [168, 522], [240, 522], [74, 455], [314, 450], [120, 312], [286, 312], [310, 495], [358, 455], [345, 397], [53, 175], [347, 155], [202, 46], [204, 296], [292, 400]),
    cabeca: { eixo: [204, 262] }, orelhas: [[97, 98, 97, 236, 24], [303, 90, 306, 226, 22]],
    rabo: { linha: [[306, 496], [335, 484], [354, 458], [357, 425], [344, 397]], raio: 30 }, pecas: ['rabo'], sombra: [192, 150], placa: [204, 262, 296],
  },
  latindo: {
    fechado: true,
    pontos: pontos([155, 127], [247, 112], [210, 145], [107, 247], [313, 217], [212, 240], [176, 522], [246, 522], [83, 455], [325, 440], [125, 320], [292, 320], [320, 480], [352, 484], [356, 515], [52, 180], [347, 145], [205, 40], [211, 296], [300, 398]),
    cabeca: { eixo: [211, 262] }, orelhas: [[96, 95, 100, 240, 24], [306, 78, 313, 212, 22]],
    rabo: { linha: [[316, 476], [335, 477], [352, 487], [362, 503], [352, 517]], raio: 28 }, pecas: ['rabo'], sombra: [205, 150],
    olhos: [[155, 26, 102, 20, 152, -20, 130, 9, -4, 161, 126], [247, 24, 89, 19, 136, -19, 115, 8, -4, 242, 112]], placa: [211, 262, 296],
  },
  curioso: {
    fechado: true,
    pontos: pontos([169, 175], [239, 119], [238, 178], [124, 290], [318, 155], [228, 246], [187, 522], [252, 522], [82, 445], [315, 430], [143, 320], [315, 320], [314, 488], [350, 455], [352, 406], [54, 235], [320, 100], [215, 38], [251, 293], [305, 396]),
    cabeca: { eixo: [245, 262] }, orelhas: [[92, 145, 118, 282, 24], [298, 60, 314, 150, 20]],
    rabo: { linha: [[310, 490], [333, 476], [348, 452], [357, 425], [352, 405]], raio: 30 }, pecas: ['rabo'], sombra: [200, 142],
    olhos: [[169, 26, 149, 20, 202, -20, 178, 7, -16, 173, 174], [239, 24, 95, 19, 144, -19, 122, 7, -16, 238, 119]], placa: [250, 260, 293],
  },
  brincar: {
    fechado: true, rebola: [300, 470, 0.15],
    pontos: pontos([123, 299], [210, 319], [152, 340], [58, 383], [268, 420], [140, 420], [75, 520], [165, 525], [60, 490], [375, 400], [85, 440], [265, 440], [335, 168], [356, 110], [288, 55], [36, 310], [318, 340], [180, 226], [152, 456], [280, 150]),
    cabeca: { c: [165, 325], r: [170, 140], eixo: [175, 430] }, orelhas: [[62, 275, 62, 375, 20], [275, 285, 270, 415, 28]],
    rabo: { linha: [[335, 172], [355, 135], [352, 92], [325, 62], [290, 55]], raio: 40 }, pecas: ['cabeca'], sombra: [200, 190],
    olhos: [[123, 23, 275, 18, 322, -18, 302, 8, 5, 128, 298], [210, 25, 294, 20, 345, -20, 322, 9, 5, 204, 318]], placa: [152, 430, 456],
  },
  patinha: {
    fechado: true,
    pontos: pontos([175, 173], [260, 149], [231, 192], [129, 272], [328, 228], [240, 266], [170, 345], [228, 522], [92, 450], [320, 440], [125, 312], [300, 320], [316, 480], [318, 450], [314, 420], [72, 200], [348, 160], [215, 77], [244, 313], [300, 400]),
    cabeca: { eixo: [240, 282] }, orelhas: [[115, 140, 124, 265, 26], [315, 115, 325, 222, 18]], sombra: [210, 140], membro: { c: [165, 332], r: [72, 62], eixo: [118, 362] },
    olhos: [[175, 25, 148, 20, 198, -20, 176, 9, -7, 180, 171], [260, 23, 126, 18, 172, -18, 152, 8, -6, 256, 148]], placa: [243, 285, 313],
  },
  dormindo: {
    molda: 0.3,
    pontos: pontos([92, 458], [154, 411], [140, 480], [45, 505], [215, 428], [150, 510], [90, 515], [170, 515], [60, 500], [390, 430], [70, 480], [235, 430], [388, 480], [300, 508], [214, 522], [26, 460], [228, 370], [170, 298], [230, 440], [300, 310]),
    cabeca: { c: [140, 410], r: [130, 120], eixo: [190, 485] }, orelhas: [[50, 410, 52, 500, 18], [165, 330, 216, 425, 26]],
    rabo: { linha: [[392, 470], [360, 508], [300, 515], [255, 512], [214, 522]], raio: 26 }, sombra: [215, 190], dorso: [310, 420, 190],
  },
  triste: {
    fechado: true, molda: 0.3,
    pontos: pontos([160, 448], [244, 428], [217, 485], [78, 512], [330, 490], [222, 518], [110, 520], [290, 520], [66, 480], [355, 490], [90, 440], [330, 440], [350, 500], [352, 480], [345, 450], [54, 440], [348, 420], [220, 312], [222, 526], [250, 292]),
    cabeca: { c: [212, 420], r: [160, 125], eixo: [215, 525] }, orelhas: [[82, 385, 84, 500, 26], [300, 372, 334, 485, 26]], sombra: [208, 168], dorso: [215, 330, 230],
    olhos: [[160, 26, 420, 21, 474, -21, 451, 9, -6, 167, 447], [244, 25, 402, 20, 455, -20, 431, 8, -6, 240, 427]],
  },
};

const REACOES = [
  { id: 'carinho', nome: 'Carinho', dura: 4.2 }, { id: 'latir', nome: 'Latir', dura: 2.9 }, { id: 'patinha', nome: 'Dar a patinha', dura: 4.5 }, { id: 'curioso', nome: 'Curioso', dura: 4.4 },
  { id: 'bola', nome: 'Brincar de bola', dura: 6 }, { id: 'comemorar', nome: 'Comemorar', dura: 3.8 }, { id: 'dormir', nome: 'Dormir', dura: 7 }, { id: 'triste', nome: 'Triste', dura: 5.8 },
];
// [quando começa a se transformar, pose, quanto demora]
const CAMINHO = {
  carinho: [[0.2, 'contente', 0.3], [3.7, 'sentado', 0.3]],
  latir: [[0.28, 'latindo', 0.14], [0.74, 'sentado', 0.13], [0.9, 'latindo', 0.13], [1.34, 'sentado', 0.16], [1.58, 'latindo', 0.14], [2.3, 'sentado', 0.28]],
  patinha: [[0.35, 'patinha', 0.28], [3.75, 'sentado', 0.28]],
  curioso: [[0.35, 'curioso', 0.34], [3.7, 'sentado', 0.36]],
  bola: [[0.95, 'brincar', 0.28], [3.06, 'latindo', 0.28], [5.45, 'sentado', 0.3]],
  comemorar: [[0.3, 'latindo', 0.18], [2.85, 'contente', 0.24], [3.4, 'sentado', 0.3]],
  dormir: [[0.9, 'dormindo', 0.42], [5.9, 'sentado', 0.4]],
  triste: [[0.3, 'triste', 0.5], [4.8, 'sentado', 0.42]],
};

// a bola: entra quicando, para na frente dele, sobe com um toque do focinho e sai depois da cabeçada
const R = 27, CHAO_BOLA = 520, TOQUE = 3, CABECADA = 3.85;
const bola = t => {
  if (t < 0.08 || t > CABECADA + 0.85) return null;
  if (t < TOQUE) {
    const u = clamp((t - 0.08) / 1.25), x = 205 + 300 * (1 - u) ** 1.7 + 7 * sin((t - 1.4) * 5) * pulso(t, 1.5, 1.8, 2.6, 2.9);
    let y = 0, aperta = 0; for (const [a, d, h] of [[-0.2, 0.52, 190], [0.32, 0.4, 92], [0.72, 0.28, 38], [1, 0.18, 12]]) { const v = (t - a) / d; if (v >= 0 && v < 1) y = 4 * v * (1 - v) * h; aperta += 0.22 * (h / 190) * pulso(t, a + d - 0.03, a + d, a + d + 0.01, a + d + 0.07); }
    return { x, y: CHAO_BOLA - y, r: R, giro: (x - 205) / R, aperta };
  }
  const a = t - TOQUE; if (t < CABECADA) return { x: 205 + 7 * a / 0.85, y: CHAO_BOLA - 1373 * a + 915 * a * a, r: R, giro: -a * 6, aperta: -0.12 * pulso(a, 0, 0.05, 0.1, 0.25) };
  const b = t - CABECADA; return { x: 212 + 420 * b, y: 14 - 260 * b + 915 * b * b, r: R, giro: -5 + b * 11, aperta: 0.16 * pulso(b, -0.01, 0, 0.02, 0.1) };
};

const piscada = T => { const p = T % 4.3; if (p < 0.24) return sin(p / 0.24 * PI); return p > 0.36 && p < 0.54 && Math.floor(T / 4.3) % 3 === 1 ? sin((p - 0.36) / 0.18 * PI) : 0; };
const treme = (T, cada, em) => { const o = T % cada - em; return o > 0 && o < 0.5 ? sin(o / 0.5 * PI * 3) * sin(o / 0.5 * PI) : 0; };

function posicao(acao, t, T) {
  const ol = T % 8.2, abana = 0.35 + 0.65 * pulso(T % 6.4, 0.6, 1.4, 3.4, 4.4);
  const p = {
    de: 'sentado', para: 'sentado', u: 1, x: 0, pulo: 0, aperta: 0, gira: 0, cabeca: 1.6 * sin(T * 0.9), cabX: 0, cabY: 0, orelhaE: 12 * treme(T, 7.3, 3.1), orelhaD: -12 * treme(T, 9.1, 6),
    rabo: 17 * sin(T * 7.5) * abana, respira: sin(T * TAU / 2.9), pisca: piscada(T + 2), empina: 0, membro: 0, olhoX: 4 * (pulso(ol, 1.6, 1.75, 2.9, 3.05) - pulso(ol, 5, 5.15, 6.3, 6.45)), olhoY: 0, pupila: 0,
    rebola: 0, coracao: 0, sono: 0, duvida: 0, miado: -1, confete: -1, brilho: -1, luz: null, bola: null,
  };
  const caminho = CAMINHO[acao]; if (!caminho) return p;
  for (const [a, pose, d] of caminho) if (t >= a) { p.de = p.para; p.para = pose; p.u = clamp((t - a) / d); }
  const dura = REACOES.find(r => r.id === acao).dura, f = suave(0, 0.3, t) * (1 - suave(dura - 0.3, dura, t)), m = (k, v, g = f) => { p[k] = mistura(p[k], v, g); };
  // cada troca de pose: abaixa antes, estica no meio e assenta no fim
  const peso = acao === 'latir' ? 0.35 : 1; for (const [a, , d] of caminho) p.aperta += peso * (0.45 * pulso(t, a - 0.16, a - 0.02, a + d * 0.15, a + d * 0.45) - 0.26 * pulso(t, a + d * 0.3, a + d * 0.55, a + d * 0.7, a + d) + 0.3 * pulso(t, a + d * 0.85, a + d + 0.05, a + d + 0.08, a + d + 0.28));
  m('olhoX', 0);

  if (acao === 'carinho') { // encosta a cabeça na mão e o rabo não para
    const r = pulso(t, 0.5, 0.9, 3.1, 3.6), w = (t - 0.5) * 2.7;
    p.pisca = max(p.pisca, pulso(t, 0.05, 0.18, 0.5, 0.6), pulso(t, 3.6, 3.7, 3.96, 4.15)); p.cabeca += r * (10 * sin(w) + 3); p.cabX = r * 8 * sin(w - 0.3); p.cabY = r * (3 + 5 * abs(sin(w))); p.gira = r * 2 * sin(w - 0.5);
    m('orelhaE', 5 + 4 * sin(w - 1)); m('orelhaD', -5 + 4 * sin(w - 1)); m('rabo', 30 * sin(t * 13)); p.coracao = pulso(t, 0.6, 1, 3.2, 3.8);
  }
  if (acao === 'latir') { // três latidos curtos, cada um empurra o corpo todo
    const v = pulso(t, 0.34, 0.42, 0.52, 0.78) + pulso(t, 0.95, 1.03, 1.12, 1.38) + 1.15 * pulso(t, 1.64, 1.72, 1.9, 2.3);
    p.cabeca += -6 * v; p.cabY = 3 * v - 3 * f; p.pulo = 9 * v; p.aperta -= 0.3 * v; m('orelhaE', 15 * v); m('orelhaD', -15 * v); m('rabo', 28 * sin(t * 14)); p.miado = t; p.pisca = pulso(t, 0.08, 0.16, 0.2, 0.3);
  }
  if (acao === 'patinha') { // levanta a pata, cumprimenta três vezes e devolve ao chão
    const s = pulso(t, 1, 1.25, 3.2, 3.5), w = (t - 1.1) * TAU * 1.35;
    p.membro = -15 * s * sin(w) + 9 * pulso(t, 3.3, 3.6, 3.7, 3.9); p.cabeca += s * 4 * sin(w * 0.5); p.cabY = -2.5 * s * sin(w - 0.6); p.gira = s * 0.9 * sin(w - 0.4); p.pisca = max(pulso(t, 0.16, 0.26, 0.34, 0.46), pulso(t, 2.2, 2.3, 2.62, 2.78), pulso(t, 3.72, 3.8, 3.9, 4.05));
    m('orelhaE', 4 * sin(w - 1) * s); m('orelhaD', 4 * sin(w - 1) * s); m('rabo', 28 * sin(t * 12)); p.coracao = 0.9 * pulso(t, 1.3, 1.7, 2.8, 3.4);
  }
  if (acao === 'curioso') { // inclina a cabeça, escuta, e inclina mais um pouquinho
    const a = pulso(t, 1.9, 2.08, 2.9, 3.15);
    p.pisca = max(pulso(t, 0.2, 0.3, 0.4, 0.52), pulso(t, 1.3, 1.38, 1.44, 1.56), pulso(t, 3.56, 3.66, 3.78, 3.94)); m('cabeca', 5 * a + 1.2 * sin(t * 1.6)); p.cabX = 3 * a; p.cabY = -3 * pulso(t, 0.65, 0.8, 3.4, 3.7);
    m('orelhaE', 7 * pulso(t, 0.7, 0.84, 0.9, 1.2) + 9 * pulso(t, 2, 2.14, 2.2, 2.5)); m('orelhaD', -7 * pulso(t, 0.7, 0.84, 0.9, 1.2) - 9 * pulso(t, 2, 2.14, 2.2, 2.5)); m('olhoX', 3.5 * (pulso(t, 1.5, 1.6, 2.2, 2.3) - pulso(t, 2.5, 2.6, 3.1, 3.2))); m('rabo', 20 * sin(t * 8) * pulso(t, 0.9, 1.3, 3.3, 3.8)); p.pupila = 0.7 * f; p.duvida = pulso(t, 0.75, 1, 3.3, 3.6);
  }
  if (acao === 'bola') { // vê a bola, chama para brincar, empurra com o focinho e dá uma cabeçada
    const l = bola(t), rb = pulso(t, 1.35, 1.6, 2.6, 2.85), seg = f * (1 - suave(4.4, 4.7, t)), pula = (t - 3.56) / 0.6, toque = pulso(t, 2.86, 2.98, 3.02, 3.14); p.bola = l;
    if (l) { const nx = p.para === 'brincar' ? 152 : 212; m('olhoX', clamp((l.x - nx) * 0.04, -5, 5), seg); m('olhoY', clamp((l.y - 300) * 0.02, -5, 5), seg); p.cabeca = mistura(p.cabeca, clamp((l.x - nx) * 0.035, -7, 7), seg); }
    p.cabY += 11 * toque - 7 * pulso(t, 3.2, 3.4, 3.75, 4) + 3 * rb * abs(sin(t * 9)); p.cabX = 5 * rb * sin(t * 9); p.rebola = rb * sin(t * 18); p.pupila = 0.8 * seg; m('rabo', 24 * sin(t * 17)); p.aperta += 0.3 * toque; p.gira = 1.2 * rb * sin(t * 9);
    if (pula > 0 && pula < 1) { p.pulo = 4 * pula * (1 - pula) * 52; p.aperta -= 0.6 * sin(pula * PI); } p.aperta += 0.6 * pulso(t, 3.42, 3.52, 3.55, 3.64) + 0.8 * pulso(t, 4.1, 4.17, 4.2, 4.5);
    const o = 24 * pulso(t, 3.8, 3.98, 4.06, 4.4) + 8 * rb * sin(t * 18 + 1); m('orelhaE', o); m('orelhaD', -o); p.brilho = t - 4.14; p.pisca = max(pulso(t, 0.86, 0.94, 1.02, 1.16), pulso(t, 3.8, 3.84, 3.94, 4.06), pulso(t, 4.7, 4.78, 5.1, 5.24), pulso(t, 5.4, 5.48, 5.6, 5.76));
  }
  if (acao === 'comemorar') { // três pulos de alegria, com as orelhas voando
    let o = 0; for (const [s, h] of [[0.42, 65], [1.16, 100], [1.9, 75]]) { const u = (t - s) / 0.54; if (u > 0 && u < 1) { p.pulo = 4 * u * (1 - u) * h; p.aperta -= 0.5 * sin(u * PI); } o += (h / 100) * (pulso(t, s + 0.2, s + 0.42, s + 0.5, s + 0.68) - 0.35 * pulso(t, s, s + 0.1, s + 0.14, s + 0.26)); p.aperta += 0.7 * pulso(t, s - 0.16, s - 0.05, s, s + 0.08) + 0.65 * pulso(t, s + 0.5, s + 0.56, s + 0.59, s + 0.73); }
    const a = pulso(t, 0.4, 0.6, 2.4, 2.7); p.gira = 5 * sin((t - 0.42) * PI / 0.74) * a; p.cabeca += -3 * a; m('rabo', 32 * sin(t * 15)); m('orelhaE', 38 * o); m('orelhaD', -38 * o); p.confete = t - 0.5;
    p.pisca = max(pulso(t, 0.14, 0.24, 0.3, 0.4), pulso(t, 1.3, 1.38, 1.6, 1.72), pulso(t, 2.76, 2.84, 2.95, 3.1), pulso(t, 3.35, 3.42, 3.6, 3.78));
  }
  if (acao === 'dormir') { // os olhos pesam, ele se enrola e respira fundo
    const r = (t - 1.5) * TAU / 2.7; p.pisca = max(p.pisca * (t < 0.1 ? 1 : 0), 0.75 * pulso(t, 0.05, 0.3, 0.4, 0.55), suave(0.55, 0.85, t) * (1 - suave(6.45, 6.8, t))); m('cabY', 7 * pulso(t, 0.1, 0.8, 1, 1.4)); m('respira', 1.5 * sin(r)); p.sono = pulso(t, 1.9, 2.4, 5.4, 5.9);
    m('rabo', 9 * sin(t * 9) * pulso(t, 3.6, 3.8, 4.3, 4.7)); m('cabeca', 0.8 * sin(r)); p.orelhaE = 0; p.orelhaD = -9 * treme(t, 9, 3.2); p.aperta += 0.35 * pulso(t, 6.5, 6.6, 6.65, 6.9) - 0.25 * pulso(t, 6.6, 6.75, 6.8, 7);
  }
  if (acao === 'triste') { // deita com o queixo no chão, olha para cima, suspira e pisca devagar
    const s = pulso(t, 2.4, 3, 3.15, 4); m('cabeca', 0.7 * sin(t * 1.1)); m('cabY', 1 - 4 * s + 2 * pulso(t, 3.5, 3.9, 4, 4.5)); m('respira', 1.1 * sin(t * 1.9) + 1.9 * s); p.orelhaE = p.orelhaD = 0; m('rabo', 3 * sin(t * 2));
    p.pisca = max(pulso(t, 0.2, 0.45, 0.75, 1.05), 0.55 * pulso(t, 1.5, 1.7, 1.9, 2.1), pulso(t, 3.3, 3.6, 3.8, 4.15), pulso(t, 4.72, 4.9, 5.15, 5.4)); m('olhoX', 3.5 * (pulso(t, 1.9, 2.1, 2.7, 2.9) - pulso(t, 4.1, 4.25, 4.6, 4.75))); m('olhoY', -2); p.aperta = 0.5 * p.aperta;
  }
  return p;
}

// o que ele faz em cada situação da aula, e o que aparece escrito
const TOQUES = [
  ['carinho', 'Ele adorou o carinho!'], ['patinha', 'Ele te deu a patinha!'], ['latir', 'Au, au!'], ['curioso', 'Ele quer saber o que você está fazendo!'],
];
const SITUACOES = {
  special: 'bola', complete: 'comemorar', success: 'comemorar', error: 'curioso', help: 'latir', 'mood:otimo': 'comemorar', 'mood:feliz': 'comemorar', 'mood:bem': 'patinha', 'mood:calmo': 'carinho',
  'mood:neutro': 'patinha', 'mood:curioso': 'bola', 'mood:ansioso': 'patinha', 'mood:cansado': 'dormir', 'mood:confuso': 'curioso', 'mood:triste': 'triste', 'mood:dificil': 'triste',
};

export const CACHORRO = {
  id: 'cachorro', poses: POSES, reacoes: REACOES, posicao, toques: TOQUES, situacoes: SITUACOES, sozinho: ['curioso', 'bola'],
  voz: [[0.36, 0.78], [0.97, 1.38], [1.66, 2.25]], largura: 168, orelhaMole: 1.5, raboMole: 0.1, assenta: true,
};
