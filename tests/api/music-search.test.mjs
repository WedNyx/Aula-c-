import assert from 'node:assert/strict';

// banco de mentira em memória (mesmo caminho REST do Redis que o servidor usa)
for (const key of Object.keys(process.env)) if (/^(KV_|UPSTASH|REDIS|SUPABASE|DATABASE|POSTGRES|FIREBASE)/.test(key)) process.env[key]='';
process.env.KV_REST_API_URL='https://banco.local'; process.env.KV_REST_API_TOKEN='t';
process.env.TEACHER_PASSWORD='senha-ficticia'; process.env.YOUTUBE_API_KEY='youtube-fake';
const banco=new Map(); const chamadas=[]; let falha=null;
const originalFetch=globalThis.fetch;
const json=(data,status=200)=>({ok:status<400,status,json:async()=>data,text:async()=>JSON.stringify(data)});
function comando([c,...a]){
  const k=a[0]; c=String(c).toUpperCase();
  if(c==='GET')return banco.get(k)??null;
  if(c==='SET'){banco.set(k,String(a[1]));return'OK'}
  if(c==='DEL'){a.forEach(x=>banco.delete(x));return 1}
  if(c==='MGET')return a.map(x=>banco.get(x)??null);
  if(c==='SCAN'){const p=String(a[a.findIndex(x=>/^match$/i.test(x))+1]).replace(/\*$/,'');return['0',[...banco.keys()].filter(x=>x.startsWith(p))]}
  if(c==='KEYS')return[...banco.keys()].filter(x=>x.startsWith(k.replace(/\*$/,'')));
  if(c==='EVAL'){const[,,chave,modo,antes,depois]=a;const atual=banco.get(chave);if(modo==='missing'?atual===undefined:atual===antes){banco.set(chave,depois);return 1}return 0}
  return null;
}
globalThis.fetch=async(url,options={})=>{
  url=String(url);
  if(url.startsWith('https://banco.local')){const b=JSON.parse(options.body||'[]');return json(Array.isArray(b[0])?b.map(x=>({result:comando(x)})):{result:comando(b)})}
  chamadas.push(url);
  if(falha&&url.includes('/search'))return json({error:{errors:[{reason:falha}]}},403);
  if(url.includes('/v3/search'))return json({items:[{id:{videoId:'abc123XYZ_-'},snippet:{title:'Música &amp; teste',channelTitle:'Canal - Topic'}},{id:{videoId:'maior_idade'},snippet:{title:'Restrita',channelTitle:'X'}}]});
  if(url.includes('/v3/videos'))return json({items:[{id:'abc123XYZ_-',snippet:{title:'Música',channelTitle:'Canal'},status:{embeddable:true},contentDetails:{duration:'PT1H2M5S'}},{id:'maior_idade',status:{embeddable:true},contentDetails:{duration:'PT3M',contentRating:{ytRating:'ytAgeRestricted'}}}]});
  throw new Error(`Chamada inesperada: ${url}`);
};
const res=()=>({code:200,setHeader(){},status(c){this.code=c;return this},json(b){this.body=b;return this}});
const pede=async(h,body)=>{const r=res();await h({method:'POST',body,headers:{'x-forwarded-for':'127.0.0.1'},socket:{}},r);return r};

