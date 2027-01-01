// Anima o Nyx. Um único WebGL dobra as imagens e serve todos os Nyx da página; cada um desenha no seu próprio canvas 2D.
import { QUADRO, POSES } from './poses.js';
import { FACE, EXPRESSOES, HUMOR, desenhaRosto } from './rosto.js';
import { SKINS, desenhaEscudo } from './skins.js';
import { Roupa } from './acessorios.js';
import { IMAGENS } from './imagens.js';
import { REACOES, posicao, clamp, suave } from './movimento.js';
const { sin, cos, abs, PI, hypot } = Math, { w: W, h: H, chao: CHAO } = QUADRO;
export const VISTA = { w: 560, h: 580, x: 40, y: 132 };
const COL = 40, LIN = 38, RAD = PI / 180;
const gira = (x, y, [cx, cy], g) => { const a = g * RAD, c = cos(a), s = sin(a), dx = x - cx, dy = y - cy; return [cx + dx * c - dy * s, cy + dx * s + dy * c]; };
const carrega = src => new Promise((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => erro(new Error('imagem do Nyx não carregou')); i.src = src; });

const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);

let gl = null;
function oficina() { // WebGL compartilhado
  if (gl) return gl;
  const tela = document.createElement('canvas'), g = tela.getContext('webgl', { premultipliedAlpha: true, antialias: true, preserveDrawingBuffer: true }); if (!g) throw new Error('sem WebGL');
  tela.addEventListener('webglcontextlost', () => { gl = null; }); // a placa de vídeo reiniciou: o próximo desenho monta tudo de novo
  const P = g.createProgram();
  const V = 'attribute vec2 p,u;varying vec2 v;uniform vec2 r;void main(){v=u;gl_Position=vec4(p.x/r.x*2.-1.,1.-p.y/r.y*2.,0,1);}';
  // o rosto só aparece onde a telinha é preta: as mãos e a estrela continuam na frente dele
  const F = `precision highp float;varying vec2 v;uniform sampler2D s,f,z3;uniform vec4 c;uniform vec2 d;uniform float k;uniform mat3 m,h,x3;uniform float q2,sk,pt,tt;uniform vec4 o1,o2;uniform vec3 b1,b2;vec3 rampa(mat3 h,float l,vec3 e){return l<e.x?h[0]*l/e.x:l<e.y?mix(h[0],h[1],(l-e.x)/(e.y-e.x)):mix(h[1],h[2],min(1.,(l-e.y)/(e.z-e.y)));}
  float sorte(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
  float perto(vec2 p,vec4 o){vec2 d=o.zw-o.xy;return 1.-smoothstep(50.,57.,distance(p,o.xy+d*clamp(dot(p-o.xy,d)/max(dot(d,d),.001),0.,1.)));}float bola(vec2 p,vec3 b){return 1.-smoothstep(b.z-3.,b.z+2.,distance(p,b.xy));}void main(){vec4 a=texture2D(s,v);if(a.a<.004)discard;vec2 q=v*vec2(${W}.,${H}.)-c.xy;q=vec2(q.x*d.x+q.y*d.y,-q.x*d.y+q.y*d.x)/c.zw+.5;
  vec3 pura=a.rgb/max(a.a,.004);vec2 w=v*vec2(${W}.,${H}.);float claro=dot(pura,vec3(.3,.3,.4));
  if(sk>.5){float viola=smoothstep(.0,.18,pura.b-pura.g)*smoothstep(-.02,.1,pura.b-pura.r);vec3 n=rampa(m,claro,vec3(.2,.52,.86));
    if(pt>0.){vec2 g=floor(w/13.),f=fract(w/13.)-.5;float r=sorte(g);vec2 o=(vec2(sorte(g+7.),sorte(g+19.))-.5)*.6;n+=step(.72,r)*(1.-smoothstep(.03,.13,length(f-o)))*(.45+.55*abs(sin(tt*1.3+r*40.)))*pt;}
    a.rgb=mix(a.rgb,n*a.a,viola);}
  float lugar=max(max(perto(w,o1),perto(w,o2)),max(bola(w,b1),bola(w,b2)))*q2;if(max(sk,lugar)>.004){float azul=texture2D(z3,v).r*smoothstep(.22,.42,pura.b);vec3 faixa=vec3(.4,.64,.92);a.rgb=mix(a.rgb,rampa(x3,claro,faixa)*a.a,azul*sk);a.rgb=mix(a.rgb,rampa(h,claro,faixa)*a.a,azul*lugar);}
  if(k>.5&&q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.){vec2 e=(q-.5)*2.;float dentro=1.-smoothstep(.86,1.05,pow(abs(e.x),3.2)+pow(abs(e.y),3.2));float preto=1.-smoothstep(.13,.21,max(a.r,max(a.g,a.b)));vec4 z=texture2D(f,q)*preto*dentro*a.a;a.rgb=a.rgb*(1.-z.a)+z.rgb;}gl_FragColor=a;}`;
  // onde há azul (orelhas, antena, cristal, rabo): calculado uma vez por imagem, porque é caro refazer a cada quadro
  const A = `precision highp float;varying vec2 v;uniform sampler2D s;float anil(vec2 p){vec4 t=texture2D(s,p);vec3 x=t.rgb/max(t.a,.004);return smoothstep(-.15,.13,x.g-x.r)*smoothstep(.02,.16,x.b-x.r)*step(.5,t.a);}
  void main(){vec2 e=vec2(1./${W}.,1./${H}.);float n=anil(v)*2.;for(int i=0;i<8;i++){float g=float(i)*.7854;vec2 d=vec2(cos(g),sin(g))*e;n+=anil(v+d*3.)+anil(v+d*6.5)*.7;}gl_FragColor=vec4(smoothstep(.12,.8,n/15.6),0,0,1);}`;
  const monta = (P, V, F) => { g.bindAttribLocation(P, 0, 'u'); g.bindAttribLocation(P, 1, 'p'); for (const [t, f] of [[g.VERTEX_SHADER, V], [g.FRAGMENT_SHADER, F]]) { const s = g.createShader(t); g.shaderSource(s, f); g.compileShader(s); if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(s)); g.attachShader(P, s); } g.linkProgram(P); return P; };
  const PA = monta(g.createProgram(), 'attribute vec2 u;varying vec2 v;void main(){v=u;gl_Position=vec4(u*2.-1.,0,1);}', A); monta(P, V, F); g.useProgram(P); g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA); g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const uv = [], ix = []; for (let j = 0; j <= LIN; j++) for (let i = 0; i <= COL; i++) uv.push(i / COL, j / LIN);
  for (let j = 0; j < LIN; j++) for (let i = 0; i < COL; i++) { const a = j * (COL + 1) + i, b = a + COL + 1; ix.push(a, a + 1, b, a + 1, b + 1, b); }
  const liga = (n, dados) => { const a = g.getAttribLocation(P, n), b = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, b); if (dados) g.bufferData(g.ARRAY_BUFFER, dados, g.STATIC_DRAW); g.enableVertexAttribArray(a); g.vertexAttribPointer(a, 2, g.FLOAT, false, 0, 0); };
  g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), g.STATIC_DRAW); liga('u', new Float32Array(uv)); liga('p');
  const U = n => g.getUniformLocation(P, n), cara = document.createElement('canvas'); cara.width = FACE.w; cara.height = FACE.h;
  const textura = img => { const t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t); for (const [a, b] of [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR]]) g.texParameteri(g.TEXTURE_2D, a, b); if (img) g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, img); return t; };
  gl = { tela, g, uv, n: ix.length, pts: new Float32Array(uv.length), u: { r: U('r'), c: U('c'), d: U('d'), k: U('k'), m: U('m'), h: U('h'), q2: U('q2'), x3: U('x3'), sk: U('sk'), pt: U('pt'), tt: U('tt'), o1: U('o1'), o2: U('o2'), b1: U('b1'), b2: U('b2'), s: U('s'), f: U('f'), z3: U('z3') }, cara, caraX: cara.getContext('2d'), textura, caraT: textura(cara), azuis(t) { const m = textura(); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, m); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, W, H, 0, g.RGBA, g.UNSIGNED_BYTE, null); const b = g.createFramebuffer(); g.bindFramebuffer(g.FRAMEBUFFER, b); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, m, 0); g.useProgram(PA); g.viewport(0, 0, W, H); g.disable(g.BLEND); g.bindTexture(g.TEXTURE_2D, t); g.drawElements(g.TRIANGLES, ix.length, g.UNSIGNED_SHORT, 0); g.enable(g.BLEND); g.bindFramebuffer(g.FRAMEBUFFER, null); g.deleteFramebuffer(b); g.useProgram(P); t.azul = m; return t; }, pedidos: {}, poses: {} };
  g.uniform2f(gl.u.r, VISTA.w, VISTA.h); g.uniform1i(gl.u.s, 0); g.uniform1i(gl.u.f, 1); g.uniform1i(gl.u.z3, 2); return gl;
}
export function preparaPose(pose, base) {
  const o = oficina();
  return o.pedidos[pose] ||= Promise.all([carrega(`${base}/${pose}.webp${IMAGENS}`), POSES[pose].b ? carrega(`${base}/${pose}-bracos.webp${IMAGENS}`) : null]).then(([c, b]) => { o.poses[pose] = { corpo: o.azuis(o.textura(c)), bracos: b && o.azuis(o.textura(b)) }; }).catch(e => { delete o.pedidos[pose]; throw e; });
}
const faixa3 = l => new Float32Array(l.flatMap(rgb));

