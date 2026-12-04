import { useEffect, useRef, useState } from "react";
import { startCSharp } from "../lib/csharp/client.js";

const PROMPT = "C:\\Aula\\MeuProjeto>";
const HELP = [
  "Comandos disponíveis:",
  "  dotnet run      compila e executa o programa",
  "  dotnet build    compila e mostra os erros",
  "  dir  (ou ls)    lista os arquivos",
  "  cls  (ou clear) limpa o terminal",
  "  ajuda           mostra esta lista",
  "Enquanto o programa roda: digite a resposta do Console.ReadLine e aperte Enter.",
  "Ctrl+C ou o botão Parar interrompem o programa.",
  "",
];

// cores do Console.ForegroundColor
const CONSOLE_CSS = {
  Black: "#4b5563", DarkBlue: "#3b82f6", DarkGreen: "#16a34a", DarkCyan: "#0891b2", DarkRed: "#dc2626", DarkMagenta: "#a21caf",
  DarkYellow: "#ca8a04", Gray: "#d4d4d4", DarkGray: "#8b8b8b", Blue: "#60a5fa", Green: "#4ade80", Cyan: "#22d3ee",
  Red: "#f87171", Magenta: "#e879f9", Yellow: "#facc15", White: "#ffffff",
};
const ECHO_COLOR = "#93c5fd";

const sysLine = (text) => ({ segs: [{ text }], sys: true });

