import { useState } from "react";
import { Hand, Handshake, Star, Timer, TriangleAlert, UserX, CircleCheck } from "lucide-react";
import { Avatar } from "./Avatar.jsx";
import { difficultyOf } from "../lib/studentStatus.ts";

const LIMITE = 4; // com muita gente com erro, a lista não pode empurrar os cartões para fora da tela
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const primeirosNomes = (lista, max = 5) =>
  lista.slice(0, max).map(s => String(s.name).split(" ")[0]).join(", ") + (lista.length > max ? ` e mais ${lista.length - max}` : "");

// Quem precisa do professor agora, num lugar só: primeiro quem levantou a mão (por ordem de
// chegada), depois quem o sistema viu com dificuldade (erro no código ou nota baixa).
export function TeacherAttention({ fila, dificuldade, keyOf, turmaLabel, hora, onOpen }) {
  const [todos, setTodos] = useState(false);
  const naFila = new Set(fila.map(keyOf));
  const semMao = dificuldade.filter(s => !naFila.has(keyOf(s)));
  if (!fila.length && !semMao.length) return null;
  const visiveis = todos ? semMao : semMao.slice(0, LIMITE);
  const resumo = [
    fila.length && plural(fila.length, "pediu ajuda", "pediram ajuda"),
    semMao.length && `${semMao.length} com dificuldade`,
  ].filter(Boolean).join(" · ");
  return (
    <section className="vidro fila-ajuda-app" aria-labelledby="quem-precisa-titulo">
      <header className="fila-ajuda-topo">
        <h3 id="quem-precisa-titulo">Quem precisa de você</h3>
        <span>{resumo}</span>
      </header>
      {fila.map((s, i) => {
        const d = difficultyOf(s);
        return (
          <div key={keyOf(s)} className="fila-ajuda-linha">
            <b className="fila-ajuda-pos">{i + 1}º</b>
            <span className="fila-ajuda-avatar"><Avatar cfg={s.avatar} size={36} /></span>
            <div className="fila-ajuda-texto">
              <b>{s.name}</b>
              <small><Hand size={13} aria-hidden="true" />{[turmaLabel(s), `pediu ajuda às ${hora(s.helpAt)}`].filter(Boolean).join(" · ")}</small>
              {d.level === "dif" && <small>{d.text}</small>}
            </div>
            <button type="button" className="botao pequeno" aria-label={`Atender ${s.name}`} onClick={() => onOpen(s)}>Atender</button>
          </div>
        );
      })}
      {visiveis.map(s => (
        <div key={keyOf(s)} className="fila-ajuda-linha dificuldade">
          <span className="fila-ajuda-pos"><TriangleAlert size={17} aria-hidden="true" /></span>
          <span className="fila-ajuda-avatar"><Avatar cfg={s.avatar} size={36} /></span>
          <div className="fila-ajuda-texto">
            <b>{s.name}</b>
            <small>{[turmaLabel(s), difficultyOf(s).text].filter(Boolean).join(" · ")}</small>
          </div>
          <button type="button" className="botao pequeno" aria-label={`Ver ${s.name}`} onClick={() => onOpen(s)}>Ver aluno</button>
        </div>
      ))}
      {semMao.length > LIMITE && (
        <button type="button" className="fila-ajuda-mais" aria-expanded={todos} onClick={() => setTodos(v => !v)}>
          {todos ? "Mostrar menos" : `Mostrar mais ${semMao.length - LIMITE} com dificuldade`}
        </button>
      )}
    </section>
  );
}

function Linha({ icon: Icone, tom, children }) {
  return <li className={tom}><Icone size={16} aria-hidden="true" /><span>{children}</span></li>;
}

// O resto da turma em poucas linhas. Quem está com dificuldade não se repete aqui: já está em
// "Quem precisa de você"; o motivo de cada aluno continua na janela Situação.
export function TeacherClassSummary({ ausentes, parados, pedidosDeParceiro, indoBem, comDificuldade, destaque, onSituacao }) {
  return (
    <div className="cardfx resumo-turma">
      <header><h3>Resumo da turma</h3><button type="button" className="botao pequeno" onClick={onSituacao}>Ver aluno por aluno</button></header>
      <ul>
        {ausentes.length > 0
          ? <Linha icon={UserX} tom="perigo"><b>{plural(ausentes.length, "ausente", "ausentes")} hoje:</b> {primeirosNomes(ausentes)}</Linha>
          : <Linha icon={CircleCheck}>Ninguém ausente hoje nessa turma</Linha>}
        {comDificuldade === 0 && <Linha icon={CircleCheck}>Ninguém com dificuldade agora</Linha>}
        {parados.length > 0 && <Linha icon={Timer} tom="ouro"><b>{plural(parados.length, "parado", "parados")}:</b> {primeirosNomes(parados)}</Linha>}
        {pedidosDeParceiro.length > 0 && (
          <Linha icon={Handshake} tom="roxo"><b>{pedidosDeParceiro.length}</b> {pedidosDeParceiro.length > 1 ? "pediram" : "pediu"} um parceiro: {primeirosNomes(pedidosDeParceiro)}. Abra o aluno para formar a dupla.</Linha>
        )}
        {indoBem.length > 0 && <Linha icon={CircleCheck} tom="ok"><b>{indoBem.length} indo bem:</b> {primeirosNomes(indoBem)}</Linha>}
        {destaque && <Linha icon={Star} tom="ok"><b>Destaque de hoje:</b> {destaque.name} ({destaque.todayScore} pts)</Linha>}
      </ul>
    </div>
  );
}
