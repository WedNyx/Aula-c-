// Desenha um personagem animado em um <canvas> (WebGL) e os efeitos em um <svg> por cima.
// O corpo é uma malha: cada ponto da imagem é empurrado conforme a posição devolvida por movimento.js.
import { TELA, REACOES, arquivoDoPersonagem } from './lista.js';
import { clamp, suave, pulso, posicao, DURACAO } from './movimento.js';

const { sin, cos, abs, PI } = Math;
const { w: W, h: H, chao: CHAO } = TELA;
// janela 3:4 em volta do personagem, com folga em cima para o pulo
export const VISTA = { w: 1275, h: 1700, x: 125, y: 130 };
const COLUNAS = 36, LINHAS = 54, QUADROS_POR_SEGUNDO = 30;
const MEDIDA = 640 / W; // as imagens são guardadas em 640x960

const gira = (x, y, cx, cy, graus) => {
  const a = graus * PI / 180, c = cos(a), s = sin(a), dx = x - cx, dy = y - cy;
  return [cx + dx * c - dy * s, cy + dx * s + dy * c];
};
const carrega = src => new Promise((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => erro(new Error(`imagem não carregou: ${src}`)); i.src = src; });
const tela = (w = W * MEDIDA, h = H * MEDIDA) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const contorno = (c, pts) => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x * MEDIDA, y * MEDIDA) : c.moveTo(x * MEDIDA, y * MEDIDA))); c.closePath(); };

// parte: 'tudo' (cabelo e corpo na mesma imagem), 'corpo' (firme) ou 'cabelo' (camada solta, atrás do corpo)
function dobra(x, y, p, P, T, atraso, empurra, parte = 'tudo') {
  let q = [x, y];
  if (P.f && parte === 'cabelo') { // tranças: a onda desce da raiz até a ponta, e o lado de fora se mexe mais
    const h = suave(70, 190, abs(x - P.x)) * suave(P.n - 130, P.f - 40, y), fora = x > P.x ? 1 : -1;
    q[0] += h * (atraso * 9 + 5 * sin(T * 1.7 - y * 0.012 + (fora > 0 ? 0.9 : 0)) + fora * abs(empurra) * 5);
    q[1] += h * (empurra * 20 - abs(atraso) * 1.2);
  } else if (P.f && parte === 'tudo') { // cabelo comprido: solto nas laterais, chega depois do corpo e nunca fica totalmente parado
    const h = suave(95, 230, abs(x - P.x)) * suave(P.n - 150, P.f - 50, y) * (1 - suave(P.f, P.f + 80, y));
    q[0] += h * (atraso * 8 + 3.4 * sin(T * 1.7 - y * 0.011 + (x > P.x ? 0.9 : 0)));
    q[1] += h * (empurra * 16 - abs(atraso) * 1.2);
  }
  if (P.cab) {
    const base = suave(P.n + 40, P.n - 55, y), pontas = P.f ? 0 : suave(45, 120, abs(x - P.x)) * base;
    q = gira(q[0], q[1], P.x - (P.f ? 35 : 0), P.n, p.cabeca * P.cab * base + atraso * pontas);
  }
  q = gira(q[0], q[1], 512, 900, (p.inclina + p.cabeca * 0.22) * suave(1000, 560, y));
  q[1] -= p.respira * 4.2 * suave(840, 430, y);
  if (P.corrente) {
    const [x0, x1, y0, y1] = P.corrente, c = suave(x0, x0 + 25, x) * (1 - suave(x1 - 20, x1, x)) * pulso(y, y0, y0 + 65, y1 - 25, y1);
    q[0] += c * (p.aperta * 8 + 1.6 * sin(T * 2.1)); q[1] += c * p.aperta * 6;
  }
  const sy = (1 - 0.075 * p.aperta) * (1 + p.estica), sx = (1 + 0.05 * p.aperta) * (1 - p.estica * 0.5);
  return [512 + (q[0] - 512) * sx * p.zoom, CHAO + (q[1] - CHAO) * sy * p.zoom - p.pulo * 135];
}

