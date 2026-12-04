// Dados de mentira só para o protótipo visual: nada aqui conversa com o servidor.
import { DEFAULT_AVATAR } from "../components/Avatar.jsx";

const av = (bg, skin, hair, hairV, extra = {}) => ({ ...DEFAULT_AVATAR, bg, skin, hair, hairV, ...extra });

export const EU = {
  nome: "Ana Souza",
  apelido: "Ana",
  turma: "☀️ Matutino",
  avatar: av("#c084fc", "#ffd6c0", "#3b2417", "curlyBob", { pet: "🦉" }),
  pontos: 340,
  nivel: 7,
  conquistas: { feitas: 12, total: 38 },
  sequencia: 5,
};

export const CODIGO_INICIAL = `using System;

// Missão de hoje: maior ou menor de idade
Console.Write("Qual é a sua idade? ");
int idade = int.Parse(Console.ReadLine());

if (idade >= 18)
{
    Console.WriteLine("Você é maior de idade!");
}
else
{
    int faltam = 18 - idade;
    Console.WriteLine($"Faltam {faltam} anos para os 18.");
}`;

export const MISSAO = {
  titulo: "Maior ou menor de idade",
  descricao: "Peça a idade com Console.ReadLine, use if/else e mostre quantos anos faltam para os 18.",
  passos: ["Ler a idade", "Converter com int.Parse", "Comparar com if/else", "Mostrar a mensagem"],
};

// estados: "bem" (indo bem), "erro" (código com erro), "ajuda" (pediu ajuda), "parado" (sem digitar há um tempo), "pronto" (terminou)
export const ALUNOS = [
  { nome: "Ana Souza", estado: "bem", linhas: 15, avatar: EU.avatar, voce: true,
    codigo: CODIGO_INICIAL },
  { nome: "Bruno Lima", estado: "erro", linhas: 9, erroLinha: 4, avatar: av("#34d399", "#c68642", "#2b2b2b", "shortHair"),
    codigo: `using System;\n\nConsole.Write("Idade: ");\nint idade = Console.ReadLine();\n\nif (idade >= 18)\n{\n    Console.WriteLine("Maior");\n}` },
  { nome: "Carla Dias", estado: "ajuda", linhas: 6, avatar: av("#fbbf24", "#ffe0bd", "#d9a441", "braids", { glassesV: "glasses" }),
    codigo: `using System;\n\nConsole.Write("Idade: ");\nint idade = ???\n\n// não sei converter :(` },
  { nome: "Davi Rocha", estado: "pronto", linhas: 17, avatar: av("#06b6d4", "#a86b3c", "#2b2b2b", "mohawk", { pet: "🐉" }),
    codigo: `using System;\n\nConsole.Write("Idade: ");\nint idade = int.Parse(Console.ReadLine());\nstring msg = idade >= 18\n    ? "Maior de idade"\n    : $"Faltam {18 - idade} anos";\nConsole.WriteLine(msg);` },
  { nome: "Elisa Prado", estado: "bem", linhas: 11, avatar: av("#ec4899", "#f1c27d", "#6b3e26", "straightHair"),
    codigo: `using System;\n\nConsole.Write("Idade: ");\nint idade = int.Parse(Console.ReadLine());\n\nif (idade >= 18)\n{\n    Console.WriteLine("Maior");\n}` },
  { nome: "Felipe Nunes", estado: "parado", linhas: 3, avatar: av("#8b5cf6", "#ffd6c0", "#c2410c", "bangs"),
    codigo: `using System;\n\nConsole.WriteLine("oi");` },
  { nome: "Gabi Torres", estado: "bem", linhas: 13, avatar: av("#3b82f6", "#8d5524", "#2b2b2b", "froBun", { pet: "🐱" }),
    codigo: `using System;\n\nConsole.Write("Idade: ");\nint idade = int.Parse(Console.ReadLine());\nif (idade >= 18)\n    Console.WriteLine("Maior");\nelse\n    Console.WriteLine("Menor");` },
  { nome: "Heitor Alves", estado: "erro", linhas: 8, erroLinha: 6, avatar: av("#14b8a6", "#e0ac69", "#3b2417", "curlyShortHair"),
    codigo: `using System;\n\nint idade = int.Parse(Console.ReadLine());\n\nif (idade >= 18)\n    Console.WriteLine("Maior")\nelse\n    Console.WriteLine("Menor");` },
  { nome: "Isa Martins", estado: "bem", linhas: 12, avatar: av("#f43f5e", "#ffe0bd", "#f0d58c", "wavyBob", { glassesV: "catEars" }),
    codigo: `using System;\n\nConsole.Write("Sua idade: ");\nint idade = int.Parse(Console.ReadLine());\n\nif (idade < 18)\n{\n    Console.WriteLine("Menor");\n}` },
];

