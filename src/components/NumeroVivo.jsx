import { useEffect, useRef, useState } from "react";

/** Número que dá um pulinho quando muda (pontos, por exemplo), para o aluno perceber que ganhou. */
export function NumeroVivo({ valor }) {
  const antes = useRef(valor);
  const [vez, setVez] = useState(0);
  useEffect(() => { if (antes.current !== valor) { antes.current = valor; setVez(v => v + 1); } }, [valor]);
  return <span key={vez} className={`numero-vivo${vez ? " mudou" : ""}`}>{valor}</span>;
}
