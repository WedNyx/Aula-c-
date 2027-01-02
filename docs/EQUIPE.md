# Equipe de agentes

São 12 agentes em seis duplas. Eles ficam em `.claude/agents/` e trabalham quando são chamados
numa conversa do Claude Code; não ficam rodando sozinhos. Todo agente lê este arquivo antes de começar.

| Área | Quem faz | Quem ajuda |
|---|---|---|
| Telas (front) | `front-telas`: monta e melhora as telas | `front-conforto`: celular, leitura, temas e textos |
| Servidor (back) | `back-api`: funções da API e regras de pontos, notas e presença | `back-seguranca`: dados, acesso e risco de perda |
| Animações | `animacao-telas`: movimento da interface | `animacao-personagens`: Nyx, bonecos e pets |
| Organização | `organizacao-plano`: divide o pedido em tarefas | `organizacao-revisao`: confere tudo e arruma o código |
| Testes | `testes-criacao`: escreve os testes | `testes-investigacao`: roda, reproduz falhas e acha a causa |
| Jogos | `jogos-ideia`: regras, história, fases e desafios | `jogos-codigo`: programa o jogo |

## Como a dupla trabalha

1. A conversa principal passa a tarefa, os arquivos e o resultado esperado. Um agente não vê a
   conversa nem o trabalho do outro, então o pedido precisa vir completo.
2. O primeiro faz. O segundo recebe o que mudou, confere na prática e corrige ou devolve com o motivo.
3. Pedido que envolve várias áreas começa em `organizacao-plano` e termina em `organizacao-revisao`.
4. Dois agentes não editam o mesmo arquivo ao mesmo tempo. O caso mais comum é `src/App.jsx`.

## Regras para todos

- **Nada de publicar.** Agente não faz commit, push, PR nem merge. Quem publica é a conversa
  principal, depois que o professor vê o antes e depois e autoriza.
- **Nenhuma função some.** Pode mudar de lugar ou de aparência; se algo precisar sair, pergunte antes.
- **Dados dos alunos são intocáveis.** Não acesse nem altere o banco de produção. Teste sempre com
  aluno fictício. O repositório é público: nada de nome real, e-mail, senha ou chave em arquivo,
  teste, imagem ou commit.
- **Não envie nada do projeto para serviço externo.**
- **Escreva para o professor e os alunos em português simples**, sem termos técnicos, sem travessão
  e sem exagero de exclamação ou emoji.
- **Prefira o que já existe.** Procure componente, função ou estilo pronto antes de criar outro, e
  não instale dependência sem aprovação.
- **Sala de aula de verdade:** computadores simples, celulares pequenos, internet instável. Leve
  importa mais que enfeitado.

## Fatos do projeto

- React 18 + Vite, na Vercel. A tela principal inteira está em `src/App.jsx` (mais de 9 mil linhas);
  leia só o trecho necessário.
- `src/tokens.css` tem as cores dos temas. `api/` tem as funções do servidor. `src/lib/csharp/` é o
  C# que roda no navegador. `docs/PLANO_JOGOS.md` é o combinado dos jogos. `RELEASING.md` é o
  passo a passo de versão.
- Testes: `npm run typecheck`, `npm run test:rapido`, `npm run test:api` e `npm run test:navegador`
  (este leva uns 40 minutos; o GitHub roda tudo a cada envio).
- Um teste de tela sozinho: `npx vite build`, `npx vite preview --port 4190 --strictPort` e
  depois `TEST_BASE_URL=http://localhost:4190 node tests/<nome>.test.cjs`. Se o teste tiver
  `localhost:4173` escrito nele, abra o servidor com `--port 4173 --strictPort`. Encerre só o
  servidor que você abriu.
- Os testes de `tests/api` rodam um de cada vez: vários usam a mesma porta para o banco de mentira.
- Não sobrecarregue a máquina: no máximo três navegadores de teste ao mesmo tempo.

## O que entregar no fim

Em poucas linhas: o que mudou e em quais arquivos, o que foi testado e o resultado, o que não foi
testado e o que o professor precisa decidir. Teste que falhou aparece como falha, com a mensagem.
