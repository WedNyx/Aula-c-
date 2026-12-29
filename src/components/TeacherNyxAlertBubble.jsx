import { useMemo, useState } from "react";
import { ATTENTION_MOODS, CHECKIN_MOODS } from "../lib/checkinMoods.js";
const moodInfo=id=>CHECKIN_MOODS.find(mood=>mood.id===id);
export function TeacherNyxAlertBubble({students=[],checkins={},helpNotice="",onViewStudent}) {
  const [open,setOpen]=useState(false),[seen,setSeen]=useState({});
  const alerts=useMemo(()=>{const now=Date.now(),items=[];students.forEach(student=>{const key=`${student.shift||"sem-turno"}:${student.name}`;
    if(student.helpAt&&now-student.helpAt<15*60*1000)items.push({id:`help:${key}:${student.helpAt}`,type:"help",student,at:student.helpAt,title:"Pediu ajuda",text:`${student.name} pediu ajuda na atividade.`});
    const entry=checkins[key];if(entry&&ATTENTION_MOODS.has(entry.mood)){const mood=moodInfo(entry.mood);items.push({id:`mood:${key}:${entry.at}`,type:"wellbeing",student,at:entry.at,title:`Chegou ${mood?.label?.toLowerCase()||"precisando de apoio"}`,text:`${student.name} pode precisar de acolhimento hoje.`});}
    Object.entries(student.justifications||{}).forEach(([date,justification])=>{if(justification?.status==="pending")items.push({id:`absence:${key}:${date}:${justification.at||0}`,type:"absence",student,at:justification.at||0,title:"Justificou uma falta",text:`${student.name} enviou uma justificativa para ${date.split("-").reverse().join("/")}: ${String(justification.text||"").slice(0,120)}`});});});
    return items.sort((a,b)=>b.at-a.at);},[students,checkins]);
  const pending=alerts.filter(alert=>!seen[alert.id]);if(!alerts.length&&!helpNotice)return null;
  const colorFor=type=>type==="help"?"#f87171":type==="absence"?"#fbbf24":"#c084fc";
  const iconFor=type=>type==="help"?"✋":type==="absence"?"📅":"💜";
  return <aside className="bolha-avisos" style={{position:"fixed",right:82,bottom:18,zIndex:1260}}>
    {open&&<div role="dialog" aria-label="Avisos do Nyx" style={{width:"min(360px,calc(100vw - 28px))",maxHeight:"62vh",overflowY:"auto",marginBottom:10,background:"linear-gradient(180deg,#24143a,#140d22)",border:"1px solid var(--roxo)",borderRadius:18,padding:14,boxShadow:"0 20px 55px #000a"}}>
      <div style={{display:"flex",justifyContent:"space-between",gap:8}}><div><strong style={{color:"var(--texto)"}}>🔮 Avisos do Nyx</strong><p style={{color:"var(--texto-3)",fontSize:11.5,margin:"3px 0 10px"}}>Pedidos de ajuda e sinais de que alguém pode precisar de acolhimento.</p></div><button type="button" className="fechar-janela" onClick={()=>setOpen(false)} aria-label="Fechar avisos">✕</button></div>
      {alerts.map(alert=><article key={alert.id} style={{background:seen[alert.id]?"#ffffff06":`${colorFor(alert.type)}12`,border:`1px solid ${colorFor(alert.type)}66`,borderRadius:12,padding:10,marginTop:8,opacity:seen[alert.id]?.7:1}}>
        <strong style={{color:colorFor(alert.type),fontSize:12.5}}>{iconFor(alert.type)} {alert.title}</strong><p style={{color:"#e9ddf6",fontSize:12,margin:"4px 0"}}>{alert.text}</p><small style={{color:"var(--texto-4)"}}>{new Date(alert.at).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"})}</small>
        <div style={{display:"flex",gap:6,marginTop:8}}><button type="button" onClick={()=>onViewStudent?.(alert.student)} style={{flex:1,minHeight:38,border:"1px solid var(--borda)",borderRadius:9,background:"var(--cartao-2)",color:"var(--texto)",font:"600 12.5px var(--corpo)",cursor:"pointer"}}>Ver aluno</button><button onClick={()=>setSeen(current=>({...current,[alert.id]:true}))} disabled={!!seen[alert.id]} style={{flex:1,minHeight:38,border:"1px solid var(--borda)",borderRadius:9,background:"var(--cartao-2)",color:"var(--texto)",font:"600 12.5px var(--corpo)",cursor:"pointer"}}>{seen[alert.id]?"Visto":"Marcar como visto"}</button></div>
      </article>)}
    </div>}
    <button onClick={()=>setOpen(value=>!value)} aria-expanded={open} aria-label={`Abrir avisos do Nyx: ${pending.length} pendentes`} style={{width:68,height:68,borderRadius:"50%",border:"2px solid var(--roxo)",background:"radial-gradient(circle,#39205a,var(--superficie))",color:"#fff",fontSize:29,boxShadow:"0 0 26px #a855f766",cursor:"pointer",position:"relative"}}>🔮{pending.length>0&&<span style={{position:"absolute",right:-3,top:-5,minWidth:23,height:23,borderRadius:20,background:"#ef4444",display:"grid",placeItems:"center",fontSize:11,fontWeight:900,border:"2px solid var(--superficie)"}}>{pending.length}</span>}</button>
  </aside>;
}
