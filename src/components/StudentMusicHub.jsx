import { useEffect, useState } from "react";
import { Lock, Search, Send, UserRound, Users } from "lucide-react";
import { addTrack, normalizeMusicSettings, removeTrack } from "../lib/classMusic.js";
import { centralAberta, usePlayer } from "../lib/playerMusica.js";
import { AbasMusica, ListaMusicas, PesquisaMusicas, Vitrine } from "./Musicas.jsx";

export function StudentMusicHub({ classSettings, personalTracks, studentName, turmaId, onSavePersonal, onAddClass, onSuggest }) {
  const [aba, setAba] = useState("search"), [procurar, setProcurar] = useState({ termo:"", n:0 }), [aviso, setAviso] = useState("");
  const bloqueada = usePlayer(e => e.suspenso === "bloqueada");
  useEffect(() => { centralAberta(true); return () => centralAberta(false); }, []);
  const minha = normalizeMusicSettings({ enabled:true, tracks:personalTracks });
  const turma = normalizeMusicSettings(classSettings);
  const tem = lista => t => lista.tracks.some(x => x.externalId === t.externalId);

  const salvarMinha = async track => {
    const r = addTrack({ minha }, "minha", track);
    if (!r.ok) return { ok:false, message:r.error };
    return { ok:!!(await onSavePersonal(r.settings.minha.tracks)) };
  };
  const remover = async track => {
    setAviso((await onSavePersonal(removeTrack({ minha }, "minha", track.id).minha.tracks)) ? "" : "Não consegui remover agora. Tente de novo.");
  };
  const procuraDeNovo = termo => { setProcurar(p => ({ termo, n:p.n + 1 })); setAba("search"); };
  const destinos = [
    { id:"minha", nome:"Minha playlist", icone:UserRound, tem:tem(minha), adicionar:salvarMinha, feito:"Pronto, está na sua playlist." },
    turma.studentsCanAdd
      ? { id:"turma", nome:"Playlist da turma", icone:Users, tem:tem(turma), adicionar:onAddClass, feito:"Pronto, está na playlist da turma." }
      : { id:"turma", nome:"Sugerir para a turma", icone:Send, tem:tem(turma), adicionar:onSuggest, feito:"Enviada. Ela entra na playlist da turma quando o professor aprovar." },
  ];

  return <section className="musicas" aria-label="Central de músicas">
    <AbasMusica aba={aba} onTroca={id => { setAba(id); setAviso(""); }} abas={[
      { id:"search", nome:"Pesquisar", icone:Search },
      { id:"room", nome:"Playlist da turma", icone:Users, total:turma.tracks.length },
      { id:"mine", nome:"Minha playlist", icone:UserRound, total:minha.tracks.length },
    ]}/>
    {bloqueada && <p className="mus-aviso" role="status"><Lock size={16} aria-hidden="true"/>O professor bloqueou a música agora. Ela volta quando for liberada.</p>}
    {aviso && <p className="mus-aviso" role="alert">{aviso}</p>}
    {/* a pesquisa fica montada para não perder o resultado ao trocar de aba */}
    <div hidden={aba !== "search"}><PesquisaMusicas key={procurar.n} inicial={procurar.termo} quem={{ studentName, turmaId }} destinos={destinos}>
      <Vitrine titulo="Tocando na turma" tracks={turma.tracks} origem="Playlist da turma"/>
      <Vitrine titulo="Suas músicas" tracks={minha.tracks} origem="Minha playlist"/>
      {!turma.tracks.length && !minha.tracks.length && <p className="mus-vazio">Procure uma música e escolha se ela vai para a sua playlist ou para a da turma.</p>}
    </PesquisaMusicas></div>
    {aba === "room" && <ListaMusicas nome="Playlist da turma" tracks={turma.tracks} mostrarQuem vazio="A playlist da turma ainda está vazia. Pesquise uma música para começar."/>}
    {aba === "mine" && <ListaMusicas nome="Minha playlist" tracks={minha.tracks} onRemover={remover} onProcurar={procuraDeNovo} vazio="Sua playlist ainda está vazia. Pesquise uma música e toque em Adicionar."/>}
  </section>;
}
