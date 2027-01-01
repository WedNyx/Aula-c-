// Rosto do Nyx: desenhado na telinha, na mesma medida do Nyx antigo (176 x 101, centro em 0,0).
// Os olhos grandes com lua são a marca dele; as outras expressões trocam o desenho dos olhos.
const { PI, sin, cos } = Math;
export const CORES = {
  calmo: ['#68e8ff', '#eef1ff'], pensa: ['#ffd66e', '#fff0af'], acerto: ['#70f2c2', '#dffff4'], erro: ['#ff93c6', '#ffe3f2'],
  amor: ['#ff7db8', '#ffe3f2'], festa: ['#ffd24d', '#fff6c8'], sono: ['#a99cff', '#d9d3ff'], triste: ['#7fb4ff', '#dbe9ff'], foco: ['#68e8ff', '#dff8ff'],
};
// olho: lua | arco | dorme | estrela | coracao · piscaUm: fecha só o direito
export const EXPRESSOES = {
  normal: { cor: 'calmo', olho: 'lua', boca: 'sorriso' },
  sorrindo: { cor: 'calmo', olho: 'lua', boca: 'sorrisao', corado: 1 },
  piscadela: { cor: 'calmo', olho: 'lua', boca: 'sorrisao', corado: 1, piscaUm: 1 },
  alegria: { cor: 'acerto', olho: 'arco', boca: 'aberta', corado: 1 },
  estrela: { cor: 'festa', olho: 'estrela', boca: 'aberta', corado: 1 },
  coracao: { cor: 'amor', olho: 'coracao', boca: 'sorrisao', corado: 1 },
  surpreso: { cor: 'calmo', olho: 'lua', boca: 'o', pupila: .62, maior: 1.1 },
  pensando: { cor: 'pensa', olho: 'lua', boca: 'lado', x: 7, y: -9 },
  confuso: { cor: 'pensa', olho: 'lua', boca: 'onda', torto: 1 },
  preocupado: { cor: 'erro', olho: 'lua', boca: 'onda', sobra: -1, pupila: .78 },
  triste: { cor: 'triste', olho: 'lua', boca: 'triste', sobra: -1, tampa: .3, y: 8, lagrima: 1 },
  determinado: { cor: 'foco', olho: 'lua', boca: 'lado', sobra: 1, tampa: .2 },
  sonolento: { cor: 'sono', olho: 'lua', boca: 'o', tampa: .55, y: 6 },
  dormindo: { cor: 'sono', olho: 'dorme', boca: 'sorriso' },
  falando: { cor: 'calmo', olho: 'lua', boca: 'fala', corado: .6 },
};
export const FACE = { w: 528, h: 330 };

function lua(c, x, y, rx, ry, e, cor, abre, E, lado) {
  c.save();
  if (E.tampa || E.sobra) { const t = (E.tampa || .12) * ry * 2, i = (E.sobra || 0) * lado * 11, h = y - ry + t; c.beginPath(); c.moveTo(x - 40, h + i); c.lineTo(x + 40, h - i); c.lineTo(x + 40, y + 60); c.lineTo(x - 40, y + 60); c.clip(); } // pálpebra dá o humor
  c.translate(x, y); c.beginPath(); c.ellipse(0, 0, rx, Math.max(1.6, ry * abre), 0, 0, 7); c.clip();
  const g = c.createRadialGradient(0, -4, 2, 0, 0, ry); g.addColorStop(0, '#fff'); g.addColorStop(.6, cor[1]); g.addColorStop(1, '#a5b2ff'); c.fillStyle = g; c.fillRect(-60, -60, 120, 120);
  const k = e.pupila, px = e.x, py = e.y;
  c.save(); c.translate(px, py); c.scale(k, k); c.fillStyle = '#0b0918'; c.beginPath(); c.arc(0, 0, 20, 0, 7); c.fill();
  c.fillStyle = cor[0]; c.globalAlpha = .95; c.beginPath(); c.arc(1, 1, 13.5, .5, PI + .9); c.arc(5.5, -3.5, 12.5, PI + .25, .95, true); c.fill(); c.globalAlpha = 1;
  c.fillStyle = '#fff'; c.beginPath(); c.arc(-7, -8.5, 5.6, 0, 7); c.arc(8, 9, 2.4, 0, 7); c.fill(); c.restore();
  c.restore();
}
const forma = {
  estrela(c, r) { c.beginPath(); for (let i = 0; i < 10; i++) { const a = -PI / 2 + i * PI / 5, q = i % 2 ? r * .5 : r; c.lineTo(cos(a) * q, sin(a) * q); } c.closePath(); },
  coracao(c, r) { c.beginPath(); c.moveTo(0, r * .85); c.bezierCurveTo(-r * 1.5, -r * .25, -r * .6, -r * 1.15, 0, -r * .4); c.bezierCurveTo(r * .6, -r * 1.15, r * 1.5, -r * .25, 0, r * .85); c.closePath(); },
};

