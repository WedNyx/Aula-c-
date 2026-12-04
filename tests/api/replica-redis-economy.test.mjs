// Modo "Supabase principal + Redis de cópia" (o da produção): as leituras não podem mais gastar
// ~7 comandos do Redis cada, e a recuperação depois de uma queda do Supabase tem que continuar
// funcionando — o que foi gravado só na cópia durante a queda volta para o Supabase depois.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

for (const k of ['AULAC_URL','AULAC_SECRET_KEY','SUPABASE_SECRET_KEY','SUPABASE_SERVICE_KEY','DATABASE_URL','DATABASE_PASSWORD','UPSTASH_REDIS_REST_URL','UPSTASH_REDIS_REST_TOKEN','FIREBASE_SERVICE_ACCOUNT_JSON','DATABASE_PRIMARY']) process.env[k]='';
Object.assign(process.env,{
  SUPABASE_URL:'http://localhost:8971', SUPABASE_SERVICE_ROLE_KEY:'fake',
  KV_REST_API_URL:'http://localhost:8972', KV_REST_API_TOKEN:'fake',
  TEACHER_PASSWORD:'fake-teacher', FAKE_SUPABASE_PORT:'8971', FAKE_REDIS_PORT:'8972',
});
const dir = new URL('./', import.meta.url);
const supa = spawn(process.execPath,[fileURLToPath(new URL('fake-supabase-server.mjs',dir))],{env:process.env,stdio:['ignore','pipe','inherit']});
const red = spawn(process.execPath,[fileURLToPath(new URL('fake-redis-sets-server.mjs',dir))],{env:process.env,stdio:['ignore','pipe','inherit']});
const post = (url, body) => fetch(url,{method:'POST',body:JSON.stringify(body||{})}).then(r=>r.json());
try {
  await Promise.all([once(supa.stdout,'data'), once(red.stdout,'data')]);
  const {default:handler}=await import('../../api/kv.js');
  async function call(body) {
    const res={code:200,status(c){this.code=c;return this;},json(b){this.body=b;return this;},setHeader(){}};
    await handler({method:'POST',body,headers:{},socket:{remoteAddress:'10.0.0.9'}},res);return res;
  }
  const check = await call({action:'check'});
  assert.equal(check.body.backend,'supabase+redis','o teste precisa do modo principal + cópia');

  const keys = Array.from({length:18},(_,i)=>`teste:chave:${i}`);
  for (const k of keys) assert.equal((await call({action:'set',key:k,value:'v-'+k})).code,200);
  await call({action:'get',key:keys[0]}); // aquece a instância (cópia pronta, pendências conferidas)

  // 1) economia: 20 leituras soltas + 1 lote de 18 chaves
  await post('http://localhost:8972/__zerar');
  for (let i=0;i<20;i++) assert.equal((await call({action:'get',key:keys[i%keys.length]})).body.value,'v-'+keys[i%keys.length]);
  const lote = await call({action:'mget',keys});
  assert.equal(Object.keys(lote.body.values).length,18);
  const stats = await (await fetch('http://localhost:8972/__stats')).json();
  console.log(`comandos do Redis para 20 leituras + 1 lote de 18 chaves: ${stats.total}`, JSON.stringify(stats.porComando));
  assert.ok(stats.total <= 5, `leituras de valores que não mudaram não devem gastar Redis (gastou ${stats.total})`);

  // 2) um valor mudado por outra instância é atualizado na cópia na próxima leitura
  await fetch('http://localhost:8971/rest/v1/kv_store?key=eq.teste:chave:3',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({value:'mudou-por-fora'})});
  assert.equal((await call({action:'get',key:'teste:chave:3'})).body.value,'mudou-por-fora');
  const copia = await post('http://localhost:8972/pipeline',[['GET','teste:chave:3']]);
  assert.equal(copia[0].result,'mudou-por-fora','a cópia acompanha o valor novo');

  // 3) queda do Supabase: grava só na cópia e marca como pendente
  await post('http://localhost:8971/__falhar',{on:true});
  assert.equal((await call({action:'set',key:'nudge:matutino:Ana',value:'feito-na-queda',auth:'fake-teacher'})).code,200);
  assert.equal((await call({action:'get',key:'nudge:matutino:Ana'})).body.value,'feito-na-queda','lê da cópia durante a queda');

  // 4) Supabase volta: a primeira leitura devolve o valor da queda ao Supabase e limpa a pendência
  await post('http://localhost:8971/__falhar',{on:false});
  assert.equal((await call({action:'get',key:'nudge:matutino:Ana'})).body.value,'feito-na-queda');
  const noSupabase = await (await fetch('http://localhost:8971/rest/v1/kv_store?select=value&key=eq.nudge:matutino:Ana')).json();
  assert.equal(noSupabase[0]?.value,'feito-na-queda','o que foi gravado na queda voltou para o Supabase');
  const pend = await post('http://localhost:8972/pipeline',[['SCARD','__aula_csharp_failover_dirty__']]);
  assert.equal(pend[0].result,0,'nenhuma pendência sobrando');

  // 5) contadores do limite de requisições não são espelhados a cada requisição (o de leitura nasceu
  // depois da cópia inicial completa, então nunca deveria aparecer no Redis)
  const rl = await post('http://localhost:8972/pipeline',[['KEYS','ratelimit:kvget*']]);
  assert.deepEqual(rl[0].result,[],'ratelimit:kvget fica só no banco principal');
  console.log('cópia no Redis: economia de comandos e recuperação depois da queda ok.');
} finally { supa.kill(); red.kill(); }
