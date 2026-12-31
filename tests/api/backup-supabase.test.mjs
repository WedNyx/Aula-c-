// Backup automático no banco de verdade (Supabase): tem que copiar TODAS as chaves, mesmo com mais de
// 1.000 linhas (o Supabase corta a resposta em 1.000 sem avisar), e não pode reler os backups antigos,
// que são quase uma cópia do banco cada um e gastavam a cota do plano grátis.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

for (const k of ['AULAC_URL','AULAC_SECRET_KEY','SUPABASE_SECRET_KEY','SUPABASE_SERVICE_KEY','DATABASE_URL','DATABASE_PASSWORD','KV_REST_API_URL','KV_REST_API_TOKEN','UPSTASH_REDIS_REST_URL','UPSTASH_REDIS_REST_TOKEN','FIREBASE_SERVICE_ACCOUNT_JSON','DATABASE_PRIMARY']) process.env[k]='';
const comCopia = process.argv.includes('--com-copia');
const [PS, PR] = [8973, 8974];
Object.assign(process.env,{ SUPABASE_URL:`http://localhost:${PS}`, SUPABASE_SERVICE_ROLE_KEY:'fake', TEACHER_PASSWORD:'fake-teacher', CRON_SECRET:'cron-fake', FAKE_SUPABASE_PORT:String(PS), FAKE_REDIS_PORT:String(PR) });
if (comCopia) Object.assign(process.env,{ KV_REST_API_URL:`http://localhost:${PR}`, KV_REST_API_TOKEN:'fake' });
const sobe = nome => spawn(process.execPath,[fileURLToPath(new URL(nome,import.meta.url))],{env:process.env,stdio:['ignore','pipe','inherit']});
const supa = sobe('fake-supabase-server.mjs'), red = sobe('fake-redis-sets-server.mjs');
const base = `http://localhost:${PS}`;
const linhas = novas => fetch(`${base}/rest/v1/kv_store`,{method:'POST',headers:{Prefer:'resolution=merge-duplicates'},body:JSON.stringify(novas)});
const le = async key => (await (await fetch(`${base}/rest/v1/kv_store?select=value&key=eq.${encodeURIComponent(key)}`)).json())[0]?.value;
const zera = () => fetch(`${base}/__zerar`,{method:'POST'});
const stats = async () => (await fetch(`${base}/__stats`)).json();
try {
  await Promise.all([once(supa.stdout,'data'), once(red.stdout,'data')]);
  const {default:backup}=await import('../../api/backup.js');
  const {default:kv}=await import('../../api/kv.js');
  const chama = async (handler, req) => {
    const res={code:200,status(c){this.code=c;return this;},json(b){this.body=b;return this;},setHeader(){}};
    await handler({method:'POST',body:{},query:{},headers:{},socket:{remoteAddress:'10.0.0.9'},...req},res);return res;
  };
  const cron = () => chama(backup,{method:'GET',headers:{authorization:'Bearer cron-fake'}});
  const lista = async () => (await chama(backup,{method:'GET',query:{list:'1',auth:'fake-teacher'}})).body.backups;

  // turma inventada: 1.350 chaves (duas páginas), contadores técnicos e 14 backups antigos grandes
  const TOTAL = 1350;
  const dados = Array.from({length:TOTAL},(_,i)=>({key:`teste:${String(i).padStart(5,'0')}`,value:`valor-${i}-`+'x'.repeat(200)}));
  const antigo = JSON.stringify(Object.fromEntries(dados.map(d=>[d.key,d.value])));
  const antigos = Array.from({length:14},(_,i)=>({key:`backup:2026-01-${String(i+1).padStart(2,'0')}T03:00:00.000Z`,value:antigo}));
  for (let i=0;i<TOTAL;i+=500) await linhas(dados.slice(i,i+500));
  await linhas(antigos);
  await linhas([{key:'ratelimit:kvget:1.2.3.4',value:'{}'},{key:'loginfail:teacher:1.2.3.4',value:'{}'},{key:'errorlog:recent',value:'[]'},{key:'student-summary:x:y',value:'{}'},{key:'ai:health',value:'{}'}]);
  if (comCopia) await chama(kv,{body:{action:'get',key:'teste:00000'}}); // faz a cópia inicial antes de medir

  await zera();
  const feito = (await cron()).body;
  const gasto = await stats();
  const tamanhoDados = Buffer.byteLength(antigo);
  console.log(`dados da turma: ${(tamanhoDados/1024).toFixed(0)} KB | lido do banco no backup: ${(gasto.bytesLidos/1024).toFixed(0)} KB em ${gasto.consultas} consultas`);
  assert.equal(feito.ok,true,JSON.stringify(feito));
  assert.equal(feito.keys,TOTAL,'o backup tem que levar todas as chaves, não só as 1.000 primeiras');
  const copia = JSON.parse(await le(feito.key));
  assert.deepEqual(copia,Object.fromEntries(dados.map(d=>[d.key,d.value])),'a cópia guardada é igual aos dados, sem chaves técnicas nem backups antigos');
  assert.ok(gasto.bytesLidos < tamanhoDados*1.5,`o backup só pode ler os dados da turma uma vez (leu ${gasto.bytesLidos} de ${tamanhoDados})`);

  // rotação: ficam 14, some o mais antigo e só ele
  assert.equal(feito.deleted,1);
  assert.equal(await le(antigos[0].key),undefined,'o mais antigo foi apagado');
  assert.equal(await le(antigos[1].key),antigo,'o segundo mais antigo continua inteiro');

  // lista do painel: sem reler os backups; o novo mostra o tamanho, os de antes da ficha não
  await zera();
  const l = await lista();
  assert.equal(l.length,14);
  assert.equal(l[0].key,feito.key,'o mais novo vem primeiro');
  assert.equal(l[0].size,(await le(feito.key)).length);
  assert.equal(l[13].size,null);
  await zera(); await lista();
  assert.ok((await stats()).bytesLidos < 5000,'abrir a lista não pode ler o conteúdo dos backups');

  // a ficha não cresce sem fim e não é legível nem alterável sem a senha do professor
  for (let i=0;i<15;i++) { await cron(); await new Promise(r=>setTimeout(r,3)); }
  const ficha = JSON.parse(await le('backupinfo:recent'));
  assert.equal(Object.keys(ficha).length,14);
  assert.ok((await lista()).every(b=>b.size>0));
  for (const action of ['get','set','delete']) assert.equal((await chama(kv,{body:{action,key:'backupinfo:recent',value:'{}'}})).code,403,`${action} da ficha sem senha`);
  assert.notEqual(await le('backupinfo:recent'),'{}');

  // botão "Baixar backup completo": todas as chaves da turma, sem as 14 cópias automáticas
  const baixado = (await chama(kv,{body:{action:'list_with_values',prefix:'',auth:'fake-teacher'}})).body.items;
  assert.equal(baixado.filter(i=>i.key.startsWith('teste:')).length,TOTAL);
  assert.ok(!baixado.some(i=>/^backup/.test(i.key)),'as cópias automáticas não entram no arquivo baixado');

  // exatamente uma página cheia: não perde nem repete ninguém
  await linhas(Array.from({length:1000},(_,i)=>({key:`duel:pagina:${String(i).padStart(4,'0')}`,value:'{}'})));
  const mil = (await chama(kv,{body:{action:'list_with_values',prefix:'duel:pagina:'}})).body.items;
  assert.equal(new Set(mil.map(i=>i.key)).size,1000); assert.equal(mil.length,1000);

  if (comCopia) {
    // Supabase fora do ar: o backup sai da cópia, também completo
    await fetch(`${base}/__falhar`,{method:'POST',body:'{"on":true,"codigo":500}'});
    const naQueda = (await cron()).body;
    assert.equal(naQueda.ok,true,JSON.stringify(naQueda));
    assert.equal(naQueda.keys,TOTAL+1000);
    assert.equal((await lista())[0].key,naQueda.key);
    await fetch(`${base}/__falhar`,{method:'POST',body:'{"on":false}'});
  }
  console.log(`✅ backup no Supabase${comCopia?' com cópia no Redis':''}: completo e sem reler os antigos`);
} finally { supa.kill(); red.kill(); }
if (!comCopia) {
  // repete tudo no modo "Supabase principal + cópia no Redis"
  const p = spawn(process.execPath,[fileURLToPath(import.meta.url),'--com-copia'],{stdio:'inherit'});
  const [code] = await once(p,'exit');
  process.exit(code ?? 1);
}
process.exit(0);
