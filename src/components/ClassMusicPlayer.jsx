import { useEffect, useRef, useState } from "react";
import { normalizeMusicSettings } from "../lib/classMusic.js";
import { musicEmbed } from "../lib/musicSearch.js";

export function ClassMusicSuggestionForm({ onSuggest }) {
  const [suggestion,setSuggestion]=useState({title:"",artist:"",url:""});
  const [suggestionMsg,setSuggestionMsg]=useState("");
  const [sending,setSending]=useState(false);
  const sendSuggestion=async event=>{event.preventDefault();setSending(true);const ok=await onSuggest?.(suggestion);setSending(false);setSuggestionMsg(ok?"✅ Sugestão enviada para aprovação do professor.":"⚠ Não foi possível enviar. Confira os dados ou veja se essa faixa já foi sugerida.");if(ok)setSuggestion({title:"",artist:"",url:""});};
  return <form onSubmit={sendSuggestion} style={{display:"grid",gap:7,borderTop:"1px solid var(--borda)",paddingTop:12}}><strong style={{color:"#e9d5ff",fontSize:13}}>Sugerir uma faixa ao professor</strong>{[["title","Nome da música"],["artist","Artista (opcional)"],["url","Link HTTPS da faixa, YouTube ou Spotify"]].map(([field,label])=><input key={field} aria-label={label} required={field!=="artist"} inputMode={field==="url"?"url":undefined} value={suggestion[field]} onChange={event=>setSuggestion(current=>({...current,[field]:event.target.value}))} placeholder={label} maxLength={field==="title"?100:field==="artist"?80:500} style={{background:"#120b20",border:"1px solid var(--borda)",borderRadius:8,padding:9,color:"var(--texto)"}}/>)}<button type="submit" disabled={sending} style={{background:"var(--roxo)",border:0,borderRadius:9,padding:9,color:"var(--superficie-2)",fontWeight:800,cursor:"pointer",opacity:sending ? 0.6 : 1}}>{sending?"Enviando...":"Enviar para aprovação"}</button>{suggestionMsg&&<span role="status" style={{color:suggestionMsg.startsWith("✅")?"#34d399":"#fbbf24",fontSize:12}}>{suggestionMsg}</span>}</form>;
}

export function ClassMusicPlayer({ settings, compact=false, onSuggest }) {
  const music=normalizeMusicSettings(settings);
  const [trackIndex,setTrackIndex]=useState(0);
  const [error,setError]=useState("");
  const audioRef=useRef(null);
  const track=music.tracks[trackIndex] || music.tracks[0];
  const embed=musicEmbed(track);

  useEffect(()=>{
    if(trackIndex>=music.tracks.length)setTrackIndex(0);
  },[music.tracks.length,trackIndex]);

  useEffect(()=>{
    setError("");
    if(!embed)audioRef.current?.load();
  },[track?.url,embed?.src]);

  if(!music.enabled)return null;
  // formulário de sugestão fica FORA do "if(!track)" de propósito: uma turma nova sem nenhuma faixa
  // ainda é justamente o caso mais comum em que um aluno quer sugerir a primeira música — antes,
  // esse retorno antecipado (playlist vazia) cortava o componente inteiro e escondia o formulário
  // também, então ninguém conseguia sugerir nada até o professor adicionar a primeira faixa na mão
  const suggestionForm=music.studentsCanAdd&&onSuggest&&<div style={{marginTop:14}}><ClassMusicSuggestionForm onSuggest={onSuggest}/></div>;
  if(!track)return <div style={{background:"linear-gradient(145deg,var(--superficie),#221536)",border:"1px solid #4c356d",borderRadius:14,padding:compact?12:16}}><div role="status" style={{color:"var(--texto-3)",fontSize:13}}>🎵 A música foi liberada, mas a playlist ainda está vazia.</div>{suggestionForm}</div>;

  const selectTrack=index=>{setTrackIndex(index);setError("");};
  const next=()=>selectTrack((trackIndex+1)%music.tracks.length);
  return <section aria-label="Player de música da turma" style={{background:"linear-gradient(145deg,var(--superficie),#221536)",border:"1px solid #4c356d",borderRadius:14,padding:compact?12:16,boxShadow:"0 10px 28px rgba(3,5,16,.3)"}}>
    <div style={{display:"flex",alignItems:"center",gap:11,marginBottom:10}}><span aria-hidden="true" style={{fontSize:compact?25:32}}>🌙</span><div style={{minWidth:0}}><strong style={{display:"block",color:"var(--texto)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{track.title}</strong><span style={{color:"var(--texto-3)",fontSize:12.5}}>{track.artist||"Playlist da turma"}</span></div></div>
    {embed?<iframe title={embed.title} src={embed.src} loading="lazy" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" style={{width:"100%",height:embed.provider==="youtube"?(compact?190:260):152,border:0,borderRadius:12}}/>:<audio ref={audioRef} controls preload="metadata" src={track.url} onEnded={next} onError={()=>setError("Não foi possível reproduzir esta faixa. Verifique o link cadastrado.")} style={{width:"100%",height:40}} aria-label={`Reproduzir ${track.title}`} />}
    {error&&<p role="alert" style={{color:"#fbbf24",fontSize:12,margin:"8px 0 0"}}>⚠ {error}</p>}
    {music.tracks.length>1&&<div style={{display:"grid",gap:6,marginTop:12,maxHeight:compact?150:220,overflowY:"auto"}}>{music.tracks.map((item,index)=><button key={item.id} type="button" aria-current={index===trackIndex?"true":undefined} onClick={()=>selectTrack(index)} style={{background:index===trackIndex?"#c084fc22":"#120b20",border:`1px solid ${index===trackIndex?"var(--roxo)":"var(--borda)"}`,borderRadius:9,padding:"8px 10px",color:index===trackIndex?"#e9d5ff":"var(--texto-2)",cursor:"pointer",textAlign:"left",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{index+1}. {item.title}{item.artist?` · ${item.artist}`:""}</button>)}</div>}
    {suggestionForm}
  </section>;
}
