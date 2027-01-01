// Desenha um pet animado: o corpo em um <canvas> (WebGL) e os efeitos em outro por cima.
// Cada pose é uma malha; para trocar de pose, a malha da antiga e a da nova deslizam juntas até o mesmo lugar.
import { TELA } from './lista.js';
import { clamp, suave, pulso } from './contas.js';
const { sin, cos, PI, hypot, floor } = Math, { w: W, h: H, chao: CHAO } = TELA;
export const VISTA = { w: 520, h: 660, x: 50, y: 100 };
const COL = 35, LIN = 47, QPS = 30;
const gira = (x, y, cx, cy, g) => { const a = g * PI / 180, c = cos(a), s = sin(a), dx = x - cx, dy = y - cy; return [cx + dx * c - dy * s, cy + dx * s + dy * c]; };
const carrega = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error(`imagem não carregou: ${src}`)); i.src = src; });

const V = 'attribute vec2 p,u;varying vec2 v;uniform vec2 r;void main(){v=u;gl_Position=vec4(p.x/r.x*2.-1.,1.-p.y/r.y*2.,0,1);}';
const CORPO = `precision highp float;varying vec2 v;uniform sampler2D a,l;uniform vec4 e[6];uniform vec4 k;uniform float tem,op;const vec2 T=vec2(${W}.,${H}.);
vec4 olho(vec4 c,vec2 w,vec4 A,vec4 B,vec4 C){float x=(w.x-A.x)/A.y,ya=B.x-26.,yd=B.z+22.;if(abs(x)>1.4||w.y<ya||w.y>yd)return c;
vec2 i=C.zw,q=(w-i)/vec2(A.y,(B.z-B.x)*.52);float d=length(q);vec2 z=w-k.yz*(1.-smoothstep(.5,1.,d));z=i+(z-i)*(1.-.13*k.w*(1.-smoothstep(.35,.95,d)));vec4 o=texture2D(a,z/T);
if(k.x<.01||tem<1.5)return o;float X=clamp(x,-1.,1.),s=X*X,yc=C.x+C.y*s+A.z*X,yu=mix(B.x+B.y*s,yc,k.x),yl=mix(B.z+B.w*s,yc,k.x),y=w.y;
float s1=y<yu?ya+(y-ya)*(yc-ya)/(yu-ya):yc+y-yu,s2=yd-(yd-y)*(yd-yc)/(yd-yl);vec4 f=mix(o,texture2D(l,vec2(w.x,s1)/T),1.-smoothstep(yu+3.,yu+4.5,y));
f=mix(f,texture2D(l,vec2(w.x,s2)/T),smoothstep(yl-1.,yl+1.,y)*smoothstep(.05,.3,k.x)*step(yu+3.,y));f=mix(o,f,(1.-smoothstep(1.,1.25,abs(x)))*smoothstep(0.,.12,k.x));return mix(f,texture2D(l,v),smoothstep(.82,1.,k.x));}
void main(){vec4 c=texture2D(a,v);if(tem>.5){vec2 w=v*T;c=olho(c,w,e[0],e[1],e[2]);c=olho(c,w,e[3],e[4],e[5]);}gl_FragColor=c*op;}`;
const MISTURA = 'precision mediump float;varying vec2 v;uniform sampler2D a,l;uniform float f;void main(){vec4 c=mix(texture2D(a,v),texture2D(l,v),f);float s=mix(c.a,smoothstep(.28,.46,c.a),clamp(f*(1.-f)*8.,0.,1.));gl_FragColor=c.a>.002?vec4(c.rgb/c.a*s,s):vec4(0.);}';

