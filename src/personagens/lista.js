// Personagens animados dos alunos. Cada um tem uma pasta em public/personagens/<id>/ com:
//   retrato.webp  quadro 3:4 de corpo inteiro, usado na lista e enquanto a animação carrega
//   busto.webp    rosto e ombros, usado nas bolinhas pequenas do site
//   parada.webp, acenando.webp...  uma imagem 640x960 por reação, com os pés na mesma altura
//   rostos.webp   o rosto da pose parada em 4 desenhos: olho aberto, dois meios e fechado.
//                 Com `boca`, tem mais dois: boca meio aberta (passagem entre fechada e aberta) e boca séria
//   linhas.webp, mao.webp  peças que se mexem separadas do corpo
// As medidas abaixo usam a tela de 1024x1536 em que as poses foram montadas (chão em y=1525).
export const TELA = { w: 1024, h: 1536, chao: 1525 };

// x: centro do rosto; n: altura do pescoço; f: até onde o cabelo comprido desce;
// cab: quanto a cabeça gira sozinha (0 quando a mão encosta no rosto)
// rosto.poses: poses que têm o rosto na mesma posição, e por isso também piscam
const MENINA = {
  rosto: { poses: ['parada', 'acenando'], boca: [[128, 160, 64, 56], [192, 176, 16, 40]], o: [352, 168], iris: [[144, 118, 17, 18], [226, 142, 19, 19]], olhos: [[104, 88, 64, 64], [192, 104, 88, 72]] },
  poses: {
    parada: { x: 559, n: 430, f: 790, cab: 1, corrente: [600, 735, 735, 925] },
    acenando: { x: 559, n: 430, f: 790, cab: 1, corrente: [600, 735, 735, 925], mao: { pivo: [332, 465], giro: 13 } },
    sorrindo: { x: 512, n: 385, f: 755, cab: 0.8, brilho: [341, 303] },
    pensando: { x: 459, n: 405, f: 784, cab: 0 },
    cochilando: { x: 476, n: 420, f: 786, cab: 0 },
    comemorando: { x: 466, n: 440, f: 768, cab: 0.7, giro: 9, pecas: [
      { pivo: [219, 215], sentido: 1, pts: [[181, 94], [277, 94], [281, 152], [256, 206], [194, 223], [177, 165]] },
      { pivo: [664, 385], sentido: -1, pts: [[639, 260], [722, 260], [726, 314], [705, 373], [693, 393], [639, 377], [639, 331]] },
    ] },
    feliz: { x: 544, n: 450, f: 826, cab: 0, linhas: [372, 343] },
    triste: { x: 512, n: 1000, f: 1342, cab: 0, lagrimas: [[461, 905], [590, 893]] },
  },
};

const MENINO = {
  rosto: { poses: ['parada'], o: [312, 64], iris: [[159, 126, 14, 14], [238, 125, 14, 14]], olhos: [[112, 88, 80, 64], [200, 88, 88, 64]] },
  poses: {
    parada: { x: 512, n: 292, cab: 1, corrente: [575, 725, 775, 975] },
    acenando: { x: 555, n: 313, cab: 0.6, giro: 9, pecas: [
      { pivo: [247, 425], sentido: 1, pts: [[211, 419], [220, 386], [235, 357], [238, 334], [258, 312], [254, 216], [267, 192], [288, 197], [291, 173], [318, 167], [347, 164], [367, 185], [386, 191], [381, 231], [361, 263], [406, 263], [409, 297], [367, 323], [328, 342], [319, 361], [309, 376], [290, 388], [284, 419], [270, 437], [238, 442], [217, 434]] },
    ] },
    sorrindo: { x: 498, n: 285, cab: 0.6, brilho: [324, 285] },
    pensando: { x: 469, n: 300, cab: 0 },
    cochilando: { x: 427, n: 313, cab: 0 },
    comemorando: { x: 569, n: 341, cab: 0.6, giro: 6, pecas: [
      { pivo: [223, 227], sentido: 1, pts: [[154, 29], [251, 29], [250, 80], [214, 118], [220, 155], [227, 158], [260, 206], [200, 242], [172, 173], [152, 134], [152, 101]] },
      { pivo: [829, 284], sentido: -1, pts: [[838, 103], [925, 100], [928, 154], [904, 215], [895, 238], [883, 242], [857, 302], [803, 266], [842, 218], [839, 191], [860, 185], [836, 137]] },
    ] },
    // o desenho dele é só da cintura para cima: aparece de perto, sem pular
    feliz: { x: 512, n: 700, cab: 0, linhas: [97, 356], deperto: true },
    triste: { x: 555, n: 1010, cab: 0, lagrimas: [[495, 1134], [603, 1120]] },
  },
};

export const PERSONAGENS = [
  { id: 'menino-01', label: 'Menino 1', group: 'masculino', ...MENINO },
  { id: 'menina-01', label: 'Menina 1', group: 'feminino', ...MENINA },
];

export const personagemPorId = id => PERSONAGENS.find(p => p.id === id) || null;
export const arquivoDoPersonagem = (id, nome) => `/personagens/${id}/${nome}.webp`;

export const REACOES = [
  { id: 'acenar', nome: 'Acenando', pose: 'acenando' },
  { id: 'sorrir', nome: 'Sorrindo', pose: 'sorrindo' },
  { id: 'pensar', nome: 'Pensando', pose: 'pensando' },
  { id: 'comemorar', nome: 'Comemorando', pose: 'comemorando' },
  { id: 'feliz', nome: 'Super feliz', pose: 'feliz' },
  { id: 'cochilar', nome: 'Cochilando', pose: 'cochilando' },
  { id: 'triste', nome: 'Triste', pose: 'triste' },
];
