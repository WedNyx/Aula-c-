// Um YouTube de mentira para os testes de música: responde às mesmas mensagens do player de verdade
// (protocolo do enablejsapi), sem internet. Também aplica na página a regra de segurança do
// vercel.json, porque foi ela que já impediu músicas de tocarem só no site publicado.
const fs = require('node:fs');
const faixas = ['Chuva no Terminal|Banda Ponto e Vírgula|3:42', 'Laço Infinito|Os Compiladores|4:05', 'Variável do Amor|Duo Console|2:58', 'Madrugada de Código|Lo-Fi da Carreta|61:20', 'Meu Primeiro Programa|Trio Main|3:15']
  .map((t, i) => { const [title, artist, duration] = t.split('|'); const externalId = `musica0000${i + 1}`; return { id: `youtube:${externalId}`, provider: 'youtube', externalId, title, artist, duration, url: `https://www.youtube.com/watch?v=${externalId}` }; });
const capa = n => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="hsl(${n * 67 + 190} 70% 42%)"/><stop offset="1" stop-color="hsl(${n * 67 + 260} 65% 20%)"/></linearGradient></defs><rect width="320" height="180" fill="url(#g)"/><circle cx="${90 + n * 30}" cy="86" r="46" fill="hsl(${n * 67 + 30} 85% 66%)"/><path d="M0 180 ${60 + n * 12} ${92 + n * 5} 150 150 230 ${80 + n * 9} 320 180z" fill="hsl(${n * 67 + 250} 50% 12%)"/></svg>`;
const quadro = `<!doctype html><body style="margin:0;background:#000"><img id="c" style="width:100%;height:100vh;object-fit:cover"><script>
const q=new URLSearchParams(location.search);let id=location.pathname.split('/').pop(),estado=-1,tempo=Number(q.get('start')||0),vol=100,ouve=false;
const diz=(event,info)=>ouve&&parent.postMessage(JSON.stringify({event,info,id:'musica'}),'*');
const muda=e=>{estado=window.__estado=e;diz('onStateChange',e);diz('infoDelivery',{playerState:e,currentTime:tempo,duration:200})};
const mostra=()=>{document.getElementById('c').src='https://i.ytimg.com/vi/'+id+'/mqdefault.jpg';window.__id=id};
const abre=(novo,t,toca)=>{id=novo;tempo=t||0;mostra();muda(-1);if(id==='proibido001'){diz('onError',150);return}setTimeout(()=>muda(toca?1:5),60)};
window.__fim=()=>{muda(0);diz('infoDelivery',{playerState:0,currentTime:200,duration:200})};
setInterval(()=>{if(estado===1){tempo+=.5;diz('infoDelivery',{currentTime:tempo,duration:200})}window.__estado=estado;window.__vol=vol},500);
addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.event==='listening'){ouve=true;diz('initialDelivery',{playerState:estado,currentTime:tempo,duration:200,volume:vol,videoData:{video_id:id,errorCode:window.__erro}});return}
const[a,b]=m.args||[];if(m.func==='loadVideoById')abre(a,b,true);else if(m.func==='cueVideoById')abre(a,b,false);else if(m.func==='playVideo')muda(1);else if(m.func==='pauseVideo'){if(estado!==-1)muda(2)}else if(m.func==='seekTo'){tempo=a;diz('infoDelivery',{currentTime:tempo,duration:200})}else if(m.func==='setVolume'){vol=a;window.__vol=a}});
mostra();setTimeout(()=>{if(id==='proibido001'){window.__erro='150';diz('onError',150)}else if(estado===-1)muda(q.get('autoplay')==='1'?1:5)},400);
</script>`;

async function ligarYouTube(page, { resultados = faixas } = {}) {
  const csp = JSON.parse(fs.readFileSync('vercel.json', 'utf8')).headers.flatMap(h => h.headers).find(h => h.key === 'Content-Security-Policy').value;
  const buscas = [], bloqueios = [];
  page.on('console', m => { if (/Content Security Policy/i.test(m.text())) bloqueios.push(m.text()); });
  await page.route('http://localhost:4173/', async route => { const r = await route.fetch(); await route.fulfill({ response: r, headers: { ...r.headers(), 'content-security-policy': csp } }); });
  await page.route('https://www.youtube-nocookie.com/**', route => route.fulfill({ contentType: 'text/html', body: quadro }));
  await page.route('https://i.ytimg.com/**', route => route.fulfill({ contentType: 'image/svg+xml', body: capa(Number(route.request().url().match(/musica0000(\d)/)?.[1] || 6)) }));
  await page.route('**/api/music-search', route => { const b = JSON.parse(route.request().postData()); buscas.push(b); return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ query: b.query, tracks: resultados }) }); });
  return { buscas, bloqueios, video: () => page.frames().find(f => f.url().startsWith('https://www.youtube-nocookie.com')) };
}
module.exports = { faixas, ligarYouTube };