export const ESTADOS = {
  bem: { rotulo: "Indo bem", cor: "var(--ok)" },
  erro: { rotulo: "Com erro", cor: "var(--perigo)" },
  ajuda: { rotulo: "Pediu ajuda", cor: "var(--ouro)" },
  parado: { rotulo: "Parado há 4 min", cor: "var(--texto-3)" },
  pronto: { rotulo: "Terminou", cor: "var(--ciano)" },
};

// Todos os lugares que existem hoje no painel do aluno, organizados em grupos (nenhum foi cortado).
export const GRUPOS = [
  {
    id: "aprender", titulo: "Aprender", descricao: "O que você precisa para a aula de hoje.",
    itens: [
      { id: "caderno", icone: "NotebookPen", nome: "Caderno", desc: "Suas anotações e os resumos das aulas." },
      { id: "novidades", icone: "Sparkles", nome: "Novidades", desc: "O que mudou na plataforma.", selo: "nova" },
      { id: "feedback", icone: "MessageSquareHeart", nome: "Feedback da aula", desc: "O que o Nyx e o professor acharam do seu código." },
      { id: "sites", icone: "Link2", nome: "Sites da turma", desc: "Os links que o professor separou para vocês." },
      { id: "missoes", icone: "Sun", nome: "Missões de hoje", desc: "Pequenos desafios do dia, valendo pontos.", selo: "3 novas" },
    ],
  },
  {
    id: "explorar", titulo: "Explorar", descricao: "Jogos, desafios e lugares para praticar no seu ritmo.",
    itens: [
      { id: "jornada", icone: "Map", nome: "Jornada", desc: "O mapa de tudo o que você já aprendeu e do que vem por aí.", capa: true },
      { id: "desafios", icone: "Gamepad2", nome: "Sala de desafios", desc: "Joguinhos de programação contra o relógio.", capa: true },
      { id: "santuario", icone: "MoonStar", nome: "Santuário Lunar", desc: "Um cantinho calmo para respirar e voltar com foco." },
      { id: "testar", icone: "Brain", nome: "Testar conhecimento", desc: "Perguntas rápidas sobre o que já vimos." },
      { id: "livre", icone: "Hammer", nome: "Desafio livre", desc: "Crie o que quiser e mostre para a turma." },
      { id: "oficina", icone: "MonitorUp", nome: "Oficina no VS Code", desc: "Abra seus arquivos no VS Code do computador." },
    ],
  },
  {
    id: "voce", titulo: "Você e a turma", descricao: "Seu perfil, suas conquistas e a turma toda.",
    itens: [
      { id: "conquistas", icone: "Trophy", nome: "Conquistas", desc: "Medalhas que você ganhou programando.", progresso: [12, 38], capa: true },
      { id: "perfil", icone: "UserRound", nome: "Meu perfil", desc: "Seu avatar, seu pet e o tema do seu painel." },
      { id: "loja", icone: "Gift", nome: "Loja do Nyx", desc: "Troque seus pontos por itens para o Nyx e o seu avatar.", selo: "340 pts" },
      { id: "ranking", icone: "ChartNoAxesColumn", nome: "Ranking da turma", desc: "Quem mais somou pontos esta semana." },
      { id: "hall", icone: "Crown", nome: "Hall da Fama", desc: "Os destaques de todas as turmas." },
      { id: "musica", icone: "Music", nome: "Música da turma", desc: "A trilha que está tocando na aula." },
      { id: "tour", icone: "Compass", nome: "Repetir tour", desc: "Mostra de novo como a plataforma funciona." },
    ],
  },
];

export const CONQUISTAS_RECENTES = [
  { emoji: "🌙", nome: "Coruja da madrugada", quando: "ontem" },
  { emoji: "🔁", nome: "Mestre dos laços", quando: "há 3 dias" },
  { emoji: "🐞", nome: "Caçadora de bugs", quando: "semana passada" },
];

export const NOVIDADES = [
  { versao: "1.7", titulo: "Aula ao vivo", texto: "O professor abre a sala e todo mundo entra direto no editor." },
  { versao: "1.7", titulo: "Temas do painel", texto: "Escolha as cores do seu painel em Meu perfil." },
];

export const FRASES_NYX = [
  "Todo programador já esqueceu um ponto e vírgula. Hoje é dia de lembrar dele. 🌙",
  "Errar o código faz parte: é o compilador te ensinando.",
  "Um passo de cada vez: primeiro ler, depois comparar, depois mostrar.",
];

export const TEMAS = [
  { id: "", nome: "Noite lunar" },
  { id: "celestial", nome: "Celestial" },
  { id: "mar", nome: "Mar" },
  { id: "floresta", nome: "Floresta" },
  { id: "algodao", nome: "Algodão" },
  { id: "carmesim", nome: "Carmesim" },
  { id: "prisma", nome: "Prisma" },
  { id: "classico", nome: "Clássico" },
];
