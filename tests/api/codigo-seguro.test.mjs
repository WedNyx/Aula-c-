// O código do aluno não pode sumir: qual versão vale quando dois computadores salvam, versões
// anteriores guardadas, e gravação só do código sem mexer em pontos, notas e presença.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
for (const k of ['SUPABASE_URL','SUPABASE_SERVICE_KEY','SUPABASE_SERVICE_ROLE_KEY','DATABASE_URL','DATABASE_PASSWORD','UPSTASH_REDIS_REST_URL','UPSTASH_REDIS_REST_TOKEN']) delete process.env[k];
process.env.KV_REST_API_URL='http://localhost:8973';
process.env.KV_REST_API_TOKEN='fake';
process.env.TEACHER_PASSWORD='fake-teacher';
process.env.FAKE_REDIS_PORT='8973';
const server=spawn(process.execPath,[fileURLToPath(new URL('./fake-redis-server.mjs',import.meta.url))],{env:process.env,stdio:['ignore','pipe','inherit']});
try {
  await once(server.stdout,'data');
  const {default:handler}=await import('../../api/kv.js');
  const auth='fake-teacher';
  const call=async body=>{const res={code:200,status(c){this.code=c;return this;},json(b){this.body=b;return this;},setHeader(){}};await handler({method:'POST',body,headers:{},socket:{remoteAddress:'10.0.0.9'}},res);return res;};
  const key='student:matutino:Ficticio', vkey='versoes:matutino:Ficticio';
  const arq=code=>[{name:'Program.cs',code}];
  const le=async()=>JSON.parse((await call({action:'get',key})).body.value);
  const versoes=async()=>JSON.parse((await call({action:'get',key:vkey})).body.value||'[]').map(v=>v.files[0].code);
  const grande=Array.from({length:12},(_,i)=>`Console.WriteLine("linha ${i}");`).join('\n');
  await call({action:'set',key,value:JSON.stringify({name:'Ficticio',shift:'matutino',nyxPoints:40,score:8,files:arq(grande),code:grande})});
  const base=(await le()).codeAt;
  assert.ok(base>0,'o servidor marca a versão do código');

  // só o código, sem tocar no resto; apagar linhas guarda a versão de antes
  let r=await call({action:'save_code',key,codigo:{files:arq('int x = 1;'),codeAge:0,codeBase:base}});
  assert.equal(r.code,200);
  let aluno=await le();
  assert.equal(aluno.files[0].code,'int x = 1;');
  assert.equal(aluno.nyxPoints,40); assert.equal(aluno.score,8);
  assert.deepEqual(await versoes(),[grande],'o código apagado ficou guardado');

  // computador A, parado há 5 min com a versão velha, reconecta: não passa por cima do B
  r=await call({action:'set',key,value:JSON.stringify({...aluno,nyxPoints:55,files:arq('codigo velho do A'),codeAge:300000,codeBase:base})});
  assert.equal(r.body.codigo.files[0].code,'int x = 1;','o A recebe de volta o código mais novo');
  aluno=await le();
  assert.equal(aluno.files[0].code,'int x = 1;'); assert.equal(aluno.nyxPoints,55,'o resto do perfil do A é salvo');
  assert.ok((await versoes()).includes('codigo velho do A'),'e o do A vai para as versões');

  // edição mais nova vence, mesmo sem conhecer a versão do servidor
  await new Promise(ok=>setTimeout(ok,30));
  r=await call({action:'save_code',key,codigo:{files:arq('int y = 2;'),codeAge:0,codeBase:base}});
  assert.equal((await le()).files[0].code,'int y = 2;'); assert.equal(r.body.codigo.files,undefined);

  // aba que não mexeu no código salva pontos sem desfazer o código
  await call({action:'set',key,value:JSON.stringify({...aluno,nyxPoints:60,codeAge:null,codeBase:base})});
  aluno=await le();
  assert.equal(aluno.files[0].code,'int y = 2;'); assert.equal(aluno.nyxPoints,60);
  assert.equal(aluno.codeAge,undefined); assert.equal(aluno.codeBase,undefined);

  // de carona na batida
  r=await call({action:'mget',keys:[key],codigo:{key,files:arq('int z = 3;'),codeAge:0,codeBase:aluno.codeAt}});
  assert.ok(r.body.codigo.at>aluno.codeAt); assert.equal(JSON.parse(r.body.values[key]).files[0].code,'int z = 3;','a resposta já traz o código novo');

  // professor corrigindo (sem idade) vence e guarda o de antes, mesmo curtinho; gravação inválida ou de perfil que não existe é recusada
  await call({action:'set',key,auth,value:JSON.stringify({...await le(),files:arq('// professor')})});
  assert.equal((await le()).files[0].code,'// professor');
  assert.equal((await versoes())[0],'int z = 3;');
  assert.equal((await le()).codeKeep,undefined);
  for (const codigo of [null,{files:[]},{files:[{code:5}]},{files:arq('x'.repeat(500000))}]) assert.equal((await call({action:'save_code',key,codigo})).code,409);
  assert.equal((await call({action:'save_code',key:'student:matutino:Ninguem',codigo:{files:arq('a')}})).code,409);
  assert.equal((await call({action:'save_code',key:'teachermeta:main',codigo:{files:arq('a')}})).code,409);
  assert.equal((await call({action:'get',key:'student:matutino:Ninguem'})).body.value,null,'perfil apagado não é recriado');

  // ninguém apaga nem troca as versões sem a senha; no máximo 15
  assert.equal((await call({action:'set',key:vkey,value:'[]'})).code,403);
  assert.equal((await call({action:'delete',key:vkey})).code,403);
  assert.equal((await call({action:'list_with_values',prefix:'versoes:'})).code,403);
  for (let i=0;i<20;i++) await call({action:'save_code',key,codigo:{files:arq(i%2?`curto ${i}`:grande+`\n// volta ${i}`),codeAge:0,codeBase:(await le()).codeAt}});
  const n=(await versoes()).length; assert.ok(n>5&&n<=15,`versões: ${n}`);

  // apagar o aluno apaga as versões
  await call({action:'delete',key,auth});
  assert.equal((await call({action:'get',key:vkey})).body.value,null);
  await call({action:'set',key,value:JSON.stringify({name:'Ficticio',shift:'matutino',files:arq(grande)})});
  await call({action:'save_code',key,codigo:{files:arq('a b c'),codeAge:0,codeBase:0}});
  await call({action:'delete_by_prefix',prefix:'student:matutino:',auth});
  assert.equal((await call({action:'get',key:vkey})).body.value,null);
  console.log('✓ código do aluno: versões, conflito entre computadores e gravação separada');
} finally { server.kill(); }