const estrela = (x, y, r, o, cor) => `<path d="M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z" fill="${cor}" opacity="${o.toFixed(2)}"/>`;
const CONFETE = ['#ffd76a', '#a78bfa', '#ff8fc4', '#5ee6f2', '#7df0a6'];

function efeitos(p, P, T, mundo) {
  const cx = P.x + VISTA.x, cy = P.n - 90 + VISTA.y; let h = '';
  if (p.confete > 0 && p.confete < 2.4) {
    let s = 11; const sorte = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 30; i++) {
      const a = -PI / 2 + (sorte() - 0.5) * 2.7, v = 480 + sorte() * 560, t = p.confete - sorte() * 0.3, w = 14 + sorte() * 16; if (t < 0) continue;
      const x = 512 + VISTA.x + cos(a) * v * t * 0.8, y = 260 + sin(a) * v * t * 0.5 + 520 * t * t;
      h += `<rect x="${x.toFixed(0)}" y="${y.toFixed(0)}" width="${w.toFixed(0)}" height="26" rx="6" fill="${CONFETE[i % 5]}" opacity="${clamp(2.4 - t * 1.1).toFixed(2)}" transform="rotate(${(t * 400 * (i % 2 ? 1 : -1)).toFixed(0)} ${x.toFixed(0)} ${y.toFixed(0)})"/>`;
    }
  }
  if (p.ideia > 0.05) for (let i = 0; i < 3; i++) h += `<circle cx="${cx + 215 + i * 56}" cy="${cy - 80 - i * 50}" r="${13 + i * 10}" fill="#d9c8ff" opacity="${(p.ideia * (0.55 + 0.45 * sin(T * 5 - i * 0.9))).toFixed(2)}"/>`;
  if (p.sono > 0.05) for (let i = 0; i < 3; i++) {
    const u = (T * 0.45 + i / 3) % 1;
    h += `<text x="${(cx + 170 + u * 150 + sin(u * 9) * 16).toFixed(0)}" y="${(cy - 40 - u * 200).toFixed(0)}" font-size="${(52 + u * 56).toFixed(0)}" font-weight="800" fill="#cbb8ff" opacity="${(p.sono * sin(u * PI)).toFixed(2)}">Z</text>`;
  }
  if (P.brilho && p.brilho > 0 && p.brilho < 1.5) {
    const [x, y] = mundo(P.brilho), o = pulso(p.brilho, 0, 0.15, 1, 1.5);
    h += estrela(x - 50, y - 30, 46 * o * (1 + 0.2 * sin(T * 9)), o, '#ffe58a') + estrela(x + 48, y - 66, 26 * o * (1 + 0.3 * sin(T * 11 + 2)), o, '#fff6c8') + estrela(x - 78, y + 44, 18 * o, o, '#fff6c8');
  }
  if (P.lagrimas && p.lagrimas > 0.02) P.lagrimas.forEach((m, i) => {
    for (let j = 0; j < 2; j++) {
      const u = (T * 0.75 + i * 0.35 + j * 0.5) % 1, [x, y] = mundo([m[0], m[1] + u * u * 52]);
      h += `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${(5 + 2 * u).toFixed(1)}" ry="${(8 + 5 * u).toFixed(1)}" fill="#cde6ff" opacity="${(p.lagrimas * 0.9 * suave(0, 0.1, u) * (1 - suave(0.75, 1, u))).toFixed(2)}"/>`;
    }
  });
  if (P.linhas && p.brilho > 0) [[120, 520, 44], [1150, 580, 50], [210, 300, 28], [1060, 270, 34], [90, 880, 28], [1190, 950, 32]].forEach(([x, y, r], i) => {
    const o = Math.max(0, sin(T * 5 + i * 1.7)) * suave(0, 0.3, p.brilho) * (1 - p.some); h += estrela(x, y, r * (0.6 + 0.4 * o), o, i % 2 ? '#ffe58a' : '#c4b0ff');
  });
  return h;
}

