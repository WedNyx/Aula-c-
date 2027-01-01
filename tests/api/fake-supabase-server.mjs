// Supabase falso (só o pedaço da API REST/PostgREST que o api/kv.js usa na tabela kv_store), para
// testar o modo "Supabase principal + Redis de cópia" sem banco de verdade.
// Como o de verdade, devolve no máximo 1.000 linhas por consulta. GET /__stats diz quantos bytes
// saíram do banco (o que conta na cota); POST /__zerar zera essa conta.
// POST /__falhar {"on":true|false} simula o Supabase fora do ar (toda chamada REST vira 503, que a
// biblioteca tenta de novo por ~7s; {"on":true,"codigo":500} falha na hora).
import http from 'node:http';

const rows = new Map(); // key -> { key, value, updated_at }
let fora = false, codigoFora = 503;
let bytesLidos = 0, consultas = 0;
const MAX_LINHAS = 1000;

function filtros(url) {
  const f = [];
  for (const [col, raw] of url.searchParams) {
    if (['select', 'limit', 'on_conflict', 'columns', 'order'].includes(col)) continue;
    const nega = raw.startsWith('not.');
    const resto = nega ? raw.slice(4) : raw;
    const i = resto.indexOf('.');
    f.push({ col, nega, op: resto.slice(0, i), val: resto.slice(i + 1) });
  }
  return f;
}
function bate(row, f) {
  return f.every(({ col, nega, op, val }) => {
    const v = row[col] ?? null;
    let ok = false;
    if (op === 'eq') ok = v === val;
    if (op === 'gt') ok = typeof v === 'string' && v > val;
    if (op === 'like') { const [pre, fim = ''] = val.split(/[%*]/); ok = typeof v === 'string' && v.startsWith(pre) && v.endsWith(fim); }
    if (op === 'in') ok = [...val.slice(1, -1).matchAll(/"((?:[^"\\]|\\.)*)"|([^,]+)/g)].some(m => (m[1] ?? m[2]) === v);
    if (op === 'is') ok = v === null;
    return nega ? !ok : ok;
  });
}
function projeta(row, select) {
  if (!select || select === '*') return row;
  return Object.fromEntries(select.split(',').map(c => c.trim()).map(c => [c, row[c] ?? null]));
}

const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', c => body += c);
  req.on('end', () => {
    const url = new URL(req.url, 'http://x');
    const json = (code, data) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(data === undefined ? '' : JSON.stringify(data)); };
    if (url.pathname === '/__falhar') { const p = JSON.parse(body || '{}'); fora = !!p.on; codigoFora = p.codigo || 503; return json(200, { fora }); }
    if (url.pathname === '/__stats') return json(200, { bytesLidos, consultas });
    if (url.pathname === '/__zerar') { bytesLidos = 0; consultas = 0; return json(200, { ok: true }); }
    if (!url.pathname.startsWith('/rest/v1/kv_store')) return json(404, { message: 'not found' });
    if (fora) return json(codigoFora, { message: 'supabase fora do ar (simulado)' });
    const f = filtros(url);
    const select = url.searchParams.get('select');
    const prefer = String(req.headers.prefer || '');
    const devolve = prefer.includes('return=representation');
    const umObjeto = String(req.headers.accept || '').includes('vnd.pgrst.object');
    if (req.method === 'GET' || req.method === 'HEAD') {
      let out = [...rows.values()].filter(r => bate(r, f));
      if (url.searchParams.get('order')?.startsWith('key')) out.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
      out = out.slice(0, Math.min(Number(url.searchParams.get('limit')) || MAX_LINHAS, MAX_LINHAS)).map(r => projeta(r, select));
      bytesLidos += Buffer.byteLength(JSON.stringify(out)); consultas++;
      if (umObjeto) return out.length === 1 ? json(200, out[0]) : json(406, { code: 'PGRST116', message: 'nenhuma linha' });
      return json(200, out);
    }
    if (req.method === 'POST') {
      const novos = [].concat(JSON.parse(body));
      const upsert = prefer.includes('resolution=merge-duplicates');
      for (const n of novos) {
        if (rows.has(n.key) && !upsert) return json(409, { code: '23505', message: 'duplicate key value violates unique constraint' });
        rows.set(n.key, { ...rows.get(n.key), ...n });
      }
      return json(201, devolve ? novos.map(n => projeta(rows.get(n.key), select)) : undefined);
    }
    if (req.method === 'PATCH') {
      const patch = JSON.parse(body); const feitos = [];
      for (const r of rows.values()) if (bate(r, f)) { Object.assign(r, patch); feitos.push(projeta(r, select)); }
      return json(200, devolve ? feitos : undefined);
    }
    if (req.method === 'DELETE') {
      const feitos = [];
      for (const r of [...rows.values()]) if (bate(r, f)) { rows.delete(r.key); feitos.push(projeta(r, select)); }
      return json(200, devolve ? feitos : undefined);
    }
    json(405, { message: 'método não suportado' });
  });
});
const PORT = Number(process.env.FAKE_SUPABASE_PORT || 8971);
server.listen(PORT, () => console.log(`fake supabase on :${PORT}`));
