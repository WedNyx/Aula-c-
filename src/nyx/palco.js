// Um relógio só para todos os Nyx da página. Quem está fora da tela não é desenhado, e em computador
// fraco o Nyx fica parado e se mexe apenas nas reações.
import { Nyx, preparaPose } from './motor.js';
import { PASTA } from './imagens.js';

const CARO = 12, LENTO = 50;             // milésimos por desenho e entre quadros que indicam computador fraco
const atores = new Set(); let quadro = 0, antes = 0, rato = null;
const segueRato = e => { rato = [e.clientX, e.clientY]; };

function passo(agora) {
  quadro = atores.size ? requestAnimationFrame(passo) : 0;
  const d = agora - antes; antes = agora;
  for (const a of atores) if (a.visivel) a.passo(agora, d);
}

export class Ator {
  /** leve: começa parado entre as reações, sem esperar a medição */
  constructor(canvas, gear, { leve = false, aoDesenhar } = {}) {
    this.canvas = canvas; this.nyx = new Nyx(canvas, { base: PASTA, skin: gear }); this.leve = leve; this.aoDesenhar = aoDesenhar; this.visivel = true; this.proximo = 0; this.medidos = 0; this.custo = 0; this.atraso = 0; this.gasto = 0; this.sujo = true;
    this.olho = new IntersectionObserver(([e]) => { this.visivel = e.isIntersecting; }); this.olho.observe(canvas);
  }
  async entra(reacao) {
    const n = this.nyx; await Promise.all([preparaPose('parado', PASTA), n.pronto]);
    if (reacao === 'chegar') { await n.reage(reacao); n.inicio = performance.now() / 1000 - .14; } // vem voando de fora, sem aparecer antes
    if (this.fim) return;
    if (!atores.size) { addEventListener('pointermove', segueRato, { passive: true }); antes = performance.now(); } atores.add(this); if (!quadro) quadro = requestAnimationFrame(passo);
  }
  passo(agora, d) {
    const n = this.nyx, age = n.reacao || n.pedida, T = agora / 1000; if (agora < this.proximo) return;
    if (this.leve && !age && !this.sujo) return;
    if (this.sujo && !age) { this.ate ||= agora + 900; if (agora > this.ate) { this.sujo = false; this.ate = 0; } } else if (age) { this.sujo = true; this.ate = 0; }
    // quanto mais caro sai o desenho, mais ele espera: a página precisa responder antes do Nyx
    this.proximo = agora + Math.max(this.leve ? 52 : age ? 0 : 30, Math.min(260, this.gasto * (age ? 2.2 : 4)));
    if (this.leve) { n.leve = true; n.olhar[0] = n.olhar[1] = 0; } else this.acompanha();
    const t0 = performance.now(); n.desenha(T); const c = performance.now() - t0; this.gasto += (c - this.gasto) * (this.gasto ? .4 : 1);
    if (!this.visto && n.pose) { this.visto = true; this.aoDesenhar?.(); }
    // os primeiros desenhos são mais lentos porque a página ainda está abrindo
    if (!this.leve && ++this.medidos > 8) { this.custo += c; this.atraso += Math.min(d, 200); if (this.medidos === 48) { if (this.custo / 40 > CARO || this.atraso / 40 > LENTO) { this.leve = true; this.sujo = true; } this.medidos = 8; this.custo = this.atraso = 0; } }
  }
  acompanha() { // os olhos seguem o mouse quando ele está por perto
    const o = this.nyx.olhar; let x = 0, y = 0;
    if (rato) { const r = this.canvas.getBoundingClientRect(), dx = rato[0] - r.left - r.width / 2, dy = rato[1] - r.top - r.height * .45, l = Math.hypot(dx, dy); if (l > 20 && l < 520) { x = dx / l * 9; y = dy / l * 6; } }
    o[0] += (x - o[0]) * .12; o[1] += (y - o[1]) * .12;
  }
  veste(gear) { this.sujo = true; return (this.nyx.pronto = this.nyx.veste(gear)).then(() => { this.sujo = true; }); }
  reage(r) { return this.nyx.reage(r); }
  solta() { this.nyx.solta(); this.sujo = true; }
  repousa(rosto) { this.nyx.repouso = rosto; this.sujo = true; }
  sai() { this.fim = true; this.olho.disconnect(); atores.delete(this); if (!atores.size) removeEventListener('pointermove', segueRato); }
}

/** Nyx parado, desenhado uma vez só. */
export async function retrato(canvas, gear, pose, rosto) { const n = new Nyx(canvas, { base: PASTA, skin: gear }); await n.retrato(pose, rosto); return n; }
export const adianta = poses => poses.forEach(p => preparaPose(p, PASTA).catch(() => {}));
