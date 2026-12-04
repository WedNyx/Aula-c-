// Leitura em lote (mget): a batida do aluno passou a buscar todas as chaves numa requisição só.
// Este teste garante que o lote devolve EXATAMENTE o que o 'get' normal devolveria, chave por chave —
// inclusive escondendo a data de nascimento do cadastro e o gabarito da prova — e que chaves
// protegidas sem senha não vazam (voltam em "denied", sem valor).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
for (const k of ['SUPABASE_URL','SUPABASE_SERVICE_KEY','SUPABASE_SERVICE_ROLE_KEY','DATABASE_URL','DATABASE_PASSWORD','UPSTASH_REDIS_REST_URL','UPSTASH_REDIS_REST_TOKEN']) process.env[k]='';
process.env.KV_REST_API_URL='http://localhost:8961';
process.env.KV_REST_API_TOKEN='fake';
process.env.TEACHER_PASSWORD='fake-teacher';
process.env.FAKE_REDIS_PORT='8961';
const server=spawn(process.execPath,[fileURLToPath(new URL('./fake-redis-server.mjs',import.meta.url))],{env:process.env,stdio:['ignore','pipe','inherit']});
try {
  await once(server.stdout,'data');
  const {default:handler}=await import('../../api/kv.js');
  const auth='fake-teacher';
  async function call(body) {
    const res={code:200,status(c){this.code=c;return this;},json(b){this.body=b;return this;},setHeader(){}};
    await handler({method:'POST',body,headers:{},socket:{remoteAddress:'10.0.0.7'}},res);return res;
  }
  const student='student:matutino:Ficticio';
  await call({action:'set',key:student,value:JSON.stringify({name:'Ficticio',shift:'matutino',birthDate:'2012-04-01',nyxPoints:40})});
  await call({action:'set',key:'exam:config:matutino',auth,value:JSON.stringify({status:'active',questions:[{q:'2+2?',options:['3','4'],correct:1}]})});
  await call({action:'set',key:'teachernotes:main',auth,value:JSON.stringify({texto:'anotação privada'})});
  await call({action:'set',key:'kbdlock:matutino',auth,value:'1'});
  const keys=[student,'exam:config:matutino','kbdlock:matutino','nudge:matutino:Ficticio','teachernotes:main'];

  // sem senha: igual ao get, e a chave protegida fica de fora
  const lote=await call({action:'mget',keys});
  assert.equal(lote.code,200);
  for (const k of keys.filter(k=>k!=='teachernotes:main')) {
    const um=await call({action:'get',key:k});
    assert.deepEqual(lote.body.values[k],um.body.value,`mget de ${k} tem que ser igual ao get`);
  }
  assert.equal(JSON.parse(lote.body.values[student]).birthDate,undefined,'data de nascimento escondida');
  assert.equal(JSON.parse(lote.body.values['exam:config:matutino']).questions[0].correct,undefined,'gabarito escondido');
  assert.equal(lote.body.values['nudge:matutino:Ficticio'],null,'chave inexistente vem null');
  assert.deepEqual(lote.body.denied,['teachernotes:main']);
  assert.equal(Object.hasOwn(lote.body.values,'teachernotes:main'),false,'chave protegida não vaza');

  // com a senha do professor: vê a chave protegida e os campos privados, como no get
  const prof=await call({action:'mget',keys,auth});
  assert.deepEqual(prof.body.denied,[]);
  assert.equal(JSON.parse(prof.body.values['teachernotes:main']).texto,'anotação privada');
  assert.equal(JSON.parse(prof.body.values['exam:config:matutino']).questions[0].correct,1);

  // entrada inválida e teto de chaves
  assert.equal((await call({action:'mget',keys:[]})).code,400);
  assert.equal((await call({action:'mget'})).code,400);
  assert.equal((await call({action:'mget',keys:Array.from({length:41},(_,i)=>'k'+i)})).code,400);
  console.log('mget: mesmo resultado do get, com as mesmas proteções.');
} finally { server.kill(); }
