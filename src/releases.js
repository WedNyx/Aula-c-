// Uma versão por atualização publicada, não por salvamento nem por build.
export const RELEASES = [
  { version: '1.24.1', title: 'Tour atualizado e dicas na hora certa', date: '2027-01-02', changes: [
    'O tour do aluno foi refeito e agora mostra tudo na ordem da tela, do topo ao fim do menu.',
    'Novos passos: Analisar código, Versões anteriores, Central de músicas e a barra com hora, clima e lua.',
    'O passo do personagem e do companheiro agora aponta para o lugar certo; antes não apontava para nada.',
    'O tour do professor segue a ordem do menu e cada passo aponta para o lugar certo.',
    'O tour só mostra o que você tem: sem música liberada ou no modo estudo, esses passos não aparecem.',
    'O aviso de erro do Analisar código ficou com fundo cheio, fácil de ler.',
    'A correção só aparece quando você pede a dica, para dar tempo de tentar sozinho.',
  ], highlights: [
    'Toque em Repetir tour, no fim do menu, para rever o site inteiro.',
  ] },
  { version: '1.24.0', title: 'Seu código não some mais, e personagens que se mexem', date: '2027-01-02', changes: [
    'O código é salvo a cada 20 segundos. Se a internet cair ou a bateria acabar, ele volta sozinho quando você entrar de novo.',
    'Trocou de computador? Vale sempre o código mais novo, e o outro fica guardado.',
    'Botão Versões anteriores: veja e recupere como o seu código estava antes. O professor também pode recuperar.',
    'Ao lado do editor aparece se o código já foi salvo ou se está guardado só neste computador.',
    'Três personagens novos que se mexem e reagem ao que acontece na aula. Os bonecos antigos saíram.',
    'O gato e o cachorro também ganharam vida.',
    'O quiz ao vivo atualiza na hora, e a tela de escolher personagem cabe melhor em telas menores.',
  ], highlights: [
    'Escolha o seu personagem novo em Meu perfil.',
    'Apagou sem querer? Clique em Versões anteriores, embaixo do editor.',
  ] },
  { version: '1.23.0', title: 'Música no site inteiro e o Nyx de volta', date: '2027-01-01', changes: [
    'A música continua tocando em qualquer página, em um player que recolhe, troca, volta, pausa e para.',
    'A Central de músicas ficou nova: pesquisa no YouTube com a capa dos vídeos, playlist da turma e a sua playlist.',
    'Ao adicionar, você escolhe se a música vai para a sua playlist ou para a da turma.',
    'Todo resumo tem um botão para escolher qual playlist toca enquanto você lê.',
    'O professor pode bloquear a música da turma na hora.',
    'O Nyx voltou a analisar código, conversar e montar resumos, usando o Gemini mais novo.',
    'Se um modelo de IA sair do ar, o site passa sozinho para o próximo.',
  ], highlights: [
    'Abra a Central de músicas, monte a sua playlist e continue ouvindo enquanto programa.',
    'O Nyx está pronto de novo: clique em Analisar código.',
  ] },
  { version: '1.22.0', title: 'O Nyx ganhou vida', date: '2027-01-01', changes: [
    'O Nyx tem corpo novo, com mãos, e se mexe de verdade: acena, pensa, comemora, se preocupa, digita e até cochila.',
    'As orelhas, a antena e o cristal mudam de cor quando ele pensa, acerta ou encontra um erro.',
    'Ele reage à sua nota na atividade e na prova, e comemora com quem fica em 1º lugar no quiz.',
    'As 7 aparências e os 52 acessórios foram refeitos para o corpo novo. O que você já comprou continua seu.',
    'No modo calmo ele fica parado, e em computador fraco só se mexe nas reações.',
    'Quiz ao vivo: quem entra na sala volta a aparecer na hora na tela do professor.',
  ], highlights: [
    'Clique no Nyx, clique duas ou três vezes, ou segure: cada toque tem uma resposta.',
  ] },
  { version: '1.21.3', title: 'Site mais leve para turmas grandes', date: '2027-01-01', changes: [
    'O perfil com muito código guardado volta a ser salvo sem o aviso de "internet caiu".',
    'O site conversa bem menos com o servidor: só envia e baixa o que mudou.',
    'O painel do professor não repete mais a mesma consulta sem parar.',
    'O registro de ações do professor guarda as mudanças, sem se encher de consultas automáticas.',
  ], highlights: [
    'Seu código é salvo com mais segurança, mesmo com muitas aulas guardadas.',
  ] },
  { version: '1.21.2', title: 'Backup completo e mais leve', date: '2026-12-31', changes: [
    'O backup automático de toda madrugada agora guarda tudo. Antes, parava nas primeiras 1.000 informações do banco.',
    'O backup lê só os dados da turma. Antes, relia também as 14 cópias antigas e gastava muito da cota do banco.',
    'O botão Baixar backup completo avisa quando o arquivo não pôde ser baixado.',
  ], highlights: [
    'Os dados da turma têm uma cópia de segurança completa todo dia.',
  ] },
  { version: '1.21.1', title: 'O presente do dia voltou', date: '2026-12-30', changes: [
    'O presente misterioso do dia agora aparece no Caderno, logo depois de enviar a atividade. Antes ele ficava em uma tela que não abria mais.',
    'Os pontos de todas as atividades do Caderno agora são guardados. Antes, só os da primeira atividade de cada aluno ficavam salvos.',
    'O Desafio livre agora indica as ajudas que existem na Aula ao vivo: Analisar código, professor e colegas.',
  ], highlights: [
    'Enviou a atividade no Caderno? Tem presente esperando por você!',
  ] },
  { version: '1.21.0', title: 'Terminal mais parecido com o C#', date: '2026-12-30', changes: [
    'O aviso de ponto e vírgula não aparece mais quando a instrução continua na linha de baixo, como um Console.WriteLine dividido em várias linhas.',
    'Usar de fora um membro private ou protected agora dá erro, como no C# de verdade. Antes o programa rodava.',
    'Classe que promete uma interface e não escreve tudo, ou usa override sem base virtual, também passa a dar erro.',
    'Mais recursos rodam direto no navegador: texto com três aspas, GroupBy, Enum, delegate, event, with, operadores e partial.',
    'O arredondamento de números como 2,25 com uma casa agora é igual ao do C#.',
  ], highlights: [
    'Pode quebrar a linha à vontade, respeitando as regras do C#.',
    'Erros iguais aos do C# de verdade.',
  ] },
  { version: '1.20.1', title: 'Dados mais protegidos', date: '2026-12-29', changes: [
    'Se a conexão falhar na entrada do aluno, o site espera e tenta de novo. Antes, podia salvar o perfil zerado por cima dos pontos e do código.',
    'No painel do professor, uma falha de conexão não apaga mais o código das turmas, a cidade, o horário, as aulas salvas nem as anotações.',
    'Música adicionada por aluno não some mais quando o professor salva outra coisa.',
    'No primeiro acesso do aluno, o Santuário Lunar não abre mais por cima da janela de boas-vindas.',
  ], highlights: [
    'Falha de conexão não apaga mais o que está guardado.',
  ] },
  { version: '1.20.0', title: 'Site em movimento', date: '2026-12-29', changes: [
    'Abertura nova: as estrelas se ligam e formam "C#" no céu, a lua de hoje nasce e a tela de entrada aparece. A antiga travava em computador simples.',
    'A barra de cima ganhou vida: o sol e a lua mudam de lugar conforme a hora, as nuvens passam, a chuva cai e as estrelas piscam.',
    'Cada tema tem um detalhe em movimento, como vaga-lumes na floresta, bolhas no mar e a lareira da taverna.',
    'Ao trocar de tema, o fundo novo aparece aos poucos, sem piscar.',
    'Janelas e menus abrem com um movimento curto, e os pontos Nyx dão um pulinho quando mudam.',
    'O lembrete de água aparece também quando o ar está seco, com 30% de umidade ou menos.',
    'Correção: em computador lento, a animação dos cartões não engole mais o clique nos botões.',
    'No modo calmo, em aparelho fraco ou para quem prefere menos movimento, a barra e os temas ficam parados.',
  ], highlights: [
    'Abertura nova, mais leve.',
    'Barra de cima com sol, nuvens, chuva e estrelas em movimento.',
    'Temas com vida.',
  ] },
  { version: '1.19.0', title: 'Temas, lua e clima', date: '2026-12-29', changes: [
    'Nova janela "Tema e cores" com 12 temas, como Floresta encantada, Fundo do mar e Taverna. A página muda na hora, e o tema claro e as cores continuam lá.',
    'Escolher uma cor agora pinta também cartões, botões e bordas, não só o fundo.',
    'O professor também pode escolher um tema para o próprio painel, sem mudar o dos alunos.',
    'Hora, clima e bateria ficam sempre à vista numa linha fina embaixo, mesmo com janelas e jogos abertos, sem cobrir nenhum botão.',
    'Calendário lunar: a lua de hoje aparece na linha de baixo e no céu do site. Ao tocar nela, aparecem a fase e as próximas datas.',
    'A barra de cima muda de cor com o clima de Brasília: sol, nuvens, chuva, dia, noite, calor e frio.',
    'Em dias quentes, um lembrete pequeno convida o aluno a beber água. Ele não aparece durante a prova.',
  ], highlights: [
    '12 temas para escolher em Ajustes.',
    'Calendário lunar na linha de baixo.',
    'A barra de cima acompanha o clima de Brasília.',
    'Lembrete de água em dias quentes.',
  ] },
  { version: '1.18.0', title: 'Site arrumado no celular', date: '2026-12-29', changes: [
    'O menu do aluno fica preso embaixo no celular e continua à mão ao rolar a página.',
    'Hora, clima, bateria e versão dividem uma linha só. Antes a bateria aparecia cortada e a versão cobria botões.',
    'O cabeçalho do aluno ficou com uma linha, sobrando mais espaço para o código.',
    'No celular, o menu do professor virou um botão com o nome da página aberta. As opções aparecem ao tocar, separadas por grupo.',
    'O modo simples do professor mostra quem pediu ajuda, em primeiro lugar.',
    'O tour diz em qual menu está cada função, e o botão "Próximo" parou de tremer.',
    'O Santuário Lunar cabe no celular: o Nyx voltou a aparecer e a Jornada da Turma mostra os cinco lugares.',
    'Os avisos do professor e as bolhas do Nyx não cobrem mais títulos nem a linha de baixo.',
    'No alto contraste, janelas e avisos ficam no lugar certo ao rolar a página.',
  ], highlights: [
    'Menu sempre à mão no celular.',
    'Nada mais fica cortado embaixo da tela.',
    'O tour mostra onde fica cada coisa.',
  ] },
  { version: '1.17.0', title: 'Janelas com a mesma cara', date: '2026-12-29', changes: [
    'Todas as janelas e páginas usam o mesmo título, com o mesmo ícone que aparece no menu. Antes cada uma tinha cor e letra diferentes.',
    'O botão de fechar é igual em todas as janelas e ficou maior, mais fácil de acertar no celular.',
    '"Sites da turma" do professor ganhou campos com nome (Nome do site, Endereço e Descrição) no estilo do resto do site.',
    'Cada página do painel do professor abre do começo: antes o título podia ficar escondido atrás do cabeçalho.',
    'Em tela estreita, os avisos rápidos não cobrem mais os botões de turma.',
  ], highlights: [
    'Todas as janelas com o mesmo estilo.',
    'Botão de fechar maior e sempre igual.',
    'Os campos de "Sites da turma" estão mais claros.',
  ] },
  { version: '1.16.0', title: 'Painel do professor organizado', date: '2026-12-29', changes: [
    'O Monitoramento tem um lugar só para "Quem precisa de você": primeiro quem pediu ajuda, por ordem de chegada, depois quem está com dificuldade, já com o motivo.',
    'Aluno com erro no código não aparece mais como "pedido de ajuda": agora está escrito "Com dificuldade".',
    'Os avisos rápidos ficam empilhados abaixo do cabeçalho e não cobrem mais os botões "Situação" e "Mais".',
    'Quando um aluno pede ajuda, o nome dele aparece no aviso.',
    'Resumo automático e Situação da turma viraram um cartão só, com botão para ver aluno por aluno.',
    'O menu ganhou "Relatórios" (planilha, PDF, boletim e retrospectiva) e "Manutenção" (conexão, erros, ações administrativas e backup). O Monitoramento ficou só com a aula.',
    'Em telas menores, os alunos aparecem antes dos cartões de apoio.',
    'O tour do aluno mostra onde ficam Loja e Hall mesmo com o grupo Perfil recolhido.',
  ], highlights: [
    'Quem precisa de ajuda aparece num lugar só.',
    'Os avisos não cobrem mais os botões do topo.',
    'Relatórios e Manutenção agora têm página própria no menu.',
  ] },
  { version: '1.15.0', title: 'Tudo no lugar', date: '2026-12-29', changes: [
    'A coluna da direita da aula ficou só com o que ajuda na aula: Nyx, pedir ajuda, próximos passos, desempenho e tutorial de teclado. O resto continua no menu.',
    'O link do progresso para a família agora fica em "Meu perfil".',
    'Cada coisa tem um nome só: "Jornada" (antes também "Trilha de aprendizado") e "Jogos" (antes "Sala de desafios" e "Games").',
    'O Início ficou só com o essencial. Clique em Aprender, Explorar ou Perfil no menu para abrir a página com as opções de cada um.',
    'No celular, o menu do topo tem cinco botões: Início, Aula, Aprender, Explorar e Perfil.',
  ], highlights: [
    'Menos botões repetidos na tela da aula.',
    'Aprender, Explorar e Perfil agora têm página própria.',
    'O link para a família está em "Meu perfil".',
  ] },
  { version: '1.14.0', title: 'decimal com 28 dígitos', date: '2026-12-06', changes: [
    'decimal agora guarda o valor exato, com até 28 casas, como o System.Decimal: 1m / 3m mostra 0,3333333333333333333333333333.',
    'decimal.MaxValue, decimal.Parse e literais longos (123456789012345678,123456789m) não perdem dígitos.',
    'Comparações (==, <, >), Math.Round/Floor/Ceiling/Truncate/Abs/Max/Min e os formatos F, N e C usam o valor exato.',
    'decimal.MaxValue + 1 dá OverflowException ao rodar, ou o erro CS0463 quando é uma constante.',
  ], highlights: [
    '1m / 3m mostra as 28 casas, igual ao .NET.',
  ] },
  { version: '1.13.1', title: 'Enum dentro de classe', date: '2026-12-06', changes: [
    'Enum declarado dentro de uma classe funciona pelo nome completo, como Pedido.Status.Pago.',
    'Testes de navegador esperam o Santuário Lunar abrir e fecham ele antes de clicar.',
  ], highlights: [
    'Classe.Enum.Valor roda no terminal do navegador.',
  ] },
  { version: '1.13.0', title: 'typeof e GetType()', date: '2026-12-06', changes: [
    'typeof(int) e x.GetType() rodam no navegador e mostram o nome do .NET: System.Int32, System.Collections.Generic.List`1[System.String].',
    'Type tem Name e Namespace, e dá para comparar: animal.GetType() == typeof(Cachorro).',
    'GetType() sem "this." dentro de uma classe funciona, como em ToString() => GetType().Name.',
    'Objetos sem ToString próprio mostram o nome completo, com o namespace (Aula.Pessoa), como no .NET.',
  ], highlights: [
    'typeof(int) e objeto.GetType().Name rodam no terminal do navegador.',
  ] },
  { version: '1.12.1', title: 'Ajustes nas tuplas', date: '2026-12-06', changes: [
    'Tupla guardada em dynamic vira uma cópia: mudar a original depois não muda a de dynamic.',
    'Converter uma tupla para outra, como (float, int) para (double, int), mostra os valores com os tipos novos.',
    'out var dentro de uma tupla passada a um método, como F((int.TryParse("1", out var n), n)), funciona.',
    'for (var (i, j) = (0, 2); ...) vai para o compilador do servidor em vez de dar erro.',
  ], highlights: [
    'Tuplas mais fiéis ao .NET em dynamic, conversões e out var.',
  ] },
  { version: '1.12.0', title: 'Mais C# moderno no navegador', date: '2026-12-05', changes: [
    'Contar do fim com ^: vetor[^1] é o último item, texto[^2] o penúltimo caractere.',
    'Intervalos com ..: texto[0..3], vetor[1..^1] e texto[4..] pegam um pedaço, como no .NET.',
    'Expressões de coleção do C# 12: int[] v = [1, 2, 3]; List<int> l = [..v, 4]; e listas vazias com [].',
    'using var arquivo = ...; fecha o recurso no fim do bloco, sem precisar de chaves.',
    'Esses recursos agora rodam direto no navegador, sem depender do compilador do servidor.',
  ], highlights: [
    'v[^1], texto[1..3], [1, 2, 3] e using var rodam no terminal do navegador.',
  ] },
  { version: '1.11.0', title: 'Tuplas no navegador', date: '2026-12-05', changes: [
    'Tuplas rodam direto no terminal do navegador: var t = (1, "a"); (string Nome, int Idade) p = ("Ana", 30);',
    'Métodos podem devolver mais de um valor: static (int Min, int Max) Extremos(int[] v) e depois r.Min, r.Max.',
    'Desconstrução: var (a, b) = Extremos(v); (x, y) = (y, x) troca dois valores; foreach (var (chave, valor) in dicionario).',
    'Tuplas se comportam como no .NET: são copiadas ao atribuir, comparam com == e mostram (1, a) no Console.',
  ], highlights: [
    'Tuplas e desconstrução, como var (min, max) = Extremos(v), rodam no navegador.',
  ] },
  { version: '1.9.1', title: 'Decimal com os zeros', date: '2026-12-05', changes: [
    'decimal agora guarda as casas como no .NET: 10.50m aparece 10,50 (antes saía 10,5), e 5.00m aparece 5,00.',
    'As contas seguem as regras do C#: 1.10m + 2.20m dá 3,30, 2.50m * 3 dá 7,50 e 10m / 4m dá 2,5.',
    'decimal.Parse, Convert.ToDecimal, Math.Round, Sum e Max mantêm as casas do jeito que o Visual Studio mostra.',
  ], highlights: [
    'Preços em decimal aparecem com os zeros: 10,50 em vez de 10,5.',
  ] },
  { version: '1.9.0', title: 'Números em português', date: '2026-12-05', changes: [
    'O terminal mostra os números como um dotnet run num computador em português: 3,5 em vez de 3.5, 1.234,56 e R$ 10,50.',
    'double.Parse e Convert.ToDouble entendem a vírgula: o aluno digita 3,5. Como no .NET em português, 3.5 vira 35.',
    'Datas em português: 05/12/2026, "sábado, 5 de dezembro de 2026" e nomes dos meses e dias da semana.',
    'Programas que rodam no compilador do servidor também usam o formato brasileiro.',
  ], highlights: [
    'Números, dinheiro e datas no formato brasileiro, igual ao VS Code.',
  ] },
  { version: '1.8.1', title: 'Terminal mais fiel', date: '2026-12-05', changes: [
    'O terminal do navegador ficou mais parecido com o .NET em dezenas de detalhes revisados: listas, dicionários, LINQ, datas, números e exceções.',
    'Mudar uma lista dentro de um foreach (até por um Where ou Select) agora dá o mesmo erro que no Visual Studio.',
    'Uma classe cujo campo static deu erro ao ser criado mostra TypeInitializationException, como no .NET.',
    'new DateTime com milissegundos e Aggregate funcionam como no C#.',
    'Programas com checked { } vão direto para o compilador do servidor, que trata o estouro do jeito certo.',
  ], highlights: [
    'O terminal do navegador ficou ainda mais fiel ao .NET.',
  ] },
  { version: '1.8.0', title: 'Terminal de verdade', date: '2026-12-04', changes: [
    'O terminal agora roda o C# direto no navegador do aluno: não depende mais do servidor nem da internet para executar o programa.',
    'Console.ReadLine pergunta na hora: o programa para, o aluno digita a resposta no próprio terminal e aperta Enter, como no Visual Studio.',
    'Erros de compilação aparecem no formato do dotnet build (arquivo, linha, coluna e código CS), em português e com uma dica para quem está começando.',
    'Exceções aparecem como no .NET, com a linha onde aconteceram e uma explicação do que deu errado.',
    'Botão Parar (e Ctrl+C) para interromper um programa; um laço infinito não trava mais a página.',
    'Console.ForegroundColor, Console.Clear, Console.ReadKey e Thread.Sleep funcionam no terminal.',
    'Se o programa usar algo que o executor do navegador ainda não roda, o terminal manda para o compilador do servidor sozinho.',
  ], highlights: [
    'O terminal roda C# no navegador, com Console.ReadLine interativo e botão Parar.',
    'Erros do compilador em português, com linha, coluna e dica.',
  ] },
  { version: '1.7.2', title: 'Selo no lugar', date: '2026-12-04', changes: [
    'O selo da versão não cobre mais o topo da barra lateral: a barra ganhou um espaço só para ele.',
    'No celular, o selo da versão desceu para o canto de baixo e parou de tapar o nome no cabeçalho.',
  ], highlights: [
    'O selo da versão saiu de cima da barra lateral e do nome no celular.',
  ] },
  { version: '1.7.1', title: 'Mesa do professor', date: '2026-12-04', changes: [
    'Painel do professor com os ícones de linha do novo visual na barra lateral.',
    'Filtros por estado no monitoramento: Todos, Pediu ajuda, Precisa de ajuda, Indo bem e Começando, cada um com a contagem.',
    'Cada aluno ganhou uma faixa colorida no topo do cartão mostrando o estado dele.',
    'Fila de ajuda: quem levantou a mão aparece em ordem de chegada, com o botão Atender que abre os detalhes do aluno.',
  ], highlights: [
    'O monitoramento virou uma mesa: filtros por estado e fila de ajuda em ordem de chegada.',
  ] },
  { version: '1.7.0', title: 'Céu Lunar', date: '2026-12-04', changes: [
    'Visual novo inspirado no PRG System: céu noturno com estrelas, constelações, lua e colinas atrás de tudo, cartões de vidro e títulos na fonte Cinzel.',
    'Página inicial do aluno com blocos para cada lugar da plataforma (Aprender, Explorar e Perfil), conquistas recentes e novidades; o aluno entra por ela.',
    'Barra lateral com ícones de linha e os atalhos Início e Aula ao vivo; no celular, botões Início e Aula na barra rápida.',
    'Tela da aula no formato de mesa: barra "Aula ao vivo" com a turma, o conteúdo de hoje e o tempo de aula, e o editor com abas, ações e terminal no mesmo cartão.',
    'Recarregar a página no meio da aula volta direto para o editor.',
    'A plataforma faz muito menos requisições: um aluno parado na aula passou de 182 para 26 por minuto, e a escola inteira cabe no limite de acessos.',
    'Corrigido: em duelos em dupla a nota de um jogador podia sumir quando todos enviavam juntos, e respostas enviadas em paralelo revelavam o gabarito.',
  ], highlights: [
    'A plataforma ganhou o visual do céu lunar e uma página inicial com tudo à mão.',
    'Muito mais leve para a escola: menos requisições e duelos sem notas perdidas.',
  ] },
  { version: '1.6.3', title: 'Oficina de Código', date: '2026-11-04', changes: [
    'A tela de entrada ganhou um atalho para abrir o Visual Studio Code instalado no computador.',
    'A plataforma oferece o link oficial para instalar o VS Code quando necessário.',
  ], highlights: [
    'Acesso rápido ao VS Code sem depender de criação de pastas pelo navegador.',
  ] },
  { version: '1.6.2', title: 'Sala de Embarque', date: '2026-10-07', changes: [
    'Antes de entrar no painel, o aluno agora chega a uma sala de espera acolhedora e personalizada.',
    'O professor acompanha quem chegou, o horário de entrada e pode liberar cada aluno ou abrir os portões para a turma inteira.',
    'Atualizar a página não pula a espera, e alunos já liberados continuam autorizados até o professor fechar os portões.',
    'O CPF foi removido do cadastro, das planilhas e dos relatórios; registros e backups antigos são limpos automaticamente e o dado não pode ser gravado novamente.',
  ], highlights: [
    'A nova Sala de Embarque dá ao professor controle sobre o início da aula e recebe cada aluno com o Nyx.',
    'A plataforma deixou de solicitar e armazenar CPF dos alunos.',
  ] },
  { version: '1.6.1', title: 'Mais leve na sala', date: '2026-09-22', changes: [
    'O monitoramento do professor ficou muito mais econômico: depois da abertura, atualiza somente presença online, fase, nota e avisos, sem baixar novamente códigos e históricos completos de toda a turma.',
    'Consultas automáticas são pausadas quando a aba fica em segundo plano e retomadas quando o professor volta.',
    'A busca de colegas online nos duelos também passou a usar atualizações leves.',
    'Chamadas simultâneas da atualização leve são reaproveitadas, evitando pedidos duplicados ao banco.',
  ], highlights: [
    'A plataforma agora economiza bastante a saída de dados do Supabase sem perder o monitoramento ao vivo.',
  ] },
  { version: '1.6.0', title: 'Direto no Caderno', date: '2026-09-20', changes: [
    'Resumo e atividade enviados pelo professor agora chegam quietos no Caderno do aluno — sem ocupar a tela inteira, cada um na sua parte, sem tirar ninguém do que estava fazendo (igual já acontecia com o código da turma).',
    'Responder a atividade dentro do Caderno continua valendo nota, pontos do Nyx e conquistas, exatamente como antes — só muda onde é respondida.',
    'Terminar a atividade agora mostra um resultado com mais destaque: nota em evidência e uma mensagem de acordo com o desempenho.',
    'Corrigido: em alguns casos, o aluno ficava preso na tela de código depois do professor enviar o resumo, sem nunca chegar a ver o material — mesmo já estando salvo no perfil dele.',
    'Corrigido: a tela do professor podia travar ao abrir "Abrir histórico de resumos", dentro de Resumos, atividades e provas.',
    'Corrigido: em turmas com muitos alunos no mesmo wifi da escola, enviar prova, torneio ou resumo podia travar parte da turma sem conseguir registrar a nota de ninguém — ajustado o limite de tentativas.',
    'Corrigido: a nota de um duelo em dupla podia se perder quando vários alunos respondiam bem no mesmo instante.',
    'Corrigido: dias removidos do calendário da turma podiam voltar sozinhos depois de um tempo.',
    'Corrigido: a presença de alguns alunos podia ser calculada errada (marcada como presente sem necessidade) em certos casos.',
    'Corrigido: a barra de status (relógio, clima, bateria) podia bloquear cliques em modais e no tour guiado.',
    'Envio de resumo para a turma agora tenta de novo sozinho se a primeira tentativa falhar, e avisa com honestidade quando algum aluno realmente não recebeu.',
  ], highlights: [
    'Resumo e atividade enviados pelo professor chegam quietos no Caderno do aluno, sem tela cheia — e o resultado da atividade ganhou um visual novo.',
    'Vários bugs corrigidos: aluno preso na tela de código, tela do professor travando, e provas/duelos que podiam falhar em turmas grandes no mesmo wifi.',
  ] },
  { version: '1.5.3', title: 'Enviar com Confiança', date: '2026-09-17', changes: [
    'Resumo e atividade enviados para a turma agora podem ser cancelados: quem ainda não recebeu deixa de receber, e o botão de enviar volta a ficar disponível.',
    'Provas (geradas pelo Nyx ou escritas manualmente) passam primeiro por um rascunho guardado só com o professor — a turma só vê a prova depois de um envio explícito, igual já acontecia com o resumo e com o código da aula.',
    'Sugestão de música pelos alunos voltou a funcionar de ponta a ponta: o formulário de sugestão estava presente na interface, mas não aparecia por causa de uma conexão faltando, então nenhuma sugestão chegava até a fila de aprovação do professor.',
    'Sugestão de música também passou a aparecer com a playlist da turma ainda vazia (antes só aparecia depois da primeira faixa adicionada).',
    'Limpeza de código e de dependências não usadas por trás dos panos, sem mudanças visíveis para professores ou alunos.',
  ], highlights: [
    'Resumo/atividade e prova agora seguem o mesmo fluxo: preparar, revisar e só então enviar — com opção de cancelar o envio do resumo.',
    'A sugestão de música dos alunos para o professor voltou a funcionar.',
  ] },
  { version: '1.5.2', title: 'Jogos em Evolução', date: '2026-09-16', changes: [
    'Corrida de Digitação ganhou níveis iniciante, intermediário e avançado.',
    'Precisão e caracteres por minuto agora aparecem durante e depois da corrida.',
    'Sequência Lunar ganhou três rodadas progressivas, vidas e opção de reinício.',
    'Estrela Intrusa ficou progressivamente maior e passou a contabilizar erros.',
    'Pares do Eclipse ganhou quatro pares, cronômetro, contador de jogadas e novo embaralhamento.',
    'Os desafios respondem aos acertos e erros com feedback sonoro consistente.',
  ], highlights: [
    'Os jogos existentes ficaram mais completos, progressivos e fáceis de repetir.',
    'A Corrida de Digitação agora mede dificuldade, precisão e velocidade.',
  ] },
  { version: '1.5.1', title: 'Atalhos do Computador', date: '2026-09-15', changes: [
    'A tela de entrada ganhou botões para tentar abrir o Roblox e o Unity Hub instalados no computador.',
    'Os atalhos iniciam somente o aplicativo, sem abrir experiência, jogo ou projeto específico.',
    'A plataforma orienta o usuário quando o navegador solicitar confirmação para abrir outro aplicativo.',
  ], highlights: [
    'Roblox e Unity Hub agora podem ser iniciados diretamente pela tela de entrada.',
  ] },
  { version: '1.5.0', title: 'Eclipse de Entrada', date: '2026-09-15', changes: [
    'A plataforma ganhou uma abertura cinematográfica própria antes da escolha entre aluno e professor.',
    'A animação pode ser pulada e não se repete durante a mesma sessão de acesso.',
    'Pessoas que preferem movimento reduzido seguem diretamente para a tela de entrada.',
    'O relógio da plataforma permanece sincronizado e pontual com o horário de Brasília.',
    'Professor pode recuperar conquistas perdidas e corrigir presenças de qualquer data com segurança.',
    'Justificativas permanecem visíveis para o aluno e chegam aos avisos flutuantes do Nyx.',
  ], highlights: [
    'Uma nova abertura cinematográfica apresenta a Aula C# antes da escolha do perfil.',
    'O horário de Brasília agora atualiza no segundo certo, sem carregar minutos atrasados.',
    'Recuperação de conquistas, chamada manual por data e justificativas ficaram mais confiáveis.',
  ] },
  { version: '1.4.5', title: 'Código de Verdade', date: '2026-09-14', changes: [
    'Terminal agora compila e executa C# de verdade pelo Judge0, sem depender da IA.',
    'Entrada para Console.ReadLine pode ser preparada antes da execução do programa.',
    'Erros do navegador e das funções da Vercel podem ser registrados com segurança no Sentry.',
    'Visão da Viagem ganhou mapa real e interativo do Distrito Federal, com zoom, trajeto e cidades visitadas.',
    'Central de músicas permite pesquisar, tocar na hora, criar playlist pessoal e colaborar na playlist da sala.',
  ], highlights: [
    'O terminal agora executa C# de verdade e aceita entradas com Console.ReadLine.',
    'A Visão da Viagem ganhou um mapa real e interativo do Distrito Federal.',
    'A Central de Músicas ganhou pesquisa, reprodução imediata e playlists pessoais e da turma.',
    'O histórico mostra os resumos enviados, cada atividade aceita uma tentativa e o Nyx reúne avisos acolhedores.',
  ] },
  { version: '1.4.0', title: 'Nyx Conectado', date: '2026-09-11', changes: [
    'Gemini passa a ser a IA principal do Nyx, com os provedores anteriores mantidos como reservas automáticas.',
    'Professor pode pesquisar músicas pelo YouTube e Spotify sem expor as credenciais das APIs.',
    'Faixas aprovadas são reproduzidas nos players oficiais do YouTube e Spotify dentro da plataforma.',
    'Tour do professor e indicadores de saúde da IA foram atualizados para explicar a nova integração.',
  ] },
  { version: '1.3.0', title: 'Correção à Distância', date: '2026-09-10', changes: [
    'Professor pode editar e salvar o código do aluno diretamente pelo monitoramento.',
    'A correção é sincronizada com o editor aberto do aluno e fica identificada no painel.',
    'Aviso de conflito protege alterações mais novas feitas pelo aluno durante a correção.',
  ] },
  { version: '1.2.1', title: 'Aurora Renovada', date: '2026-09-07', changes: [
    'Nyx Aurora ganhou cortinas luminosas mais largas, fluidas e fiéis ao tema de aurora boreal.',
    'Efeitos em ciano, violeta e rosa agora se movimentam atrás do personagem sem prejudicar sua leitura.',
    'Cristal e detalhes visuais da aparência foram harmonizados com a nova iluminação.',
  ] },
  { version: '1.2.0', title: 'Horizontes do Nyx', date: '2026-09-05', changes: [
    'Lista de chamada com acompanhamento direto, indicadores e correções rápidas.',
    'Materiais, links de aula e recursos organizados para cada turma.',
    'Player musical por turma com controle do professor e sugestões moderadas.',
    'Terminal mais claro, responsivo e preparado para exercícios guiados.',
    'Navegação mais rápida com carregamento sob demanda dos recursos pesados.',
    'Novas identidades visuais para as aparências do Nyx Prisma Orbital.',
  ] },
  { version: '1.1.0', title: 'Rotina da turma', date: '2026-09-03', changes: [
    'Dê um nome a cada pet no editor do perfil.',
    'Minhas aulas organizadas por turno, mantendo as antigas em Sem turno.',
    'Lista de chamada com data, acesso registrado e correção manual protegida.',
    'Resumos, atividades e provas em uma área própria: criação manual sem IA e exclusão de resumos do professor.',
    'Versão visível e histórico das novidades da plataforma.',
    'Tutorial de teclado com frases correspondentes à letra estudada.',
  ] },
  { version: '1.0.0', title: 'Versão anterior', date: null, changes: ['Base anterior ao histórico de versões: avatares, pets e atividades de programação.'] },
];
export const CURRENT_RELEASE = RELEASES[0];
export const PLATFORM_VERSION = CURRENT_RELEASE.version;
