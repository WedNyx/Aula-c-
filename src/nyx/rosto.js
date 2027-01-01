// Rosto do Nyx, na mesma medida do desenho original (176 x 101, centro em 0,0).
// A marca dele: olhos ovais brancos com uma lua minguante fininha e uma boca pequena de linha.
// Os olhos fechados e felizes também são luas, só que deitadas.
const { PI, sin, cos } = Math;
const CORES = { // [luz da tela, olho, borda do olho, boca]
  calmo: ['#8d7bff', '#eef1ff', '#aab9ff', '#bbaef3'], pensa: ['#ffd66e', '#fff0af', '#e2cf9a', '#d8c8ff'], acerto: ['#70f2c2', '#dffff4', '#9fe9d2', '#70f2c2'],
  erro: ['#ff6b7a', '#ffe6e6', '#efa4aa', '#ffc4c8'], amor: ['#ff93c6', '#ffeef7', '#f0b6d8', '#ffc6e5'], festa: ['#ffd66e', '#fff8dc', '#ead9a2', '#ffe6a3'],
  sono: ['#8d7bff', '#dcd6ff', '#a99cff', '#bbaef3'], triste: ['#7fb4ff', '#e3edff', '#9dbcf0', '#b7cdf5'], foco: ['#68e8ff', '#eaf9ff', '#a3d8f0', '#bbaef3'],
};
// O corpo é sempre roxo. Com o humor muda só o que é azul: bolinha da antena, orelhas, cristal do peito, olhos, anel e triângulos.
// [sombra, cor, luz]
export const HUMOR = {
  acerto: ['#07694a', '#1fd48a', '#d3ffe8'], pensa: ['#a65f00', '#ffbd1f', '#fff5bd'], erro: ['#8c0e2e', '#ff3d54', '#ffd0d0'],
  amor: ['#8f1d68', '#ff5fb0', '#ffdcf0'], triste: ['#17318c', '#3f74ea', '#c4dbff'], festa: ['#a65f00', '#ffbd1f', '#fff5bd'],
};
// boca: [meia largura, curva (+ sorri, - entristece), abertura, inclinação, onda]
export const EXPRESSOES = {
  normal: { cor: 'calmo', boca: [11, 5, 0, 0, 0] },
  sorrindo: { cor: 'calmo', boca: [14, 8, 0, 0, 0] },
  piscadela: { cor: 'calmo', boca: [14, 8, 0, 1.5, 0], piscaUm: 1 },
  alegria: { cor: 'acerto', olho: 'feliz', boca: [16, 11, 0, 0, 0] },
  estrela: { cor: 'festa', olho: 'estrela', boca: [14, 9, 0, 0, 0] },
  coracao: { cor: 'amor', olho: 'coracao', boca: [13, 8, 0, 0, 0] },
  surpreso: { cor: 'calmo', boca: [4.5, -4.5, 9, 0, 0], lua: .72, maior: 1.07 },
  pensando: { cor: 'pensa', boca: [10, 1, 0, 2, 0], x: 9, y: -12 },
  confuso: { cor: 'pensa', boca: [13, 0, 0, 0, 3], torto: 1, x: 4 },
  preocupado: { cor: 'erro', boca: [14, 0, 0, 0, 3.2], lua: .88, testa: -1 },
  triste: { cor: 'triste', boca: [10, -6, 0, 0, 0], palpebra: -1, tampa: .24, y: 7, lagrima: 1 },
  determinado: { cor: 'foco', boca: [10, 3, 0, 2, 0], palpebra: 1, tampa: .2, x: 2 },
  sonolento: { cor: 'sono', boca: [4, -3, 6, 0, 0], tampa: .5, y: 9 },
  dormindo: { cor: 'sono', olho: 'dorme', boca: [9, 4, 0, 0, 0] },
  falando: { cor: 'calmo', boca: [11, 5, 0, 0, 0] },
};
export const FACE = { w: 528, h: 330 };

const minguante = (c, k) => { c.scale(k, k); c.beginPath(); c.moveTo(-5, -18); c.bezierCurveTo(-20, -8, -18, 14, 7, 20); c.bezierCurveTo(-8, 11, -11, -5, -5, -18); c.closePath(); };
const luaDeitada = (c, x, y, sobe, grossa) => { c.beginPath(); c.moveTo(x - 25, y); c.bezierCurveTo(x - 15, y - sobe, x + 15, y - sobe, x + 25, y); c.bezierCurveTo(x + 13, y - sobe + grossa * 1.35, x - 13, y - sobe + grossa * 1.35, x - 25, y); c.closePath(); c.fill(); c.lineWidth = 3; c.stroke(); };
const estrela = (c, r) => { c.beginPath(); for (let i = 0; i < 10; i++) { const a = -PI / 2 + i * PI / 5, q = i % 2 ? r * .5 : r; c.lineTo(cos(a) * q, sin(a) * q); } c.closePath(); };
const coracao = (c, r) => { c.beginPath(); c.moveTo(0, r * .85); c.bezierCurveTo(-r * 1.5, -r * .25, -r * .6, -r * 1.15, 0, -r * .4); c.bezierCurveTo(r * .6, -r * 1.15, r * 1.5, -r * .25, 0, r * .85); c.closePath(); };