export class Personagem {
  /** Lança erro quando o aparelho não tem WebGL: quem chama mostra o retrato parado. */
  constructor(canvas, svg, personagem, { aoFicarLento } = {}) {
    this.canvas = canvas; this.svg = svg; this.p = personagem; this.aoFicarLento = aoFicarLento;
    this.texturas = {}; this.pedidos = {}; this.reacao = null; this.inicio = 0; this.relogio = 0; this.atraso = 0; this.vel = 0; this.antes = 0; this.pulo = 0; this.empurra = 0; this.folhas = {}; this.ultimoRosto = {}; this.vivo = true;
    const g = this.g = canvas.getContext('webgl', { premultipliedAlpha: true, antialias: false });
    if (!g) throw new Error('sem WebGL');
    const programa = g.createProgram();
    for (const [tipo, fonte] of [[g.VERTEX_SHADER, 'attribute vec2 p,u;varying vec2 v;uniform vec2 r;void main(){v=u;gl_Position=vec4(p.x/r.x*2.-1.,1.-p.y/r.y*2.,0,1);}'], [g.FRAGMENT_SHADER, 'precision mediump float;varying vec2 v;uniform sampler2D s;void main(){gl_FragColor=texture2D(s,v);}']]) {
      const s = g.createShader(tipo); g.shaderSource(s, fonte); g.compileShader(s); g.attachShader(programa, s);
    }
    g.linkProgram(programa); if (!g.getProgramParameter(programa, g.LINK_STATUS)) throw new Error('WebGL não montou o programa');
    g.useProgram(programa); g.uniform2f(g.getUniformLocation(programa, 'r'), VISTA.w, VISTA.h);
    g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA); g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    const uv = [], ix = [];
    for (let j = 0; j <= LINHAS; j++) for (let i = 0; i <= COLUNAS; i++) uv.push(i / COLUNAS, j / LINHAS);
    for (let j = 0; j < LINHAS; j++) for (let i = 0; i < COLUNAS; i++) { const a = j * (COLUNAS + 1) + i, c = a + COLUNAS + 1; ix.push(a, a + 1, c, a + 1, c + 1, c); }
    this.uv = uv; this.pontos = new Float32Array(uv.length); this.n = ix.length;
    const liga = (nome, dados) => { const a = g.getAttribLocation(programa, nome); g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); if (dados) g.bufferData(g.ARRAY_BUFFER, dados, g.STATIC_DRAW); g.enableVertexAttribArray(a); g.vertexAttribPointer(a, 2, g.FLOAT, false, 0, 0); };
    g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), g.STATIC_DRAW);
    liga('u', new Float32Array(uv)); liga('p');
  }

  textura(imagem) {
    const g = this.g, t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t);
    for (const [a, b] of [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR]]) g.texParameteri(g.TEXTURE_2D, a, b);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, imagem); return t;
  }

  /** Baixa e prepara uma pose. Cada imagem só é baixada quando a reação é usada pela primeira vez. */
  prepara(pose) {
    return this.pedidos[pose] ||= (async () => {
      const P = this.p.poses[pose], pega = nome => carrega(arquivoDoPersonagem(this.p.id, nome));
      const [corpo, cabelo, extra] = await Promise.all([pega(pose), P.cabelo ? pega(`${pose}-cabelo`) : null, pose === 'parada' ? pega('rostos') : P.mao ? pega('mao') : P.linhas ? pega('linhas') : null]);
      if (!this.vivo) return;
      const c = tela(), x = c.getContext('2d'); x.drawImage(corpo, 0, 0); const pecas = [];
      for (const peca of P.pecas || []) { // recorta a mão do corpo; a sobra por baixo esconde a emenda
        const t = tela(), y = t.getContext('2d'); contorno(y, peca.pts); y.fill(); y.lineWidth = 18 * MEDIDA; y.lineJoin = 'round'; y.stroke(); y.globalCompositeOperation = 'source-in'; y.drawImage(corpo, 0, 0);
        x.save(); x.globalCompositeOperation = 'destination-out'; contorno(x, peca.pts); x.fill(); x.restore(); pecas.push({ ...peca, tx: this.textura(t) });
      }
      if (pose === 'parada') this.rostos = extra;
      if (this.p.rosto.poses.includes(pose)) this.folhas[pose] = { c, corpo };
      this.texturas[pose] = { corpo: this.textura(c), cabelo: cabelo && this.textura(cabelo), pecas, extra: extra && pose !== 'parada' ? this.textura(extra) : null };
    })().catch(erro => { delete this.pedidos[pose]; throw erro; });
  }

  // olhos e boca: troca só os pedacinhos do rosto e redesenha quando muda
  rosto(p) {
    const folha = this.folhas[p.pose]; if (!folha || !this.rostos) return;
    const f = p.pisca > 0.88 ? 3 : p.pisca > 0.6 ? 2 : p.pisca > 0.25 ? 1 : 0, lx = f < 1 ? Math.round(p.olhoX * 2) / 2 : 0, ly = f < 1 ? Math.round(p.olhoY * 2) / 2 : 0;
    const { o: [ox, oy], iris, olhos, boca } = this.p.rosto, m = MEDIDA, meia = boca ? p.boca : 0;
    const chave = `${f},${lx},${ly},${meia}`; if (chave === (this.ultimoRosto[p.pose] || '0,0,0,0')) return; this.ultimoRosto[p.pose] = chave;
    const c = folha.c.getContext('2d');
    for (const [x, y, w, h] of olhos) {
      const area = [(ox + x) * m, (oy + y) * m, w * m, h * m]; c.clearRect(...area); c.drawImage(this.rostos, (400 * f + x) * m, y * m, w * m, h * m, ...area);
    }
    if (lx || ly) for (const [cx, cy, rx, ry] of iris) {
      const r = 26; c.save(); c.beginPath(); c.ellipse((ox + cx + lx * 0.4) * m, (oy + cy + ly * 0.4) * m, (rx - 3) * m, (ry - 3) * m, 0, 0, 7); c.clip();
      c.drawImage(this.rostos, (cx - r) * m, (cy - r) * m, 2 * r * m, 2 * r * m, (ox + cx - r + lx) * m, (oy + cy - r + ly) * m, 2 * r * m, 2 * r * m); c.restore();
    }
    for (const [x, y, w, h] of boca || []) {
      const area = [(ox + x) * m, (oy + y) * m, w * m, h * m]; c.clearRect(...area);
      if (meia) c.drawImage(this.rostos, (400 * (3 + meia) + x) * m, y * m, w * m, h * m, ...area); else c.drawImage(folha.corpo, ...area, ...area);
    }
    const g = this.g; g.bindTexture(g.TEXTURE_2D, this.texturas[p.pose].corpo); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, folha.c);
  }

  malha(textura, f) {
    const g = this.g, P = this.pontos;
    for (let i = 0; i < P.length; i += 2) { const q = f(this.uv[i] * W, this.uv[i + 1] * H); P[i] = q[0] + VISTA.x; P[i + 1] = q[1] + VISTA.y; }
    g.bindTexture(g.TEXTURE_2D, textura); g.bufferData(g.ARRAY_BUFFER, P, g.DYNAMIC_DRAW); g.drawElements(g.TRIANGLES, this.n, g.UNSIGNED_SHORT, 0);
  }

  /** Toca uma reação. Espera a imagem chegar antes de começar, para não aparecer um vazio. */
  async reage(id) {
    const r = REACOES.find(x => x.id === id); if (!r) return;
    this.pedida = id; await this.prepara(r.pose); if (!this.vivo || this.pedida !== id) return;
    this.reacao = id; this.inicio = this.relogio;
  }

  desenha(T) {
    const dt = clamp(T - this.relogio, 0, 0.05); this.relogio = T;
    let t = T - this.inicio;
    if (this.reacao && t > DURACAO[this.reacao]) { this.reacao = null; t = 0; }
    const p = posicao(this.reacao, t, T, this.p.poses.feliz.deperto), P = this.p.poses[p.pose], X = this.texturas[p.pose]; if (!X) return;
    // o cabelo chega depois do corpo: uma mola puxada pela velocidade da cabeça e do pulo
    const m = p.cabeca + p.inclina * 2.2, v = dt ? clamp((m - this.antes) / dt, -60, 60) : 0; this.antes = m;
    this.vel += (-this.atraso * 95 - this.vel * 8 - v * 1.9 + p.aperta * 10 * sin(T * 7)) * dt; this.atraso = clamp(this.atraso + this.vel * dt, -3.2, 3.2);
    const alvo = dt ? clamp((p.pulo - this.pulo) / dt / 4, -1.4, 1.4) : 0; this.pulo = p.pulo; this.empurra += (alvo - this.empurra) * clamp(dt * 14);
    this.rosto(p);
    const g = this.g, leva = (x, y) => dobra(x, y, p, P, T, this.atraso, this.empurra, X.cabelo ? 'corpo' : 'tudo');
    g.viewport(0, 0, this.canvas.width, this.canvas.height); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT);
    if (X.cabelo) this.malha(X.cabelo, (x, y) => dobra(x, y, p, P, T, this.atraso, this.empurra, 'cabelo'));
    for (const q of X.pecas) this.malha(q.tx, (x, y) => leva(...gira(x, y, q.pivo[0], q.pivo[1], p.mao * P.giro * q.sentido)));
    this.malha(X.corpo, leva);
    if (P.mao) { const [a, b] = P.mao.pivo, o = leva(a, b); this.malha(X.extra, (x, y) => { const q = gira(x, y, a, b, p.mao * P.mao.giro); return [q[0] + o[0] - a, q[1] + o[1] - b]; }); }
    if (P.linhas) { const k = 1 + 0.16 * sin(T * 11), [a, b] = P.linhas; this.malha(X.extra, (x, y) => leva(a + (x - a) * k, b + (y - b) * k)); }
    this.canvas.style.opacity = (1 - clamp(p.some)).toFixed(2);
    const sombra = P.deperto ? 0 : 0.45 * (1 - 0.5 * p.pulo) * (1 - clamp(p.some)), raio = (p.pose === 'triste' ? 370 : p.pose === 'feliz' || p.pose === 'comemorando' && P.f ? 230 : 320) * (1 - 0.35 * p.pulo);
    this.svg.innerHTML = `<ellipse class="personagem-sombra" cx="${512 + VISTA.x}" cy="${CHAO + VISTA.y + 6}" rx="${raio.toFixed(0)}" ry="26" fill="#05030c" opacity="${sombra.toFixed(2)}"/>`;
    this.frente.innerHTML = efeitos(p, P, T, ([x, y]) => { const q = leva(x, y); return [q[0] + VISTA.x, q[1] + VISTA.y]; });
  }

  async comeca(frente) {
    this.frente = frente; await this.prepara('parada'); if (!this.vivo) return;
    let tempo = 0, antes = null, medidos = 0, lentos = 0;
    const passo = agora => {
      if (!this.vivo) return; this.quadro = requestAnimationFrame(passo);
      if (antes === null) antes = agora;
      const d = (agora - antes) / 1000; if (d < 1 / QUADROS_POR_SEGUNDO - 0.004) return;
      antes = agora; if (this.pausado) return;
      // computador muito fraco: se quase todos os quadros passam de 0,1 s, melhor o retrato parado.
      // O primeiro segundo não conta, porque a página ainda está abrindo.
      if (tempo > 1 && medidos < 60) { if (d > 0.1) lentos++; if (++medidos === 60 && lentos > 45) { this.aoFicarLento?.(); return; } }
      tempo += Math.min(d, 0.1); this.desenha(tempo);
    };
    this.desenha(0); this.quadro = requestAnimationFrame(passo);
  }

  encerra() {
    this.vivo = false; cancelAnimationFrame(this.quadro); this.svg.innerHTML = ''; if (this.frente) this.frente.innerHTML = '';
    this.g?.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
