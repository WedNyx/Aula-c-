// O céu noturno da Aula de C# (estrelas, duas constelações, lua crescente e colinas), atrás de
// todas as telas no tema escuro. Usado pelo app e pelo protótipo; as cores vêm de src/tokens.css.
import { useMemo } from "react";
import "../ceu.css";

// Gerador simples com semente fixa: as estrelas ficam no mesmo lugar a cada visita.
function semente(n) { let s = n; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

export function CeuNoturno() {
  const estrelas = useMemo(() => {
    const r = semente(42);
    return Array.from({ length: 140 }, (_, i) => ({ x: r() * 100, y: r() * 78, t: r() < .12 ? 1.8 : r() * 1.1 + .4, brilha: i % 9 === 0, atraso: r() * 4 }));
  }, []);
  // duas constelações: a "chave { }" e o "ponto e vírgula" — um aceno para o C# no céu
  const constelacoes = [
    [[8, 14], [16, 22], [23, 18], [30, 26], [36, 20]],
    [[78, 58], [84, 52], [90, 60], [85, 67], [78, 58]],
  ];
  return (
    <div className="ceu" aria-hidden="true">
      <svg className="camada" viewBox="0 0 100 100" preserveAspectRatio="none">
        {constelacoes.map((pts, i) => (
          <polyline key={i} points={pts.map(p => p.join(",")).join(" ")} fill="none" stroke="#cbbcf0" strokeOpacity=".22" strokeWidth=".08" vectorEffect="non-scaling-stroke" />
        ))}
      </svg>
      <svg className="camada" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice">
        {estrelas.map((e, i) => (
          <circle key={i} cx={e.x} cy={e.y} r={e.t * .09} fill={e.t > 1.5 ? "#f3e6bf" : "#ffffff"} opacity={e.brilha ? 1 : .55}
            className={e.brilha ? "estrela-brilho" : undefined} style={e.brilha ? { animationDelay: `${e.atraso}s` } : undefined} />
        ))}
      </svg>
      <svg className="lua" viewBox="0 0 200 200">
        <defs>
          <radialGradient id="luaCor" cx="40%" cy="40%" r="70%">
            <stop offset="0" stopColor="#f3e6bf" /><stop offset=".6" stopColor="#d9bf85" /><stop offset="1" stopColor="#b8955a" />
          </radialGradient>
          <mask id="luaCrescente"><rect width="200" height="200" fill="#fff" /><circle cx="128" cy="78" r="78" fill="#000" /></mask>
        </defs>
        <circle cx="100" cy="100" r="90" fill="url(#luaCor)" mask="url(#luaCrescente)" />
      </svg>
      <svg className="colinas" viewBox="0 0 1440 220" preserveAspectRatio="none">
        <path d="M0 120 C240 70 420 150 700 110 S1160 60 1440 120 V220 H0Z" style={{ fill: "oklch(.17 calc(.04 * var(--sat)) calc(290 + var(--giro)) / .9)" }} />
        <path d="M0 165 C300 120 520 190 820 160 S1250 130 1440 170 V220 H0Z" style={{ fill: "oklch(.13 calc(.03 * var(--sat)) calc(288 + var(--giro)))" }} />
      </svg>
    </div>
  );
}

