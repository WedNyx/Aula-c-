import assert from 'node:assert/strict';

for (const key of ['KV_REST_API_URL','KV_REST_API_TOKEN','UPSTASH_REDIS_REST_URL','UPSTASH_REDIS_REST_TOKEN','SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','DATABASE_URL','DATABASE_PASSWORD']) process.env[key]='';
process.env.GEMINI_API_KEY='fake-gemini';
process.env.GEMINI_MODEL='gemini-test';
process.env.NVIDIA_API_KEY='fake-nvidia';
process.env.NVIDIA_MODEL='nvidia-test';
process.env.ANTHROPIC_API_KEY='';

const originalFetch=globalThis.fetch;
let calls=[],failGemini=false;
globalThis.fetch=async (url,options)=>{
  const provider=url.includes('generativelanguage.googleapis.com')?'gemini':url.includes('nvidia.com')?'nvidia':null;
  assert.ok(provider,`Chamada inesperada: ${url}`);calls.push(provider);
  if(provider==='gemini'){
    assert.equal(options.headers['x-goog-api-key'],'fake-gemini');
    assert.match(url,failGemini?/models\/gemini-[^:]+:generateContent$/:/gemini-test:generateContent$/);
    if(failGemini)return{ok:false,status:503,json:async()=>({error:{message:'indisponível'}})};
    return{ok:true,status:200,json:async()=>({candidates:[{content:{parts:[{text:'Resposta Gemini'}]}}]})};
  }
  return{ok:true,status:200,json:async()=>({choices:[{message:{content:'Resposta reserva'}}]})};
};
function response(){return{code:200,status(code){this.code=code;return this},json(body){this.body=body;return this}}}
async function request(handler,method='POST'){calls=[];const res=response();await handler({method,body:{prompt:'Teste'},headers:{},socket:{}},res);return res}

try{
  const{default:handler}=await import('../../api/claude.js?gemini-primary');
  const status=await request(handler,'GET');
  assert.equal(status.body.provider,'gemini');assert.equal(status.body.hasGemini,true);
  assert.equal((await request(handler)).body.content[0].text,'Resposta Gemini');assert.deepEqual(calls,['gemini']);
  failGemini=true;
  assert.equal((await request(handler)).body.content[0].text,'Resposta reserva');assert.deepEqual(calls,['gemini','gemini','gemini','nvidia']);
  
  // Modelo aposentado (404) ou sem cota (429): a mesma chamada passa para o próximo modelo do Gemini.
  let corpos=[];const respostas={};
  globalThis.fetch=async(url,options)=>{
    const body=JSON.parse(options.body);
    if(url.includes('anthropic.com')){corpos.push(['anthropic',body]);return{ok:true,status:200,json:async()=>({content:[{type:'text',text:'Resposta Anthropic'}]})}}
    const modelo=url.match(/models\/([^:]+):/)[1];corpos.push([modelo,body]);
    const erro=respostas[modelo];
    if(erro==='thinking'&&!body.generationConfig.thinkingConfig)return{ok:true,status:200,json:async()=>({candidates:[{content:{parts:[{text:'sem raciocínio'}]}}]})};
    if(erro)return{ok:false,status:erro==='thinking'?400:erro,json:async()=>({error:{message:erro==='thinking'?'Thinking level is not supported':'erro '+erro}})};
    return{ok:true,status:200,json:async()=>({candidates:[{content:{parts:[{text:'pensando',thought:true},{text:'Resposta '+modelo}]}}]})};
  };
  const modelos=()=>corpos.map(c=>c[0]);
  const pede=async(h,body={})=>{corpos=[];const res=response();await h({method:'POST',body:{prompt:'Teste',...body},headers:{},socket:{}},res);return res};
  process.env.GEMINI_MODEL='gemini-2.5-flash';process.env.NVIDIA_API_KEY='';process.env.ANTHROPIC_API_KEY='fake-anthropic';
  respostas['gemini-2.5-flash']=404;
  const{default:fila}=await import('../../api/claude.js?gemini-fila');
  assert.equal((await pede(fila,{provider:'gemini',temperature:0})).body.content[0].text,'Resposta gemini-3.5-flash-lite');
  assert.deepEqual(modelos(),['gemini-2.5-flash','gemini-3.5-flash-lite']);
  assert.equal(corpos[0][1].generationConfig.temperature,0);assert.equal(corpos[0][1].generationConfig.thinkingConfig,undefined);
  assert.equal(corpos[1][1].generationConfig.temperature,undefined);assert.equal(corpos[1][1].generationConfig.thinkingConfig.thinkingLevel,'low');
  assert.equal((await request(fila,'GET')).body.geminiModel,'gemini-3.5-flash-lite');
  await pede(fila);assert.deepEqual(modelos(),['gemini-3.5-flash-lite'],'não insiste no modelo aposentado');
  respostas['gemini-3.5-flash-lite']=429;
  assert.equal((await pede(fila)).body.content[0].text,'Resposta gemini-3.8-flash');
  respostas['gemini-3.5-flash-lite']='thinking';
  assert.equal((await pede(fila)).body.content[0].text,'sem raciocínio');
  // chave inválida não adianta tentar em outro modelo: vai direto para a reserva
  respostas['gemini-3.5-flash-lite']=403;
  assert.equal((await pede(fila,{temperature:0})).body.content[0].text,'Resposta Anthropic');
  assert.deepEqual(modelos(),['gemini-3.5-flash-lite','anthropic']);
  assert.equal('temperature' in corpos[1][1],false,'o modelo da Anthropic recusa temperature');
  console.log('Gemini principal e fallback para Nemotron: aprovados.');
}finally{globalThis.fetch=originalFetch}
