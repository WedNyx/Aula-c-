// Pontos e nota da atividade no servidor de verdade (api/kv.js): toda atividade NOVA vale, a repetida não.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
for (const k of ['SUPABASE_URL','SUPABASE_SERVICE_KEY','SUPABASE_SERVICE_ROLE_KEY','DATABASE_URL','DATABASE_PASSWORD','UPSTASH_REDIS_REST_URL','UPSTASH_REDIS_REST_TOKEN']) process.env[k]='';
process.env.KV_REST_API_URL='http://localhost:8968';
process.env.KV_REST_API_TOKEN='fake';
process.env.TEACHER_PASSWORD='fake-teacher';
process.env.FAKE_REDIS_PORT='8968';
const server=spawn(process.execPath,[fileURLToPath(new URL('./fake-redis-server.mjs',import.meta.url))],{env:process.env,stdio:['ignore','pipe','inherit']});
try {
  await once(server.stdout,'data');
  const {default:handler}=await import('../../api/kv.js');
  const key='student:matutino:Ficticio';
  async function call(body) {
    const res={code:200,status(c){this.code=c;return this;},json(body){this.body=body;return this;}};
    await handler({method:'POST',body,headers:{},socket:{}},res);return res;
  }
  const write=value=>call({action:'set',key,value:JSON.stringify({name:'Ficticio',...value})});
  const read=async()=>JSON.parse((await call({action:'get',key,auth:'fake-teacher'})).body.value);
  const nota=(score,at)=>({score,correct:score/25,total:4,submittedAt:at});
  const d1='2026-12-01',d2='2026-12-03',d3='2026-12-05';
  for (const campo of ['activityResults','activityAttempts']) {
    await call({action:'delete',key,auth:'fake-teacher'});
    await write({nyxPoints:10,[campo]:{}});
    await write({nyxPoints:14,score:100,doneAt:1,[campo]:{[d1]:nota(100,1)},scoreHistory:{[d1]:100}});
    assert.equal((await read()).nyxPoints,14,`${campo}: a primeira atividade vale pontos`);
    // autosave comum não manda a lista de atividades: pontos de duelo, presente etc. seguem valendo
    await write({nyxPoints:19,score:100,doneAt:1,scoreHistory:{[d1]:100}});
    assert.equal((await read()).nyxPoints,19);
    // a segunda manda a lista inteira, com a data antiga junto: é atividade nova
    const segunda={nyxPoints:22,score:75,doneAt:2,[campo]:{[d1]:nota(100,1),[d2]:nota(75,2)},scoreHistory:{[d1]:100,[d2]:75}};
    await write(segunda);
    let s=await read();
    assert.equal(s.nyxPoints,22,`${campo}: a segunda atividade também vale pontos`);
    assert.equal(s.score,75,`${campo}: a nota atual acompanha a última atividade`);
    assert.equal(s.doneAt,2);
    // reenviar a mesma atividade (outra aba, duplo envio) não soma nem troca a nota
    await write({...segunda,nyxPoints:99,score:100,doneAt:9,[campo]:{[d1]:nota(100,1),[d2]:nota(100,9)},scoreHistory:{[d1]:100,[d2]:100}});
    s=await read();
    assert.equal(s.nyxPoints,22,`${campo}: envio repetido não soma de novo`);
    assert.equal(s.score,75);assert.equal(s.scoreHistory[d2],75);assert.equal(s[campo][d2].submittedAt,2);
    // dois envios ao mesmo tempo da mesma atividade nova: só um vale
    const terceira=n=>({nyxPoints:n,score:50,doneAt:n,[campo]:{[d1]:nota(100,1),[d2]:nota(75,2),[d3]:nota(50,n)},scoreHistory:{[d1]:100,[d2]:75,[d3]:50}});
    await Promise.all([write(terceira(24)),write(terceira(26))]);
    s=await read();
    assert.equal(s.nyxPoints,s[campo][d3].submittedAt,`${campo}: pontos e atividade vêm do mesmo envio`);
    assert.ok([24,26].includes(s.nyxPoints));
  }
  console.log('Atividades: pontos e nota de cada atividade nova, sem duplicar envio repetido ou simultâneo.');
} finally { server.kill(); }
