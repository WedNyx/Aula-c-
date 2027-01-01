import { useLayoutEffect, useState } from "react";

/**
 * O elemento está numa tela calma? Vale o modo calmo do site (classe "calm" em algum elemento em volta) e
 * o pedido de menos movimento do aparelho, e acompanha os dois enquanto a tela está aberta.
 * Devolve null até conferir pela primeira vez: só dá para animar quando for false.
 */
export function useModoCalmo(ref) {
  const [calmo, setCalmo] = useState(null);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return undefined;
    const menosMovimento = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const confere = () => setCalmo(Boolean(menosMovimento?.matches || el.closest(".calm")));
    const olho = new MutationObserver(confere);
    for (let pai = el.parentElement; pai; pai = pai.parentElement) olho.observe(pai, { attributes: true, attributeFilter: ["class"] });
    menosMovimento?.addEventListener?.("change", confere); confere();
    return () => { olho.disconnect(); menosMovimento?.removeEventListener?.("change", confere); };
  }, [ref]);
  return calmo;
}
