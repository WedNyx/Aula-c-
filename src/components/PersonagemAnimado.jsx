import { useEffect, useRef, useState } from "react";
import { REACOES, arquivoDoPersonagem, personagemPorId } from "../personagens/lista.js";
import "../personagens/personagem.css";

const querPoucoMovimento = el => Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || el?.closest?.(".calm"));

/**
 * Personagem de corpo inteiro. Mostra o retrato parado na hora e troca pela animação quando ela
 * termina de carregar. Fica só no retrato no modo calmo, com menos movimento ou sem WebGL.
 * reacao: id de REACOES; muda → toca uma vez. interativo: tocar no personagem mostra a próxima.
 */
export function PersonagemAnimado({ id, reacao = null, interativo = false, parado = false, className = "", nome = "" }) {
  const caixa = useRef(null), fundo = useRef(null), frente = useRef(null), motor = useRef(null), proxima = useRef(0), pedida = useRef(reacao);
  const [pronto, setPronto] = useState(false);
  const personagem = personagemPorId(id);
  pedida.current = reacao;

  useEffect(() => {
    if (!personagem || parado || querPoucoMovimento(caixa.current)) return undefined;
    let vivo = true, eu = null, olho = null;
    // um canvas novo a cada vez: depois de encerrado, o mesmo canvas não desenha mais
    const tela = document.createElement("canvas"); tela.width = 480; tela.height = 640; tela.setAttribute("aria-hidden", "true");
    caixa.current.insertBefore(tela, frente.current);
    const pausa = visivel => { if (eu) eu.pausado = !visivel || document.hidden; };
    let naTela = true; const mudouAba = () => pausa(naTela);
    import("../personagens/motor.js").then(async ({ Personagem }) => {
      if (!vivo) return;
      const desiste = () => { olho?.disconnect(); tela.remove(); const fim = eu; eu = null; fim?.encerra(); motor.current = null; if (vivo) setPronto(false); };
      try {
        eu = new Personagem(tela, fundo.current, personagem, { aoFicarLento: desiste });
        tela.addEventListener("webglcontextlost", () => { if (vivo && eu) desiste(); });
        await eu.comeca(frente.current); if (!vivo) return;
        motor.current = eu; setPronto(true);
        if (pedida.current) eu.reage(pedida.current).catch(() => {});
        olho = new IntersectionObserver(([e]) => { naTela = e.isIntersecting; pausa(naTela); }); olho.observe(caixa.current);
        document.addEventListener("visibilitychange", mudouAba);
      } catch { desiste(); }
    }).catch(() => {});
    return () => { vivo = false; setPronto(false); motor.current = null; olho?.disconnect(); document.removeEventListener("visibilitychange", mudouAba); const fim = eu; eu = null; fim?.encerra(); tela.remove(); };
  }, [personagem, parado]);

  useEffect(() => { if (reacao) motor.current?.reage(reacao).catch(() => {}); }, [reacao]);

  if (!personagem) return null;
  const mostraProxima = () => { const r = REACOES[proxima.current++ % REACOES.length]; motor.current?.reage(r.id).catch(() => {}); };
  const desenho = <>
    <svg ref={fundo} viewBox="0 0 1275 1700" aria-hidden="true" />
    <svg ref={frente} viewBox="0 0 1275 1700" aria-hidden="true" />
    <img className="avatar-3d-render personagem-retrato" src={arquivoDoPersonagem(id, "retrato")} alt={nome || personagem.label} draggable={false} />
  </>;
  const classe = `personagem${pronto ? " personagem-pronto" : ""} ${className}`.trim();
  return interativo
    ? <button type="button" ref={caixa} className={classe} disabled={!pronto} onClick={mostraProxima} title="Toque para ver outra reação">{desenho}</button>
    : <span ref={caixa} className={classe}>{desenho}</span>;
}