const estrela = (c, x, y, r, o, cor) => { if (o <= 0 || r <= 0) return; c.globalAlpha = clamp(o); c.fillStyle = cor; c.beginPath(); c.moveTo(x, y - r); c.quadraticCurveTo(x, y, x + r, y); c.quadraticCurveTo(x, y, x, y + r); c.quadraticCurveTo(x, y, x - r, y); c.quadraticCurveTo(x, y, x, y - r); c.fill(); c.globalAlpha = 1; };
const sorteio = (s = 7) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const CONFETE = ['#ffd76a', '#a78bfa', '#ff8fc4', '#5ee6f2', '#7df0a6'];

export class Nyx {
  constructor(canvas, { base, skin = null, anel = true, humor = true } = {}) {
    this.c = canvas; this.x = canvas.getContext('2d'); this.base = base; this.roupa = new Roupa(this); this.pronto = this.veste(skin); this.anel = anel; this.humor = humor; this.tinta = null; // humor: troca a cor das partes azuis
    this.o = oficina();
    this.reacao = null; this.inicio = 0; this.T = 0; this.mola = { a: 0, v: 0 }; this.antes = null; this.rostoAtual = 'normal'; this.trocaRosto = -9; this.fixo = null; this.olhar = [0, 0]; this.repouso = null; this.vindo = 'parado'; this.quieto = null;
  }
  /** gear: o que a loja guarda ({ skin, head, head2, face, ... }) ou só o nome da skin */
  veste(gear) { const q = gear && typeof gear === 'object' ? gear : { skin: gear }, skin = q.skin, pronta = this.roupa.troca(q); const S = this.S = SKINS[skin] || null; this.cor = S?.anel || '#68e8ff'; this.corpoS = S && faixa3(S.corpo); this.cristalS = S && typeof S.cristal !== 'function' ? faixa3(S.cristal) : null; return pronta; }
  async reage(r) { const R = REACOES[r]; if (!R) return; this.pedida = r; await Promise.all([R.pose, ...(R.passos || []).map(p => p[1])].map(p => preparaPose(p, this.base))); if (this.pedida === r) { this.vindo = this.pose || 'parado'; this.reacao = r; this.inicio = this.T; this.pedida = null; } }
  /** encerra a reação atual com a mesma encolhida do fim normal */
  solta() { this.pedida = null; if (this.reacao) this.inicio = Math.min(this.inicio, this.T - REACOES[this.reacao].dura + .13); }
  /** um quadro só, sem movimento: modo calmo, miniaturas e computador fraco */
  async retrato(pose = 'parado', rosto = 'normal') { this.pedida = null; const vez = this.vez = {}; await Promise.all([preparaPose(pose, this.base), this.pronto]); if (this.vez !== vez) return; this.quieto = { pose, rosto }; this.desenha(1); }

