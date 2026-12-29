import { useMemo, useRef, useSyncExternalStore } from "react";
import { assinarTema, temaAplicado } from "../lib/temas.ts";

// Um detalhe vivo para cada tema, atrás de tudo: poucas peças, só transform e opacity.
const VIDA = {
  dark: { meteoro: 1 }, sonhos: { brilho: 12 }, algodao: { brilho: 10 }, celestial: { brilho: 12 },
  lua: { nevoa: 2, brilho: 6 }, carmesim: { meteoro: 1, brilho: 6 }, prisma: { cor: 12 }, floresta: { vagalume: 14 },
  mar: { bolha: 12 }, taverna: { lareira: 1, fagulha: 12 }, sombrio: { nevoa: 2, chama: 10 },
};
// Gerador com semente fixa: as peças nascem sempre nos mesmos lugares.
function semente(n) { let s = n; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

export function VidaDoTema() {
  const tema = useSyncExternalStore(assinarTema, temaAplicado);
  const pecas = useMemo(() => {
    const r = semente(77);
    return Object.entries(VIDA[tema] || {}).flatMap(([tipo, n]) => Array.from({ length: n }, (_, i) => (
      <i key={tipo + i} className={tipo} style={{ left: `${(r() * 96 + 2).toFixed(1)}%`, top: `${(r() * 84 + 4).toFixed(1)}%`,
        "--t": `${(9 + r() * 9).toFixed(1)}s`, "--a": `${(-r() * 18).toFixed(1)}s`, "--x": `${Math.round(r() * 120 - 60)}px`, "--y": `${Math.round(r() * 100 - 50)}px`, "--e": (.6 + r() * .8).toFixed(2), "--m": Math.round(r() * 360) }} />
    )));
  }, [tema]);
  const primeiro = useRef(tema);
  if (primeiro.current !== tema) primeiro.current = null; // só há véu depois da primeira troca
  return <>
    {primeiro.current === null && <div className="veu-troca" key={"veu-" + tema} />}
    {pecas.length > 0 && <div className="vida" key={tema}>{pecas}</div>}
  </>;
}
