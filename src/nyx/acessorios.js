// Acessórios do Nyx: cada peça é uma imagem presa a um ponto do corpo (cabeça, rosto, gola, mão) e acompanha todas as poses.
import { IMAGENS } from './imagens.js';
import { POSES } from './poses.js';
const { sin, cos, PI, abs, atan2, hypot } = Math, RAD = PI / 180;
// caixa de cada desenho: x, y, largura, altura
export const CAIXA = {
  fone: [47, 38, 266, 141],
  chapeu: [79, 1, 202, 101],
  coroa: [96, -10, 168, 123],
  chapeuPirata: [67, -5, 226, 106],
  touca: [97, -6, 166, 110],
  bone: [100, 19, 192, 84],
  chapeuFesta: [115, -22, 130, 128],
  bandana: [81, 57, 250, 66],
  gorroNatal: [89, -2, 216, 132],
  orelhinhas: [96, 13, 168, 75],
  tiara: [105, 21, 150, 68],
  capaceteObra: [87, 18, 186, 85],
  foneDJ: [47, 38, 266, 141],
  chapeuMago: [65, -54, 230, 162],
  capelo: [81, 18, 203, 113],
  coroaPrismatica: [89, -13, 182, 127],
  haloOrbital: [103, -3, 154, 41],
  oculos: [89, 96, 181, 86],
  oculosNerd: [81, 102, 198, 91],
  vendaPirata: [61, 98, 240, 89],
  oculosAviador: [91, 94, 178, 87],
  oculos3d: [75, 93, 210, 98],
  monoculo: [168, 95, 96, 146],
  mascaraHeroi: [73, 86, 214, 111],
  viseiraHolografica: [65, 92, 230, 100],
  brincosCristal: [158, 113, 44, 74],
  laco: [117, 206, 126, 81],
  gravataBorboleta: [123, 213, 114, 65],
  cachecol: [117, 208, 127, 105],
  colarDev: [129, 208, 102, 69],
  medalha: [137, 210, 86, 93],
  golaSocial: [120, 211, 120, 71],
  colarHavaiano: [123, 211, 114, 65],
  golaNucleo: [127, 203, 106, 43],
  escudo: [18, 235, 119, 146],
  tampaPanela: [5, 253, 124, 122],
  placaStop: [20, 246, 112, 112],
  livroGrosso: [23, 245, 112, 122],
  espada: [-64, -132, 158, 205],
  arco: [230, 226, 116, 134],
  sorvete: [-47, -81, 95, 157],
  guardaChuva: [-80, -164, 178, 229],
  chaveInglesa: [245, 228, 118, 130],
  bandeiraCorrida: [265, 222, 89, 145],
  microfone: [-49, -84, 107, 145],
  martelo: [248, 245, 110, 104],
  grimorio: [-52, -62, 107, 122],
  varinha: [-54, -96, 128, 157],
  tecladoMini: [-75, -45, 149, 89],
  controle: [233, 269, 132, 98],
  trofeu: [-60, -65, 119, 111],
  elmoEspartano: [84, 9, 192, 95],
  haloOrbitalTras: [103, -20, 154, 35],
};
// por onde a mão segura; quem não está aqui flutua ao lado dele
const PEGA = { espada: [-11, 21, 14], arco: [258, 291, 0], sorvete: [-7, 46, 18], guardaChuva: [-3, 16, 6], chaveInglesa: [264, 326, 4], bandeiraCorrida: [274, 332, 12], microfone: [-8, 22, 12], martelo: [263, 332, 16], varinha: [-10, 17, 12], trofeu: [-42, -24, 4] };
const gira = (x, y, g) => [x * cos(g) - y * sin(g), x * sin(g) + y * cos(g)];
const LUGARES = ['head', 'face', 'neck', 'hand', 'shield', 'costas'];
const fotos = {};
function foto(id, base) { let f = fotos[id]; if (!f) { f = fotos[id] = new Image(); f.src = `${base}/itens/${id}.webp${IMAGENS}`; } return f.complete && f.naturalWidth ? f : null; }
export const preparaItens = (lista, base) => Promise.all(lista.filter(i => CAIXA[i]).map(i => { foto(i, base); return fotos[i].decode().catch(() => {}); }));