  leva(x, y, p, P) { // por onde cada ponto da imagem passa
    let q = [x, y]; const m = this.mola.a, T = this.T;
    if (P.a) { const [b, k] = P.a, alto = clamp((b[1] - y) / (b[1] - k[1]), 0, 1.5), perto = 1 - suave(34, 60, abs(x - (b[0] + (k[0] - b[0]) * clamp(alto)))); const bola = 1 - suave(17, 27, hypot(x - k[0], y - k[1])), w = Math.max(Math.min(1, alto) * perto, bola); if (w > 0) q = gira(q[0], q[1], b, (m * 2.1 + 2.5 * sin(T * 2.3) + (p.mole || 0) * 20) * w); }
    P.o.forEach(([b, k], i) => { const dx = k[0] - b[0], dy = k[1] - b[1], L = hypot(dx, dy), ao = ((x - b[0]) * dx + (y - b[1]) * dy) / L / L, lado = abs((x - b[0]) * dy - (y - b[1]) * dx) / L, w = suave(.05, 1, ao) * (1 - suave(34, 52, lado)); if (w > 0) q = gira(q[0], q[1], b, (i ? 1 : -1) * ((i ? .8 : 1) * p.orelha + m * (i ? .5 : -.5)) * w); });
    if (P.r) { const [b, k] = P.r, dx = k[0] - b[0], dy = k[1] - b[1], L = hypot(dx, dy), ao = ((x - b[0]) * dx + (y - b[1]) * dy) / L, d = hypot(x - k[0], y - k[1]), w = suave(-4, 52, ao) * (1 - suave(58, 78, d)); if (w > 0) q = gira(q[0], q[1], b, w * (9 * sin(T * 2.4 - ao * .018) - m * 1.2) * (dx > 0 ? -1 : 1)); }
    if (p.treme) { const w = (1 - suave(16, 34, hypot(x - 228, y - 372))) * p.treme; q[1] += w * 2.6 * sin(T * 31); q[0] += w * 2 * sin(T * 23); }
    const cab = suave(P.n[1] + 14, P.n[1] - 16, y); q = gira(q[0], q[1], P.n, p.cabeca * cab); q[1] -= p.respira * 1.6 * suave(CHAO - 40, P.n[1] - 30, y);
    return this.corpo(q, p);
  }
  corpo(q, p) { const c = [240, CHAO - 6]; q = gira(q[0], q[1], c, p.inclina * suave(CHAO, 250, q[1])); const sy = 1 + p.estica, sx = 1 - p.estica * .62; q = [240 + (q[0] - 240) * sx, CHAO + (q[1] - CHAO) * sy]; if (p.giro) q = gira(q[0], q[1], [240, 280], p.giro); return [q[0] + p.x + VISTA.x, q[1] - p.pulo * 92 + VISTA.y]; }

