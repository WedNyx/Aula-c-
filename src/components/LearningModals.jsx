import { useState } from "react";
import { createPortal } from "react-dom";
import { setCheckin } from "../storage.js";
import { todayKey } from "../lib/schedule.ts";
import { PerformanceChart } from "./PerformanceChart.jsx";
import { SummaryPretty } from "./SummaryPretty.jsx";
import { CHECKIN_MOODS } from "../lib/checkinMoods.js";

// ── 👾 chefão: tela de estudo de 10min antes da batalha — mostra o código atual do aluno e os
// resumos/explicações de tudo que ele já aprendeu, com contagem regressiva até o chefão aparecer ──
export function BossStudyModal({ studyUntil, clockNow, files, summaryHistory, detailedSummaryHistory }) {
  const msLeft = Math.max(0, studyUntil - clockNow);
  const mm = Math.floor(msLeft / 60000);
  const ss = Math.floor((msLeft % 60000) / 1000);
  const dates = Object.keys(summaryHistory || {}).sort((a, b) => b.localeCompare(a));
  const codedFiles = (files || []).filter(f => (f.code || "").trim());
  return (
    <div style={{ position:"fixed", inset:0, background:"#0b0614", zIndex:1500, overflowY:"auto", padding:"32px 20px 60px" }}>
      <div style={{ maxWidth:820, margin:"0 auto" }}>
        <div style={{ textAlign:"center", marginBottom:26 }}>
          <div style={{ fontSize:52, animation:"nyx-shake 2.2s ease-in-out infinite" }}>🧠</div>
          <h1 style={{ color:"#e9d5ff", fontSize:24, margin:"8px 0 4px", fontWeight:900 }}>Hora de estudar!</h1>
          <p style={{ color:"#c4b5fd", fontSize:14, margin:"0 0 14px", lineHeight:1.6 }}>
            Um chefão está chegando — revise seu código e o que você já aprendeu antes da batalha começar!
          </p>
          <div style={{ display:"inline-flex", alignItems:"center", gap:8, background:"#3b0764", border:"1px solid #a855f7", borderRadius:20, padding:"8px 20px" }}>
            <span style={{ fontSize:18 }}>⏳</span>
            <span style={{ color:"#e9d5ff", fontWeight:900, fontSize:20, fontVariantNumeric:"tabular-nums" }}>{String(mm).padStart(2,"0")}:{String(ss).padStart(2,"0")}</span>
          </div>
        </div>
        <div className="cardfx" style={{ background:"var(--superficie-2)", border:"1px solid var(--borda)", borderRadius:16, padding:18, marginBottom:16 }}>
          <h3 style={{ color:"#22d3ee", margin:"0 0 10px", fontSize:15 }}>💻 Seu código até agora</h3>
          {codedFiles.length === 0 ? (
            <p style={{ color:"var(--texto-4)", fontSize:13 }}>Você ainda não escreveu nenhum código.</p>
          ) : codedFiles.map((f, i) => (
            <div key={i} style={{ marginBottom:10 }}>
              <p style={{ color:"var(--texto-3)", fontSize:12, fontWeight:700, margin:"0 0 4px" }}>📄 {f.name}</p>
              <pre style={{ background:"var(--superficie)", border:"1px solid var(--borda)", borderRadius:10, padding:12, color:"#a5f3fc", fontFamily:"'Courier New',monospace", fontSize:13, overflowX:"auto", whiteSpace:"pre-wrap", margin:0 }}>{f.code}</pre>
            </div>
          ))}
        </div>
        <div className="cardfx" style={{ background:"var(--superficie-2)", border:"1px solid var(--borda)", borderRadius:16, padding:18 }}>
          <h3 style={{ color:"#22d3ee", margin:"0 0 10px", fontSize:15 }}>📚 O que você já aprendeu</h3>
          {dates.length === 0 ? (
            <p style={{ color:"var(--texto-4)", fontSize:13 }}>Ainda não tem resumo de aula guardado — estude pelo código acima mesmo!</p>
          ) : dates.map(d => {
            const [, m, dd] = d.split("-");
            const sum = (detailedSummaryHistory && detailedSummaryHistory[d]) || summaryHistory[d];
            return (
              <div key={d} style={{ marginBottom:18 }}>
                <p style={{ color:"#fbbf24", fontWeight:800, fontSize:13, margin:"0 0 8px" }}>📅 {dd}/{m}</p>
                <SummaryPretty sum={sum} />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ── 🗺️ Trilha de aprendizado: transforma o caderno de resumos (já existia) numa trilha visual —
// um "checkpoint" por dia de aula, com os conceitos aprendidos naquele dia, ligados por uma linha.
// Não junta dado novo nenhum, só dá uma cara de progresso pro que já tava guardado.
const TRAIL_NODE_COLORS = ["#c084fc","#22d3ee","#34d399","#fbbf24","#f472b6","#818cf8"];
export function LearningTrailModal({ history, onClose }) {
  const dates = Object.keys(history || {}).sort((a,b)=>a.localeCompare(b));
  const fmt = (d) => { const [,m,dd] = d.split("-"); return `${dd}/${m}`; };
  const totalConceitos = dates.reduce((n,d) => n + ((history[d]?.secoes||[]).length), 0);
  return (
    <div style={{ position:"fixed", inset:0, background:"rgba(11,6,20,.82)", backdropFilter:"blur(6px)", WebkitBackdropFilter:"blur(6px)", display:"flex", alignItems:"center", justifyContent:"center", zIndex:1000, padding:16 }}>
      <div className="pop" style={{ background:"linear-gradient(180deg,var(--superficie-3),var(--superficie-2))", border:"1px solid var(--borda)", borderRadius:22, padding:"22px 24px", maxWidth:560, width:"100%", maxHeight:"88vh", overflowY:"auto", boxShadow:"0 24px 70px rgba(0,0,0,.55)" }}>
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:6 }}>
          <h2 style={{ margin:0, fontSize:20, fontWeight:900, background:"linear-gradient(135deg,var(--roxo),#fbbf24)", WebkitBackgroundClip:"text", backgroundClip:"text", color:"transparent" }}>🗺️ Trilha de aprendizado</h2>
          <button onClick={onClose} style={{ background:"transparent", border:"none", color:"var(--texto-3)", fontSize:22, cursor:"pointer", lineHeight:1 }}>✕</button>
        </div>
        <p style={{ color:"var(--texto-3)", fontSize:13, margin:"0 0 18px" }}>{dates.length === 0 ? "Sua trilha começa na sua primeira aula salva!" : `${dates.length} aula${dates.length===1?"":"s"} · ${totalConceitos} conceito${totalConceitos===1?"":"s"} aprendido${totalConceitos===1?"":"s"} até aqui.`}</p>
        {dates.length === 0 ? (
          <p style={{ color:"var(--texto-4)", fontSize:13 }}>Salve e finalize uma aula pra começar a ver seu caminho aqui.</p>
        ) : (
          <div style={{ position:"relative", paddingLeft:28 }}>
            <div style={{ position:"absolute", left:9, top:8, bottom:8, width:2, background:"linear-gradient(180deg,var(--borda),var(--borda) 90%,transparent)" }} />
            {dates.map((d, i) => {
              const sum = history[d] || {};
              const secoes = sum.secoes || [];
              const color = TRAIL_NODE_COLORS[i % TRAIL_NODE_COLORS.length];
              return (
                <div key={d} style={{ position:"relative", marginBottom:18 }}>
                  <div style={{ position:"absolute", left:-28, top:2, width:20, height:20, borderRadius:"50%", background:color, border:"3px solid var(--superficie-2)", boxShadow:`0 0 0 2px ${color}66`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:10, fontWeight:900, color:"var(--superficie-2)" }}>{i+1}</div>
                  <div style={{ background:"var(--superficie)", border:`1px solid ${color}44`, borderRadius:14, padding:"10px 14px" }}>
                    <div style={{ color, fontWeight:800, fontSize:12.5, marginBottom: secoes.length ? 8 : 0 }}>📅 {fmt(d)}</div>
                    {secoes.length > 0 && (
                      <div style={{ display:"flex", flexWrap:"wrap", gap:6 }}>
                        {secoes.map((s,j) => (
                          <span key={j} title={s.explicacao||""} style={{ background:`${color}18`, border:`1px solid ${color}55`, color:"var(--texto)", borderRadius:999, padding:"3px 10px", fontSize:11.5 }}>{s.emoji||"✨"} {s.titulo}</span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            <div style={{ position:"relative" }}>
              <div className="avatar-idle" style={{ position:"absolute", left:-28, top:2, width:20, height:20, borderRadius:"50%", background:"var(--borda)", border:"3px dashed #56407e", display:"flex", alignItems:"center", justifyContent:"center", fontSize:11 }}>🚀</div>
              <p style={{ color:"var(--texto-4)", fontSize:12.5, paddingTop:2 }}>Sua próxima aula continua a trilha daqui!</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── "próximos passos": lista curada de recursos gratuitos pra quem quer continuar aprendendo
// depois da aula (a carreta passa e segue viagem, mas o aprendizado não precisa parar por aqui) ──
const NEXT_STEPS_RESOURCES = [
  { category: "📘 Continue com C# e .NET", items: [
    { title: "Microsoft Learn — trilha de C#", desc: "Curso oficial da Microsoft, 100% gratuito, com certificado de conclusão em cada módulo.", url: "https://learn.microsoft.com/pt-br/training/paths/csharp-first-steps/" },
  ]},
  { category: "🌐 Outras linguagens e programação web", items: [
    { title: "Curso em Vídeo", desc: "Aulas gratuitas em português — lógica de programação, Python, HTML/CSS, JavaScript e mais.", url: "https://www.cursoemvideo.com" },
    { title: "freeCodeCamp", desc: "Cursos gratuitos e baseados em projetos, com certificado — programação web do zero ao avançado.", url: "https://www.freecodecamp.org" },
    { title: "W3Schools", desc: "Referência e tutoriais gratuitos pra consultar sempre que tiver uma dúvida de código.", url: "https://www.w3schools.com" },
  ]},
  { category: "🎓 Cursos e certificados gratuitos", items: [
    { title: "Rocketseat Discover", desc: "Trilha gratuita em português pra quem está começando na programação.", url: "https://www.rocketseat.com.br/discover" },
    { title: "Escola Virtual (Fundação Bradesco)", desc: "Cursos gratuitos com certificado, incluindo programação e tecnologia.", url: "https://www.ev.org.br" },
  ]},
  { category: "💪 Pratique programando", items: [
    { title: "Exercism", desc: "Exercícios de código gratuitos em várias linguagens (incluindo C#), com mentoria da comunidade.", url: "https://exercism.org" },
    { title: "GitHub", desc: "Crie uma conta gratuita e comece a guardar seus projetos lá — é o seu portfólio pra mostrar pro mundo.", url: "https://github.com" },
  ]},
];
export function NextStepsModal({ onClose }) {
  return (
    <div style={{ position:"fixed", inset:0, background:"rgba(11,6,20,.82)", backdropFilter:"blur(6px)", WebkitBackdropFilter:"blur(6px)", display:"flex", alignItems:"center", justifyContent:"center", zIndex:1000, padding:16 }}>
      <div className="pop" style={{ background:"linear-gradient(180deg,var(--superficie-3),var(--superficie-2))", border:"1px solid var(--borda)", borderRadius:22, padding:"22px 24px", maxWidth:600, width:"100%", maxHeight:"88vh", overflowY:"auto", boxShadow:"0 24px 70px rgba(0,0,0,.55)" }}>
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:6 }}>
          <h2 style={{ margin:0, fontSize:20, fontWeight:900, background:"linear-gradient(135deg,#34d399,#22d3ee)", WebkitBackgroundClip:"text", backgroundClip:"text", color:"transparent" }}>🚀 Próximos passos</h2>
          <button onClick={onClose} style={{ background:"transparent", border:"none", color:"var(--texto-3)", fontSize:22, cursor:"pointer", lineHeight:1 }}>✕</button>
        </div>
        <p style={{ color:"var(--texto-3)", fontSize:13, margin:"0 0 18px" }}>A carreta segue viagem, mas seu aprendizado não precisa parar por aqui! Recursos gratuitos pra continuar evoluindo:</p>
        {NEXT_STEPS_RESOURCES.map(group => (
          <div key={group.category} style={{ marginBottom:16 }}>
            <p style={{ color:"#fbbf24", fontWeight:800, fontSize:13, margin:"0 0 8px" }}>{group.category}</p>
            <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
              {group.items.map(r => (
                <a key={r.title} href={r.url} target="_blank" rel="noopener noreferrer"
                  style={{ display:"block", background:"var(--superficie)", border:"1px solid var(--borda)", borderRadius:12, padding:"10px 14px", textDecoration:"none" }}>
                  <div style={{ color:"var(--texto)", fontWeight:800, fontSize:13.5 }}>{r.title} <span style={{ color:"#22d3ee", fontSize:12 }}>↗</span></div>
                  <div style={{ color:"var(--texto-3)", fontSize:12, marginTop:2, lineHeight:1.5 }}>{r.desc}</div>
                </a>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function NotebookModal({ history, detailedHistory, notes = [], onSaveNotes, onClose, onDeleteSummary, activityResults, onSubmitActivity, examNotice = null, onOpenExam }) {
  const dates = Object.keys(history || {}).sort((a,b)=>b.localeCompare(a));
  const [sel, setSel] = useState(dates[0] || null);
  const [view, setView] = useState("simples");
  const [tab, setTab] = useState(examNotice ? "prova" : "resumos");
  const [editingId, setEditingId] = useState(null);
  const [draft, setDraft] = useState({ title:"", text:"" });
  const [saving, setSaving] = useState(false);
  const [deleteMsg, setDeleteMsg] = useState('');
  const removeSummary = async () => {
    if (!sel || saving || !window.confirm(`Apagar o resumo de ${sel} e sua atividade deste Caderno do professor? Cópias já enviadas aos alunos não serão apagadas. Não há desfazer aqui.`)) return;
    setSaving(true); setDeleteMsg('');
    try {
      if (await onDeleteSummary(sel)) { setSel(dates.find(d=>d!==sel) || null); setDeleteMsg('Resumo apagado do Caderno do professor.'); }
      else setDeleteMsg('Não foi possível apagar. Tente novamente.');
    } catch { setDeleteMsg('Não foi possível apagar. Tente novamente.'); }
    finally { setSaving(false); }
  };
  const fmt = (d) => { const [y,m,dd] = d.split("-"); return `${dd}/${m}/${y}`; };
  const hasDetailed = sel && detailedHistory && detailedHistory[sel];
  const sortedNotes = [...notes].sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0));
  const startNew = () => { setEditingId("new"); setDraft({ title:"", text:"" }); };
  const startEdit = note => { setEditingId(note.id); setDraft({ title:note.title||"", text:note.text||"" }); };
  const saveNote = async () => {
    if (!draft.title.trim() && !draft.text.trim()) return;
    setSaving(true);
    const now = Date.now();
    const next = editingId === "new"
      ? [...notes, { id:`note-${now}`, title:draft.title.trim() || "Anotação sem título", text:draft.text.trim(), createdAt:now, updatedAt:now }]
      : notes.map(note => note.id === editingId ? { ...note, title:draft.title.trim() || "Anotação sem título", text:draft.text.trim(), updatedAt:now } : note);
    await onSaveNotes?.(next);
    setSaving(false); setEditingId(null); setDraft({ title:"", text:"" });
  };
  const removeNote = async id => {
    if (!window.confirm("Apagar esta anotação?")) return;
    setSaving(true); await onSaveNotes?.(notes.filter(note => note.id !== id)); setSaving(false);
  };
  return (
    <div style={{ position:"fixed", inset:0, background:"rgba(11,6,20,.82)", backdropFilter:"blur(6px)", WebkitBackdropFilter:"blur(6px)", display:"flex", alignItems:"center", justifyContent:"center", zIndex:1000, padding:16 }}>
      <div className="pop" style={{ background:"linear-gradient(180deg,var(--superficie-3),var(--superficie-2))", border:"1px solid var(--borda)", borderRadius:22, padding:"22px 24px", maxWidth:640, width:"100%", maxHeight:"88vh", overflowY:"auto", boxShadow:"0 24px 70px rgba(0,0,0,.55)" }}>
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:6 }}>
          <h2 style={{ margin:0, fontSize:20, fontWeight:900, background:"linear-gradient(135deg,#34d399,#22d3ee)", WebkitBackgroundClip:"text", backgroundClip:"text", color:"transparent" }}>📒 Meu caderno</h2>
          <button onClick={onClose} style={{ background:"transparent", border:"none", color:"var(--texto-3)", fontSize:22, cursor:"pointer", lineHeight:1 }}>✕</button>
        </div>
        <p style={{ color:"var(--texto-3)", fontSize:13, margin:"0 0 14px" }}>Resumos enviados pelo professor e suas próprias anotações, organizados no mesmo lugar.</p>
        <div style={{ display:"grid", gridTemplateColumns: examNotice ? "1fr 1fr 1fr" : "1fr 1fr", gap:8, marginBottom:16 }}>
          <button onClick={()=>setTab("resumos")} style={{ background:tab==="resumos"?"#34d399":"var(--superficie)", color:tab==="resumos"?"#052e22":"var(--texto-3)", border:`1px solid ${tab==="resumos"?"#34d399":"var(--borda)"}`, borderRadius:11, padding:"9px 12px", fontWeight:850, cursor:"pointer" }}>📚 Resumos do professor</button>
          {examNotice && <button onClick={()=>setTab("prova")} style={{ background:tab==="prova"?"#fbbf24":"var(--superficie)", color:tab==="prova"?"#3b1d00":"var(--texto-3)", border:`1px solid ${tab==="prova"?"#fbbf24":"var(--borda)"}`, borderRadius:11, padding:"9px 12px", fontWeight:850, cursor:"pointer" }}>🏆 Prova</button>}
          <button onClick={()=>setTab("anotacoes")} style={{ background:tab==="anotacoes"?"var(--roxo)":"var(--superficie)", color:tab==="anotacoes"?"#fff":"var(--texto-3)", border:`1px solid ${tab==="anotacoes"?"var(--roxo)":"var(--borda)"}`, borderRadius:11, padding:"9px 12px", fontWeight:850, cursor:"pointer" }}>✏️ Minhas anotações · {notes.length}</button>
        </div>
        {tab === "prova" && examNotice && (
          <div style={{ background:"linear-gradient(135deg,var(--roxo),#8b5cf6)", borderRadius:16, padding:22, textAlign:"center" }}>
            <div style={{ fontSize:42 }}>🏆</div>
            <h3 style={{ color:"#fff", margin:"8px 0 4px", fontSize:18 }}>{examNotice.status === "review" ? "Hora da prova!" : "Prova em andamento"}</h3>
            <p style={{ color:"#e0e7ff", fontSize:13, lineHeight:1.6, margin:"0 0 4px" }}>
              {examNotice.status === "review"
                ? "O professor liberou a prova. Reveja o conteúdo e entre na sala quando estiver pronto."
                : "A prova já começou — entre para responder às questões quando quiser."}
            </p>
            <button onClick={onOpenExam} style={{ width:"100%", marginTop:14, padding:"13px 0", border:0, borderRadius:11, background:"#fff", color:"#6d28d9", fontWeight:900, fontSize:14.5, cursor:"pointer" }}>
              {examNotice.status === "review" ? "📝 Abrir prova" : "🏆 Continuar prova"}
            </button>
          </div>
        )}
        {tab === "resumos" && (dates.length === 0 ? (
          <p style={{ color:"var(--texto-4)", fontSize:13 }}>Nenhum resumo guardado ainda — eles aparecem aqui quando você salva e finaliza uma aula.</p>
        ) : (
          <>
            {onDeleteSummary && <button disabled={saving || !sel} onClick={removeSummary}>{saving ? 'Apagando…' : '🗑️ Apagar resumo selecionado'}</button>}
            {deleteMsg && <p role="status">{deleteMsg}</p>}
            <div style={{ display:"flex", gap:6, flexWrap:"wrap", marginBottom:14 }}>
              {dates.map(d => (
                <button key={d} onClick={()=>{ setSel(d); setView("simples"); }}
                  style={{ background: sel===d ? "#34d399" : "var(--superficie)", color: sel===d ? "#03301f" : "var(--texto-3)", border:`1px solid ${sel===d?"#34d399":"var(--borda)"}`, borderRadius:10, padding:"6px 12px", cursor:"pointer", fontWeight:800, fontSize:12.5 }}>
                  📅 {fmt(d)}
                </button>
              ))}
            </div>
            {hasDetailed && (
              <div style={{ display:"flex", gap:6, marginBottom:14 }}>
                <button onClick={()=>setView("simples")} style={{ background: view==="simples" ? "var(--roxo)" : "var(--superficie)", color: view==="simples" ? "#fff" : "var(--texto-3)", border:`1px solid ${view==="simples"?"var(--roxo)":"var(--borda)"}`, borderRadius:20, padding:"5px 12px", cursor:"pointer", fontWeight:800, fontSize:11.5 }}>🌱 Simples</button>
                <button onClick={()=>setView("detalhado")} style={{ background: view==="detalhado" ? "var(--roxo)" : "var(--superficie)", color: view==="detalhado" ? "#fff" : "var(--texto-3)", border:`1px solid ${view==="detalhado"?"var(--roxo)":"var(--borda)"}`, borderRadius:20, padding:"5px 12px", cursor:"pointer", fontWeight:800, fontSize:11.5 }}>📖 Detalhado</button>
              </div>
            )}
            {sel && onDeleteSummary && (
              <section aria-label="Histórico de envios" style={{margin:"0 0 14px",background:"#22d3ee0b",border:"1px solid #22d3ee44",borderRadius:12,padding:12}}>
                <h3 style={{color:"#22d3ee",fontSize:13.5,margin:"0 0 8px"}}>📨 Histórico de envios</h3>
                {(history[sel]?.deliveryHistory||[]).length===0 ? <p style={{color:"var(--texto-3)",fontSize:12,margin:0}}>Rascunho — este resumo ainda não foi enviado.</p> :
                  <div style={{display:"grid",gap:7}}>{[...(history[sel].deliveryHistory||[])].sort((a,b)=>b.deliveredAt-a.deliveredAt).map(delivery=><div key={delivery.id} style={{color:"var(--texto-2)",fontSize:12,lineHeight:1.5}}><strong style={{color:"#34d399"}}>✓ {delivery.kind==="turma"?"Turma":"Aluno"}: {delivery.targetLabel}</strong><br/><span>{delivery.studentCount||1} aluno{(delivery.studentCount||1)===1?"":"s"} · {new Date(delivery.deliveredAt).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"})}</span></div>)}</div>}
              </section>
            )}
            {sel && <SummaryPretty sum={(view==="detalhado" && hasDetailed) ? detailedHistory[sel] : history[sel]} />}
            {sel && Array.isArray(history[sel]?.atividade) && history[sel].atividade.length > 0 && (
              <NotebookActivity key={sel} questions={history[sel].atividade} dateKey={sel} result={activityResults?.[sel]} onSubmit={onSubmitActivity} />
            )}
          </>
        ))}
        {tab === "anotacoes" && (
          <div>
            {editingId ? (
              <div style={{ background:"var(--superficie)", border:"1px solid var(--roxo)", borderRadius:14, padding:14 }}>
                <input autoFocus value={draft.title} onChange={e=>setDraft(d=>({...d,title:e.target.value}))} placeholder="Título da anotação"
                  style={{ width:"100%", boxSizing:"border-box", background:"#10091c", border:"1px solid var(--borda)", borderRadius:9, padding:"10px 12px", color:"var(--texto)", fontWeight:800, marginBottom:8 }} />
                <textarea value={draft.text} onChange={e=>setDraft(d=>({...d,text:e.target.value}))} placeholder="Escreva aqui o que não quer esquecer da aula..." rows={9}
                  style={{ width:"100%", boxSizing:"border-box", resize:"vertical", background:"#10091c", border:"1px solid var(--borda)", borderRadius:9, padding:"11px 12px", color:"var(--texto)", fontFamily:"inherit", lineHeight:1.6 }} />
                <div style={{ display:"flex", justifyContent:"flex-end", gap:8, marginTop:10 }}>
                  <button onClick={()=>setEditingId(null)} disabled={saving} style={{ background:"transparent", border:"1px solid var(--borda)", color:"var(--texto-3)", borderRadius:9, padding:"8px 12px", cursor:"pointer" }}>Cancelar</button>
                  <button onClick={saveNote} disabled={saving || (!draft.title.trim()&&!draft.text.trim())} style={{ background:"var(--roxo)", border:"1px solid var(--roxo)", color:"#fff", borderRadius:9, padding:"8px 14px", fontWeight:800, cursor:"pointer", opacity:saving?0.6:1 }}>{saving?"Salvando...":"Salvar anotação"}</button>
                </div>
              </div>
            ) : (
              <>
                <button onClick={startNew} style={{ width:"100%", background:"linear-gradient(135deg,#9333ea,#7c3aed)", border:"1px solid var(--roxo)", color:"#fff", borderRadius:11, padding:"10px 14px", fontWeight:850, cursor:"pointer", marginBottom:12 }}>＋ Nova anotação</button>
                {sortedNotes.length === 0 ? <p style={{ color:"var(--texto-4)", fontSize:13 }}>Você ainda não escreveu nenhuma anotação. Crie a primeira para guardar lembretes da aula.</p> : (
                  <div style={{ display:"grid", gap:9 }}>
                    {sortedNotes.map(note=><article key={note.id} style={{ background:"var(--superficie)", border:"1px solid var(--borda)", borderRadius:12, padding:"11px 13px" }}>
                      <div style={{ display:"flex", alignItems:"flex-start", justifyContent:"space-between", gap:10 }}>
                        <div><strong style={{ color:"var(--texto)", fontSize:13.5 }}>{note.title}</strong><small style={{ display:"block", color:"var(--texto-4)", marginTop:2 }}>{new Date(note.updatedAt||note.createdAt).toLocaleDateString("pt-BR")}</small></div>
                        <div style={{ display:"flex", gap:5 }}><button onClick={()=>startEdit(note)} title="Editar" style={{ background:"transparent", border:"1px solid var(--borda)", borderRadius:7, color:"var(--roxo)", cursor:"pointer" }}>✎</button><button onClick={()=>removeNote(note.id)} title="Apagar" style={{ background:"transparent", border:"1px solid var(--borda)", borderRadius:7, color:"#f87171", cursor:"pointer" }}>✕</button></div>
                      </div>
                      {note.text && <p style={{ color:"var(--texto-2)", fontSize:12.5, lineHeight:1.6, whiteSpace:"pre-wrap", margin:"8px 0 0" }}>{note.text}</p>}
                    </article>)}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// mensagem de feedback por faixa de nota, sem IA (fixo, rápido, nunca falha) — mesmo espírito do
// motivationalMessage() de "Meu Desempenho" mais abaixo, só que pro momento de terminar UMA
// atividade específica (tom mais imediato/comemorativo, não uma média geral)
function activityTier(pct) {
  if (pct >= 100) return { emoji:"🏆", color:"#fbbf24", title:"Perfeito!", message:"Você acertou tudo! Mandou muito bem." };
  if (pct >= 80) return { emoji:"⭐", color:"#34d399", title:"Muito bem!", message:"Você mandou muito bem nessa atividade." };
  if (pct >= 60) return { emoji:"👍", color:"#22d3ee", title:"Bom trabalho!", message:"Você está no caminho certo — continue assim." };
  if (pct >= 40) return { emoji:"💪", color:"var(--roxo)", title:"Continue praticando!", message:"Você já pegou o jeito de boa parte disso." };
  return { emoji:"🌱", color:"var(--texto-3)", title:"Toda prática ajuda!", message:"Dá uma olhada de novo no resumo e tenta quando quiser." };
}

// popup que aparece na hora em que o aluno TERMINA de responder — nota grande, confete já disparou
// em quem chamou (App.jsx), mensagem por faixa de nota. Só aparece nesse momento (justResult); ao
// reabrir o Caderno depois, o resultado já fica só na lista de perguntas, sem o popup de novo.
function ActivityResultPopup({ result, total, onClose }) {
  const pct = Math.round((result.correct / (total || 1)) * 100);
  const tier = activityTier(pct);
  // via portal, direto no <body>: o Caderno (ancestral) usa backdrop-filter, que cria um "containing
  // block" novo pra qualquer descendente position:fixed — sem o portal, este popup ficava "fixo"
  // relativo ao Caderno (não à tela), e rolava junto com o conteúdo em vez de ficar centralizado
  return createPortal(
    <div style={{ position:"fixed", inset:0, background:"rgba(11,6,20,.88)", backdropFilter:"blur(6px)", WebkitBackdropFilter:"blur(6px)", display:"flex", alignItems:"center", justifyContent:"center", zIndex:1100, padding:16 }} onClick={onClose}>
      <div className="pop" onClick={e=>e.stopPropagation()} style={{ background:"linear-gradient(180deg,var(--superficie-3),var(--superficie-2))", border:`1px solid ${tier.color}66`, borderRadius:24, padding:"30px 26px", maxWidth:380, width:"100%", textAlign:"center", boxShadow:`0 24px 70px rgba(0,0,0,.55), 0 0 50px ${tier.color}22` }}>
        <div style={{ fontSize:56, lineHeight:1, marginBottom:6 }}>{tier.emoji}</div>
        <h2 style={{ margin:"0 0 4px", fontSize:22, fontWeight:900, color:tier.color }}>{tier.title}</h2>
        <p style={{ color:"var(--texto-2)", fontSize:13.5, lineHeight:1.6, margin:"0 0 18px" }}>{tier.message}</p>
        <div style={{ display:"inline-flex", alignItems:"baseline", gap:6, background:`${tier.color}14`, border:`1px solid ${tier.color}55`, borderRadius:16, padding:"10px 22px", marginBottom:20 }}>
          <span style={{ fontSize:30, fontWeight:900, color:tier.color }}>{result.correct}</span>
          <span style={{ fontSize:15, color:"var(--texto-3)" }}>/ {total ?? result.correct} certas · {pct}%</span>
        </div>
        <button onClick={onClose} style={{ width:"100%", padding:12, border:0, borderRadius:12, background:tier.color, color:"#0b0614", fontWeight:900, fontSize:14.5, cursor:"pointer" }}>Continuar →</button>
      </div>
    </div>,
    document.body
  );
}

// dateKey + onSubmit vêm SÓ da chamada do aluno (não do Caderno do professor, que só revisa o que
// ele criou) — com os dois presentes, a atividade vale nota de verdade (nyxPoints, scoreHistory,
// conquistas), gravada uma única vez em activityResults[dateKey]; "result" é o que já foi
// respondido (se já respondeu, mostra o resultado travado — sem "tentar de novo", é a nota real).
function NotebookActivity({ questions, dateKey, result, onSubmit }) {
  const [answers, setAnswers] = useState({});
  const [sending, setSending] = useState(false);
  const [justResult, setJustResult] = useState(null); // popup só aparece na hora que termina agora
  const graded = !!result;
  const gradedAnswers = result?.answers || answers;
  const allAnswered = questions.every((_,i)=>answers[i] != null);
  const score = graded ? result.correct : 0;
  const canSubmit = !!onSubmit && dateKey;
  const submit = async () => {
    if (!canSubmit || sending) return;
    setSending(true);
    try {
      const r = await onSubmit(dateKey, answers);
      if (r) setJustResult(r);
    } finally { setSending(false); }
  };
  const tier = graded ? activityTier(Math.round((score / ((result.total ?? questions.length) || 1)) * 100)) : null;
  return (
    <section style={{ marginTop:18, paddingTop:16, borderTop:"1px solid var(--borda)" }}>
      {justResult && <ActivityResultPopup result={justResult} total={justResult.total ?? questions.length} onClose={()=>setJustResult(null)} />}
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", gap:8, marginBottom:10 }}>
        <div><h3 style={{ color:"#22d3ee", fontSize:14.5, margin:0 }}>🎯 Atividade enviada pelo professor</h3><p style={{ color:"var(--texto-4)", fontSize:11.5, margin:"3px 0 0" }}>{canSubmit ? "Responda usando o resumo acima como apoio — vale nota." : "Responda usando o resumo acima como apoio."}</p></div>
        {graded && <span style={{ background:`${tier.color}18`, border:`1px solid ${tier.color}`, color:tier.color, borderRadius:999, padding:"4px 9px", fontSize:11.5, fontWeight:850 }}>{tier.emoji} {score}/{result.total ?? questions.length}</span>}
      </div>
      {graded && (
        <div style={{ background:`${tier.color}10`, border:`1px solid ${tier.color}44`, borderRadius:12, padding:"10px 13px", marginBottom:12, display:"flex", alignItems:"center", gap:10 }}>
          <span style={{ fontSize:22 }}>{tier.emoji}</span>
          <div><strong style={{ color:tier.color, fontSize:13 }}>{tier.title}</strong><p style={{ color:"var(--texto-2)", fontSize:12, margin:"2px 0 0" }}>{tier.message}</p></div>
        </div>
      )}
      {questions.map((q,qi)=><div key={qi} style={{ background:"var(--superficie)", border:"1px solid var(--borda)", borderRadius:12, padding:12, marginBottom:9 }}>
        <p style={{ color:"var(--texto)", fontSize:13, fontWeight:800, margin:"0 0 8px" }}>{qi+1}. {q.q}</p>
        {(q.opts||[]).map((option,oi)=>{
          const chosen=gradedAnswers[qi]===oi;
          const correct=Number(q.correct)===oi;
          const color=graded?(correct?"#34d399":chosen?"#f87171":"#3b2a58"):(chosen?"#22d3ee":"#3b2a58");
          return <button key={oi} onClick={()=>!graded&&setAnswers(a=>({...a,[qi]:oi}))} disabled={graded}
            style={{ display:"block", width:"100%", marginBottom:6, padding:"8px 10px", background:graded&&correct?"#34d39914":chosen?"#22d3ee12":"transparent", border:`1px solid ${color}`, borderRadius:9, color:"var(--texto-2)", textAlign:"left", cursor:graded?"default":"pointer" }}>
            <b style={{ color, marginRight:6 }}>{"ABCD"[oi]}.</b>{option}{graded&&correct?" ✓":""}
          </button>;
        })}
      </div>)}
      {!graded && (canSubmit
        ? <button onClick={submit} disabled={!allAnswered || sending} style={{ width:"100%", padding:10, border:0, borderRadius:10, background:"#22d3ee", color:"#082f49", fontWeight:900, cursor:(allAnswered&&!sending)?"pointer":"not-allowed", opacity:(allAnswered&&!sending)?1:.5 }}>{sending?"Enviando...":allAnswered?"Enviar respostas (vale nota)":"Responda todas as perguntas"}</button>
        : <p style={{ color:"var(--texto-4)", fontSize:11.5, margin:0 }}>Prévia do Caderno do professor — não é respondida aqui.</p>)}
    </section>
  );
}

// ── 📊 Meu Desempenho: gráfico de notas + destaque/dificuldade + mensagem motivacional do Nyx ──
function motivationalMessage(avg, name) {
  const first = String(name || "").split(" ")[0] || "Programador(a)";
  if (avg == null) return `${first}, você ainda está começando — cada linha de código já é um passo. Continue estudando, porque assim você vai longe! 🚀`;
  if (avg >= 90) return `${first}, seu desempenho está excelente! Continue assim — quem estuda com essa dedicação vai muito longe. 🚀🏆`;
  if (avg >= 75) return `${first}, você está indo muito bem! Continue estudando nesse ritmo, porque assim você vai longe. ⭐`;
  if (avg >= 60) return `${first}, você está no caminho certo! Continue praticando um pouco mais — assim você vai longe. 👍`;
  if (avg >= 40) return `${first}, programar é difícil no começo pra todo mundo. Não desista — continue estudando um pouquinho todo dia, porque assim você vai longe. 💪`;
  return `${first}, todo programador começou exatamente de onde você está agora. Continue tentando e peça ajuda ao Nyx e ao professor sempre que precisar — continue estudando, porque assim você vai longe! 🌱`;
}
// ── 😊 check-in emocional: aparece 1x por dia pro aluno, antes de começar a codar — rapidinho,
// sem nota nem cobrança, só pro professor ter mais contexto sobre a turma naquele dia ──
export function CheckinModal({ shift, studentName, onDone }) {
  const [saving, setSaving] = useState(false);
  const pick = async (mood) => {
    if (saving) return;
    setSaving(true);
    await setCheckin(shift, studentName, todayKey(), mood);
    onDone(mood);
  };
  return (
    <div style={{ position:"fixed", inset:0, background:"rgba(11,6,20,.82)", backdropFilter:"blur(6px)", WebkitBackdropFilter:"blur(6px)", display:"flex", alignItems:"center", justifyContent:"center", zIndex:1000, padding:16 }}>
      <div className="pop" style={{ background:"linear-gradient(180deg,var(--superficie-3),var(--superficie-2))", border:"1px solid var(--borda)", borderRadius:22, padding:"26px 24px", maxWidth:420, width:"100%", boxShadow:"0 24px 70px rgba(0,0,0,.55)", textAlign:"center" }}>
        <h2 style={{ margin:"0 0 6px", fontSize:19, fontWeight:900, background:"linear-gradient(135deg,var(--roxo),#22d3ee)", WebkitBackgroundClip:"text", backgroundClip:"text", color:"transparent" }}>Como você tá chegando hoje?</h2>
        <p style={{ color:"var(--texto-3)", fontSize:12.5, margin:"0 0 18px" }}>Só o professor vê isso. Não vale nota, é rapidinho :)</p>
        <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(76px,1fr))", gap:8 }}>
          {CHECKIN_MOODS.map(m => (
            <button key={m.id} onClick={()=>pick(m.id)} disabled={saving}
              style={{ background:"var(--superficie)", border:"1px solid var(--borda)", borderRadius:14, padding:"12px 6px", cursor:saving?"default":"pointer", display:"flex", flexDirection:"column", alignItems:"center", gap:6, opacity:saving?0.6:1 }}
              onMouseEnter={e=>{ if(!saving) e.currentTarget.style.borderColor = "#c084fc"; }}
              onMouseLeave={e=>{ e.currentTarget.style.borderColor = "#3b2a58"; }}>
              <span style={{ fontSize:26 }}>{m.emoji}</span>
              <span style={{ color:"#e6ddf5", fontSize:11, fontWeight:700 }}>{m.label}</span>
            </button>
          ))}
        </div>
        <button onClick={onDone} disabled={saving} style={{ background:"transparent", border:"none", color:"var(--texto-4)", fontSize:12, marginTop:16, cursor:"pointer", textDecoration:"underline" }}>Pular hoje</button>
      </div>
    </div>
  );
}
export function PerformanceModal({ studentName, scoreHistory, achievements, duelWins, typingBest, streakCount, onClose }) {
  const entries = Object.entries(scoreHistory || {}).sort(([a], [b]) => a.localeCompare(b));
  const scores = entries.map(([, n]) => n);
  const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
  const best = entries.length ? entries.reduce((b, e) => (e[1] > b[1] ? e : b)) : null;
  const worst = entries.length ? entries.reduce((w, e) => (e[1] < w[1] ? e : w)) : null;
  const fmt = (d) => { const [, m, dd] = d.split("-"); return `${dd}/${m}`; };
  const highlight = best
    ? `Sua melhor nota foi ${best[1]} em ${fmt(best[0])} — mandou muito bem! 🌟`
    : achievements?.length
      ? `Você já desbloqueou ${achievements.length} conquista(s) — continue assim!`
      : `Você já deu os primeiros passos no C#. Continue!`;
  const struggle = worst && worst[1] < 60 && entries.length > 1
    ? `No dia ${fmt(worst[0])} você teve mais dificuldade (nota ${worst[1]}) — que tal pedir uma revisão desse conteúdo pro Nyx?`
    : null;
  return (
    <div style={{ position:"fixed", inset:0, background:"rgba(11,6,20,.82)", backdropFilter:"blur(6px)", WebkitBackdropFilter:"blur(6px)", display:"flex", alignItems:"center", justifyContent:"center", zIndex:1000, padding:16 }}>
      <div className="pop" style={{ background:"linear-gradient(180deg,var(--superficie-3),var(--superficie-2))", border:"1px solid var(--borda)", borderRadius:22, padding:"22px 24px", maxWidth:640, width:"100%", maxHeight:"88vh", overflowY:"auto", boxShadow:"0 24px 70px rgba(0,0,0,.55)" }}>
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:6 }}>
          <h2 style={{ margin:0, fontSize:20, fontWeight:900, background:"linear-gradient(135deg,#06b6d4,var(--roxo))", WebkitBackgroundClip:"text", backgroundClip:"text", color:"transparent" }}>📊 Meu Desempenho</h2>
          <button onClick={onClose} style={{ background:"transparent", border:"none", color:"var(--texto-3)", fontSize:22, cursor:"pointer", lineHeight:1 }}>✕</button>
        </div>
        <div style={{ display:"flex", gap:8, flexWrap:"wrap", margin:"10px 0 16px" }}>
          <div style={{ flex:"1 1 100px", background:"var(--superficie)", border:"1px solid var(--borda)", borderRadius:12, padding:"10px 12px", textAlign:"center" }}>
            <div style={{ color:"var(--texto-3)", fontSize:11 }}>Média geral</div>
            <div style={{ color:"var(--texto)", fontWeight:900, fontSize:20 }}>{avg ?? "—"}</div>
          </div>
          <div style={{ flex:"1 1 100px", background:"var(--superficie)", border:"1px solid var(--borda)", borderRadius:12, padding:"10px 12px", textAlign:"center" }}>
            <div style={{ color:"var(--texto-3)", fontSize:11 }}>Atividades feitas</div>
            <div style={{ color:"var(--texto)", fontWeight:900, fontSize:20 }}>{entries.length}</div>
          </div>
          <div style={{ flex:"1 1 100px", background:"var(--superficie)", border:"1px solid var(--borda)", borderRadius:12, padding:"10px 12px", textAlign:"center" }}>
            <div style={{ color:"var(--texto-3)", fontSize:11 }}>Conquistas</div>
            <div style={{ color:"var(--texto)", fontWeight:900, fontSize:20 }}>{achievements?.length || 0}</div>
          </div>
          {streakCount >= 2 && (
            <div style={{ flex:"1 1 100px", background:"var(--superficie)", border:"1px solid var(--borda)", borderRadius:12, padding:"10px 12px", textAlign:"center" }}>
              <div style={{ color:"var(--texto-3)", fontSize:11 }}>Sequência 🔥</div>
              <div style={{ color:"var(--texto)", fontWeight:900, fontSize:20 }}>{streakCount}</div>
            </div>
          )}
        </div>
        {entries.length > 0 ? (
          <div className="cardfx" style={{ background:"var(--superficie)", border:"1px solid var(--borda)", borderRadius:14, padding:14, marginBottom:14 }}>
            <p style={{ color:"var(--roxo)", fontWeight:700, fontSize:13, margin:"0 0 10px" }}>📈 Notas ao longo do tempo</p>
            <PerformanceChart entries={entries} />
          </div>
        ) : (
          <p style={{ color:"var(--texto-4)", fontSize:13, textAlign:"center", padding:"16px 0" }}>Ainda não tem nenhuma atividade concluída — assim que você terminar a primeira, o gráfico aparece aqui!</p>
        )}
        <div className="cardfx" style={{ background:"#34d39912", border:"1px solid #34d399", borderRadius:12, padding:"12px 14px", marginBottom:10 }}>
          <p style={{ color:"#34d399", fontWeight:800, fontSize:13, margin:"0 0 4px" }}>✨ Destaque</p>
          <p style={{ color:"#c7f5df", fontSize:13, margin:0, lineHeight:1.6 }}>{highlight}</p>
        </div>
        {struggle && (
          <div className="cardfx" style={{ background:"#f8717112", border:"1px solid #f87171", borderRadius:12, padding:"12px 14px", marginBottom:10 }}>
            <p style={{ color:"#f87171", fontWeight:800, fontSize:13, margin:"0 0 4px" }}>📚 Pra revisar</p>
            <p style={{ color:"#fca5a5", fontSize:13, margin:0, lineHeight:1.6 }}>{struggle}</p>
          </div>
        )}
        <div className="cardfx" style={{ background:"linear-gradient(120deg,#1e1b4b,#3b0764,#1e1b4b)", border:"1px solid #8b5cf6", borderRadius:12, padding:"14px 16px" }}>
          <p style={{ color:"#c4b5fd", fontWeight:800, fontSize:13, margin:"0 0 4px" }}>💜 Nyx pra você</p>
          <p style={{ color:"#ddd6fe", fontSize:13.5, margin:0, lineHeight:1.7 }}>{motivationalMessage(avg, studentName)}</p>
        </div>
      </div>
    </div>
  );
}
