// Junta duas versões das mesmas configurações sem uma apagar a outra. Compara o que eu tinha (base)
// com o que tenho agora (meu) e aplica só a minha diferença sobre o que está no servidor (atual).

type Mapa = Record<string, unknown>;
const ehMapa = (v: unknown): v is Mapa => !!v && typeof v === "object" && !Array.isArray(v);

export function igual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => igual(v, b[i]));
  if (!ehMapa(a) || !ehMapa(b)) return false;
  const usadas = (o: Mapa) => Object.keys(o).filter(k => o[k] !== undefined);
  const ka = usadas(a);
  return ka.length === usadas(b).length && ka.every(k => igual(a[k], b[k]));
}

// itens que dá para reconhecer de uma versão para outra: texto, número ou objeto com id
const chaveDe = (v: unknown): string | null =>
  typeof v === "string" || typeof v === "number" ? `v:${v}` : ehMapa(v) && (typeof v.id === "string" || typeof v.id === "number") ? `id:${v.id}` : null;
function indice(lista: unknown[]): Map<string, unknown> | null {
  const m = new Map<string, unknown>();
  for (const v of lista) { const k = chaveDe(v); if (k == null || m.has(k)) return null; m.set(k, v); }
  return m;
}

export function mesclar(base: unknown, meu: unknown, atual: unknown): unknown {
  if (igual(base, meu)) return atual;
  if (igual(base, atual) || igual(meu, atual)) return meu;
  if (ehMapa(meu) && ehMapa(atual)) {
    const b = ehMapa(base) ? base : {};
    const fim: Mapa = {};
    for (const k of new Set([...Object.keys(atual), ...Object.keys(meu)])) {
      const v = mesclar(b[k], meu[k], atual[k]);
      if (v !== undefined) fim[k] = v;
    }
    return fim;
  }
  if (Array.isArray(meu) && Array.isArray(atual)) {
    const b = indice(Array.isArray(base) ? base : []), m = indice(meu), a = indice(atual);
    if (b && m && a) {
      const fim: unknown[] = [];
      for (const [k, v] of m) {
        if (a.has(k)) fim.push(mesclar(b.get(k), v, a.get(k)));
        else if (!b.has(k) || !igual(b.get(k), v)) fim.push(v); // eu incluí ou mudei
      }
      for (const [k, v] of a) if (!m.has(k) && !b.has(k)) fim.push(v); // outra pessoa incluiu
      return fim;
    }
  }
  return meu;
}
