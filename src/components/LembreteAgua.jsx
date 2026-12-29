import { useEffect, useState, useSyncExternalStore } from "react";
import { GlassWater } from "lucide-react";
import { assinarClima, climaAtual, QUENTE, SECO, sensacao, umidade } from "../lib/clima.ts";

// Em dia quente ou de ar seco, lembra o aluno de beber água de tempos em tempos. A hora do último lembrete fica
// no aparelho, para recarregar a página não repetir o aviso.
const CHAVE = "nyx_agua_em";
const INTERVALO = 45 * 60_000, PRIMEIRO = 5 * 60_000, DEPOIS = 10 * 60_000;
const ler = () => { try { return Number(localStorage.getItem(CHAVE)) || 0; } catch { return 0; } };
const gravar = v => { try { localStorage.setItem(CHAVE, String(v)); } catch { /* sem armazenamento: vale só nesta visita */ } };

export function LembreteAgua({ pausado = false }) {
  const clima = useSyncExternalStore(assinarClima, climaAtual);
  const graus = sensacao(clima), ar = umidade(clima);
  const quente = graus != null && graus >= QUENTE, seco = ar != null && ar <= SECO;
  const [ultimo, setUltimo] = useState(() => {
    const salvo = ler(), agora = Date.now();
    // começo do dia (ou relógio adiantado): o primeiro lembrete vem 5 minutos depois de entrar
    return salvo > 0 && salvo <= agora && agora - salvo < 3 * INTERVALO ? salvo : agora - INTERVALO + PRIMEIRO;
  });
  const [hora, setHora] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setHora(Date.now()), 20_000); return () => clearInterval(id); }, []);
  const marcar = v => { gravar(v); setUltimo(v); };
  if (!(quente || seco) || pausado || hora - ultimo < INTERVALO) return null;
  const calor = `a sensação lá fora é de ${Math.round(graus)} °C`, secura = `o ar está seco, com ${Math.round(ar)}% de umidade`;
  const motivo = quente && seco ? `${calor} e ${secura}` : quente ? calor : secura;
  const frase = motivo[0].toUpperCase() + motivo.slice(1);
  return <aside className="lembrete-agua" role="status" title={frase}>
    <GlassWater size={30} strokeWidth={1.7} aria-hidden="true" />
    <strong>Hora de beber água</strong>
    <p>{frase}. Um gole agora ajuda a pensar melhor.</p>
    <div>
      <button type="button" onClick={() => marcar(Date.now())}>Já bebi</button>
      <button type="button" onClick={() => marcar(Date.now() - INTERVALO + DEPOIS)}>Lembrar depois</button>
    </div>
  </aside>;
}
