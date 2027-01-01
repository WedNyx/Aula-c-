// Contas usadas por todos os pets animados.
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const suave = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
// sobe de a até b, segura, e desce de c até d
export const pulso = (t, a, b, c, d) => suave(a, b, t) * (1 - suave(c, d, t));
export const mistura = (a, b, f) => a + (b - a) * f;