/** e: { nome, abre 0..1, x, y (olhar extra), fala 0..1, t } */
export function desenhaRosto(c, e, visor) {
  const E = EXPRESSOES[e.nome] || EXPRESSOES.normal, cor = CORES[E.cor], s = Math.min(FACE.w / 176, FACE.h / (visor[3] / visor[2] * 176));
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, FACE.w, FACE.h); c.translate(FACE.w / 2, FACE.h / 2);
  // a imagem do rosto cobre a telinha inteira; aqui desfaz o achatamento para os olhos ficarem redondos
  const kx = FACE.w / visor[2], ky = FACE.h / visor[3], u = Math.min(visor[2] / 170, visor[3] / 100); c.scale(kx * u, ky * u);
  c.lineCap = 'round'; c.lineJoin = 'round';
  // brilho de vidro e luz da própria tela
  const halo = c.createRadialGradient(0, 4, 8, 0, 4, 92); halo.addColorStop(0, cor[0] + '30'); halo.addColorStop(1, cor[0] + '00'); c.fillStyle = halo; c.fillRect(-100, -70, 200, 140);
  c.strokeStyle = 'rgba(255,255,255,.10)'; c.lineWidth = 4; c.beginPath(); c.moveTo(-62, -36); c.quadraticCurveTo(0, -51, 58, -38); c.stroke();
  c.shadowColor = cor[0]; c.shadowBlur = 16;
  const ex = { pupila: E.pupila || 1, x: (E.x || 0) + (e.x || 0), y: (E.y || 0) + (e.y || 0) }, pulsa = 1 + .07 * sin(e.t * 7);
  for (const lado of [-1, 1]) {
    const x = lado * 34, y = -6, abre = (E.piscaUm && lado > 0 ? 0 : 1) * e.abre;
    if (E.olho === 'lua') {
      if (abre < .1) { c.strokeStyle = cor[1]; c.lineWidth = 7; c.beginPath(); if (E.piscaUm && lado > 0) { c.moveTo(x - 20, y + 6); c.quadraticCurveTo(x, y - 14, x + 20, y + 6); } else { c.moveTo(x - 21, y); c.quadraticCurveTo(x, y + 7, x + 21, y); } c.stroke(); continue; }
      const m = (E.maior || 1) * (E.torto ? (lado < 0 ? .8 : 1.08) : 1);
      lua(c, x, y, 27 * m, 33 * m, ex, cor, abre, E, lado);
    } else if (E.olho === 'arco') { c.strokeStyle = cor[1]; c.lineWidth = 11; c.beginPath(); c.moveTo(x - 23, y + 8); c.quadraticCurveTo(x, y - 24 * (.6 + .4 * e.abre), x + 23, y + 8); c.stroke();
    } else if (E.olho === 'dorme') { c.strokeStyle = cor[1]; c.lineWidth = 6.5; c.beginPath(); c.moveTo(x - 21, y); c.quadraticCurveTo(x, y + 17, x + 21, y); c.stroke();
    } else { c.save(); c.translate(x, y); c.scale(pulsa, pulsa * Math.max(.1, e.abre)); c.rotate(E.olho === 'estrela' ? sin(e.t * 3) * .12 : 0); forma[E.olho](c, E.olho === 'estrela' ? 30 : 27); const g = c.createLinearGradient(0, -28, 0, 28); g.addColorStop(0, cor[1]); g.addColorStop(1, cor[0]); c.fillStyle = g; c.strokeStyle = cor[0]; c.lineWidth = 5; c.stroke(); c.fill(); c.restore(); }
  }
  c.shadowBlur = 8;
  if (E.corado) { c.save(); c.shadowBlur = 0; c.fillStyle = '#ff8fd0'; c.globalAlpha = .5 * E.corado; for (const l of [-1, 1]) { c.beginPath(); c.ellipse(l * 64, 21, 9, 5, 0, 0, 7); c.fill(); } c.restore(); }
  c.strokeStyle = cor[1]; c.fillStyle = cor[1]; c.lineWidth = 4; c.beginPath();
  const b = E.boca, Y = 33;
  if (b === 'sorriso') { c.moveTo(-10, Y); c.quadraticCurveTo(0, Y + 8, 10, Y); c.stroke(); }
  else if (b === 'sorrisao') { c.moveTo(-15, Y - 2); c.quadraticCurveTo(0, Y + 13, 15, Y - 2); c.stroke(); }
  else if (b === 'lado') { c.moveTo(-8, Y + 2); c.quadraticCurveTo(3, Y + 3, 10, Y - 3); c.stroke(); }
  else if (b === 'triste') { c.moveTo(-11, Y + 6); c.quadraticCurveTo(0, Y - 5, 11, Y + 6); c.stroke(); }
  else if (b === 'onda') { c.moveTo(-14, Y + 2); c.quadraticCurveTo(-7, Y - 6, 0, Y + 2); c.quadraticCurveTo(7, Y + 9, 14, Y); c.stroke(); }
  else if (b === 'o') { c.ellipse(0, Y + 2, 6, 7.5, 0, 0, 7); c.stroke(); }
  else if (b === 'aberta') { c.moveTo(-15, Y - 4); c.quadraticCurveTo(0, Y, 15, Y - 4); c.quadraticCurveTo(12, Y + 14, 0, Y + 14); c.quadraticCurveTo(-12, Y + 14, -15, Y - 4); c.fill(); c.shadowBlur = 0; c.fillStyle = '#ff7fb0'; c.beginPath(); c.ellipse(0, Y + 10, 6.5, 3.4, 0, 0, 7); c.fill(); }
  else if (b === 'fala') { const f = e.fala || 0; c.moveTo(-13, Y - 2); c.quadraticCurveTo(0, Y + 2, 13, Y - 2); c.quadraticCurveTo(10, Y + 3 + 13 * f, 0, Y + 3 + 13 * f); c.quadraticCurveTo(-10, Y + 3 + 13 * f, -13, Y - 2); c.fill(); }
  if (E.lagrima) { c.shadowBlur = 6; c.fillStyle = '#bfe0ff'; for (const [l, d] of [[-1, 0], [1, .5]]) { const q = (e.t * .55 + d) % 1, y = 20 + q * q * 34; c.globalAlpha = Math.min(1, q * 6) * (1 - Math.max(0, q - .8) * 5); c.beginPath(); c.moveTo(l * 46, y - 9); c.quadraticCurveTo(l * 46 + 7, y + 5, l * 46, y + 6); c.quadraticCurveTo(l * 46 - 7, y + 5, l * 46, y - 9); c.fill(); } c.globalAlpha = 1; }
  c.shadowBlur = 0;
}
