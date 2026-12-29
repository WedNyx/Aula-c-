import { useLayoutEffect, useRef, useState } from "react";
import { Toaster } from "sonner";
import { Bell, Coffee, Hand, MonitorX, Sparkles, TriangleAlert } from "lucide-react";

// Avisos rápidos do professor, todos na mesma pilha e sempre ABAIXO do cabeçalho: antes cada um
// tinha sua própria posição fixa no canto e eles cobriam "Situação" e "Mais" (e uns aos outros).
const ICONES = { ajuda: Hand, dificuldade: TriangleAlert, erro: MonitorX, intervalo: Coffee, sino: Bell, conteudo: Sparkles };

export function TeacherNotices({ headerRef, notices }) {
  const pilhaRef = useRef(null);
  const [topo, setTopo] = useState(70);
  const [altura, setAltura] = useState(0);
  useLayoutEffect(() => {
    const medir = () => {
      if (headerRef.current) setTopo(headerRef.current.offsetHeight + 10);
      setAltura(pilhaRef.current?.offsetHeight || 0);
    };
    medir();
    const observador = new ResizeObserver(medir);
    if (headerRef.current) observador.observe(headerRef.current);
    if (pilhaRef.current) observador.observe(pilhaRef.current);
    return () => observador.disconnect();
  }, [headerRef]);
  const abaixoDaPilha = topo + (altura ? altura + 8 : 0);
  return (
    <>
      <Toaster theme="dark" position="top-right" richColors closeButton
        offset={{ top: abaixoDaPilha, right: 14 }} mobileOffset={{ top: abaixoDaPilha }} />
      <div ref={pilhaRef} className="avisos-professor" role="status" style={{ top: topo }}>
        {notices.map(aviso => {
          const Icone = ICONES[aviso.tipo] || Bell;
          return (
            <div key={aviso.id} className={`aviso-professor ${aviso.tipo}`}>
              <Icone size={18} aria-hidden="true" />
              <div><b>{aviso.titulo}</b>{aviso.texto && <span>{aviso.texto}</span>}</div>
            </div>
          );
        })}
      </div>
    </>
  );
}