export class Roupa {
  constructor(nyx) { this.n = nyx; this.usa = {}; this.lugar = {}; }
  troca(gear = {}) {
    this.usa = {}; for (const l of LUGARES) this.usa[l] = [gear[l], gear[l + '2']].filter(Boolean);
    this.esparta = this.usa.hand.includes('espada') && this.usa.shield.includes('escudo'); this.tem = LUGARES.some(l => this.usa[l].length);
    const ids = LUGARES.flatMap(l => this.usa[l]); if (ids.includes('haloOrbital')) ids.push('haloOrbitalTras'); if (this.esparta) ids.push('elmoEspartano'); this.ids = ids; return preparaItens(ids, this.n.base);
  }
  peca(id, [x, y], giro, k, [ax, ay]) { const f = foto(id, this.n.base), b = CAIXA[id]; if (!f || !b) return; const c = this.n.x; c.save(); c.translate(x, y); c.rotate(giro); c.scale(k, k); c.drawImage(f, b[0] - ax, b[1] - ay, b[2], b[3]); c.restore(); }
  mede(p, P, leva) { // referenciais deste quadro: cabeça e gola
    const n = this.n, o = leva(P.v[0], P.v[1]), q = leva(P.v[0] + 40, P.v[1]), a = atan2(q[1] - o[1], q[0] - o[0]), z = hypot(q[0] - o[0], q[1] - o[1]) / 40; this.p = p; this.P = P; this.leva = leva; this.cab = { o, a, z };
    if (P.g) { const g = n.corpo([P.g[0], P.g[1]], p), h = n.corpo([P.g[0] + 40, P.g[1]], p); this.gola = { o: g, a: atan2(h[1] - g[1], h[0] - g[0]) + P.g[2] * RAD, z: P.g[3], voa: ((P.g[4] || P.g[2]) - P.g[2]) * RAD }; } else this.gola = null;
  }
  noTopo(id, i = 0) { const { o, a, z } = this.cab, t = this.P.t, d = gira((t[0] - this.P.v[0]) * z, (t[1] - this.P.v[1]) * z, a), g = a + t[2] * RAD + this.n.mola.a * .006, sobe = gira(0, i * -30, g), alto = id.startsWith('halo') ? 4 * sin(this.n.T * 2) : 0; this.peca(id, [o[0] + d[0] + sobe[0], o[1] + d[1] + sobe[1] + alto], g, .9 * t[3] * z * (i ? .86 : 1), [180, 62]); }
  flutua(id, lado, i, chave, k) { // ao lado do corpo, chegando com suavidade
    const n = this.n, p = this.p, T = n.T, lupa = p.pose === 'lupa' && lado > 0 && !i, deitado = p.pose === 'dormindo', alvo = [280 + lado * (i || lupa || deitado ? 186 : 162) + p.x * .8, (i ? 335 : 440) + (lupa ? 62 : deitado ? 30 : 0) - p.pulo * 60]; const l = this.vai(chave, alvo, 0), b = CAIXA[id]; this.peca(id, [l[0], l[1] + 7 * sin(T * 1.8 + i * 2 + lado)], .09 * sin(T * 1.3 + i + lado), k * (i ? .86 : 1), [b[0] + b[2] / 2, b[1] + b[3] / 2]);
  }
  vai(chave, alvo, giro) { const l = this.lugar[chave], T = this.n.T; if (!l || T - l.T > .25 || T < l.T) { this.lugar[chave] = { q: [...alvo], g: giro, T }; return alvo; } const k = 1 - Math.exp(-(T - l.T) * 11); l.q[0] += (alvo[0] - l.q[0]) * k; l.q[1] += (alvo[1] - l.q[1]) * k; l.g += (giro - l.g) * k; l.T = T; return l.q; }
  mao() { // a peça fica atrás da mão, que fecha em volta do cabo
    this.usa.hand.forEach((id, i) => { const m = this.P.m?.[1], e = PEGA[id]; if (i || !m || !e) return; const n = this.n, p = this.p, s = m[2] ? p.braco[1] : 0; let q = [m[0], m[1]]; if (s) { const o = this.P.b[1], d = gira(q[0] - o[0], q[1] - o[1], s * RAD); q = [o[0] + d[0], o[1] + d[1]]; }
      const x = n.corpo(q, p), g = (e[2] + s * .8 + p.inclina) * RAD + .04 * sin(n.T * 2) + n.mola.a * .004, l = this.vai('m0', x, g); this.peca(id, abs(l[0] - x[0]) + abs(l[1] - x[1]) < 5 ? x : l, g, .84, e); });
  }
  tras() {
    if (this.gola && !this.P.semCapa) { const capas = this.usa.costas.filter(i => i === 'capaHeroi').length; if (this.esparta && !capas) this.capa(1, ['#6a55d8', '#3a2a92', '#150d3c'], '#bda7ff'); if (capas > 1) this.capa(1.14, ['#ffcf5c', '#c98a1c', '#6b4208'], '#ffe9a8'); if (capas) this.capa(1, ['#ff6a6a', '#d32535', '#6a0c1c'], '#ffd873'); }
    if (this.usa.head.includes('haloOrbital')) this.noTopo('haloOrbitalTras', this.usa.head.indexOf('haloOrbital')); this.mao();
  }
  capa(k, [a, b, d], ouro) {
    const n = this.n, c = n.x, { o, a: g, z, voa } = this.gola, T = n.T, N = 12, v = n.mola.a * 1.6, alto = (voa ? 158 : 104) * z * k, topo = [], barra = []; c.save(); c.translate(o[0], o[1] + 4); c.rotate(g * .9 + voa); c.globalAlpha = 1 - this.p.some;
    for (let i = 0; i <= N; i++) { const u = i / N * 2 - 1; topo.push([u * 33 * z * k, abs(u) * 5]); barra.push([u * (voa ? 62 : 84) * z * k + v + 4 * sin(T * 1.9 + i * .8), alto + 7 * sin(i * 1.55 + T * 2.3) - abs(u) * 13]); }
    const lado = (A, B, s) => [A[0] + (B[0] - A[0]) * .5 + s * 10, A[1] + (B[1] - A[1]) * .42], G = c.createLinearGradient(0, 0, 0, alto); G.addColorStop(0, d); G.addColorStop(.35, b); G.addColorStop(1, a);
    const corpo = () => { c.beginPath(); c.moveTo(...topo[0]); c.quadraticCurveTo(...lado(topo[0], barra[0], -1), ...barra[0]); for (let i = 1; i <= N; i++) { const m = [(barra[i - 1][0] + barra[i][0]) / 2, (barra[i - 1][1] + barra[i][1]) / 2]; c.quadraticCurveTo(...barra[i - 1], ...m); } c.lineTo(...barra[N]); c.quadraticCurveTo(...lado(topo[N], barra[N], 1), ...topo[N]); c.closePath(); };
    corpo(); c.fillStyle = G; c.fill(); c.save(); c.clip(); for (let i = 1; i < N; i += 2) { c.beginPath(); c.moveTo(...topo[i]); c.quadraticCurveTo(...lado(topo[i], barra[i], 0), ...barra[i]); c.strokeStyle = i % 4 === 1 ? '#00000055' : '#ffffff2e'; c.lineWidth = i % 4 === 1 ? 11 : 6; c.stroke(); } c.restore();
    corpo(); c.strokeStyle = '#150d33'; c.lineWidth = 2.5; c.stroke(); c.beginPath(); c.moveTo(...barra[0]); for (let i = 1; i <= N; i++) { const m = [(barra[i - 1][0] + barra[i][0]) / 2, (barra[i - 1][1] + barra[i][1]) / 2]; c.quadraticCurveTo(...barra[i - 1], ...m); } c.lineTo(...barra[N]); c.strokeStyle = ouro; c.lineWidth = 3.5; c.stroke(); c.restore();
  }
  recorte(traca) { const c = this.n.x; c.save(); c.beginPath(); traca(c); c.clip(); c.drawImage(this.n.o.tela, 0, 0, 560, 580); c.restore(); }
  cabecaNaFrente() { const { o, a, z } = this.cab, v = this.P.v; this.recorte(c => { for (let i = 0; i < 40; i++) { const t = i / 40 * 2 * PI, e = 2 / 3, x = Math.sign(cos(t)) * abs(cos(t)) ** e * v[2] * .6 * z + 1, y = Math.sign(sin(t)) * abs(sin(t)) ** e * v[3] * .7 * z - 6, q = gira(x, y, a + v[4] * RAD); c.lineTo(o[0] + q[0], o[1] + q[1]); } }); }
  objetosNaFrente() { for (const l of this.P.f || []) this.recorte(c => { for (const [x, y] of l) c.lineTo(...this.leva(x, y)); }); }
  frente() {
    const { usa: U, P, n, p } = this, c = n.x; c.globalAlpha = 1 - p.some;
    if (this.gola && !P.semPescoco) { if (U.costas.includes('capaHeroi') || this.esparta) this.broches(); [...U.neck].reverse().forEach((id, i, l) => { const s = l.length - 1 - i, { o, a, z } = this.gola, d = gira(s * 6, s * 4, a); this.peca(id, [o[0] + d[0], o[1] + d[1]], a + n.mola.a * .004, .72 * z * (s ? .95 : 1), [180, 218]); }); if (U.neck.length || U.costas.length || this.esparta) this.cabecaNaFrente(); }
    U.face.forEach((id, i) => { if (id === 'brincosCristal') return; const { o, a, z } = this.cab, d = gira(i * 6, i * 3, a); this.peca(id, [o[0] + d[0], o[1] + d[1]], a + P.v[4] * RAD, .87 * P.v[2] / 146.8 * z * (i ? .96 : 1), [180, 146]); });
    if (U.neck.length || U.face.length || U.costas.length) this.objetosNaFrente();
    if (U.face.includes('brincosCristal')) P.j.forEach(([x, y]) => this.peca('brincosCristal', this.leva(x, y), -n.mola.a * .03 + .05 * sin(n.T * 2.1), .6, [180, 124]));
    U.head.forEach((id, i) => this.noTopo(id, i)); if (this.esparta && !U.head.length) this.noTopo('elmoEspartano');
    U.shield.forEach((id, i) => { const m = P.m?.[0]; if (i || !m) return this.flutua(id, -1, i, 'e' + i, .66); const x = n.corpo([m[0] - 14, m[1] - 6], p), b = CAIXA[id], l = this.vai('e0', x, 0); this.peca(id, abs(l[0] - x[0]) + abs(l[1] - x[1]) < 5 ? x : l, -.06 + .02 * sin(n.T * 2), .66, id === 'tampaPanela' ? [75, 307] : [b[0] + b[2] / 2, b[1] + b[3] / 2]); });
    U.hand.forEach((id, i) => { if (i || !P.m?.[1] || !PEGA[id]) this.flutua(id, 1, i, 'm' + i, .78); }); c.globalAlpha = 1;
  }
  broches() { const { o, a, z } = this.gola, c = this.n.x; for (const s of [-1, 1]) { const d = gira(s * 29 * z, 7, a); c.save(); c.translate(o[0] + d[0], o[1] + d[1]); const g = c.createRadialGradient(-2, -3, 1, 0, 0, 8); g.addColorStop(0, '#fffbe0'); g.addColorStop(.5, '#ffc53d'); g.addColorStop(1, '#9a5f08'); c.fillStyle = g; c.strokeStyle = '#150d33'; c.lineWidth = 1.5; c.beginPath(); c.arc(0, 0, 7 * z, 0, 7); c.fill(); c.stroke(); c.restore(); } }
}
