// Lado da página: inicia o worker que roda o C# e repassa saída, pedidos de entrada e o fim.
// Uso:
//   const run = startCSharp({ files, stdin, mode, onOutput, onClear, onNeedInput, onDone });
//   run.sendInput("texto");  run.stop();
export function startCSharp({ files, stdin = [], mode = "run", onOutput, onClear, onNeedInput, onStarted, onDone }) {
  let worker;
  let finished = false;
  const done = result => {
    if (finished) return;
    finished = true;
    try { worker && worker.terminate(); } catch { /* já encerrado */ }
    onDone && onDone(result);
  };
  try {
    worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
  } catch (error) {
    queueMicrotask(() => done({ status: "no-worker", error: { message: String(error && error.message || error) } }));
    return { sendInput() {}, stop() {} };
  }
  worker.onmessage = ev => {
    const msg = ev.data || {};
    if (msg.type === "out") onOutput && onOutput(msg.chunks);
    else if (msg.type === "clear") onClear && onClear();
    else if (msg.type === "need-input") onNeedInput && onNeedInput(msg.kind);
    else if (msg.type === "started") onStarted && onStarted();
    else if (msg.type === "done") done(msg.result);
  };
  worker.onerror = ev => {
    ev.preventDefault && ev.preventDefault();
    done({ status: "internal", error: { message: ev.message || "Falha no executor do navegador." } });
  };
  worker.postMessage({ type: "run", files, stdin, mode });
  return {
    sendInput(value) { if (!finished) worker.postMessage({ type: "input", value }); },
    stop() { done({ status: "stopped" }); },
  };
}
