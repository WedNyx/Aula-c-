// Redis falso no formato REST do Upstash, com conjuntos (SADD/SREM/SISMEMBER/SMEMBERS/SCARD), o
// script de compare-and-set da cópia e um contador de comandos (GET /__stats, POST /__zerar) —
// usado para medir quantos comandos cada operação gasta.
import http from 'node:http';

const mem = new Map();
const sets = new Map();
let total = 0;
const porComando = {};
const set = k => { if (!sets.has(k)) sets.set(k, new Set()); return sets.get(k); };

const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', c => body += c);
  req.on('end', () => {
    const json = d => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(d)); };
    if (req.url === '/__stats') return json({ total, porComando });
    if (req.url === '/__zerar') { total = 0; for (const k in porComando) delete porComando[k]; return json({ ok: true }); }
    if (req.method !== 'POST' || req.url !== '/pipeline') { res.writeHead(404); res.end(); return; }
    const cmds = JSON.parse(body);
    json(cmds.map(([cmd, ...args]) => {
      total++; porComando[cmd] = (porComando[cmd] || 0) + 1;
      if (cmd === 'EVAL' && String(args[0]).includes('mirror-if-clean')) {
        const [, , key, dirtySet, value] = args;
        if (sets.get(dirtySet)?.has(key)) return { result: 0 };
        mem.set(key, value); return { result: 1 };
      }
      if (cmd === 'EVAL') {
        const [, , key, presence, expected, value] = args;
        if ((presence === 'missing' && !mem.has(key)) || (presence === 'present' && mem.get(key) === expected)) { mem.set(key, value); return { result: 1 }; }
        return { result: 0 };
      }
      if (cmd === 'SET') {
        const nx = args.includes('NX');
        if (nx && mem.has(args[0])) return { result: null };
        mem.set(args[0], args[1]); return { result: 'OK' };
      }
      if (cmd === 'GET') return { result: mem.has(args[0]) ? mem.get(args[0]) : null };
      if (cmd === 'DEL') { let n = 0; args.forEach(k => { if (mem.delete(k)) n++; sets.delete(k); }); return { result: n }; }
      if (cmd === 'KEYS') return { result: [...mem.keys()].filter(k => k.startsWith(args[0].replace('*', ''))) };
      if (cmd === 'MGET') return { result: args.map(k => mem.get(k) ?? null) };
      if (cmd === 'SADD') { const s = set(args[0]); let n = 0; args.slice(1).forEach(v => { if (!s.has(v)) { s.add(v); n++; } }); return { result: n }; }
      if (cmd === 'SREM') { const s = set(args[0]); let n = 0; args.slice(1).forEach(v => { if (s.delete(v)) n++; }); return { result: n }; }
      if (cmd === 'SISMEMBER') return { result: set(args[0]).has(args[1]) ? 1 : 0 };
      if (cmd === 'SMEMBERS') return { result: [...set(args[0])] };
      if (cmd === 'SCARD') return { result: set(args[0]).size };
      return { result: null };
    }));
  });
});
const PORT = Number(process.env.FAKE_REDIS_PORT || 8972);
server.listen(PORT, () => console.log(`fake redis on :${PORT}`));
