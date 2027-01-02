// Personagens animados dos alunos. Cada um tem uma pasta em public/personagens/<id>/ com:
//   retrato.webp  quadro 3:4 de corpo inteiro, usado na lista e enquanto a animação carrega
//   busto.webp    rosto e ombros, usado nas bolinhas pequenas do site
//   parada.webp, acenando.webp...  uma imagem 640x960 por reação, com os pés na mesma altura
//   rostos.webp   o rosto da pose parada em 4 desenhos: olho aberto, dois meios e fechado.
//                 Com `boca`, tem mais dois: boca meio aberta (passagem entre fechada e aberta) e boca séria
//   linhas.webp, mao.webp  peças que se mexem separadas do corpo
//   <pose>-cabelo.webp  cabelo comprido que fica atrás da roupa (poses com `cabelo`): balança solto, com a roupa firme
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

// tranças compridas atrás do moletom, óculos redondos
const MENINA2 = {
  rosto: { poses: ['parada'], boca: [[144, 200, 104, 48]], o: [320, 200], iris: [[137, 154, 25, 28], [258, 154, 25, 28]], olhos: [[80, 104, 104, 96], [216, 104, 96, 96]] },
  poses: {
    parada: { x: 517, n: 490, f: 790, cab: 1, cabelo: true },
    acenando: { x: 625, n: 485, f: 940, cab: 0.8, cabelo: true, giro: 11, pecas: [
      { pivo: [326, 492], sentido: 1, pts: [[284, 486], [262, 440], [228, 404], [228, 378], [252, 378], [246, 342], [272, 342], [272, 324], [346, 324], [350, 400], [378, 384], [402, 390], [396, 412], [374, 444], [352, 480], [343, 496], [326, 502], [308, 502]] },
    ] },
    sorrindo: { x: 560, n: 480, f: 965, cab: 0.8, cabelo: true, brilho: [390, 415] },
    pensando: { x: 465, n: 495, f: 960, cab: 0, cabelo: true },
    cochilando: { x: 445, n: 470, f: 905, cab: 0, cabelo: true },
    comemorando: { x: 545, n: 465, f: 915, cab: 0.6, cabelo: true, giro: 8, pecas: [
      { pivo: [243, 246], sentido: 1, pts: [[162, 116], [286, 116], [286, 222], [270, 232], [245, 243], [219, 254], [206, 244], [162, 190]] },
      { pivo: [777, 268], sentido: -1, pts: [[732, 142], [856, 142], [856, 206], [818, 262], [802, 281], [780, 271], [760, 260], [746, 249], [732, 232]] },
    ] },
    feliz: { x: 540, n: 430, f: 905, cab: 0, cabelo: true, linhas: [280, 290] },
    triste: { x: 575, n: 945, f: 1220, cab: 0, cabelo: true, lagrimas: [[497, 866], [652, 890]] },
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
  { id: 'menina-02', label: 'Menina 2', group: 'feminino', ...MENINA2 },
];

// Bonecos que saíram do site → quem aparece no lugar. O perfil do aluno continua como foi salvo: a
// troca é só na tela, até ele escolher de novo.
const SAIRAM = {
  'feminino-01': 'menina-02', 'feminino-02': 'menina-02', 'feminino-06': 'menina-02', 'feminino-08': 'menina-02',
  'feminino-03': 'menina-01', 'feminino-04': 'menina-01', 'feminino-05': 'menina-01', 'feminino-07': 'menina-01',
  overalls: 'menina-02', 'violet-cargo': 'menina-01',
};
export const idDoPersonagem = id => !id ? null : PERSONAGENS.some(p => p.id === id) ? id : SAIRAM[id] || 'menino-01';
export const personagemPorId = id => PERSONAGENS.find(p => p.id === idDoPersonagem(id)) || null;
export const arquivoDoPersonagem = (id, nome) => `/personagens/${idDoPersonagem(id)}/${nome}.webp`;

export const REACOES = [
  { id: 'acenar', nome: 'Acenando', pose: 'acenando' },
  { id: 'sorrir', nome: 'Sorrindo', pose: 'sorrindo' },
  { id: 'pensar', nome: 'Pensando', pose: 'pensando' },
  { id: 'comemorar', nome: 'Comemorando', pose: 'comemorando' },
  { id: 'feliz', nome: 'Super feliz', pose: 'feliz' },
  { id: 'cochilar', nome: 'Cochilando', pose: 'cochilando' },
  { id: 'triste', nome: 'Triste', pose: 'triste' },
];
