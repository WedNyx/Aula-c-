// ── rede de segurança local: guarda o código do aluno no navegador (sem depender de internet),
// pra não perder o que ele estava escrevendo se a conexão cair ou o computador desligar ──
export interface CodeFile {
  name: string;
  code: string;
}
export interface CodeBackup {
  files: CodeFile[];
  at: number; // quando o aluno mexeu pela última vez (relógio deste computador)
  sujo?: boolean; // true = o servidor ainda não confirmou que recebeu este código
  base?: number; // versão do servidor em cima da qual ele estava escrevendo
}

export function codeBackupKey(shift?: string | null, name?: string | null): string {
  return `nyx_codebackup:${shift || "sem-turno"}:${String(name || "").trim().replace(/\s+/g, "_")}`;
}
export const codeSig = (files?: CodeFile[] | null): string =>
  JSON.stringify((files || []).map(f => [f.name || "Program.cs", String(f.code || "")]));

// O localStorage demora a ir para o disco (o Chrome chega a juntar 1 minuto de gravações): se a bateria
// acaba, esse minuto some. Por isso a mesma cópia vai também para o IndexedDB, que grava na hora.
const BANCO = "nyx-codigo", CAIXA = "codigos";
let banco: Promise<IDBDatabase> | null = null;
function abreBanco(): Promise<IDBDatabase> {
  banco ||= new Promise<IDBDatabase>((ok, erro) => {
    const pedido = indexedDB.open(BANCO, 1);
    pedido.onupgradeneeded = () => pedido.result.createObjectStore(CAIXA);
    pedido.onsuccess = () => ok(pedido.result);
    pedido.onerror = () => erro(pedido.error);
  }).catch(e => { banco = null; throw e; });
  return banco;
}
const esperando = new Map<string, CodeBackup>();
let relogio: ReturnType<typeof setTimeout> | null = null;
export async function gravaNoDisco(): Promise<void> {
  if (relogio) { clearTimeout(relogio); relogio = null; }
  const lote = [...esperando]; esperando.clear();
  if (!lote.length) return;
  try {
    const tx = (await abreBanco()).transaction(CAIXA, "readwrite", { durability: "strict" });
    for (const [chave, valor] of lote) tx.objectStore(CAIXA).put(valor, chave);
  } catch { /* navegador sem IndexedDB: fica só a cópia do localStorage */ }
}

export function saveCodeBackupLocal(shift: string | null | undefined, name: string | null | undefined, files: CodeFile[], extra: Partial<CodeBackup> = {}): void {
  const chave = codeBackupKey(shift, name), valor: CodeBackup = { files, at: Date.now(), ...extra };
  try { localStorage.setItem(chave, JSON.stringify(valor)); } catch {}
  esperando.set(chave, valor);
  relogio ||= setTimeout(gravaNoDisco, 700);
}
export function loadCodeBackupLocal(shift: string | null | undefined, name: string | null | undefined): CodeBackup | null {
  try {
    const raw = localStorage.getItem(codeBackupKey(shift, name));
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
// a cópia mais nova entre as duas (depois de um desligamento, a do disco costuma estar na frente)
export async function loadCodeBackup(shift: string | null | undefined, name: string | null | undefined): Promise<CodeBackup | null> {
  const local = loadCodeBackupLocal(shift, name);
  let disco: CodeBackup | null = null;
  try {
    const leitura = abreBanco().then(db => new Promise<CodeBackup | null>((ok, erro) => {
      const p = db.transaction(CAIXA, "readonly").objectStore(CAIXA).get(codeBackupKey(shift, name));
      p.onsuccess = () => ok(p.result || null);
      p.onerror = () => erro(p.error);
    }));
    disco = await Promise.race([leitura, new Promise<null>(ok => setTimeout(() => ok(null), 1500))]);
  } catch {}
  if (!local || !disco) return local || disco;
  return disco.at > local.at ? disco : local;
}

// O que fazer com a cópia deste computador quando o aluno entra:
//   "restaurar" = ela tem trabalho que o servidor nunca recebeu; null = o servidor já está certo
export function decideBackup(backup: CodeBackup | null, prev: { files?: CodeFile[]; code?: string; createdAt?: number } | null, agora = Date.now()): "restaurar" | null {
  if (!backup || !Array.isArray(backup.files) || !backup.files.length) return null;
  const tamanho = (fs: CodeFile[]) => fs.reduce((n, f) => n + (f.code || "").length, 0);
  const servidor = prev?.files?.length ? prev.files : prev?.code ? [{ name: "Program.cs", code: prev.code }] : [];
  const recente = agora - backup.at < 24 * 60 * 60 * 1000;
  // perfil novo com o mesmo nome (outra pessoa, outra cidade): a cópia antiga não é dele
  if (!recente && (!prev || (prev.createdAt && prev.createdAt > backup.at))) return null;
  if (backup.sujo === undefined || !prev) return recente && tamanho(backup.files) > tamanho(servidor) ? "restaurar" : null;
  const limpo = (fs: CodeFile[]) => fs.map(f => ({ name: f.name, code: String(f.code || "").replace(/\r/g, "") }));
  return backup.sujo && codeSig(limpo(backup.files)) !== codeSig(limpo(servidor)) ? "restaurar" : null;
}
