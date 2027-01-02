const assert = require('node:assert/strict'), fs = require('node:fs');
const le = f => fs.readFileSync(f, 'utf8');
const app = le('src/App.jsx'), modais = le('src/components/LearningModals.jsx'), kv = le('api/kv.js'), vercel = le('vercel.json');
// Spotify saiu do site (só resta o texto das versões antigas em releases.js)
for (const f of ['src/App.jsx', 'src/components/StudentMusicHub.jsx', 'src/components/ClassMusicSettings.jsx', 'src/components/Musicas.jsx', 'src/components/PlayerMusica.jsx', 'src/components/TourOverlay.jsx', 'src/lib/musicSearch.js', 'api/music-search.js', 'api/kv.js', 'vercel.json', '.env.local.example'])
  assert.doesNotMatch(le(f).replace(/\/\/ músicas antigas do Spotify.*/g, ''), /spotify/i, f);
// o player fica fora das telas, para o som não parar ao trocar de página
assert.match(app, /<StudentView [\s\S]*?\/><PlayerMusica\/><\/>/); assert.match(app, /<TeacherView [^>]*\/><PlayerMusica\/>/);
// botão em todo resumo: o da aula, o da revisão da prova, o caderno e o estudo do chefão
assert.equal(app.match(/<BotaoTocarMusica \/>/g).length, 2); assert.equal(modais.match(/<BotaoTocarMusica \/>/g).length, 2);
assert.match(app, /suspenderMusica\(emProva \? "prova"/);
// sem estas liberações a capa e o vídeo só falhariam no site publicado
assert.match(vercel, /img-src [^;]*https:\/\/i\.ytimg\.com/); assert.match(vercel, /frame-src https:\/\/www\.youtube-nocookie\.com/);
for (const lista of ['SET', 'DELETE']) assert.match(kv, new RegExp(`${lista}_PROTECTED_PREFIXES = \\[[^\\]]*'musiclock:'`));
console.log('Música: só YouTube, player fora das telas, botão em todo resumo e bloqueio protegido por senha.');
