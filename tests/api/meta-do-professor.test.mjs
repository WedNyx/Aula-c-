// Configurações do professor: um salvamento nunca apaga o que outra pessoa mudou no meio tempo.
import assert from 'node:assert/strict';

const CHAVE = 'teachermeta:main';
const server = new Map();
let offline = false;
globalThis.fetch = async (_url, opts) => {
  if (offline) throw new Error('sem rede');
  const body = JSON.parse(opts.body);
  await new Promise(r => setTimeout(r, 5));
  const reply = v => ({ ok: true, json: async () => v });
  if (body.action === 'set') { server.set(body.key, body.value); return reply({ ok: true }); }
  return reply({ value: server.get(body.key) ?? null });
};
const guardar = m => server.set(CHAVE, JSON.stringify(m));
const salvo = () => JSON.parse(server.get(CHAVE));
const { mesclar } = await import('../../src/lib/mesclar.ts');
const { lerMetaDoPainel, adotarMetaDoPainel, saveTeacherMeta } = await import('../../src/storage.js');

// ── a junção ──
const f = id => ({ id, title: id });
assert.deepEqual(mesclar({ a: 1, b: 1 }, { a: 2, b: 1 }, { a: 1, b: 3 }), { a: 2, b: 3 });
assert.deepEqual(mesclar({ l: [f('x')] }, { l: [f('x'), f('eu')] }, { l: [f('x'), f('ele')] }).l.map(t => t.id), ['x', 'eu', 'ele']);
assert.deepEqual(mesclar([f('x'), f('y')], [f('y')], [f('x'), f('y'), f('z')]).map(t => t.id), ['y', 'z'], 'o que eu tirei continua fora');
assert.deepEqual(mesclar([f('x'), f('y')], [f('x'), f('y'), f('n')], [f('y')]).map(t => t.id), ['y', 'n'], 'o que o outro tirou não volta');
assert.deepEqual(mesclar({ a: 1, r: { m: 'x' } }, { a: 1, r: { m: null } }, { a: 1, r: { m: 'x', v: 'y' } }), { a: 1, r: { m: null, v: 'y' } });
assert.deepEqual(mesclar({ a: 1, b: 2 }, { b: 2 }, { a: 1, b: 2 }), { b: 2 });

// ── aluno põe música com o painel aberto; depois o professor salva outra coisa ──
const inicio = { city: 'Sobradinho', classDays: ['2026-12-01'], contentNames: {}, musicSettings: { matutino: { enabled: true, tracks: [f('a')] } } };
guardar(inicio);
let meta = await lerMetaDoPainel(); adotarMetaDoPainel(meta);
guardar({ ...inicio, musicSettings: { matutino: { enabled: true, tracks: [f('a'), f('do-aluno')] } } });
meta = { ...meta, classDays: [...meta.classDays, '2026-12-02'] };
assert.equal(await saveTeacherMeta(meta, 'x'), true);
assert.deepEqual(salvo().musicSettings.matutino.tracks.map(t => t.id), ['a', 'do-aluno'], 'a música do aluno não some');
assert.deepEqual(salvo().classDays, ['2026-12-01', '2026-12-02']);
// a música continua lá nos salvamentos seguintes, e dois ao mesmo tempo não se atropelam
const m1 = { ...meta, allowWeekend: true }, m2 = { ...m1, resourceLinks: { matutino: [f('site')] } };
assert.deepEqual(await Promise.all([saveTeacherMeta(m1, 'x'), saveTeacherMeta(m2, 'x')]), [true, true]);
assert.equal(salvo().musicSettings.matutino.tracks.length, 2);
assert.ok(salvo().allowWeekend && salvo().resourceLinks.matutino.length === 1);

// ── falhou um salvamento: avisa, e o próximo leva as duas mudanças ──
offline = true;
const m3 = { ...m2, city: 'Gama' };
assert.equal(await saveTeacherMeta(m3, 'x'), false);
assert.equal(await lerMetaDoPainel(), null, 'sem conexão não vira configuração vazia');
offline = false;
assert.equal(await saveTeacherMeta({ ...m3, allowWeekend: false }, 'x'), true);
assert.equal(salvo().city, 'Gama'); assert.equal(salvo().allowWeekend, false); assert.equal(salvo().musicSettings.matutino.tracks.length, 2);

console.log('✅ Configurações do professor: nenhum salvamento apaga o do outro');
