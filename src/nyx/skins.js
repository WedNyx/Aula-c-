// Aparências do Nyx: o corpo é sempre o mesmo, mudam a cor, os cristais, o anel e o cenário atrás dele.
// corpo e cristal: [sombra, cor, luz] · anel: traço · gema: pedrinhas que orbitam · olho: [brilho, olho, borda] · tras/frente: cenário
const { sin, cos, PI, abs, max, min } = Math, V = 2 * PI;
const sorteio = (s = 7) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const passo = (a, b, x) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const pontos = (n, r0, r1, s) => { const z = sorteio(s); return Array.from({ length: n }, () => { const a = z() * V, r = r0 + z() * (r1 - r0); return [cos(a) * r, sin(a) * r * .95, 1 + z() * 2.2, z() * 6]; }); };
const estrelas = (c, l, T, cor) => { c.fillStyle = cor; for (const [x, y, r, f] of l) { c.globalAlpha = .25 + .75 * abs(sin(T * 1.1 + f)); c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); } c.globalAlpha = 1; };
const brilho = (c, r, cor, o) => { const g = c.createRadialGradient(0, 0, 20, 0, 0, r); g.addColorStop(0, cor); g.addColorStop(1, cor.slice(0, 7) + '00'); c.globalAlpha = o; c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); c.globalAlpha = 1; };
const caco = (c, x, y, r, g, a, b) => { c.save(); c.translate(x, y); c.rotate(g); const q = c.createLinearGradient(-r, -r, r, r); q.addColorStop(0, '#fff'); q.addColorStop(.4, a); q.addColorStop(1, b); c.fillStyle = q; c.beginPath(); c.moveTo(0, -r * 1.5); c.lineTo(r * .75, -r * .1); c.lineTo(0, r * 1.5); c.lineTo(-r * .75, -r * .1); c.closePath(); c.fill(); c.globalAlpha *= .6; c.fillStyle = '#fff'; c.beginPath(); c.moveTo(0, -r * 1.5); c.lineTo(r * .1, r * .1); c.lineTo(-r * .75, -r * .1); c.fill(); c.restore(); };
const lua = (c, x, y, r, g = -.5) => { c.save(); c.translate(x, y); c.rotate(g); c.beginPath(); c.arc(0, 0, r, .9, V - .9); c.quadraticCurveTo(-r * .55, 0, cos(.9) * r, sin(.9) * r); c.closePath(); c.fill(); c.restore(); };
const hex = (c, r, g = 0) => { c.beginPath(); for (let i = 0; i < 6; i++) { const a = g - PI / 2 + i * V / 6; c.lineTo(cos(a) * r, sin(a) * r); } c.closePath(); };
const escudo = (c, r) => { c.beginPath(); c.moveTo(0, -r); c.quadraticCurveTo(r * .5, -r * .7, r * .85, -r * .7); c.quadraticCurveTo(r * .9, r * .5, 0, r * 1.1); c.quadraticCurveTo(-r * .9, r * .5, -r * .85, -r * .7); c.quadraticCurveTo(-r * .5, -r * .7, 0, -r); c.closePath(); };
const arcoIris = (T, f) => `hsl(${(T * 26 + f) % 360} 95% ${f % 7 ? 72 : 66}%)`;
const hsl = (h, s, l) => { const f = n => { const k = (n + h / 30) % 12; return Math.round(255 * (l - s * min(l, 1 - l) * max(-1, min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }; return '#' + f(0) + f(8) + f(4); };

const P0 = pontos(26, 90, 195, 3), P1 = pontos(40, 60, 190, 21), P2 = pontos(18, 110, 185, 9);
const CEU = [[-150, -62], [-108, -118], [-52, -150], [6, -176], [64, -128], [122, -146], [168, -74], [150, 4], [176, 74], [118, 120], [-172, 24], [-138, 92]], LINHAS = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [0, 10, 11]];

/** planetas da Órbita: um anel inclinado com metade atrás e metade na frente do corpo */
function planetas(c, T, frente) {
  for (const [R, r, g, v, cor, l] of [[172, 50, -.24, .55, '#70efff', [[0, 13, '#48dff2', '#1d6fb8'], [2.6, 7, '#fff2b9', '#d79b3a']]], [150, 62, .66, -.42, '#a89cff', [[1, 10, '#c9b8ff', '#6a4fd0'], [4, 6, '#9ff3ff', '#3c8fd8']]]]) {
    c.save(); c.rotate(g); c.strokeStyle = cor; c.lineWidth = 2.4; c.globalAlpha = frente ? .75 : .4; c.beginPath(); c.ellipse(0, 20, R, r, 0, frente ? .32 : PI - .3, frente ? PI - .32 : V + .3); c.stroke();
    for (const [f, k, a, b] of l) { const q = T * v + f, z = sin(q); if ((z > 0) !== frente) continue; const s = k * (1 + z * .22); c.save(); c.translate(cos(q) * R, 20 + z * r); c.globalAlpha = 1; c.shadowColor = a; c.shadowBlur = 12; const G = c.createRadialGradient(-s * .4, -s * .4, 1, 0, 0, s); G.addColorStop(0, '#fff'); G.addColorStop(.35, a); G.addColorStop(1, b); c.fillStyle = G; c.beginPath(); c.arc(0, 0, s, 0, 7); c.fill(); c.shadowBlur = 0; if (k > 12) { c.strokeStyle = '#eaffff'; c.lineWidth = 2.6; c.globalAlpha = .9; c.beginPath(); c.ellipse(0, 0, s * 1.75, s * .5, -.3, 0, 7); c.stroke(); } c.restore(); }
    c.restore();
  }
}
/** anel de água da Maré: uma fita contínua, mais grossa na frente */
function onda(c, T, frente) {
  c.save(); c.rotate(-.1); c.translate(0, 36); const de = frente ? 0 : PI, N = 48;
  for (const [R, r, h, o, a, b] of [[152, 44, 17, .55, '#1f78d8', '#59dfff'], [148, 42, 9, .85, '#45cdf7', '#d8fbff'], [150, 40, 2.4, .95, '#ffffff', '#ffffff']]) {
    const meio = q => sin(q) * r + 4.5 * sin(q * 4 + T * 2.6) + 2 * sin(q * 7 - T * 1.9), esp = q => h * (.45 + .55 * abs(sin(q))) * (frente ? 1 : .6), cima = [], baixo = [];
    for (let i = 0; i <= N; i++) { const q = de + i / N * PI, x = cos(q) * R, y = meio(q), e = esp(q) / 2; cima.push([x, y - e]); baixo.unshift([x, y + e]); }
    const g = c.createLinearGradient(-R, 0, R, 0); g.addColorStop(0, b); g.addColorStop(.5, a); g.addColorStop(1, b);
    c.fillStyle = g; c.globalAlpha = o * (frente ? 1 : .55); c.beginPath(); for (const p of [...cima, ...baixo]) c.lineTo(...p); c.closePath(); c.fill();
  }
  c.restore(); c.globalAlpha = 1;
}
function cortina(c, T, lado) { // uma asa de aurora: faixas que sobem ondulando
  c.globalCompositeOperation = 'lighter';
  for (let f = 0; f < 4; f++) {
    const cores = [['#3dffd0', '#3aa8ff'], ['#5cf0ff', '#8d6bff'], ['#7dffb8', '#4f7dff'], ['#d08bff', '#4ff0ff']][f];
    for (let i = 0; i < 22; i++) { const u = i / 21, x = lado * (34 + u * 142 + f * 5) + 9 * sin(u * 5 + T * 1.1 + f * 1.7), alto = (265 + 52 * sin(u * 4.2 + f * 1.3 + T * .7)) * (1 - u * .3), base = 120 - u * 62 + 14 * sin(u * 6 + T * .9 + f); const g = c.createLinearGradient(0, base, 0, base - alto); g.addColorStop(0, cores[1] + '00'); g.addColorStop(.22, cores[1]); g.addColorStop(.6, cores[0]); g.addColorStop(1, cores[0] + '00'); c.globalAlpha = .22 * (1 - passo(.35, 1, u)) * (.55 + .45 * passo(0, .2, u)) * (.7 + .3 * sin(T * 1.6 + u * 9 + f)); c.fillStyle = g; c.fillRect(x - 7, base - alto, 15, alto); }
  }
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
}

export const SKINS = {
  skinPrismaOrbital: {
    corpo: ['#2d1c63', '#8a5ae6', '#ffd9fb'], anel: '#ffb3f2', gema: '#ffb3f2', olho: ['#ff9df0', '#fbf0ff', '#d9b3ff'],
    cristal: T => { const h = 255 + 68 * sin(T * .55); return [hsl(h, .65, .42), hsl(h + 12, .95, .7), hsl(h + 30, 1, .9)]; }, anelVivo: T => hsl(255 + 68 * sin(T * .55 + .6), .95, .78),
    tras(c, T) { brilho(c, 185, '#b77dff88', .55); c.save(); c.rotate(T * .05); for (let i = 0; i < 12; i++) { c.rotate(V / 12); c.globalAlpha = .05 + .05 * sin(T * 1.3 + i); const g = c.createLinearGradient(0, -40, 0, -195); g.addColorStop(0, arcoIris(T, i * 30)); g.addColorStop(1, '#ffffff00'); c.fillStyle = g; c.beginPath(); c.moveTo(-5, -40); c.lineTo(-26, -195); c.lineTo(26, -195); c.lineTo(5, -40); c.fill(); } c.restore(); c.globalAlpha = 1;
      [[-158, -62, 15], [162, -40, 17], [-170, 52, 11], [154, 74, 12], [-112, -138, 10], [118, -136, 11]].forEach(([x, y, r], i) => { c.globalAlpha = .95; caco(c, x, y + 8 * sin(T * 1.4 + i * 1.3), r, .3 * sin(T * .8 + i), arcoIris(T, i * 60), arcoIris(T, i * 60 + 90)); }); c.globalAlpha = 1; },
  },
  skinOrbita: {
    corpo: ['#171449', '#4a4bd0', '#c7d4ff'], cristal: ['#0d5f86', '#35d6f2', '#e3ffff'], olho: ['#68e8ff', '#eef9ff', '#a3d2ff'], semAnel: true,
    tras(c, T) { brilho(c, 180, '#4f6bff88', .5); estrelas(c, P0, T, '#dfeaff'); planetas(c, T, false); }, frente(c, T) { planetas(c, T, true); },
  },
  skinGuardiao: {
    corpo: ['#1f1140', '#54349c', '#ffe3a0'], cristal: ['#8a5200', '#ffc53d', '#fff6cf'], anel: '#ffd873', gema: '#ffc53d', pedra: 'escudo', olho: ['#ffd66e', '#fff9e8', '#f0d69a'],
    tras(c, T) { c.translate(0, -14); c.scale(.93, .93); brilho(c, 185, '#ffb83d77', .5); c.lineJoin = 'round'; c.shadowColor = '#ffb83d'; c.shadowBlur = 16; c.strokeStyle = '#ffd873'; c.lineWidth = 5; c.globalAlpha = .85; hex(c, 178); c.stroke(); c.shadowBlur = 0; c.fillStyle = '#3a1f78'; c.globalAlpha = .38; hex(c, 172); c.fill(); c.globalAlpha = .6; c.lineWidth = 2; c.setLineDash([18, 12]); c.lineDashOffset = -T * 14; hex(c, 156); c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
      for (let i = 0; i < 6; i++) { const a = -PI / 2 + i * V / 6, o = .6 + .4 * sin(T * 2 - i); c.save(); c.translate(cos(a) * 178, sin(a) * 178); const g = c.createRadialGradient(-2, -2, 1, 0, 0, 11); g.addColorStop(0, '#fffbe4'); g.addColorStop(.5, '#ffc53d'); g.addColorStop(1, '#a86a08'); c.fillStyle = g; c.beginPath(); c.arc(0, 0, 9 + 2 * o, 0, 7); c.fill(); c.restore(); } },
  },
  skinAurora: {
    corpo: ['#10294f', '#3c86c9', '#d6fff4'], cristal: ['#087058', '#45f0c0', '#e6fff7'], anel: '#8dffe0', gema: '#c79bff', olho: ['#7fffe1', '#f0fffb', '#a8ecdf'],
    tras(c, T) { brilho(c, 190, '#3f5bff66', .5); cortina(c, T, -1); cortina(c, T + 3, 1); estrelas(c, P2, T, '#eaffff'); },
  },
  skinLuaNova: {
    corpo: ['#07080f', '#2b3047', '#aeb6d6'], cristal: ['#4a5170', '#c3cbe8', '#ffffff'], anel: '#dfe3ff', gema: '#8187a8', olho: ['#c9d2ff', '#f7f9ff', '#b9c2e6'], pontinhos: .35,
    tras(c, T) { c.shadowColor = '#a9b4ff'; c.shadowBlur = 34; c.fillStyle = '#04050c'; c.beginPath(); c.arc(0, -6, 168, 0, 7); c.fill(); c.shadowBlur = 0; estrelas(c, P1, T, '#dfe3ff');
      const g = c.createLinearGradient(-170, -120, 20, 120); g.addColorStop(0, '#ffffff'); g.addColorStop(.6, '#c9d0f2'); g.addColorStop(1, '#7c86b8'); c.fillStyle = g; c.shadowColor = '#cfd6ff'; c.shadowBlur = 22 + 6 * sin(T * 1.4); c.beginPath(); c.arc(0, -6, 168, PI * .62, PI * 1.62); c.bezierCurveTo(-90, -130, -138, 50, cos(PI * .62) * 168, -6 + sin(PI * .62) * 168); c.fill(); c.shadowBlur = 0; c.strokeStyle = '#8b93c9'; c.globalAlpha = .6; c.lineWidth = 2; c.beginPath(); c.arc(0, -6, 168, 0, 7); c.stroke(); c.globalAlpha = 1; },
  },
  skinMare: {
    corpo: ['#08224f', '#1f6fc4', '#c9f6ff'], cristal: ['#06657f', '#35d8ee', '#e4ffff'], olho: ['#59dfff', '#ecfdff', '#9fe3f2'], semAnel: true,
    tras(c, T) { brilho(c, 185, '#1f9bff77', .55); const z = sorteio(31); for (let i = 0; i < 16; i++) { const x = (z() - .5) * 350, r = 4 + z() * 9, q = (z() + T * (.05 + z() * .07)) % 1, y = 150 - q * 320; c.globalAlpha = sin(q * PI) * .85; const X = x + 8 * sin(T * 1.5 + i); c.strokeStyle = '#b9f4ff'; c.lineWidth = 1.8; c.fillStyle = '#59dfff33'; c.beginPath(); c.arc(X, y, r, 0, 7); c.fill(); c.stroke(); c.fillStyle = '#fff'; c.beginPath(); c.arc(X - r * .35, y - r * .35, r * .2, 0, 7); c.fill(); } c.globalAlpha = 1; onda(c, T, false); }, frente(c, T) { onda(c, T, true); },
  },
  skinConstelacao: {
    corpo: ['#0b0a2b', '#352f8c', '#c9c2ff'], cristal: ['#8a6410', '#ffdf85', '#fffbe6'], anel: '#ffe19a', gema: '#8f84e7', olho: ['#ffe9a8', '#fffdf2', '#e6d9a8'], pontinhos: 1,
    tras(c, T) { const g = c.createRadialGradient(-30, -40, 10, 0, -6, 182); g.addColorStop(0, '#4b3bb0'); g.addColorStop(.55, '#1c1658'); g.addColorStop(1, '#0c0a2a'); c.globalAlpha = .9; c.fillStyle = g; c.beginPath(); c.arc(0, -6, 182, 0, 7); c.fill(); c.globalAlpha = 1; c.strokeStyle = '#8f84e7'; c.lineWidth = 2.4; c.stroke(); estrelas(c, P1, T, '#cfc8ff'); c.save(); c.scale(.93, .93); c.strokeStyle = '#ffe19a'; c.globalAlpha = .75; c.lineWidth = 1.8; for (const l of LINHAS) { c.beginPath(); for (const i of l) c.lineTo(...CEU[i]); c.stroke(); }
      CEU.forEach(([x, y], i) => { const r = (i % 3 ? 7 : 11) * (.75 + .25 * sin(T * 2.2 + i * 1.7)); c.globalAlpha = 1; c.fillStyle = '#fff6d0'; c.shadowColor = '#ffe19a'; c.shadowBlur = 12; c.beginPath(); c.moveTo(x, y - r); c.quadraticCurveTo(x, y, x + r, y); c.quadraticCurveTo(x, y, x, y + r); c.quadraticCurveTo(x, y, x - r, y); c.quadraticCurveTo(x, y, x, y - r); c.fill(); }); c.restore(); },
  },
  // avisos da plataforma (o aluno não compra): novidade no Santuário e IA em pausa
  skinLunar: {
    corpo: ['#4c4a86', '#b3b9e2', '#ffffff'], cristal: ['#3b7fa8', '#8feaff', '#ffffff'], anel: '#bff3ff', gema: '#ffffff', olho: ['#bfefff', '#ffffff', '#c6d4ff'],
    tras(c, T) { brilho(c, 185, '#dfe9ff88', .7); estrelas(c, P2, T, '#ffffff'); c.fillStyle = '#fff'; c.shadowColor = '#cfe6ff'; c.shadowBlur = 18; lua(c, -160, -60 + 6 * sin(T * 1.3), 27); lua(c, 160, -104 + 6 * sin(T * 1.3 + 2), 19, .4); c.shadowBlur = 0; },
  },
  skinEclipse: {
    corpo: ['#0d0714', '#4b2f6e', '#d9b8ff'], cristal: ['#7a4d00', '#ffc65c', '#fff3cf'], anel: '#ba75ff', gema: '#ffd97c', olho: ['#ba75ff', '#f3eaff', '#c0a2e6'],
    tras(c, T) { const tr = passo(.92, .96, T % 2.6 / 2.6) * (1 - passo(.97, 1, T % 2.6 / 2.6)) * 5; c.save(); c.translate(tr, -tr * .6 - 6); c.shadowColor = '#ffb13d'; c.shadowBlur = 40 + 8 * sin(T * 1.7); c.fillStyle = '#ffcf7a'; c.beginPath(); c.arc(0, 0, 164, 0, 7); c.fill(); c.shadowBlur = 0; c.fillStyle = '#0a0612'; c.beginPath(); c.arc(5, 3, 161, 0, 7); c.fill(); c.restore(); },
  },
};
export const desenhaEscudo = escudo;
