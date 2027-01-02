import { useEffect, useState } from "react";
import { Ban, Inbox, Search, UserRound, Users, Volume2 } from "lucide-react";
import { addTrack, musicForTurma, removeTrack, sanitizeTrack, updateMusicSettings } from "../lib/classMusic.js";
import { listMusicSuggestions, resolveMusicSuggestion } from "../storage.js";
import { AbasMusica, ListaMusicas, PesquisaMusicas, Vitrine } from "./Musicas.jsx";
import { TituloJanela } from "./TituloJanela.jsx";

const PESSOAL = "__teacher_personal__";

export function ClassMusicSettings({ allSettings, turmaId, turmas, styles, onTurmaChange, onSave, teacherAuth, bloqueada, onBloquear }) {
  const [aba, setAba] = useState("search"), [procurar, setProcurar] = useState({ termo:"", n:0 });
  const [message, setMessage] = useState(""), [saving, setSaving] = useState(false), [mudando, setMudando] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  useEffect(() => {
    let active = true;
    const load = () => listMusicSuggestions(turmaId, teacherAuth).then(items => { if (active) setSuggestions(items); });
    load(); const timer = setInterval(load, 10000);
    return () => { active = false; clearInterval(timer); };
  }, [turmaId, teacherAuth]);
  const settings = musicForTurma(allSettings, turmaId), pessoal = musicForTurma(allSettings, PESSOAL);
  const turma = turmas.find(t => t.id === turmaId)?.label || "turma";
  const save = async next => { setSaving(true); const ok = await onSave(next); setSaving(false); setMessage(ok ? "Configuração musical salva." : "Não consegui salvar agora. Tente de novo."); return ok; };
  const patch = value => save(updateMusicSettings(allSettings, turmaId, value));
  const adiciona = async (lista, track) => {
    const r = addTrack(allSettings, lista, track);
    return r.ok ? { ok:await save(r.settings) } : { ok:false, message:r.error };
  };
  const tem = lista => t => lista.tracks.some(x => x.externalId === t.externalId);
  const tira = item => setSuggestions(items => items.filter(entry => entry.id !== item.id));
  const reject = async item => { if (await resolveMusicSuggestion(turmaId, item.id, teacherAuth)) { tira(item); setMessage("Sugestão recusada."); } };
  const approve = async item => {
    const r = addTrack(allSettings, turmaId, { title:item.title, artist:item.artist, url:item.url, duration:item.duration, addedBy:item.studentName });
    if (!r.ok) { setMessage(r.error); return; }
    if (await save(r.settings) && await resolveMusicSuggestion(turmaId, item.id, teacherAuth)) tira(item);
  };
  const procuraDeNovo = termo => { setProcurar(p => ({ termo, n:p.n + 1 })); setAba("search"); };
  const destinos = [
    { id:"turma", nome:"Playlist da turma", icone:Users, tem:tem(settings), adicionar:t => adiciona(turmaId, t), feito:`Pronto, está na playlist da turma (${turma}).` },
    { id:"minha", nome:"Minha playlist", icone:UserRound, tem:tem(pessoal), adicionar:t => adiciona(PESSOAL, t), feito:"Pronto, está na sua playlist." },
  ];
  const pedidos = suggestions.map(s => sanitizeTrack({ ...s, addedBy:s.studentName })).filter(Boolean);

  return <div className="mus-prof"><div data-tour-prof="music" className="cardfx" style={styles.card}>
    <TituloJanela icone="music" nivel={3}>Música da turma</TituloJanela>
    <div className="mus-turmas">{turmas.map(t => <button key={t.id} type="button" onClick={() => onTurmaChange(t.id)} style={styles.tab(turmaId === t.id)}>{t.emoji} {t.label}</button>)}</div>
    <div className="mus-controle" data-bloqueada={bloqueada || undefined}>
      <div><b>{!settings.enabled ? "Música desligada" : bloqueada ? "Música bloqueada" : "Música liberada"}</b>
        <small>{!settings.enabled ? "Os alunos não veem a Central de músicas." : bloqueada ? "Ninguém da turma consegue tocar. As playlists continuam guardadas." : "Ao bloquear, o som de toda a turma para em poucos segundos."}</small></div>
      {settings.enabled && <button type="button" disabled={mudando} onClick={async () => { setMudando(true); const ok = await onBloquear(turmaId, !bloqueada); setMudando(false); setMessage(ok ? "" : "Não consegui mudar o bloqueio. Tente de novo."); }}>{bloqueada ? <><Volume2 size={18} aria-hidden="true"/>Liberar de novo</> : <><Ban size={18} aria-hidden="true"/>Bloquear agora</>}</button>}
      <label><input type="checkbox" checked={settings.enabled} disabled={saving} onChange={e => patch({ enabled:e.target.checked })}/> Liberar música nesta turma</label>
      <label><input type="checkbox" checked={settings.studentsCanAdd} disabled={saving} onChange={e => patch({ studentsCanAdd:e.target.checked })}/> Permitir que alunos adicionem músicas direto na playlist da turma <small>(desligado, elas chegam em Sugestões para você aprovar)</small></label>
    </div>
    {message && <p role="status" className="mus-aviso">{message}</p>}
    <section className="musicas">
      <AbasMusica aba={aba} onTroca={setAba} abas={[
        { id:"search", nome:"Pesquisar", icone:Search },
        { id:"room", nome:"Playlist da turma", icone:Users, total:settings.tracks.length },
        { id:"mine", nome:"Minha playlist", icone:UserRound, total:pessoal.tracks.length },
        { id:"pedidos", nome:"Sugestões", icone:Inbox, total:suggestions.length },
      ]}/>
      <div hidden={aba !== "search"} data-tour-prof="music-search"><PesquisaMusicas key={procurar.n} inicial={procurar.termo} quem={{ auth:teacherAuth }} destinos={destinos}>
        <Vitrine titulo={`Playlist da turma (${turma})`} tracks={settings.tracks} origem="Playlist da turma"/>
        <Vitrine titulo="Suas músicas" tracks={pessoal.tracks} origem="Minha playlist"/>
        {!settings.tracks.length && !pessoal.tracks.length && <p className="mus-vazio">Pesquise, escute e escolha se a música vai para a playlist da turma ou para a sua.</p>}
      </PesquisaMusicas></div>
      {aba === "room" && <ListaMusicas nome="Playlist da turma" tracks={settings.tracks} mostrarQuem onRemover={t => save(removeTrack(allSettings, turmaId, t.id))} onProcurar={procuraDeNovo} vazio="A playlist desta turma ainda está vazia."/>}
      {aba === "mine" && <ListaMusicas nome="Minha playlist" tracks={pessoal.tracks} onRemover={t => save(removeTrack(allSettings, PESSOAL, t.id))} onProcurar={procuraDeNovo} vazio="Sua playlist ainda está vazia."/>}
      {aba === "pedidos" && (suggestions.length
        ? <ListaMusicas nome="Sugestões dos alunos" tracks={pedidos} mostrarQuem acoes={t => { const item = suggestions.find(s => s.id === t.id); return <><button type="button" className="mus-botao" disabled={saving} onClick={() => approve(item)}>Aprovar</button><button type="button" className="mus-botao" disabled={saving} onClick={() => reject(item)}>Recusar</button></>; }}/>
        : <p className="mus-vazio">Nenhuma sugestão esperando nesta turma.</p>)}
    </section>
  </div></div>;
}