try{
  const{default:busca,duracao,idDoLink}=await import('../../api/music-search.js');
  const{default:kv}=await import('../../api/kv.js');
  assert.equal(duracao('PT4M13S'),'4:13'); assert.equal(duracao('PT1H2M5S'),'1:02:05');
  assert.equal(idDoLink('https://youtu.be/abc123XYZ_-?t=3'),'abc123XYZ_-'); assert.equal(idDoLink('https://music.youtube.com/watch?v=abc123XYZ_-'),'abc123XYZ_-');
  assert.equal(idDoLink('https://youtube.com.golpe.example/watch?v=abc123XYZ_-'),'');

  const aluno={turmaId:'matutino',studentName:'Lia Teste'}, config=(c={})=>banco.set('teachermeta:main',JSON.stringify({city:'Gama',musicSettings:{matutino:{enabled:true,studentsCanAdd:true,tracks:[],...c}}}));
  config(); banco.set('student:matutino:Lia_Teste',JSON.stringify({name:'Lia Teste'}));
  assert.equal((await pede(busca,{query:'teste',auth:'errada'})).code,403);
  const r=await pede(busca,{...aluno,query:'Música'});
  assert.equal(r.code,200,JSON.stringify(r.body));
  assert.deepEqual(r.body.tracks,[{id:'youtube:abc123XYZ_-',provider:'youtube',externalId:'abc123XYZ_-',title:'Música & teste',artist:'Canal',duration:'1:02:05',url:'https://www.youtube.com/watch?v=abc123XYZ_-'}]);
  assert.match(chamadas[0],/safeSearch=strict/); assert.match(chamadas[0],/videoEmbeddable=true/);
  assert.doesNotMatch(JSON.stringify(r.body),/fake/);
  const antes=chamadas.length;
  assert.equal((await pede(busca,{query:'musica',auth:'senha-ficticia'})).body.tracks.length,1);
  assert.equal(chamadas.length,antes,'a mesma busca não gasta a cota de novo');
  await pede(busca,{...aluno,query:'https://youtu.be/abc123XYZ_-'});
  assert.equal(chamadas.slice(antes).some(u=>u.includes('/search')),false,'colar o link não gasta uma busca');
  assert.equal((await pede(busca,{...aluno,query:'https://open.spotify.com/track/abc'})).code,400);
  falha='quotaExceeded'; const cota=await pede(busca,{...aluno,query:'outra'});
  assert.equal(cota.code,503); assert.match(cota.body.message,/Cole o link/); falha=null;

  // adicionar, sugerir e bloquear
  const track={title:'Nova',artist:'Canal',url:'https://www.youtube.com/watch?v=abc123XYZ_-',duration:'3:10'}, salvas=()=>JSON.parse(banco.get('teachermeta:main')).musicSettings.matutino.tracks;
  assert.equal((await pede(kv,{action:'add_class_music_track',...aluno,track:{...track,provider:'youtube',url:'https://open.spotify.com/track/abc'}})).code,400,'só YouTube');
  const add=await pede(kv,{action:'add_class_music_track',...aluno,track}); assert.equal(add.code,200,JSON.stringify(add.body));
  assert.equal(salvas()[0].addedBy,'Lia_Teste'); assert.equal((await pede(kv,{action:'add_class_music_track',...aluno,track})).code,409);
  config({studentsCanAdd:false});
  assert.equal((await pede(kv,{action:'add_class_music_track',...aluno,track})).code,403);
  assert.equal((await pede(kv,{action:'submit_music_suggestion',...aluno,track})).body.ok,true);
  assert.equal((await pede(kv,{action:'submit_music_suggestion',...aluno,track})).code,409);
  config(); assert.equal((await pede(kv,{action:'set',key:'musiclock:matutino',value:'1'})).code,403,'aluno não mexe no bloqueio');
  assert.equal((await pede(kv,{action:'delete',key:'musiclock:matutino'})).code,403);
  assert.equal((await pede(kv,{action:'set',key:'musiclock:matutino',value:'1',auth:'senha-ficticia'})).body.ok,true);
  assert.equal((await pede(kv,{action:'get',key:'musiclock:matutino'})).body.value,'1','o aluno consegue saber que está bloqueado');
  for(const action of['add_class_music_track','submit_music_suggestion'])assert.equal((await pede(kv,{action,...aluno,track})).code,403,action);
  assert.equal((await pede(busca,{...aluno,query:'musica'})).code,403,'bloqueada, nem pesquisa');
  console.log('Pesquisa do YouTube guarda a cota, filtra o que não pode tocar e respeita o bloqueio do professor.');
}finally{globalThis.fetch=originalFetch}
