import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Check, Palette, Shield, Sun } from "lucide-react";
import { TituloJanela } from "./TituloJanela.jsx";
import { prepararTema, TEMAS } from "../lib/temas.ts";
import "../temas.css";

const PRESET_COLORS = [
  { hex: "#c084fc", label: "Roxo" },
  { hex: "#22d3ee", label: "Ciano" },
  { hex: "#ec4899", label: "Rosa" },
  { hex: "#34d399", label: "Verde" },
  { hex: "#fb923c", label: "Laranja" },
  { hex: "#f87171", label: "Vermelho" },
  { hex: "#60a5fa", label: "Azul" },
  { hex: "#fbbf24", label: "Amarelo" },
];

// um perfil antigo pode ter guardado um degradê ("#rrggbb,#rrggbb"), que o <input type="color">
// não entende: só um hex único conta como cor própria
const SINGLE_HEX = /^#[0-9a-fA-F]{6}$/;

/** Janela de temas e cores, sem IA. A troca vale na hora e a janela fica aberta para experimentar. */
export function ColorPickerModal({ current, onChoose, onClose, espartano = false, claro = true }) {
  // a página nova aparece aos poucos por cima da antiga, onde o navegador permite
  const vez = useRef(0);
  const trocar = async id => {
    const minha = ++vez.current;
    clearTimeout(espera.current?.id); espera.current = null; // a última escolha vale: esquece a cor que ainda ia ser salva
    await prepararTema(id);
    if (minha !== vez.current) return; // já escolheu outro enquanto a imagem baixava
    const parado = document.documentElement.dataset.motion === "reduced" || document.querySelector(".calm") || matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (parado || !document.startViewTransition) { onChoose(id); return; }
    document.startViewTransition(() => flushSync(() => onChoose(id))).finished.catch(() => {});
  };
  const [cor, setCor] = useState(SINGLE_HEX.test(current || "") ? current : "#c084fc");
  // arrastar no seletor dispara dezenas de mudanças: só a última é salva
  const espera = useRef(null), escolher = useRef(onChoose);
  escolher.current = onChoose;
  const enviar = () => { if (espera.current) { clearTimeout(espera.current.id); const v = espera.current.v; espera.current = null; escolher.current(v); } };
  useEffect(() => {
    const esc = e => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);
  useEffect(() => enviar, []); // eslint-disable-line react-hooks/exhaustive-deps
  const pintar = v => { vez.current++; setCor(v); clearTimeout(espera.current?.id); espera.current = { v, id: setTimeout(enviar, 300) }; };
  const opcao = (id, nome, descricao, mini, Icone) => {
    const ativo = current === id || (id === "dark" && !current);
    return <button key={id} type="button" className="tema-opcao" aria-pressed={ativo} title={descricao} onClick={() => trocar(id)}>
      <span className="tema-foto" style={{ background: mini }}>{Icone && <Icone size={26} aria-hidden="true" />}{ativo && <i><Check size={15} strokeWidth={3} aria-hidden="true" /></i>}</span>
      <span>{nome}</span>
    </button>;
  };
  return (
    <div className="tema-fundo" style={{ position:"fixed", inset:0 }} onClick={onClose}>
      <div className="pop tema-janela" role="dialog" aria-modal="true" aria-label="Tema e cores" onClick={e => e.stopPropagation()}>
        <header>
          <TituloJanela icone="cor">Tema e cores</TituloJanela>
          <button onClick={onClose} aria-label="Fechar" type="button" className="fechar-janela">✕</button>
        </header>
        <div className="tema-corpo">
          <p>Toque para experimentar. A página muda na hora e a escolha fica salva.</p>
          <div className="tema-grade">
            {TEMAS.map(t => opcao(t.id, t.nome, t.descricao, t.mini))}
            {claro && opcao("light", "Claro", "Fundo claro, para sala com muita luz", "linear-gradient(180deg,#eef1fb,#cfd8f2)", Sun)}
            {espartano && opcao("spartan", "Espartano", "Liberado pela espada e pelo escudo do Nyx", "linear-gradient(180deg,#7c2d12,#2b1408)", Shield)}
          </div>
          <h3>Ou uma cor só</h3>
          <div className="tema-cores">
            {PRESET_COLORS.map(c => <button key={c.hex} type="button" title={c.label} aria-label={c.label} aria-pressed={current === c.hex}
              style={{ background: c.hex }} onClick={() => { setCor(c.hex); trocar(c.hex); }}>{current === c.hex && <Check size={18} strokeWidth={3} aria-hidden="true" />}</button>)}
            <label className="tema-outra"><Palette size={17} aria-hidden="true" /><span>Outra cor</span><input type="color" aria-label="Escolher outra cor" value={cor} onChange={e => pintar(e.target.value)} /></label>
          </div>
        </div>
      </div>
    </div>
  );
}