export function Terminal({ files = [], dataTour, maxHeight = 260 }) {
  const [lines, setLines] = useState(() => ["Terminal da Aula C#", 'Digite "ajuda" para ver os comandos.', ""].map(sysLine));
  const [command, setCommand] = useState("");
  const [stdin, setStdin] = useState("");
  const [running, setRunning] = useState(false);
  const [waiting, setWaiting] = useState(null); // null | "line" | "key" | "key-hidden"
  const [answer, setAnswer] = useState("");
  const [copied, setCopied] = useState(false);
  const commandHistory = useRef([]);
  const historyIndex = useRef(-1);
  const outputRef = useRef(null);
  const inputRef = useRef(null);
  const answerRef = useRef(null);
  const runRef = useRef(null);
  const typedInputs = useRef([]);

  useEffect(() => {
    if (outputRef.current) outputRef.current.scrollTop = outputRef.current.scrollHeight;
  }, [lines, running, waiting]);
  useEffect(() => { if (waiting) answerRef.current?.focus(); }, [waiting]);
  useEffect(() => () => runRef.current?.stop(), []);

  const write = (...newLines) => setLines((current) => [...current, ...newLines.map(sysLine)]);
  // saída do programa: respeita Console.Write (sem quebra de linha) e as cores.
  // Função pura: a linha "aberta" (ainda sem \n) fica marcada com open: true.
  const appendOut = (chunks) => {
    setLines((current) => {
      const next = current.slice();
      for (const chunk of chunks) {
        const color = chunk.style && chunk.style.echo ? ECHO_COLOR : chunk.style && chunk.style.color ? CONSOLE_CSS[chunk.style.color] : null;
        const pieces = chunk.text.split("\n");
        pieces.forEach((piece, i) => {
          const lastLine = next[next.length - 1];
          const open = lastLine && lastLine.out && lastLine.open;
          if (i > 0 && open) next[next.length - 1] = { ...lastLine, open: false };
          if (i === pieces.length - 1 && piece === "") return;
          if (i > 0 || !open) next.push({ segs: [], out: true, open: true });
          if (!piece) return;
          const last = next[next.length - 1];
          next[next.length - 1] = { ...last, segs: [...last.segs, { text: piece, color }] };
        });
      }
      return next;
    });
  };

  const listedFiles = () => files.map((file) => `  ${file.name}${(file.code || "").trim() ? "" : "  (vazio)"}`);
  const sourceFiles = () => files
    .filter((file) => (file.code || "").trim())
    .map((file) => ({ name: file.name, code: file.code }));
  const presetLines = () => (stdin ? stdin.replace(/\r/g, "").split("\n") : []);

  const showCompileError = (error) => {
    write(error.text);
    if (error.hint) write(`💡 ${error.hint}`);
    write("", "Build FAILED.", "    1 Error(s)", "");
  };

  const finish = (result, mode) => {
    runRef.current = null;
    setWaiting(null);
    setAnswer("");
    const status = result.status;
    if (status === "unsupported" || status === "no-worker" || (status === "internal" && !result.reads)) {
      const why = status === "unsupported"
        ? `ℹ Este programa usa ${result.error.what} (linha ${result.error.line}), que o executor do navegador ainda não roda.`
        : "ℹ O executor do navegador não conseguiu rodar este programa.";
      write(why, "⏳ enviando para o compilador do servidor...");
      executeOnServer(mode, [...presetLines(), ...typedInputs.current]);
      return;
    }
    setRunning(false);
    if (status === "compile-error") return showCompileError(result.error);
    if (status === "built") return write("Build succeeded.", "    0 Error(s)", "");
    if (status === "ok") {
      write(result.exitCode ? `— programa finalizado (código ${result.exitCode}) —` : "— fim do programa —", "");
    } else if (status === "exception") {
      write(...result.exception.lines);
      if (result.exception.hint) write(`💡 ${result.exception.hint}`);
      write("");
    } else if (status === "limit") {
      write(`⚠ Programa interrompido: ele passou de 30 milhões de passos. Parece um loop que nunca termina (perto da linha ${result.line}).`, "");
    } else if (status === "output-limit") {
      write("⚠ Programa interrompido: ele escreveu texto demais no terminal (mais de 2 milhões de letras).", "");
    } else if (status === "stopped") {
      write("^C", "Programa interrompido.", "");
    } else {
      write(`⚠ Erro interno do executor: ${result.error?.message || "desconhecido"}`, "");
    }
  };

  const execute = (mode) => {
    const sources = sourceFiles();
    if (!sources.length) {
      write(`Nenhum código para ${mode === "build" ? "compilar" : "executar"}. Escreva algo no editor primeiro.`, "");
      return;
    }
    setRunning(true);
    typedInputs.current = [];
    setTimeout(() => outputRef.current?.focus(), 0);
    write(mode === "build" ? "⏳ compilando..." : "⏳ compilando e executando...");
    runRef.current = startCSharp({
      files: sources,
      stdin: presetLines(),
      mode,
      onOutput: appendOut,
      onClear: () => setLines([]),
      onNeedInput: (kind) => setWaiting(kind),
      onDone: (result) => finish(result, mode),
    });
  };

  // reserva: compilador .NET de verdade no servidor (Judge0), com a entrada preparada
  const executeOnServer = async (mode, inputLines) => {
    setRunning(true);
    try {
      const response = await fetch("/api/execute-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ files: sourceFiles(), stdin: inputLines.join("\n"), language: "csharp", mode }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || "Não foi possível usar o compilador agora.");
      const output = [result.compileOutput, result.stderr, result.message, result.stdout]
        .filter(Boolean)
        .join("\n")
        .trim();
      if (output) write(...output.split("\n"));
      if (result.success) {
        if (mode === "build") write("Build succeeded.", "    0 Error(s)");
        else if (!output) write("(programa finalizado sem saída)");
      } else if (!/failed/i.test(output)) {
        write("Build FAILED.");
      }
      write("");
    } catch (error) {
      write(`⚠ ${error.message}`, "");
    } finally {
      setRunning(false);
    }
  };

  const stop = () => runRef.current?.stop();

  // Ctrl+C em qualquer lugar do terminal enquanto o programa roda (mesmo sem Console.ReadLine).
  // Se houver texto selecionado, deixa o Ctrl+C copiar normalmente.
  const onTerminalKeyDown = (event) => {
    if (!running || !(event.ctrlKey && event.key.toLowerCase() === "c")) return;
    if (window.getSelection && String(window.getSelection())) return;
    event.preventDefault();
    stop();
  };

  const sendAnswer = (value) => {
    if (!runRef.current || !waiting) return;
    typedInputs.current.push(value);
    appendOut([{ text: value + "\n", style: { echo: true } }]);
    setWaiting(null);
    setAnswer("");
    runRef.current.sendInput(value);
  };

  const onAnswerKeyDown = (event) => {
    if (event.ctrlKey && event.key.toLowerCase() === "c") { event.preventDefault(); event.stopPropagation(); stop(); return; }
    if (waiting === "key" || waiting === "key-hidden") {
      if (event.key.length === 1 || event.key === "Enter") {
        event.preventDefault();
        const ch = event.key === "Enter" ? "\r" : event.key;
        typedInputs.current.push(ch);
        if (waiting === "key" && ch !== "\r") appendOut([{ text: ch, style: { echo: true } }]);
        setWaiting(null);
        runRef.current?.sendInput(ch);
      }
      return;
    }
    if (event.key === "Enter") { event.preventDefault(); sendAnswer(answer); }
  };

  const submitCommand = () => {
    const raw = command;
    const normalized = raw.trim().toLowerCase().replace(/\s+/g, " ");
    setCommand("");
    write(`${PROMPT} ${raw}`);
    if (!normalized) return;
    commandHistory.current.push(raw);
    historyIndex.current = -1;
    if (["cls", "clear"].includes(normalized)) return setLines([]);
    if (["ajuda", "help"].includes(normalized)) return write(...HELP);
    if (["dir", "ls"].includes(normalized)) return write(...listedFiles(), "");
    if (normalized === "dotnet run") return execute("run");
    if (normalized === "dotnet build") return execute("build");
    if (normalized.startsWith("dotnet")) return write("Uso:  dotnet run  |  dotnet build", "");
    write(`'${raw.trim()}' não é reconhecido como um comando. Digite "ajuda".`, "");
  };

  const onKeyDown = (event) => {
    if (event.ctrlKey && event.key.toLowerCase() === "l") {
      event.preventDefault();
      if (!running) setLines([]);
    } else if (event.key === "Enter") {
      submitCommand();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!commandHistory.current.length) return;
      historyIndex.current = historyIndex.current < 0
        ? commandHistory.current.length - 1
        : Math.max(0, historyIndex.current - 1);
      setCommand(commandHistory.current[historyIndex.current]);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      if (historyIndex.current < 0) return;
      historyIndex.current += 1;
      if (historyIndex.current >= commandHistory.current.length) {
        historyIndex.current = -1;
        setCommand("");
      } else setCommand(commandHistory.current[historyIndex.current]);
    }
  };

  const lineText = (line) => line.segs.map((s) => s.text).join("");
  const copyOutput = async () => {
    try {
      await navigator.clipboard.writeText(lines.map(lineText).join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const mono = { fontFamily: "'Courier New', monospace", fontSize: 13 };
  const button = { background: "#222", border: "1px solid #444", color: "#bbb", borderRadius: 6, padding: "4px 9px", cursor: "pointer", fontSize: 12 };
  const lineColor = (line) => /error|failed|não foi possível|não é reconhecido|Unhandled exception|^\s+at |interrompido/i.test(line)
    ? "#f87171"
    : /succeeded|0 Error/i.test(line) ? "#34d399" : /⏳|compilando/i.test(line) ? "#fbbf24" : /^💡|^ℹ/.test(line) ? "#fcd34d" : /^— /.test(line) ? "#6b7280" : "#d4d4d4";

  const renderLine = (line, index, isLast) => {
    const showAnswer = isLast && waiting && line.out && line.open;
    const content = line.sys
      ? <span style={{ color: lineColor(lineText(line)) }}>{lineText(line) || " "}</span>
      : line.segs.map((seg, i) => <span key={i} style={{ color: seg.color || "#d4d4d4" }}>{seg.text}</span>);
    return (
      <span key={index} style={{ display: showAnswer ? "flex" : "block", minHeight: "1em", alignItems: "baseline" }}>
        <span style={{ whiteSpace: "pre-wrap" }}>{content}{!line.sys && !line.segs.length && !showAnswer ? " " : null}</span>
        {showAnswer && answerField}
      </span>
    );
  };

  const answerField = (
    <input
      ref={answerRef}
      aria-label="Entrada do programa"
      value={waiting === "key" || waiting === "key-hidden" ? "" : answer}
      onChange={(event) => setAnswer(event.target.value)}
      onKeyDown={onAnswerKeyDown}
      placeholder={waiting === "line" ? "digite e aperte Enter" : "aperte uma tecla"}
      spellCheck={false} autoCorrect="off" autoCapitalize="off" autoComplete="off"
      style={{ ...mono, flex: 1, minWidth: 80, background: "transparent", border: "none", borderBottom: "1px dashed #3b82f6", outline: "none", color: ECHO_COLOR, padding: 0 }}
    />
  );
  const lastIsOpenOut = lines.length > 0 && lines[lines.length - 1].out && lines[lines.length - 1].open;

  return (
    <div data-tour={dataTour} onKeyDown={onTerminalKeyDown} style={{ background: "#0a0a0a", border: "1px solid #333", borderRadius: 10, marginTop: 12, overflow: "hidden" }}>
      <div style={{ background: "#171717", padding: "7px 12px", display: "flex", gap: 8, alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid #333" }}>
        <span style={{ color: "#bbb", fontSize: 13 }}>⌨️ Terminal <small style={{ color: "#666" }}>· C# rodando no seu navegador</small> <span role="status" style={{ color: waiting ? "#93c5fd" : running ? "#fbbf24" : "#60a5fa", fontSize: 11 }}>● {waiting ? "Esperando você digitar…" : running ? "Executando…" : "Pronto"}</span></span>
        <div style={{ display: "flex", gap: 6 }}>
          <button type="button" onClick={copyOutput} disabled={!lines.length} style={button}>{copied ? "copiado ✓" : "copiar"}</button>
          <button type="button" onClick={() => setLines([])} disabled={running} style={button}>limpar</button>
          {running
            ? <button type="button" onClick={stop} style={{ ...button, background: "#f87171", color: "#3b0707", fontWeight: 800 }}>■ Parar</button>
            : <button type="button" onClick={() => execute("run")} disabled={running} style={{ ...button, background: "#34d399", color: "#03301f", fontWeight: 800 }}>▶ dotnet run</button>}
        </div>
      </div>
      <div style={{ display: "grid", gap: 7, padding: "8px 12px", background: "#101010", borderBottom: "1px solid #252525" }}>
        <div style={{ display: "flex", gap: 6 }}>
          <button type="button" onClick={() => execute("build")} disabled={running} style={button}>Compilar</button>
          <button type="button" onClick={() => write(PROMPT + " dir", ...listedFiles(), "")} disabled={running} style={button}>Listar arquivos</button>
          <button type="button" onClick={() => write(PROMPT + " ajuda", ...HELP)} disabled={running} style={button}>Ajuda</button>
        </div>
        <details>
          <summary style={{ color: "#888", fontSize: 11, cursor: "pointer" }}>Entrada pronta (opcional)</summary>
          <label style={{ color: "#aaa", fontSize: 11 }}>
            Respostas automáticas, uma linha para cada Console.ReadLine (se ficar vazio, o terminal pergunta na hora)
            <textarea value={stdin} onChange={(event) => setStdin(event.target.value)} disabled={running} rows={2} placeholder={"Exemplo:\nMaria\n15"} style={{ ...mono, display: "block", boxSizing: "border-box", width: "100%", marginTop: 4, resize: "vertical", background: "#080808", border: "1px solid #333", borderRadius: 6, color: "#d4d4d4", padding: 7 }} />
          </label>
        </details>
      </div>
      <div ref={outputRef} role="log" aria-live="polite" aria-label="Saída do terminal" tabIndex={-1} style={{ minHeight: 110, maxHeight, overflow: "auto", padding: 12, outline: "none" }} onClick={() => (waiting ? answerRef.current : inputRef.current)?.focus()}>
        <pre style={{ ...mono, margin: 0, whiteSpace: "pre-wrap" }}>
          {lines.map((line, index) => renderLine(line, index, index === lines.length - 1))}
        </pre>
        {waiting && !lastIsOpenOut && <div style={{ display: "flex" }}>{answerField}</div>}
        {!running && <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ ...mono, color: "#d4d4d4", whiteSpace: "nowrap" }}>{PROMPT}</span>
          <input ref={inputRef} aria-label="Comando do terminal" value={command} onChange={(event) => setCommand(event.target.value)} onKeyDown={onKeyDown} spellCheck={false} autoCorrect="off" autoCapitalize="off" style={{ ...mono, flex: 1, background: "transparent", border: "none", outline: "none", color: "#d4d4d4", padding: 0 }} />
        </div>}
      </div>
    </div>
  );
}
