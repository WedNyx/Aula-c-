// classifica a situação de um aluno pro professor (bem/neutro/dif) — usado pelos indicadores
// rápidos do painel (👀 Situação, telão) e pela detecção automática de aluno "travado"
// o aluno dá sinal a cada 20s, ou 40s quando está parado ou com a aba escondida: com folga para um
// sinal perdido, passou disso ele saiu
export const ONLINE_MS = 100000;
export const STUCK_MINUTES = 8; // quanto tempo sem escrever nada (com a aba online) até o professor ser avisado

export interface DifficultyInfo {
  level: "bem" | "neutro" | "dif";
  text: string;
}

// formato mínimo usado por essa função — o registro real do aluno (em storage.js) tem bem mais
// campos, mas só estes importam pra classificar a situação
export interface StudentStatusInput {
  phase?: string | null;
  score?: number | null;
  hasError?: boolean;
  feedback?: { ok?: boolean; message?: string } | null;
  lastSeen?: number | null;
  joinedAt?: number | null;
  code?: string | null;
}

export function difficultyOf(s: StudentStatusInput): DifficultyInfo {
  if (s.phase === "done") {
    if ((s.score || 0) >= 70) return { level: "bem", text: `Concluiu a aula com nota ${s.score}.` };
    return { level: "dif", text: `Concluiu, mas com nota baixa (${s.score}). Vale revisar o conteúdo com ele.` };
  }
  if (s.hasError && s.feedback && s.feedback.message) return { level: "dif", text: "Erro no código → " + s.feedback.message };
  if (s.phase === "activity") return { level: "bem", text: "Está fazendo a atividade." };
  if (s.phase === "summary") return { level: "bem", text: "Está lendo o resumo." };
  if (s.feedback && s.feedback.ok) return { level: "bem", text: "Código sem erros até agora." };
  // 💤 inativo: já faz um tempo bom que entrou, continua online AGORA (não é aba esquecida aberta)
  // e ainda não escreveu quase nada. Isso não é necessariamente dificuldade (pode estar disperso,
  // conversando, etc.) — só um aviso neutro de inatividade, sem soar como alarme de "travado".
  const onlineNow = !!s.lastSeen && (Date.now() - s.lastSeen) < ONLINE_MS;
  const longSession = !!s.joinedAt && (Date.now() - s.joinedAt) > STUCK_MINUTES * 60000;
  const codeLen = (s.code || "").trim().length;
  if (onlineNow && longSession && codeLen < 10) {
    const mins = Math.round((Date.now() - (s.joinedAt as number)) / 60000);
    return { level: "neutro", text: `Está online há ${mins} min e ainda não escreveu nada.` };
  }
  if (!s.code || s.code.trim().length < 10) return { level: "neutro", text: "Ainda não começou a escrever." };
  return { level: "neutro", text: "Está escrevendo o código." };
}