function olho(c, x, y, E, e, cor, lado) {
  const m = (E.maior || 1) * (E.torto ? (lado < 0 ? .84 : 1.06) : 1), rx = 29 * m, ry = 36 * m, a = Math.max(.04, e.abre);
  c.save(); c.translate(x, y + (1 - a) * 4); c.shadowColor = cor[0]; c.shadowBlur = 14; c.fillStyle = cor[1];
  if (E.tampa) { const i = (E.palpebra || 0) * lado * 12, h = -ry + E.tampa * ry * 2; c.beginPath(); c.moveTo(-50, h + i); c.quadraticCurveTo(0, h - 5, 50, h - i); c.lineTo(50, 60); c.lineTo(-50, 60); c.clip(); }
  c.beginPath(); c.ellipse(0, 0, rx, ry * a, 0, 0, 7); c.fill(); c.shadowBlur = 0; c.clip();
  c.save(); c.scale(rx, ry * a); const g = c.createRadialGradient(-.05, -.12, .05, 0, 0, 1); g.addColorStop(0, '#fff'); g.addColorStop(.58, cor[1]); g.addColorStop(1, cor[2]); c.fillStyle = g; c.fillRect(-1, -1, 2, 2); c.restore();
  c.translate((E.x || 0) + e.x, ((E.y || 0) + e.y) * a); c.scale(1, a);
  if (E.olho === 'estrela') { c.rotate(sin(e.t * 3) * .14); estrela(c, 21 * (1 + .07 * sin(e.t * 7))); c.fillStyle = '#ffb51f'; c.strokeStyle = '#ffb51f'; c.lineWidth = 3; c.stroke(); c.fill(); }
  else if (E.olho === 'coracao') { coracao(c, 19 * (1 + .09 * sin(e.t * 7))); c.fillStyle = '#ff4f93'; c.fill(); }
  else { minguante(c, E.lua || 1); c.fillStyle = '#0a0816'; c.fill(); }
  c.restore();
  if (E.testa) { c.strokeStyle = cor[0]; c.lineWidth = 4.5; c.beginPath(); c.moveTo(x - lado * 17, y - 42); c.quadraticCurveTo(x + lado * 8, y - 43, x + lado * 26, y - 29); c.stroke(); }
}

/** e: { nome, abre 0..1, x, y (para onde olha), boca: medidas já suavizadas, t } */
export function desenhaRosto(c, e, visor) {
  const E = EXPRESSOES[e.nome] || EXPRESSOES.normal, cor = E.cor === 'calmo' && e.calmo ? [...e.calmo, CORES.calmo[3]] : CORES[E.cor];
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, FACE.w, FACE.h); c.translate(FACE.w / 2, FACE.h / 2);
  // esta imagem cobre a telinha inteira; aqui desfaz o achatamento para o desenho ficar na proporção certa
  const u = Math.min(visor[2] / 166, visor[3] / 103); c.scale(FACE.w / visor[2] * u, FACE.h / visor[3] * u); c.lineCap = 'round'; c.lineJoin = 'round';
  const halo = c.createRadialGradient(0, 4, 8, 0, 4, 92); halo.addColorStop(0, cor[0] + '20'); halo.addColorStop(1, cor[0] + '00'); c.fillStyle = halo; c.fillRect(-100, -70, 200, 140);
  c.strokeStyle = 'rgba(255,255,255,.07)'; c.lineWidth = 4; c.beginPath(); c.moveTo(-62, -38); c.quadraticCurveTo(0, -53, 58, -40); c.stroke();
  for (const lado of [-1, 1]) {
    const x = lado * 34.5, y = E.testa ? 0 : -4;
    c.fillStyle = c.strokeStyle = cor[1]; c.shadowColor = cor[0];
    if (E.olho === 'feliz') { c.shadowBlur = 14; luaDeitada(c, x, y + 11, 38, 13); }
    else if (E.olho === 'dorme') { c.shadowBlur = 10; luaDeitada(c, x, y + 1, -22, -7); }
    else if (E.piscaUm && lado > 0) { c.shadowBlur = 10; luaDeitada(c, x, y + 8, 26, 9); }
    else olho(c, x, y, E, e, cor, lado);
    c.shadowBlur = 0;
  }
  // boca: uma linha só, que se dobra e se abre aos poucos
  const [w, curva, abre, inclina, onda] = e.boca || E.boca, Y = 37 - Math.max(0, curva) * .35, linha = (v, k) => Y + curva * (1 - v * v) + k * Math.sqrt(1 - v * v) - inclina * v + onda * sin(v * PI);
  c.beginPath(); for (let i = 0; i <= 20; i++) { const v = i / 10 - 1; c.lineTo(v * w, linha(v, 0)); }
  if (abre > .6) { for (let i = 20; i >= 0; i--) { const v = i / 10 - 1; c.lineTo(v * w, linha(v, abre)); } c.closePath(); c.fillStyle = '#1a1236'; c.fill(); }
  c.strokeStyle = CORES.calmo[3]; c.lineWidth = 3.4; c.stroke();
  if (E.lagrima) { c.fillStyle = '#bfe0ff'; for (const [l, d] of [[-1, 0], [1, .5]]) { const q = (e.t * .5 + d) % 1, y = 26 + q * q * 26; c.globalAlpha = Math.min(1, q * 6) * (1 - Math.max(0, q - .8) * 5); c.beginPath(); c.moveTo(l * 50, y - 8); c.quadraticCurveTo(l * 50 + 6, y + 4, l * 50, y + 5); c.quadraticCurveTo(l * 50 - 6, y + 4, l * 50, y - 8); c.fill(); } c.globalAlpha = 1; }
}
