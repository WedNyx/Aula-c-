export const MUSIC_SURFACES = ["student", "teacher"];
export const MAX_CLASS_TRACKS = 30;

export function normalizeMusicSettings(value) {
  const surface = MUSIC_SURFACES.includes(value?.surface) ? value.surface : "student";
  const tracks = Array.isArray(value?.tracks) ? value.tracks.map(sanitizeTrack).filter(Boolean).slice(0, MAX_CLASS_TRACKS) : [];
  return { enabled:value?.enabled === true, surface, studentsCanAdd:value?.studentsCanAdd === true, tracks };
}

export function sanitizeTrack(track) {
  const title=String(track?.title||"").trim().slice(0,100);
  const artist=String(track?.artist||"").trim().slice(0,80);
  let url;
  try { url=new URL(String(track?.url||"").trim()); } catch { return null; }
  if(url.protocol!=="https:"||!title)return null;
  url.username="";url.password="";
  const youtube=idDoYouTube(url);
  // músicas antigas do Spotify ou de arquivo não tocam mais: continuam na lista ("antiga") até alguém trocar
  const provider=youtube?"youtube":"antiga";
  const duration=/^[\d:]{3,9}$/.test(track?.duration||"")?track.duration:"";
  return {id:String(track?.id||(youtube?`youtube:${youtube}`:`${Date.now()}-${Math.random().toString(36).slice(2)}`)),provider,externalId:youtube,title,artist,url:url.href,...(duration?{duration}:{}),addedBy:String(track?.addedBy||"professor").slice(0,80)};
}
function idDoYouTube(url){
  const casa=url.hostname.replace(/^(www|m|music)\./,"");
  const id=casa==="youtu.be"?url.pathname.slice(1):casa==="youtube.com"?url.searchParams.get("v"):"";
  return /^[\w-]{11}$/.test(id||"")?id:"";
}
export const tocavel=track=>track?.provider==="youtube"&&!!track.externalId;
export const capaDe=track=>tocavel(track)?`https://i.ytimg.com/vi/${track.externalId}/mqdefault.jpg`:"";

export function musicForTurma(allSettings,turmaId){return normalizeMusicSettings(allSettings?.[turmaId]);}

export function updateMusicSettings(allSettings,turmaId,patch){
  return {...(allSettings||{}),[turmaId]:normalizeMusicSettings({...musicForTurma(allSettings,turmaId),...(patch||{})})};
}

export function addTrack(allSettings,turmaId,track){
  const current=musicForTurma(allSettings,turmaId),clean=sanitizeTrack(track);
  if(!clean)return {ok:false,error:"Essa música não tem um link válido."};
  if(current.tracks.length>=MAX_CLASS_TRACKS)return {ok:false,error:`A playlist pode ter até ${MAX_CLASS_TRACKS} músicas.`};
  if(current.tracks.some(item=>item.url===clean.url||(clean.externalId&&item.externalId===clean.externalId)))return {ok:false,error:"Essa música já está na playlist."};
  return {ok:true,settings:updateMusicSettings(allSettings,turmaId,{tracks:[...current.tracks,clean]})};
}

export function removeTrack(allSettings,turmaId,trackId){
  const current=musicForTurma(allSettings,turmaId);
  return updateMusicSettings(allSettings,turmaId,{tracks:current.tracks.filter(track=>track.id!==trackId)});
}
