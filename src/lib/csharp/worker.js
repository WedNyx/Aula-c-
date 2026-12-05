// Web Worker que executa o programa do aluno fora da página: um laço infinito não trava a tela
// e o botão "Parar" simplesmente encerra o worker.
import { compileCSharp, runProgram } from "./index.js";

let pendingInput = null;
let buffer = [];
let bufferSize = 0;
let lastFlush = 0;

function flush() {
  if (!buffer.length) return;
  self.postMessage({ type: "out", chunks: buffer });
  buffer = [];
  bufferSize = 0;
  lastFlush = Date.now();
}

function write(text, style) {
  const last = buffer[buffer.length - 1];
  const key = style ? `${style.color || ""}|${style.bg || ""}` : "";
  if (last && last.key === key) last.text += text;
  else buffer.push({ text, style, key });
  bufferSize += text.length;
  if (bufferSize > 8192 || Date.now() - lastFlush > 40) flush();
}

self.onmessage = async ev => {
  const msg = ev.data || {};
  if (msg.type === "input") {
    const p = pendingInput;
    pendingInput = null;
    if (p) p(msg.value);
    return;
  }
  if (msg.type !== "run") return;
  const compiled = compileCSharp(msg.files);
  if (!compiled.ok) {
    self.postMessage({ type: "done", result: { status: compiled.kind === "compile" ? "compile-error" : compiled.kind, error: compiled.error } });
    return;
  }
  if (msg.mode === "build") {
    self.postMessage({ type: "done", result: { status: "built" } });
    return;
  }
  self.postMessage({ type: "started" });
  const presetLines = Array.isArray(msg.stdin) ? msg.stdin.slice() : [];
  const ask = kind => new Promise(resolve => {
    flush();
    pendingInput = resolve;
    self.postMessage({ type: "need-input", kind });
  });
  const result = await runProgram(compiled, {
    write,
    clear() { flush(); self.postMessage({ type: "clear" }); },
    async readLine() {
      if (presetLines.length) {
        const v = presetLines.shift();
        write(v + "\n", { echo: true });
        return v;
      }
      return ask("line");
    },
    async readKey(hide) {
      if (presetLines.length) {
        const v = presetLines.shift();
        const ch = v[0] || "\r";
        if (!hide) write(ch, { echo: true });
        return ch;
      }
      return ask(hide ? "key-hidden" : "key");
    },
    sleep(ms) { flush(); return new Promise(r => setTimeout(r, ms)); },
    stepLimit: msg.stepLimit,
  });
  flush();
  self.postMessage({ type: "done", result });
};
