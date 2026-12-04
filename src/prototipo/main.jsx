// Página separada do app (vite.config.js → build.rollupOptions.input.prototipo).
// Não carrega o App, não fala com o servidor e não entra no cache offline dos alunos.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../tokens.css";
import "../pecas.css";
import "./prototipo.css";
import { Prototipo } from "./Prototipo.jsx";

createRoot(document.getElementById("raiz")).render(
  <StrictMode>
    <Prototipo />
  </StrictMode>,
);
