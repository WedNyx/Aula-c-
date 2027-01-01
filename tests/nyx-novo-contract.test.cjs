// O Nyx novo: todos os itens da loja têm desenho, as imagens existem e cada momento tem a reação certa.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const le = f => fs.readFileSync(f, 'utf8');
const loja = le('src/components/NyxRobot.jsx'), vivo = le('src/components/NyxVivo.jsx'), app = le('src/App.jsx'), skins = le('src/nyx/skins.js'), itens = le('src/nyx/acessorios.js'), poses = le('src/nyx/poses.js');

const lista = [...loja.matchAll(/\{ id:"(\w+)",[^}]*?slot:"(\w+)"/g)].map(m => [m[1], m[2]]);
assert.ok(lista.length >= 59, `esperava ao menos 59 itens na loja, achei ${lista.length}`);
for (const [id, lugar] of lista) {
  if (lugar === 'skin') { assert.ok(new RegExp(`\\b${id}\\b`).test(skins), `a skin ${id} precisa existir no Nyx novo`); continue; }
  if (id === 'capaHeroi') { assert.ok(itens.includes('capaHeroi'), 'a capa é desenhada por código'); continue; }
  assert.ok(fs.existsSync(`public/nyx/itens/${id}.webp`), `falta a imagem de ${id}`);
  assert.ok(new RegExp(`\\b${id}: ?\\[`).test(itens), `falta a medida de ${id}`);
}
console.log(`✓ ${lista.length} itens da loja têm desenho no Nyx novo`);

for (const [, pose] of poses.matchAll(/^  (\w+): \{/gm)) assert.ok(fs.existsSync(`public/nyx/${pose}.webp`), `falta a imagem da pose ${pose}`);
assert.ok(fs.existsSync('public/nyx/retrato.webp'), 'o retrato aparece enquanto a animação carrega');
console.log('✓ todas as poses têm imagem');

assert.match(vivo, /prefers-reduced-motion: reduce/); assert.match(vivo, /querySelector\("\.calm"\)/);
assert.match(vivo, /lazy\(\(\) => import\("\.\/NyxPrismaOrbital\.jsx"\)/, 'sem placa de vídeo volta ao desenho antigo');
assert.match(vivo, /aviso && st !== "idle" \? G\.skinPropria/, 'com humor ativo, o aviso dá lugar à skin do aluno');
console.log('✓ modo calmo, computador sem placa de vídeo e avisos');

assert.match(app, /reacao=\{reacaoDaNota\(examScore/); assert.match(le('src/components/ErrorUI.jsx'), /reacao=\{reacaoDaNota\(score\)\}/);
(async () => {
  const { reacaoDaNota } = await import('data:text/javascript,' + encodeURIComponent(le('src/nyx/nota.js')));
  assert.deepEqual([100, 90, 75, 74, 60, 59, 0].map(n => reacaoDaNota(n)), ['superfeliz', 'comemorar', 'comemorar', 'sorrir', 'sorrir', 'triste', 'triste']);
  assert.equal(reacaoDaNota(50, 50), 'superfeliz', 'prova de 5 questões vale 50'); assert.equal(reacaoDaNota(20, 50), 'triste'); assert.equal(reacaoDaNota(0, 0), 'triste');
  console.log('✓ a reação acompanha a nota');

  // toda reação pedida por uma tela precisa existir de verdade (um comentário no meio da linha já apagou uma)
  const { REACOES, posicao } = await import('data:text/javascript,' + encodeURIComponent(le('src/nyx/movimento.js')));
  const tudo = fs.readdirSync('src/components').map(f => 'src/components/' + f).concat('src/App.jsx').map(le).join('\n');
  // os personagens dos alunos têm reações próprias: são conferidos à parte
  const { REACOES: DOS_PERSONAGENS } = await import('data:text/javascript,' + encodeURIComponent(le('src/personagens/lista.js')));
  const conhecidas = new Set((Array.isArray(DOS_PERSONAGENS) ? DOS_PERSONAGENS : Object.keys(DOS_PERSONAGENS)).map(r => r.id ?? r)), personagem = /<PersonagemAnimado\b[^]*?\/>/g;
  for (const [tela] of tudo.matchAll(personagem)) for (const [, r] of tela.matchAll(/[?:=]\s*"([a-z]+)"/gi)) if (!/===?\s*$/.test(tela.slice(0, tela.indexOf(`"${r}"`)))) assert.ok(conhecidas.has(r), `o personagem não tem a reação ${r}`);
  const telas = tudo.replace(personagem, '');
  const usadas = new Set(['superfeliz', 'comemorar', 'sorrir', 'triste', 'analisar', 'preocupar', 'cochilar', 'girar', 'tonto', 'coracao']);
  for (const [, trecho] of telas.matchAll(/reacao=(\{[^}]*\}|"\w+")/g)) for (const [, r] of trecho.matchAll(/"([a-z]+)"/g)) usadas.add(r);
  for (const r of usadas) { assert.ok(REACOES[r]?.dura > 0, `a reação ${r} não existe`); }
  assert.equal(posicao('sorrir', 1, 1).rosto, 'sorrindo');
  assert.match(vivo, /sorrir: \["parado", "sorrindo"\]/, 'no modo calmo ele também sorri');
  assert.match(vivo, /<NyxPrismaOrbital [^>]*gear=\{\{ \.\.\.G, skin \}\}/, 'sem placa de vídeo, a skin do aluno continua no lugar do aviso');
  console.log(`✓ as ${usadas.size} reações usadas nas telas existem`);

  const quiz = le('src/lib/quiz.js'), corte = quiz.slice(quiz.indexOf('export const quizPrimeiros')).split('\n')[0];
  const { quizPrimeiros } = await import('data:text/javascript,' + encodeURIComponent(corte));
  const p = (name, total) => ({ name, total });
  assert.deepEqual(quizPrimeiros([p('A', 9), p('B', 9), p('C', 3)]), ['A', 'B']); assert.deepEqual(quizPrimeiros([p('A', 0), p('B', 0)]), []); assert.deepEqual(quizPrimeiros([]), []);
  console.log('✓ empate no quiz comemora com todos, e turma zerada com ninguém');
})().catch(e => { console.error(e.message); process.exit(1); });
