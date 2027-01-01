import { useEffect, useRef, useState } from "react";
import { PETS_ANIMADOS } from "../pets/lista.js";
import "../pets/pet.css";

const querPoucoMovimento = el => Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || el?.closest?.(".calm"));
const nasce = el => { const c = document.createElement("canvas"); c.width = 416; c.height = 528; c.setAttribute("aria-hidden", "true"); el.append(c); return c; };

/**
 * Desenho de um pet animado. Mostra o retrato parado na hora e troca pela animação quando ela termina
 * de carregar. Fica só no retrato no modo calmo, com menos movimento, sem WebGL ou em aparelho lento.
 * pedido: { id } de uma reação; cada objeto novo toca uma vez. sozinho: de vez em quando ele faz algo por conta própria.
 */
export function PetAnimado({ id, pedido = null, sozinho = false, nome = "", className = "" }) {
  const caixa = useRef(null), motor = useRef(null), ultimo = useRef(pedido);
  const [pronto, setPronto] = useState(false);
  const pet = PETS_ANIMADOS[id];
  ultimo.current = pedido;

  useEffect(() => {
    if (!pet || querPoucoMovimento(caixa.current)) return undefined;
    const el = caixa.current, telas = [nasce(el), nasce(el)];
    let vivo = true, eu = null, naTela = true;
    const pausa = () => { if (eu) eu.pausado = !naTela || document.hidden; };
    const olho = new IntersectionObserver(([e]) => { naTela = e.isIntersecting; pausa(); });
    const acaba = () => { if (!vivo) return; vivo = false; olho.disconnect(); document.removeEventListener("visibilitychange", pausa); motor.current = null; eu?.encerra(); telas.forEach(t => t.remove()); setPronto(false); };
    import("../pets/motor.js").then(async ({ Pet }) => {
      if (!vivo) return;
      eu = new Pet(telas[0], telas[1], pet, { aoFicarLento: acaba });
      telas[0].addEventListener("webglcontextlost", acaba);
      await eu.comeca(); if (!vivo) return;
      motor.current = eu; setPronto(true); olho.observe(el); document.addEventListener("visibilitychange", pausa);
      if (ultimo.current) eu.reage(ultimo.current.id).catch(() => {});
    }).catch(acaba);
    return acaba;
  }, [pet]);

  useEffect(() => { if (pedido) motor.current?.reage(pedido.id).catch(() => {}); }, [pedido]);

  useEffect(() => {
    if (!pronto || !sozinho || !pet.sozinho?.length) return undefined;
    let vez = 0, relogio;
    const marca = () => { relogio = setTimeout(() => { const m = motor.current; if (m && !m.pausado && !m.reacao) m.reage(pet.sozinho[vez++ % pet.sozinho.length]).catch(() => {}); marca(); }, 40000 + Math.random() * 40000); };
    marca(); return () => clearTimeout(relogio);
  }, [pet, pronto, sozinho]);

  if (!pet) return null;
  return <span ref={caixa} className={`pet-animado${pronto ? " pet-animado-pronto" : ""} ${className}`.trim()}>
    <img src={`/pets/${id}/retrato.webp`} alt={nome} draggable={false} />
  </span>;
}

/** O companheiro ao lado do avatar do aluno: reage ao toque, ao humor do dia e ao que acontece na aula. */
export function PetVivo({ id, nome, apelido = "", situacao = "idle", falas = {} }) {
  const pet = PETS_ANIMADOS[id];
  const [pedido, setPedido] = useState(null), [fala, setFala] = useState("");
  const relogio = useRef(null), toque = useRef(0);
  const reage = (reacao, texto) => { setPedido({ id: reacao }); setFala(texto); clearTimeout(relogio.current); relogio.current = setTimeout(() => setFala(""), 2800); };
  useEffect(() => () => clearTimeout(relogio.current), []);
  useEffect(() => { const r = pet.situacoes[situacao]; if (r) reage(r, falas[situacao] || "Seu companheiro percebeu a mudança e reagiu!"); }, [pet, situacao]); // eslint-disable-line react-hooks/exhaustive-deps
  const aoTocar = () => reage(...pet.toques[toque.current++ % pet.toques.length]);
  return <div className="pet-vivo" data-tour="pet" title="Clique para interagir · clique duas vezes para a reação especial">
    {fala && <div className="pet-vivo-fala" role="status" aria-live="polite">{fala}</div>}
    <button type="button" aria-label={`Interagir com ${nome}`} onClick={aoTocar} onDoubleClick={() => reage(pet.situacoes.special, `${nome} mostrou sua reação especial!`)}>
      <PetAnimado id={id} pedido={pedido} sozinho />
    </button>
    {apelido && <span className="pet-vivo-nome">{nome}</span>}
  </div>;
}
