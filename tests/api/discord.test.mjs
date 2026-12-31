// Avisos no Discord: o que vira aviso, o que não vira, e o salvamento nunca depende deles.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
for (const k of ['SUPABASE_URL','SUPABASE_SERVICE_KEY','SUPABASE_SERVICE_ROLE_KEY','DATABASE_URL','DATABASE_PASSWORD','UPSTASH_REDIS_REST_URL','UPSTASH_REDIS_REST_TOKEN']) process.env[k]='';
process.env.KV_REST_API_URL='http://localhost:8973';
process.env.KV_REST_API_TOKEN='fake';
process.env.TEACHER_PASSWORD='fake-teacher';
process.env.FAKE_REDIS_PORT='8973';
const gancho=n=>`https://discord.com/api/webhooks/${n}/segredo-${n}`;
process.env.DISCORD_FEEDBACK_URL=gancho(1);
process.env.DISCORD_NOTAS_URL=gancho(2);
process.env.DISCORD_PEDIDOS_URL=gancho(3);
process.env.DISCORD_AVISOS_URL=gancho(4);

const enviados=[]; let resposta=()=>new Response(null,{status:204});
const fetchReal=globalThis.fetch;
globalThis.fetch=async(url,op)=>{
  if(!String(url).includes('discord')) return fetchReal(url,op);
  const r=resposta(); if(r instanceof Error) throw r;
  if(r.ok) enviados.push({canal:String(url).match(/webhooks\/(\d)/)[1],...JSON.parse(op.body)});
  return r;
};
const server=spawn(process.execPath,[fileURLToPath(new URL('./fake-redis-server.mjs',import.meta.url))],{env:process.env,stdio:['ignore','pipe','inherit']});
try {
  await once(server.stdout,'data');
  const {default:handler}=await import('../../api/kv.js');
  const key='student:matutino:Ficticia_Silva';
  async function call(body){
    const res={code:200,status(c){this.code=c;return this;},json(b){this.body=b;return this;}};
    await handler({method:'POST',body,headers:{},socket:{}},res);return res;
  }
  let aluno={name:'Ficticia Silva',shift:'matutino'};
  const salvar=async extra=>{aluno={...aluno,...extra};enviados.length=0;const r=await call({action:'set',key,value:JSON.stringify(aluno)});assert.equal(r.body?.ok,true);return enviados.map(e=>[e.canal,e.embeds[0].title,e.embeds[0].description]);};
  const agora=Date.now();

  assert.deepEqual(await salvar({classFeedback:{rating:1,text:'antigo',at:agora}}),[],'cadastro novo não avisa');
  assert.deepEqual(await salvar({}),[],'salvamento comum não avisa');

  let r=await salvar({classFeedback:{rating:4,text:'Gostei @everyone [clique](http://x.com)',at:agora+1}});
  assert.equal(r.length,1);assert.equal(r[0][0],'1');assert.equal(r[0][1],'Ficticia S. · Matutino');
  assert.match(r[0][2],/^★★★★☆\n/);assert.ok(!r[0][2].includes('@everyone')||r[0][2].includes('\\@everyone'));assert.ok(!r[0][2].includes(']('));
  assert.deepEqual(enviados[0].allowed_mentions,{parse:[]},'ninguém é marcado');
  assert.deepEqual(await salvar({}),[],'o mesmo feedback não repete');

  const nota=(score,correct,at=agora)=>({score,correct,total:5,submittedAt:at});
  const d=['2026-12-01','2026-12-02','2026-12-03','2026-12-04','2026-12-05'];
  r=await salvar({activityResults:{[d[0]]:nota(40,2)},scoreHistory:{[d[0]]:40}});
  assert.deepEqual(r,[['2','Ficticia S. · Matutino','Atividade de 01/12: nota 40 (2 de 5 certas)']]);
  assert.deepEqual(await salvar({}),[],'a mesma atividade não repete');
  assert.deepEqual(await salvar({activityResults:{...aluno.activityResults,[d[1]]:nota(60,3)},scoreHistory:{...aluno.scoreHistory,[d[1]]:60}}),[],'60 não é nota baixa');
  assert.deepEqual(await salvar({activityResults:{...aluno.activityResults,[d[2]]:nota(0,0,agora-3_600_000)},scoreHistory:{...aluno.scoreHistory,[d[2]]:0}}),[],'registro antigo não avisa');
  assert.deepEqual(await salvar({activityResults:{...aluno.activityResults,[d[3]]:nota(0,0)}}),[],'vistoria não vale nota');

  r=await salvar({examDone:true,examScore:30,examExits:2});
  assert.deepEqual(r,[['2','Ficticia S. · Matutino','Prova: nota 30, com 2 saídas da tela']]);
  assert.deepEqual(await salvar({examScore:20}),[],'nota mudada depois não avisa');
  await salvar({examDone:false,examScore:null});
  assert.deepEqual(await salvar({examDone:true,examGuidedMode:true}),[],'Modo Guiado não vale nota');
  await salvar({examDone:false,examGuidedMode:false});
  assert.deepEqual(await salvar({examDone:true,examScore:80}),[],'prova boa não avisa');

  r=await salvar({justifications:{'2026-12-10':{text:'consulta médica',status:'pending',at:agora}}});
  assert.equal(r.length,1);assert.equal(r[0][0],'3');assert.ok(!JSON.stringify(enviados).includes('consulta'),'o motivo da falta fica só no painel');
  assert.deepEqual(await salvar({justifications:{'2026-12-10':{text:'consulta médica',status:'accepted',at:agora}}}),[]);
  r=await salvar({examAppeal:{status:'pending',at:agora}});assert.equal(r.length,1);assert.equal(r[0][0],'3');
  assert.deepEqual(await salvar({examAppeal:{status:'rejected',at:agora}}),[]);

  enviados.length=0;
  for(let i=0;i<3;i++) await call({action:'log_error',message:'TypeError: x',role:'student'});
  assert.equal(enviados.length,1,'erro repetido avisa uma vez');assert.equal(enviados[0].canal,'4');

  // Discord cheio: espera e entrega
  let vezes=0;resposta=()=>++vezes===1?new Response('{}',{status:429,headers:{'retry-after':'0.3'}}):new Response(null,{status:204});
  assert.equal((await salvar({classFeedback:{rating:5,text:'',at:agora+2}})).length,1);
  // Discord fora do ar: o aluno salva do mesmo jeito
  resposta=()=>new Error('fora do ar');
  assert.deepEqual(await salvar({classFeedback:{rating:2,text:'oi',at:agora+3}}),[]);
  assert.equal(JSON.parse((await call({action:'get',key,auth:'fake-teacher'})).body.value).classFeedback.rating,2);
  resposta=()=>new Response(null,{status:204});

  // na Vercel a entrega segue em segundo plano, sem segurar a resposta do aluno
  const pendentes=[];globalThis[Symbol.for('@vercel/request-context')]={get:()=>({waitUntil:p=>pendentes.push(p)})};
  await salvar({classFeedback:{rating:3,text:'depois',at:agora+4}});assert.equal(pendentes.length,1);await Promise.all(pendentes);assert.equal(enviados.length,1);
  delete globalThis[Symbol.for('@vercel/request-context')];

  assert.equal((await call({action:'test_discord'})).code,403,'só o professor testa');
  process.env.DISCORD_NOTAS_URL='';process.env.DISCORD_PEDIDOS_URL='https://exemplo.com/api/webhooks/3/x';
  enviados.length=0;
  const t=await call({action:'test_discord',auth:'fake-teacher'});
  assert.deepEqual(t.body.canais,{feedback:'ligado',notas:'desligado',pedidos:'endereco_errado',avisos:'ligado'});
  assert.equal(enviados.length,2);assert.ok(!JSON.stringify(t.body).includes('segredo'),'o endereço nunca sai do servidor');
  assert.deepEqual(await salvar({activityResults:{...aluno.activityResults,[d[4]]:nota(20,1)},scoreHistory:{...aluno.scoreHistory,[d[4]]:20}}),[],'canal sem endereço fica quieto');
  console.log('Discord: avisa só o que é novo, sem dados demais e sem atrapalhar o salvamento.');
} finally { server.kill(); }
