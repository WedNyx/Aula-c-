# Skills instaladas

Copiadas em 2026-12-29; as de vídeo, desenho e som (a partir de `bang-motion`), em 2026-12-30. A licença de cada uma está na própria pasta.

| Skill | Origem | Versão (commit) |
|---|---|---|
| `find-skills` | vercel-labs/skills | `1976fb9` |
| `brainstorming` | obra/superpowers | `522986d` |
| `diagnosing-superpowers` | obra/superpowers | `522986d` |
| `dispatching-parallel-agents` | obra/superpowers | `522986d` |
| `executing-plans` | obra/superpowers | `522986d` |
| `finishing-a-development-branch` | obra/superpowers | `522986d` |
| `receiving-code-review` | obra/superpowers | `522986d` |
| `requesting-code-review` | obra/superpowers | `522986d` |
| `subagent-driven-development` | obra/superpowers | `522986d` |
| `systematic-debugging` | obra/superpowers | `522986d` |
| `test-driven-development` | obra/superpowers | `522986d` |
| `using-git-worktrees` | obra/superpowers | `522986d` |
| `using-superpowers` | obra/superpowers | `522986d` |
| `verification-before-completion` | obra/superpowers | `522986d` |
| `writing-plans` | obra/superpowers | `522986d` |
| `writing-skills` | obra/superpowers | `522986d` |
| `impeccable` | pbakaus/impeccable | `627cccb` |
| `ea` | mattpocock/skills | `558baad` |
| `teach` | mattpocock/skills | `558baad` |
| `retro` | mattpocock/skills | `558baad` |
| `to-spec` | mattpocock/skills | `558baad` |
| `to-tickets` | mattpocock/skills | `558baad` |
| `implement-spec` | mattpocock/skills | `558baad` |
| `anatomy` | wheresryan22/anatomy | `1482e84` |
| `marketing-psychology` | coreyhaines31/marketingskills | `52e78c7` |
| `last30days` | mvanhorn/last30days-skill | `d95277f` |
| `watch` | bradautomates/claude-video | `03ceb42` |
| `gsap-core` | greensock/gsap-skills | `aed9cfd` |
| `gsap-frameworks` | greensock/gsap-skills | `aed9cfd` |
| `gsap-performance` | greensock/gsap-skills | `aed9cfd` |
| `gsap-plugins` | greensock/gsap-skills | `aed9cfd` |
| `gsap-react` | greensock/gsap-skills | `aed9cfd` |
| `gsap-scrolltrigger` | greensock/gsap-skills | `aed9cfd` |
| `gsap-timeline` | greensock/gsap-skills | `aed9cfd` |
| `gsap-utils` | greensock/gsap-skills | `aed9cfd` |
| `animated-infographic` | iart-ai/motion-skills | `eaa7341` |
| `animation-principles` | iart-ai/motion-skills | `eaa7341` |
| `chart-animation` | iart-ai/motion-skills | `eaa7341` |
| `explainer-video` | iart-ai/motion-skills | `eaa7341` |
| `javascript-animation` | iart-ai/motion-skills | `eaa7341` |
| `lower-thirds` | iart-ai/motion-skills | `eaa7341` |
| `motion-art-direction` | iart-ai/motion-skills | `eaa7341` |
| `remotion-video` | iart-ai/motion-skills | `eaa7341` |
| `repo-launch-video` | iart-ai/motion-skills | `eaa7341` |
| `talking-head-b-roll` | iart-ai/motion-skills | `eaa7341` |
| `threejs-animation` | CloudAI-X/threejs-skills | `9dd1234` |
| `flutter-animations` | madteacher/mad-agents-skills | `2fb67e3` |
| `animation-designer` | daffy0208/ai-dev-standards | `32c3241` |
| `ui-animation` | mblode/agent-skills | `340e829` |
| `hyperframes` | heygen-com/hyperframes | `ffe5b05` |
| `gamedev` | gamedev-skills/awesome-gamedev-agent-skills | `07bce98` |
| `bang-motion` | bangtutorial/bang-motion | `2383b22` |
| `vox-explainer` | CK42BB/vox-explainer-skill | `7003225` |
| `huashu-art-motion` | alchaincyf/huashu-art-motion | `c55891b` |
| `claude-drawing` | cloveric/claude-drawing-skill | `6af36dc` |
| `real-sfx` | Clipwing/skills | `edbefcb` |
| `earshot` | Leonxlnx/earshot | `613c867` |
| `real-sound` | Leonxlnx/earshot | `613c867` |
| `director` | Loup08/github-slideshow (pull request 3) | `1ed66fa` |

Mudanças feitas aqui:
- `gamedev`: as especialistas de jogos ficam em `gamedev/library/` e são abertas pelo roteador, para não ocupar a memória de toda conversa.
- `using-superpowers`: só entra quando chamada pelo nome.
- `anatomy` e `last30days`: sem os exemplos prontos, imagens e áudios de demonstração.
- `bang-motion`, `claude-drawing`, `huashu-art-motion`: descrição curta em português, para não ocupar a memória de toda conversa, e sem as imagens de demonstração.
- `huashu-art-motion`: sem cinco fontes chinesas e japonesas pesadas, sem os testes e sem o filme de referência `rick_morty`; o `render.py` aceita o navegador indicado em `CHROME_PATH`.
- `real-sfx`: cabeçalho reescrito só na forma, porque o original não era YAML válido.
- Todas, menos `director` e `real-sound`, têm uma "Nota deste projeto" no começo do `SKILL.md`.

Pontos de atenção:
- `vox-explainer` depende de um serviço pago (Atlas Cloud).
- `earshot` precisa ser instalado com `pip` em cada ambiente novo; o comando está na nota da skill.
- `real-sfx`: o repositório não traz arquivo de licença para os scripts, mas o README orienta copiar a pasta para dentro de projetos. Os 78 sons são CC0.
- `director`: a autoria original não foi confirmada; foi a cópia pública encontrada com o mesmo nome e conteúdo do vídeo.
