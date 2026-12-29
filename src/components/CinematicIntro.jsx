import { useCallback, useEffect, useState } from "react";
import "./CinematicIntro.css";

// Abertura no próprio céu do site: as estrelas se ligam e formam "C#" como uma constelação, a lua de
// hoje nasce e a tela de entrada sobe. Só transform, opacity e o traço das linhas, sem filtros.
const INTRO_DURATION_MS = 3600;
const INTRO_SESSION_KEY = "aula-csharp:cinematic-intro-seen:v2";

const LINHAS = [
  { pontos: [[168, 56], [130, 34], [88, 50], [64, 100], [88, 150], [130, 166], [168, 144]], atraso: 500, tempo: 900 },
  { pontos: [[252, 36], [236, 164]], atraso: 900, tempo: 450 },
  { pontos: [[306, 36], [290, 164]], atraso: 1050, tempo: 450 },
  { pontos: [[216, 78], [334, 78]], atraso: 1200, tempo: 450 },
  { pontos: [[208, 122], [326, 122]], atraso: 1350, tempo: 450 },
];
const ESTRELAS = LINHAS.flatMap(l => l.pontos);

function alreadySeenThisSession() {
  try {
    return window.sessionStorage.getItem(INTRO_SESSION_KEY) === "true";
  } catch {
    return false;
  }
}

export function CinematicIntro() {
  const [visible, setVisible] = useState(() => !alreadySeenThisSession() && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

  const finish = useCallback(() => {
    try {
      window.sessionStorage.setItem(INTRO_SESSION_KEY, "true");
    } catch {
      // O acesso continua funcionando mesmo se o navegador bloquear o storage.
    }
    setVisible(false);
  }, []);

  useEffect(() => {
    if (!visible) return undefined;
    const timer = window.setTimeout(finish, INTRO_DURATION_MS);
    const esc = e => { if (e.key === "Escape") finish(); };
    window.addEventListener("keydown", esc);
    return () => { window.clearTimeout(timer); window.removeEventListener("keydown", esc); };
  }, [finish, visible]);

  if (!visible) return null;

  return (
    <section className="cinematic-intro" aria-label="Abertura da Aula de C#">
      <div className="cinematic-intro__cena">
        <svg viewBox="0 0 400 200" aria-hidden="true">
          {LINHAS.map(({ pontos, atraso, tempo }, i) => <polyline key={i} points={pontos.map(p => p.join(",")).join(" ")} pathLength="1" style={{ animationDelay: `${atraso}ms`, animationDuration: `${tempo}ms` }} />)}
          {ESTRELAS.map(([x, y], i) => <g key={i} transform={`translate(${x} ${y})`}><g className="cinematic-intro__estrela" style={{ animationDelay: `${i * 45}ms` }}>
            <circle r="9" fill="#f3d98f" opacity=".16" /><path d="M0-6.5 1.5-1.5 6.5 0 1.5 1.5 0 6.5-1.5 1.5-6.5 0-1.5-1.5Z" fill="#fff6dc" />
          </g></g>)}
        </svg>
        <p className="cinematic-intro__nome">Aula de C#</p>
        <p className="cinematic-intro__lema">aprender, praticar, evoluir</p>
      </div>
      <button className="cinematic-intro__skip" type="button" onClick={finish}>Pular</button>
    </section>
  );
}