export class Pet {
  /** Lança erro quando o aparelho não tem WebGL: quem chama mostra o desenho parado. */
  constructor(canvas, frente, pet, { caminho = `/pets/${pet.id}/`, aoFicarLento } = {}) {
    Object.assign(this, { canvas, frente, pet, caminho, aoFicarLento, tx: {}, pedidos: {}, reacao: null, inicio: 0, relogio: 0, rabo: [], atraso: 0, vel: 0, antes: 0, vivo: true });
    const g = this.g = canvas.getContext('webgl', { premultipliedAlpha: true, antialias: false }); if (!g) throw new Error('sem WebGL');
    const monta = fs => {
      const P = g.createProgram(); for (const [t, f] of [[g.VERTEX_SHADER, V], [g.FRAGMENT_SHADER, fs]]) { const s = g.createShader(t); g.shaderSource(s, f); g.compileShader(s); if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(s)); g.attachShader(P, s); }
      g.bindAttribLocation(P, 0, 'p'); g.bindAttribLocation(P, 1, 'u'); g.linkProgram(P); if (!g.getProgramParameter(P, g.LINK_STATUS)) throw new Error('WebGL não montou o programa');
      g.useProgram(P); const o = { P }; for (const n of ['r', 'a', 'l', 'e', 'k', 'tem', 'op', 'f']) o[n] = g.getUniformLocation(P, n); g.uniform2f(o.r, VISTA.w, VISTA.h); g.uniform1i(o.a, 0); g.uniform1i(o.l, 1); return o;
    };
    this.corpo = monta(CORPO); this.junta = monta(MISTURA); g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA); g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    const uv = [], ix = []; for (let j = 0; j <= LIN; j++) for (let i = 0; i <= COL; i++) uv.push(i / COL, j / LIN);
    for (let j = 0; j < LIN; j++) for (let i = 0; i < COL; i++) { const a = j * (COL + 1) + i, c = a + COL + 1; ix.push(a, a + 1, c, a + 1, c + 1, c); }
    this.uv = uv; this.pts = new Float32Array(uv.length); this.n = ix.length; this.v = [];
    for (let i = 0; i < uv.length; i += 2) this.v.push([uv[i] * W, uv[i + 1] * H]);
    this.bUv = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, this.bUv); g.bufferData(g.ARRAY_BUFFER, new Float32Array(uv), g.STATIC_DRAW); this.bP = g.createBuffer(); this.bIx = g.createBuffer(); g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, this.bIx); g.bufferData(g.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), g.STATIC_DRAW);
    this.bQ = g.createBuffer(); this.bQuv = g.createBuffer(); g.enableVertexAttribArray(0); g.enableVertexAttribArray(1);
    this.telas = [0, 1].map(() => { const t = this.textura(null), f = g.createFramebuffer(); g.bindFramebuffer(g.FRAMEBUFFER, f); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0); return { t, f }; }); g.bindFramebuffer(g.FRAMEBUFFER, null);
    const s = document.createElement('canvas'); s.width = s.height = 64; const c = s.getContext('2d'), d = c.createRadialGradient(32, 32, 4, 32, 32, 32); d.addColorStop(0, '#05030cd0'); d.addColorStop(0.55, '#05030c70'); d.addColorStop(1, '#05030c00'); c.fillStyle = d; c.fillRect(0, 0, 64, 64); this.sombra = this.textura(s);
    this.pesos = {}; this.rabos = {}; for (const [n, P] of Object.entries(pet.poses)) { // quanto cada ponto da malha obedece a cada lugar do corpo
      this.pesos[n] = this.v.map(([x, y]) => { const w = P.pontos.map(([a, b]) => 1 / ((x - a) ** 2 + (y - b) ** 2 + 60) ** 1.7), s = w.reduce((a, b) => a + b, 0); return w.map(k => k / s); });
      if (P.rabo) this.rabos[n] = this.v.map(q => this.noRabo(q, P.rabo.linha));
    }
  }
  textura(im) {
    const g = this.g, t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t); for (const [a, b] of [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR]]) g.texParameteri(g.TEXTURE_2D, a, b);
    if (im) g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, im); else g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, this.canvas.width, this.canvas.height, 0, g.RGBA, g.UNSIGNED_BYTE, null); return t;
  }
  noRabo([x, y], L) { // ponto mais perto na linha do rabo: distância e posição de 0 (raiz) a 1 (ponta)
    let m = { d: 1e9 }, tot = 0; const c = L.slice(1).map((q, i) => hypot(q[0] - L[i][0], q[1] - L[i][1])), T = c.reduce((a, b) => a + b, 0);
    c.forEach((k, i) => { const [a, b] = L[i], [p, q] = L[i + 1], u = clamp(((x - a) * (p - a) + (y - b) * (q - b)) / k / k), X = a + (p - a) * u, Y = b + (q - b) * u, d = hypot(x - X, y - Y); if (d < m.d) m = { d, s: (tot + u * k) / T, X, Y, i, u }; tot += k; }); return m;
  }
  prepara(nome) { // cada desenho só é baixado quando é usado pela primeira vez
    return this.pedidos[nome] ||= (async () => { const im = await carrega(`${this.caminho}${nome}.webp`); if (this.vivo) this.tx[nome] = this.textura(im); })().catch(e => { delete this.pedidos[nome]; throw e; });
  }
  preparaPose(n) { const P = this.pet.poses[n]; return Promise.all([n, ...(P.pecas || []).map(k => `${n}-${k}`), ...(P.fechado ? [`${n}-fechado`] : [])].map(k => this.prepara(k))); }

  /** Toca uma reação. Espera os desenhos chegarem antes de começar, para não aparecer um vazio. */
  async reage(id) {
    const r = this.pet.reacoes.find(x => x.id === id); if (!r) return; this.pedida = id; const poses = new Set(); for (let t = 0; t < r.dura; t += 0.1) poses.add(this.pet.posicao(id, t, 0).para);
    await Promise.all([...poses].map(n => this.preparaPose(n))); if (!this.vivo || this.pedida !== id) return; this.reacao = id; this.inicio = this.relogio;
  }

  // mexe um ponto do desenho: rabo, orelhas, cabeça, respiração
  articula(x, y, i, nome, P, p, peca) {
    let q = [x, y]; const sohCorpo = P.pecas?.includes('cabeca') && peca !== 'cabeca', R = P.rabo, comRabo = R && (peca === 'rabo' || !P.pecas?.includes('rabo')) && peca !== 'cabeca';
    if (comRabo) {
      const m = i < 0 ? this.noRabo([x, y], R.linha) : this.rabos[nome][i], w = peca === 'rabo' ? 1 : 1 - suave(R.raio, R.raio * 1.6, m.d);
      if (w > 0) { const a = this.angulos[nome](m.s), n = this.linhas[nome], X = n[m.i][0] + (n[m.i + 1][0] - n[m.i][0]) * m.u, Y = n[m.i][1] + (n[m.i + 1][1] - n[m.i][1]) * m.u, r = gira(x - m.X + X, y - m.Y + Y, X, Y, a); q = [x + (r[0] - x) * w, y + (r[1] - y) * w]; if (peca === 'rabo') return this.respira(q, nome, P, p); }
    }
    if (!sohCorpo) {
      P.orelhas.forEach(([a, b, c, d, rosto], k) => { const L = hypot(c - a, d - b), ux = (c - a) / L, uy = (d - b) / L, dx = x - a, dy = y - b, s = (dx * ux + dy * uy) / L, l = -dx * uy + dy * ux, t = Math.abs(l), w = suave(0.02, 0.75, s) * (1 - suave(40, 62, t)) * (rosto ? 1 - suave(rosto - 10, rosto + 8, k ? l : -l) : 1) * (1 - (rosto ? suave(1.02, 1.16, s) : suave(1.35, 1.7, s))); if (w > 0) q = gira(q[0], q[1], a, b, ((k ? p.orelhaD : p.orelhaE) * 0.55 + this.atraso * (this.pet.orelhaMole ?? 0.5)) * w); });
      const C = P.cabeca, w = peca === 'cabeca' ? 1 : C.r ? 1 - suave(0.78, 1.22, hypot((x - C.c[0]) / C.r[0], (y - C.c[1]) / C.r[1])) : 1 - suave(C.eixo[1] - 26, C.eixo[1] + 26, y);
      if (w > 0) { q = gira(q[0], q[1], C.eixo[0], C.eixo[1], p.cabeca * w); q[0] += p.cabX * w; q[1] += p.cabY * w; }
      if (P.membro) { const { c, r, eixo } = P.membro, k = 1 - suave(0.55, 1.1, hypot((x - c[0]) / r[0], (y - c[1]) / r[1])); if (k > 0) q = gira(q[0], q[1], eixo[0], eixo[1], p.membro * k); }
      if (P.placa) { const k = 1 - suave(18, 34, hypot(x - P.placa[0], y - P.placa[2])); if (k > 0) q = gira(q[0], q[1], P.placa[0], P.placa[1], -this.atraso * 3.2 * k); }
    }
    return this.respira(q, nome, P, p, peca);
  }
  respira(q, nome, P, p, peca) {
    if (P.dorso) { const [a, b, r] = P.dorso, k = 0.021 * p.respira * (1 - suave(r * 0.5, r * 1.2, hypot(q[0] - a, q[1] - b))) * suave(535, 430, q[1]); return [q[0] + (q[0] - a) * k * 0.5, q[1] - 90 * k - (b - q[1]) * k * 0.3]; }
    if (P.rebola) { const k = (1 - suave(P.rebola[0], P.rebola[1], q[1])) * (peca === 'cabeca' ? P.rebola[2] ?? 1 : 1); return [q[0] + p.rebola * 9 * k, q[1] - Math.abs(p.rebola) * 3 * k]; }
    if (P.empina) { const e = p.empina, k = 1 - suave(200, 440, q[1]); return [q[0] + e * (6 * k - 7 * suave(430, 520, q[1]) * suave(330, 200, q[0])), q[1] - e * 13 * k]; }
    return [q[0] + (q[0] - P.sombra[0]) * 0.011 * p.respira * pulso(q[1], 290, 390, 430, 530), q[1] - p.respira * 2.1 * suave(500, 300, q[1])];
  }
  inteiro([x, y], p) { // corpo todo: aperta, estica, inclina e pula
    const c = p.eixo, sy = 1 - 0.12 * p.aperta, sx = 1 + 0.085 * p.aperta; const q = gira(c + (x - c) * sx, CHAO + (y - CHAO) * sy, c, CHAO, p.gira); return [q[0] + p.x + VISTA.x, q[1] - p.pulo + VISTA.y];
  }
  lugar(x, y, nome, i, D) { if (!D) return [0, 0]; const w = this.pesos[nome][i], { X, Y, s } = D; let a = X[0] + X[1] * x + X[2] * y, b = Y[0] + Y[1] * x + Y[2] * y; for (let k = 0; k < s.length; k++) { a += w[k] * s[k][0]; b += w[k] * s[k][1]; } return [a, b]; }
  // leva os lugares do corpo de uma pose até `meta`: primeiro o corpo todo junto (reta que melhor encaixa), depois os detalhes
  desloca(de, meta, quanto) {
    let s = [0, 0, 0, 0, 0, 0], bx = [0, 0, 0], by = [0, 0, 0]; const d = de.map(([x, y], i) => [meta[i][0] - x, meta[i][1] - y]);
    de.forEach(([x, y], i) => { s = [s[0] + 1, s[1] + x, s[2] + y, s[3] + x * x, s[4] + x * y, s[5] + y * y]; for (const [b, v] of [[bx, d[i][0]], [by, d[i][1]]]) { b[0] += v; b[1] += v * x; b[2] += v * y; } });
    const [n, p, q, r, t, u] = s, det = n * (r * u - t * t) - p * (p * u - t * q) + q * (p * t - r * q), sol = b => [(b[0] * (r * u - t * t) - p * (b[1] * u - t * b[2]) + q * (b[1] * t - r * b[2])) / det, (n * (b[1] * u - b[2] * t) - b[0] * (p * u - t * q) + q * (p * b[2] - b[1] * q)) / det, (n * (r * b[2] - t * b[1]) - p * (p * b[2] - b[1] * q) + b[0] * (p * t - r * q)) / det];
    const X = sol(bx), Y = sol(by); return { X, Y, s: de.map(([x, y], i) => [(d[i][0] - X[0] - X[1] * x - X[2] * y) * quanto, (d[i][1] - Y[0] - Y[1] * x - Y[2] * y) * (this.pet.assenta ? quanto + (1 - quanto) * suave(430, 510, y) : quanto)]) };
  }

  malha(nome, peca, p, D) {
    const g = this.g, c = this.corpo, P = this.pet.poses[nome], tex = this.tx[peca ? `${nome}-${peca}` : nome]; if (!tex) return; g.useProgram(c.P);
    this.v.forEach(([x, y], i) => { const q = this.articula(x, y, i, nome, P, p, peca), d = this.lugar(x, y, nome, i, D), r = this.inteiro([q[0] + d[0], q[1] + d[1]], p); this.pts[2 * i] = r[0]; this.pts[2 * i + 1] = r[1]; });
    const fe = this.tx[`${nome}-fechado`], olhos = P.olhos && peca !== 'rabo' && (!P.pecas?.includes('cabeca') || peca === 'cabeca');
    if (olhos) { g.uniform4fv(c.e, P.olhos.flatMap(([cx, a, yt, et, yb, eb, yc, ec, ti, ix, iy]) => [cx, a, ti, 0, yt, et, yb, eb, yc, ec, ix, iy])); g.uniform4f(c.k, p.pisca, p.olhoX, p.olhoY, p.pupila); }
    g.uniform1f(c.tem, olhos ? (fe ? 2 : 1) : 0); g.uniform1f(c.op, 1); g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, fe || tex); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, tex); this.solta(this.bP, this.pts, this.bUv, this.n);
  }
  solta(b, pts, buv, n) { const g = this.g; g.bindBuffer(g.ARRAY_BUFFER, b); g.bufferData(g.ARRAY_BUFFER, pts, g.DYNAMIC_DRAW); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0); g.bindBuffer(g.ARRAY_BUFFER, buv); g.vertexAttribPointer(1, 2, g.FLOAT, false, 0, 0); if (n) g.drawElements(g.TRIANGLES, n, g.UNSIGNED_SHORT, 0); else g.drawArrays(g.TRIANGLE_STRIP, 0, 4); }
  quadro4(x, y, w, h, vira) { const g = this.g; g.bindBuffer(g.ARRAY_BUFFER, this.bQuv); g.bufferData(g.ARRAY_BUFFER, new Float32Array(vira ? [0, 1, 1, 1, 0, 0, 1, 0] : [0, 0, 1, 0, 0, 1, 1, 1]), g.DYNAMIC_DRAW); this.solta(this.bQ, new Float32Array([x, y, x + w, y, x, y + h, x + w, y + h]), this.bQuv); }
  pose(nome, p, D) { const k = this.pet.poses[nome].pecas || []; if (k.includes('rabo')) this.malha(nome, 'rabo', p, D); this.malha(nome, null, p, D); if (k.includes('cabeca')) this.malha(nome, 'cabeca', p, D); }

  desenha(T) {
    const dt = clamp(T - this.relogio, 0, 0.05); this.relogio = T; let t = T - this.inicio; if (this.reacao && t > this.pet.reacoes.find(r => r.id === this.reacao).dura) { this.reacao = null; t = 0; }
    const p = this.pet.posicao(this.reacao, t, T), A = this.pet.poses[p.de], B = this.pet.poses[p.para], e = suave(0, 1, p.u), g = this.g; if (!this.tx[p.para] || !this.tx[p.de]) return;
    p.eixo = A.sombra[0] + (B.sombra[0] - A.sombra[0]) * e; p.pisca = clamp(p.pisca);
    // orelhas e plaquinha chegam depois da cabeça; a ponta do rabo chega depois da raiz
    const m = p.cabeca + p.gira * 2 + p.cabX * 0.5, v = dt ? clamp((m - this.antes) / dt, -90, 90) : 0; this.antes = m; this.vel += (-this.atraso * 150 - this.vel * 11 - v * 2.2) * dt; this.atraso = clamp(this.atraso + this.vel * dt, -5, 5);
    this.rabo.unshift({ T, a: p.rabo }); if (this.rabo.length > 24) this.rabo.pop(); const ha = d => { const h = this.rabo; let i = 0; while (i < h.length - 1 && T - h[i].T < d) i++; if (!i) return h[0].a; const a = h[i - 1], b = h[i], z = a.T - b.T; return z > 0 ? a.a + (b.a - a.a) * clamp((a.T - (T - d)) / z) : a.a; };
    this.angulos = {}; this.linhas = {}; for (const n of new Set([p.de, p.para])) { const R = this.pet.poses[n].rabo; if (!R) continue; const f = s => ha(s * (this.pet.raboMole ?? 0.42)) * (0.2 + 1.15 * s); this.angulos[n] = f; const L = [R.linha[0]], k = R.linha.length - 1; for (let i = 0; i < k; i++) { const [a, b] = R.linha[i], [c, d] = R.linha[i + 1], q = gira(c - a, d - b, 0, 0, f((i + 0.5) / k)); L.push([L[i][0] + q[0], L[i][1] + q[1]]); } this.linhas[n] = L; }
    g.viewport(0, 0, this.canvas.width, this.canvas.height); g.clearColor(0, 0, 0, 0);
    const troca = p.de !== p.para && p.u < 1, meta = troca && A.pontos.map((a, i) => [a[0] + (B.pontos[i][0] - a[0]) * e, a[1] + (B.pontos[i][1] - a[1]) * e]), dif = P => this.desloca(P.pontos, meta, Math.min(A.molda ?? 1, B.molda ?? 1));
    if (troca) [[p.de, A], [p.para, B]].forEach(([n, P], i) => { g.bindFramebuffer(g.FRAMEBUFFER, this.telas[i].f); g.clear(g.COLOR_BUFFER_BIT); this.pose(n, p, dif(P)); });
    g.bindFramebuffer(g.FRAMEBUFFER, null); g.clear(g.COLOR_BUFFER_BIT);
    const larg = (A.sombra[1] + (B.sombra[1] - A.sombra[1]) * e) * (1 - 0.0035 * p.pulo) * (1 + 0.1 * p.aperta), cS = this.corpo; g.useProgram(cS.P); g.uniform1f(cS.tem, 0); g.uniform1f(cS.op, 0.85 - 0.0045 * p.pulo); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, this.sombra); this.quadro4(p.eixo + VISTA.x - larg, CHAO + VISTA.y - 20, larg * 2, 34);
    if (troca) { g.useProgram(this.junta.P); g.uniform1f(this.junta.f, suave(0.34, 0.66, p.u)); g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, this.telas[1].t); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, this.telas[0].t); this.quadro4(0, 0, VISTA.w, VISTA.h, true); } else this.pose(p.para, p, null);
    const nariz = this.inteiro(this.articula(...B.pontos[2], -1, p.para, B, p, B.pecas?.includes('cabeca') ? 'cabeca' : null), p); this.efeitos(p, t, T, nariz);
  }

  efeitos(p, t, T, [nx, ny]) {
    const c = this.frente.getContext('2d'), k = this.frente.width / VISTA.w; c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, VISTA.w, VISTA.h);
    const estrela = (x, y, r, o, cor) => { if (o <= 0) return; c.globalAlpha = clamp(o); c.fillStyle = cor; c.beginPath(); c.moveTo(x, y - r); c.quadraticCurveTo(x, y, x + r, y); c.quadraticCurveTo(x, y, x, y + r); c.quadraticCurveTo(x, y, x - r, y); c.quadraticCurveTo(x, y, x, y - r); c.fill(); };
    const coracao = (x, y, r, o, cor) => { c.globalAlpha = clamp(o); c.fillStyle = cor; c.beginPath(); c.moveTo(x, y + r); c.bezierCurveTo(x - r * 1.9, y - r * 0.3, x - r * 0.8, y - r * 1.5, x, y - r * 0.5); c.bezierCurveTo(x + r * 0.8, y - r * 1.5, x + r * 1.9, y - r * 0.3, x, y + r); c.fill(); };
    if (p.coracao > 0.02) for (let i = 0; i < 6; i++) { const u = (t * 0.42 + i / 6) % 1, l = i % 2 ? 1 : -1; coracao(nx + l * (125 + (i * 37) % 55) + 10 * sin(t * 3 + i), ny + 20 - u * 190, (9 + i % 3 * 4) * suave(0, 0.2, u), sin(u * PI) * p.coracao, i % 2 ? '#ff8fc4' : '#ff6aa8'); }
    if (p.sono > 0.02) for (let i = 0; i < 3; i++) { const u = (t * 0.34 + i / 3) % 1; c.globalAlpha = sin(u * PI) * p.sono; c.fillStyle = '#cbb8ff'; c.font = `800 ${(24 + u * 30).toFixed(1)}px system-ui,sans-serif`; c.fillText('Z', nx + 55 + u * 85 + 8 * sin(u * 9), ny - 155 - u * 150); }
    if (p.miado > 0) for (const [a, b] of this.pet.voz) { const o = pulso(p.miado, a, a + 0.12, b - 0.2, b), u = (p.miado - a) / (b - a); if (o <= 0) continue; c.lineCap = 'round'; c.lineWidth = 6; c.strokeStyle = '#ffe58a'; for (const l of [-1, 1]) for (let i = 0; i < 2; i++) { const r = (this.pet.largura ?? 150) + i * 24 + u * 16; c.globalAlpha = o * (i ? 0.55 : 0.95); c.beginPath(); c.arc(nx, ny + 20, r, l > 0 ? -0.22 : PI - 0.22, l > 0 ? 0.22 : PI + 0.22); c.stroke(); } }
    if (p.confete > 0 && p.confete < 2.6) { let s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 34; i++) { const a = -PI / 2 + (r() - 0.5) * 2.5, v = 230 + r() * 280, d = p.confete - r() * 0.4, w = 7 + r() * 7, g = r() * 9; if (d < 0) continue; c.save(); c.translate(260 + cos(a) * v * d * 0.75, 330 + sin(a) * v * d + 235 * d * d); c.rotate(d * 6 + g); c.scale(1, cos(d * 9 + i)); c.globalAlpha = clamp(2.5 - d * 1.15) * suave(0.14, 0.4, d); c.fillStyle = ['#ffd76a', '#a78bfa', '#ff8fc4', '#5ee6f2', '#7df0a6'][i % 5]; c.fillRect(-w / 2, -5, w, 10); c.restore(); } }
    if (p.duvida > 0.02) { c.globalAlpha = clamp(p.duvida); c.fillStyle = '#ffe58a'; c.textAlign = 'center'; c.font = `800 ${(64 * p.duvida).toFixed(1)}px system-ui,sans-serif`; c.fillText('?', 92 + 3 * sin(T * 3), 150 + 6 * sin(T * 2.2)); c.textAlign = 'start'; }
    if (p.bola) { const { x, y, r, giro, aperta } = p.bola, X = x + VISTA.x, Y = y + VISTA.y, chao = clamp(1 - (CHAO - r - y) / 260); c.save(); c.globalAlpha = 0.4 * chao; c.fillStyle = '#05030c'; c.beginPath(); c.ellipse(X, CHAO + VISTA.y - 1, r * (0.55 + 0.5 * chao), 6, 0, 0, 7); c.fill(); c.globalAlpha = 1; c.translate(X, Y + r * aperta); c.scale(1 + aperta * 0.6, 1 - aperta); const d = c.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r * 1.05); d.addColorStop(0, '#9af6ff'); d.addColorStop(0.55, '#22b8d6'); d.addColorStop(1, '#0b6f95'); c.fillStyle = d; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); c.clip(); c.rotate(giro); c.strokeStyle = '#ffe58a'; c.lineWidth = r * 0.24; c.beginPath(); c.arc(-r * 1.15, 0, r * 0.95, 0, 7); c.stroke(); c.beginPath(); c.arc(r * 1.15, 0, r * 0.95, 0, 7); c.stroke(); c.restore(); }
    if (p.luz) { const X = p.luz.x + VISTA.x, Y = p.luz.y + VISTA.y, g = c.createRadialGradient(X, Y, 1, X, Y, 30); g.addColorStop(0, '#fff'); g.addColorStop(0.22, '#9af6ff'); g.addColorStop(1, '#5ee6f200'); c.globalAlpha = p.luz.o; c.fillStyle = g; c.beginPath(); c.arc(X, Y, 30, 0, 7); c.fill(); estrela(X, Y, 16 + 3 * sin(T * 17), p.luz.o, '#fff'); }
    if (p.brilho > 0 && p.brilho < 1) for (let i = 0; i < 9; i++) { const a = -PI * (i + 0.5) / 9, r = 60 + 175 * (1 - (1 - p.brilho) ** 3); estrela(246 + cos(a) * r, 630 + sin(a) * r * 0.75, 15 * (1 - p.brilho * 0.6), 1.4 * (1 - p.brilho), i % 2 ? '#9af6ff' : '#ffe58a'); }
    if (p.confete > 0) [[70, 190, 20], [455, 170, 24], [45, 380, 15], [478, 390, 18]].forEach(([x, y, r], i) => { const o = Math.max(0, sin(T * 5 - i * 1.3)) * pulso(p.confete, 0, 0.3, 2.2, 2.6); estrela(x, y, r * (0.5 + 0.5 * o), o, i % 2 ? '#ffe58a' : '#c4b0ff'); });
    c.globalAlpha = 1;
  }

  async comeca() {
    await this.preparaPose('sentado'); if (!this.vivo) return; let tempo = 0, antes = null, medidos = 0, lentos = 0;
    const passo = agora => { if (!this.vivo) return; this.quadro = requestAnimationFrame(passo); if (antes === null) antes = agora; const d = (agora - antes) / 1000; if (d < 1 / QPS - 0.004) return; antes = agora; if (this.pausado) return;
      if (tempo > 1 && medidos < 60) { if (d > 0.1) lentos++; if (++medidos === 60 && lentos > 45) { this.aoFicarLento?.(); return; } } tempo += Math.min(d, 0.1); this.desenha(tempo); };
    this.desenha(0); this.quadro = requestAnimationFrame(passo);
  }
  encerra() { this.vivo = false; cancelAnimationFrame(this.quadro); this.g?.getExtension('WEBGL_lose_context')?.loseContext(); }
}
