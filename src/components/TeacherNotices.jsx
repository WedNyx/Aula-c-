import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Toaster } from "sonner";
import { Bell, Coffee, Hand, MonitorX, Sparkles, TriangleAlert, X } from "lucide-react";

// Avisos rápidos do professor, todos na mesma pilha e sempre ABAIXO do cabeçalho: antes cada um
// tinha sua própria posição fixa no canto e eles cobriam "Situação" e "Mais" (e uns aos outros).
const ICONES = { ajuda: Hand, dificuldade: TriangleAlert, erro: MonitorX, intervalo: Coffee, sino: Bell, conteudo: Sparkles };

// o intervalo muda de texto a cada minuto, mas é o mesmo aviso; os outros valem pelo conteúdo
const chaveDe = aviso => aviso.tipo === "intervalo" ? aviso.id : `${aviso.id}:${aviso.titulo}:${aviso.texto || ""}`;

export function TeacherNotices({ headerRef, notices, pagina }) {
  const pilhaRef = useRef(null);
  const [topo, setTopo] = useState(70);
  const [altura, setAltura] = useState(0);
  const [fechados, setFechados] = useState([]);
  const chaves = notices.map(chaveDe).join("|");
  // aviso que saiu da tela é esquecido: se acontecer de novo, aparece de novo
  useEffect(() => { setFechados(atual => { const vivos = atual.filter(c => chaves.split("|").includes(c)); return vivos.length === atual.length ? atual : vivos; }); }, [chaves]);
  const visiveis = notices.filter(aviso => !fechados.includes(chaveDe(aviso)));
  useLayoutEffect(() => {
    const medir = () => {
      // no celular a pilha fica embaixo (src/celular.css): em cima ela cobria o título da página
      if (window.innerWidth <= 700) { setTopo(64); setAltura(0); return; }
      if (headerRef.current) {
        const base = headerRef.current.offsetHeight + 10;
        // em tela estreita a pilha cairia em cima dos botões de turma: aí ela começa depois deles
        const filtro = document.querySelector('[data-tour-prof="turma"]');
        const esquerda = pilhaRef.current?.getBoundingClientRect().left ?? Infinity;
        const cobre = filtro && [...filtro.children].some(item => item.getBoundingClientRect().right > esquerda);
        setTopo(cobre ? Math.max(base, Math.round(filtro.getBoundingClientRect().bottom) + 8) : base);
      }
      setAltura(pilhaRef.current?.offsetHeight || 0);
    };
    medir();
    const observador = new ResizeObserver(medir);
    if (headerRef.current) observador.observe(headerRef.current);
    if (pilhaRef.current) observador.observe(pilhaRef.current);
    window.addEventListener("scroll", medir, { passive: true });
    window.addEventListener("resize", medir);
    return () => { observador.disconnect(); window.removeEventListener("scroll", medir); window.removeEventListener("resize", medir); };
  }, [headerRef, pagina]);
  const abaixoDaPilha = topo + (altura ? altura + 8 : 0);
  return (
    <>
      <Toaster theme="dark" position="top-right" richColors closeButton
        offset={{ top: abaixoDaPilha, right: 14 }} mobileOffset={{ top: abaixoDaPilha }} />
      <div ref={pilhaRef} className="avisos-professor" role="status" style={{ top: topo }}>
        {visiveis.map(aviso => {
          const Icone = ICONES[aviso.tipo] || Bell;
          return (
            <div key={aviso.id} className={`aviso-professor ${aviso.tipo}`}>
              <Icone size={18} aria-hidden="true" />
              <div><b>{aviso.titulo}</b>{aviso.texto && <span>{aviso.texto}</span>}</div>
              <button type="button" aria-label="Fechar aviso" onClick={() => setFechados(atual => [...atual, chaveDe(aviso)])}><X size={16} aria-hidden="true" /></button>
            </div>
          );
        })}
      </div>
    </>
  );
}