  pinta(cor, dt) { // as partes azuis mudam de cor aos poucos conforme o humor
    const H = this.humor ? HUMOR[cor] : null, z = this.tinta ||= { c: new Float32Array(9), forca: 0 }, k = 1 - Math.exp(-dt * 7);
    if (H) { const alvo = H.flatMap(rgb), f = z.forca < .04 ? 1 : k; for (let i = 0; i < 9; i++) z.c[i] += (alvo[i] - z.c[i]) * f; }
    z.forca += ((H ? 1 : 0) - z.forca) * (this.quieto ? 1 : k);
    const base = rgb(this.cor); this.corViva = `rgb(${base.map((v, i) => Math.round(255 * (v + (z.c[3 + i] * .8 + z.c[6 + i] * .2 - v) * z.forca))).join()})`;
  }
  malha(t, f) { const { g, uv, pts, n } = this.o; for (let i = 0; i < pts.length; i += 2) { const q = f(uv[i] * W, uv[i + 1] * H); pts[i] = q[0]; pts[i + 1] = q[1]; } g.activeTexture(g.TEXTURE2); g.bindTexture(g.TEXTURE_2D, t.azul); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, t); g.bufferData(g.ARRAY_BUFFER, pts, g.DYNAMIC_DRAW); g.drawElements(g.TRIANGLES, n, g.UNSIGNED_SHORT, 0); }

  desenha(T) {
    this.o = oficina(); const dt = clamp(T - this.T, 0, .05); this.T = T; let t = T - this.inicio; if (this.reacao && t > REACOES[this.reacao].dura) { this.reacao = null; t = 0; }
    const Q = this.quieto, p = posicao(Q ? null : this.reacao, t, T, this.vindo); if (Q) { p.pose = Q.pose; p.rosto = Q.rosto; } else if (this.repouso && p.rosto === 'normal') p.rosto = this.repouso;
    const P = POSES[p.pose], X = this.o.poses[p.pose]; if (!X) { preparaPose(p.pose, this.base).then(() => Q && this.quieto === Q && this.desenha(T)).catch(() => {}); return; } this.pose = p.pose;
    if (Q) { this.rostoAtual = Q.rosto; this.proximo = null; this.trocaRosto = -9; this.boca = null; }
    // antena, orelhas e rabo chegam depois do corpo, puxados por uma mola
    const alvo = p.cabeca + p.inclina * 2 + p.x * .22 + p.giro, v = this.antes === null || !dt ? 0 : clamp((alvo - this.antes) / dt, -130, 130), vy = this.pulo === undefined || !dt ? 0 : clamp((p.pulo - this.pulo) / dt, -5, 5); this.antes = alvo; this.pulo = p.pulo;
    this.mola.v += (-this.mola.a * 120 - this.mola.v * 9 - v * 2.2 + vy * 16) * dt; this.mola.a = clamp(this.mola.a + this.mola.v * dt, -11, 11);
    // troca de expressão escondida numa piscada
    const querem = this.fixo || p.rosto; if (querem !== this.rostoAtual && T - this.trocaRosto > .16) { this.trocaRosto = T; this.proximo = querem; }
    const d = T - this.trocaRosto; if (this.proximo && d > .07) { this.rostoAtual = this.proximo; this.proximo = null; }
    const pisca = T % 4.3, natural = !this.leve && pisca > 3.9 && pisca < 4.06 ? abs(pisca - 3.98) / .08 : 1, abre = Math.min(natural, d < .16 ? abs(d - .07) / .09 : 1);
    // a boca acompanha a expressão aos poucos, em vez de pular de uma forma para outra
    const meta = EXPRESSOES[this.rostoAtual].boca; this.boca = this.boca && dt ? this.boca.map((v, i) => v + (meta[i] - v) * (1 - Math.exp(-dt * 16))) : [...meta];
    const boca = [...this.boca]; if (p.fala > 0) { boca[2] += p.fala * 8.5; boca[0] -= p.fala * 1.5; boca[1] -= p.fala * 2.5; }
    this.pinta(EXPRESSOES[this.rostoAtual].cor, dt);
    const { g, tela, u, caraX, cara, caraT } = this.o, E = Math.max(1, this.c.width / VISTA.w), w = Math.round(VISTA.w * E), h = Math.round(VISTA.h * E); if (tela.width !== w || tela.height !== h) { tela.width = w; tela.height = h; }
    desenhaRosto(caraX, { nome: this.rostoAtual, abre: clamp(abre), x: p.olhaX + this.olhar[0], y: p.olhaY + this.olhar[1], boca, t: T, calmo: this.S?.olho }, P.v);
    g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, caraT); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, cara);
    g.viewport(0, 0, w, h); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT); const S = this.S; g.uniform1f(u.sk, S ? 1 : 0); g.uniform1f(u.pt, S?.pontinhos || 0); g.uniform1f(u.tt, T); if (S) { g.uniformMatrix3fv(u.m, false, this.corpoS); g.uniformMatrix3fv(u.x3, false, this.cristalS || faixa3(S.cristal(T))); if (S.anelVivo) this.cor = S.anelVivo(T); } g.uniformMatrix3fv(u.h, false, this.tinta.c); g.uniform1f(u.q2, 0);
    const leva = (x, y) => this.leva(x, y, p, P); g.uniform1f(u.k, 0);
    if (X.bracos) this.malha(X.bracos, (x, y) => { const i = P.b[1] && x > 245 ? 1 : 0, o = P.b[i], k = this.corpo([o[0], o[1]], p), z = this.corpo(gira(x, y, o, p.braco[i]), p); return [z[0], z[1]]; });
    g.uniform1f(u.k, 1); g.uniform1f(u.q2, this.tinta.forca); g.uniform4f(u.o1, ...P.o[0][0], ...P.o[0][1]); g.uniform4f(u.o2, ...P.o[1][0], ...P.o[1][1]); g.uniform3f(u.b1, ...(P.a ? [...P.a[1], 27] : [-99, -99, 1])); g.uniform3f(u.b2, ...(P.c || [-99, -99, 1])); g.uniform4f(u.c, P.v[0], P.v[1], P.v[2], P.v[3]); g.uniform2f(u.d, cos(P.v[4] * RAD), sin(P.v[4] * RAD)); this.malha(X.corpo, leva);
    const c = this.x, K = this.c.width / VISTA.w; c.setTransform(K, 0, 0, K, 0, 0); c.clearRect(0, 0, VISTA.w, VISTA.h); c.globalAlpha = 1 - p.some;
    const chao = CHAO + VISTA.y - 4, px = 240 + VISTA.x + p.x, longe = clamp(p.pulo), rs = (p.pose === 'dormindo' ? 150 : 92) * (1 - .35 * longe), G = c.createRadialGradient(0, 0, 4, 0, 0, rs); G.addColorStop(0, `rgba(4,2,16,${.5 - .25 * longe})`); G.addColorStop(1, 'rgba(4,2,16,0)');
    c.save(); c.translate(px, chao); c.scale(1, .17); c.fillStyle = G; c.beginPath(); c.arc(0, 0, rs, 0, 7); c.fill(); c.restore();
    const centro = this.corpo(gira(P.n[0], P.n[1] + 32, P.n, 0), p), anel = this.anel && p.pose !== 'dormindo' ? (1 - .8 * (p.mole || 0)) * (1 - p.some) : 0;
    const cena = f => { if (!this.S?.[f] || p.some > .98) return; c.save(); c.translate(280 + p.x * .9, 398 - p.pulo * 40); c.globalAlpha = 1; if (p.some > 0) c.scale(1 - p.some, 1 - p.some); this.S[f](c, T); c.restore(); c.globalAlpha = 1; };
    const R = this.roupa.tem ? this.roupa : null; if (R) R.mede(p, P, leva); cena('tras'); c.globalAlpha = 1 - p.some; if (R) R.tras(); c.globalAlpha = 1; const gira2 = anel && !this.S?.semAnel;
    if (gira2) this.orbita(centro, T, p, false, anel); if (p.efeito === 'rastro') this.rastro(p, T);
    c.globalAlpha = 1 - p.some; c.drawImage(tela, 0, 0, VISTA.w, VISTA.h); c.globalAlpha = 1; if (R) R.frente();
    if (gira2 && !P.semFrente) this.orbita(centro, T, p, true, anel); if (!P.semFrente && p.pose !== 'dormindo') cena('frente'); this.efeitos(p, P, T, leva);
    if (p.efeito === 'rastro') { const b = c.createLinearGradient(0, 0, VISTA.w, 0); b.addColorStop(0, '#0000'); b.addColorStop(.14, '#000'); b.addColorStop(.86, '#000'); b.addColorStop(1, '#0000'); c.globalCompositeOperation = 'destination-in'; c.fillStyle = b; c.fillRect(0, 0, VISTA.w, VISTA.h); c.globalCompositeOperation = 'source-over'; }
  }
  orbita([cx, cy], T, p, frente, forca) { // anel de cristal que passa por trás e pela frente
    const c = this.x, R = 118, r = 31, tomba = (-9 + p.inclina * 1.3) * RAD, vel = p.pose === 'pensando' ? 1.7 : .9; c.save(); c.translate(cx, cy); c.rotate(tomba); c.lineCap = 'round';
    const N = 34; for (let i = 0; i < N; i++) { const a = (i / N) * 2 * PI + T * vel * .5, m = a + PI / N * .9, z = sin(a + .09); if ((z > 0) !== frente) continue; const lateral = suave(.1, .75, abs(cos(a))); c.globalAlpha = forca * (frente ? .8 * lateral : .5); if (c.globalAlpha < .03) continue; c.strokeStyle = this.corViva; c.lineWidth = 2 + z * .9; c.beginPath(); c.moveTo(cos(a) * R, sin(a) * r); c.lineTo(cos(m) * R, sin(m) * r); c.stroke(); }
    [[0, 8], [2.2, 6], [4.1, 7]].forEach(([f, s], i) => { const a = T * vel + f, z = sin(a); if ((z > 0) !== frente) return; const k = s * (1.15 + z * .35), y = z * r - 5 * sin(T * 2 + i); c.save(); c.translate(cos(a) * R, y); c.rotate(T * 1.3 + i); c.globalAlpha = forca; c.shadowColor = this.corViva; c.shadowBlur = 10; const g = c.createLinearGradient(-k, -k, k, k); g.addColorStop(0, '#f1e6ff'); g.addColorStop(.3, this.S?.gema || '#a78bfa'); g.addColorStop(.62, this.corViva); g.addColorStop(1, this.corViva); c.fillStyle = g; if (this.S?.pedra === 'escudo') { c.rotate(-T * 1.3 - i); desenhaEscudo(c, k * 1.35); } else { c.beginPath(); c.moveTo(0, -k * 1.25); c.lineTo(k * .85, k * .6); c.lineTo(-k * .85, k * .6); c.closePath(); } c.fill(); c.restore(); });
    c.restore(); c.globalAlpha = 1;
  }
  rastro(p, T) { const c = this.x, s = sorteio(5); const [x, y] = this.corpo([200, 300], p); for (let i = 0; i < 7; i++) { const d = s() * 90 - 45, l = 90 + s() * 120, o = .55 - i * .05; const g = c.createLinearGradient(x - l, 0, x, 0); g.addColorStop(0, '#68e8ff00'); g.addColorStop(1, i % 2 ? '#a78bfa' : '#68e8ff'); c.globalAlpha = o; c.strokeStyle = g; c.lineWidth = 3 + s() * 7; c.lineCap = 'round'; c.beginPath(); c.moveTo(x - l - 20 * sin(T * 20 + i), y + d * 1.5 + 14); c.lineTo(x - 10, y + d); c.stroke(); } c.globalAlpha = 1; }
  efeitos(p, P, T, leva) {
    const c = this.x, e = p.e, [cx, cy] = leva(P.v[0], P.v[1]), s = sorteio(11);
    if (p.efeito === 'confete') for (let i = 0; i < 44; i++) { const a = -PI / 2 + (s() - .5) * 2.6, v = 260 + s() * 330, q = e - s() * .25 - (i % 3) * .55, k = 5 + s() * 6, f = s() * 6; if (q < 0 || q > 2.1) { continue; } c.save(); const l = i % 2 ? 1 : -1; c.translate(280 + l * 150 + cos(a) * v * q * .55 - l * 70 * q, 400 + sin(a) * v * q * 1.15 + 300 * q * q); c.rotate(q * 6 + f); c.scale(1, cos(q * 9 + f)); c.globalAlpha = clamp((2.1 - q) * 2); c.fillStyle = CONFETE[i % 5]; c.fillRect(-k / 2, -k * .9, k, k * 1.8); c.restore(); }
    if (p.efeito === 'brilhos') [[-150, -60, 20], [158, -30, 24], [-128, 70, 14], [140, 90, 16], [-60, -150, 16], [90, -140, 20], [-178, 20, 11], [182, 40, 11]].forEach(([x, y, r], i) => { const o = Math.max(0, sin(e * 5 - i * .9)) * suave(0, .3, e); estrela(c, cx + x, cy + y, r * (.5 + .6 * o), o, i % 2 ? '#ffe58a' : '#c4b0ff'); });
    if (p.efeito === 'coracoes') for (let i = 0; i < 7; i++) { const q = (e * .55 + i / 7) % 1, x = cx + (i % 2 ? 1 : -1) * (70 + 16 * i % 60) + 12 * sin(e * 3 + i), y = cy + 30 - q * 190, k = (7 + i % 3 * 3) * suave(0, .2, q); c.globalAlpha = sin(q * PI) * suave(0, .3, e); c.fillStyle = i % 2 ? '#ff8fc4' : '#ff6aa8'; c.beginPath(); c.moveTo(x, y + k); c.bezierCurveTo(x - k * 1.7, y - k * .3, x - k * .6, y - k * 1.3, x, y - k * .4); c.bezierCurveTo(x + k * .6, y - k * 1.3, x + k * 1.7, y - k * .3, x, y + k); c.fill(); }
    if (p.efeito === 'reticencias') for (let i = 0; i < 3; i++) { c.globalAlpha = suave(.2 + i * .25, .5 + i * .25, e) * (.55 + .45 * sin(e * 5 - i * .9)); c.fillStyle = '#ffe9a8'; c.beginPath(); c.arc(cx + 116 + i * 24, cy - 72 - i * 24, 6 + i * 4.5, 0, 7); c.fill(); }
    if (p.efeito === 'ideia' || p.efeito === 'achou') { const [x, y] = P.a ? leva(P.a[1][0], P.a[1][1]) : [cx, cy - 100], o = suave(0, .1, e) * (1 - suave(.7, 1.15, e)); c.strokeStyle = '#ffe58a'; c.lineWidth = 5; c.lineCap = 'round'; for (let i = 0; i < 9; i++) { const a = i / 9 * 2 * PI, r0 = 22 + 26 * suave(0, .3, e), r1 = r0 + 13 * o; c.globalAlpha = o; c.beginPath(); c.moveTo(x + cos(a) * r0, y + sin(a) * r0); c.lineTo(x + cos(a) * r1, y + sin(a) * r1); c.stroke(); } }
    if (p.efeito === 'suor') for (let i = 0; i < 2; i++) { const q = (e * .8 + i * .5) % 1, x = cx + (i ? 92 : -88) + (i ? 1 : -1) * q * 22, y = cy - 66 + q * q * 74; c.globalAlpha = sin(q * PI); c.fillStyle = '#9fdcff'; c.beginPath(); c.moveTo(x, y - 12); c.quadraticCurveTo(x + 9, y + 5, x, y + 7); c.quadraticCurveTo(x - 9, y + 5, x, y - 12); c.fill(); }
    if (p.efeito === 'sono') for (let i = 0; i < 3; i++) { const q = (e * .38 + i / 3) % 1; c.globalAlpha = sin(q * PI) * suave(.6, 1.2, e); c.fillStyle = '#cbb8ff'; c.font = `800 ${20 + q * 26}px system-ui, sans-serif`; c.fillText('Z', cx + 96 + q * 62 + 8 * sin(q * 9), cy - 96 - q * 104); }
    if (p.efeito === 'codigo') ['{ }', ';', '</>', 'int', '( )', '++'].forEach((z, i) => { const q = (e * .42 + i / 6) % 1; c.globalAlpha = sin(q * PI) * suave(.1, .5, e); c.fillStyle = ['#68e8ff', '#ffd66e', '#c4b0ff', '#7df0a6'][i % 4]; c.font = '700 19px ui-monospace, monospace'; c.fillText(z, 408 + (i * 37) % 80 + 7 * sin(q * 7 + i), 430 - q * 230); });
    c.globalAlpha = 1;
  }
}
