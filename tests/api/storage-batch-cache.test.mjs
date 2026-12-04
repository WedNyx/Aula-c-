// Um lote (mget) que saiu ANTES de um salvamento não pode guardar no cache o valor de antes:
// a próxima leitura tem que ir ao servidor e ver o valor salvo.
import assert from 'node:assert/strict';

const server = new Map([['k:a', 'antigo'], ['k:b', 'b1']]);
let gets = 0;
let releaseMget;
globalThis.fetch = async (_url, opts) => {
  const body = JSON.parse(opts.body);
  const reply = v => ({ ok: true, json: async () => v });
  if (body.action === 'mget') {
    const snapshot = Object.fromEntries(body.keys.map(k => [k, server.get(k) ?? null]));
    await new Promise(r => { releaseMget = r; }); // o lote "viaja" devagar
    return reply({ values: snapshot, denied: [] });
  }
  if (body.action === 'set') { server.set(body.key, body.value); return reply({ ok: true }); }
  if (body.action === 'get') { gets++; return reply({ value: server.get(body.key) ?? null }); }
  return reply({});
};

const storage = await import('../../src/storage.js');
const lote = storage.prefetchKeys(['k:a', 'k:b'], 13000);
await new Promise(r => setTimeout(r, 10));
// salvamento enquanto o lote está no caminho (passa pelo kvCall, que marca a gravação)
await storage.__kvForTests({ action: 'set', key: 'k:a', value: 'novo' });
releaseMget();
await lote;

gets = 0;
const a = await storage.__kvForTests({ action: 'get', key: 'k:a' });
assert.equal(a.value, 'novo', 'depois de salvar, a leitura não pode devolver o valor de antes do salvamento');
assert.equal(gets, 1, 'a chave salva foi buscada no servidor');
const b = await storage.__kvForTests({ action: 'get', key: 'k:b' });
assert.equal(b.value, 'b1');
assert.equal(gets, 1, 'a chave que não foi salva continua vindo do cache do lote');
console.log('✅ lote antigo não desfaz um salvamento feito enquanto ele viajava');
