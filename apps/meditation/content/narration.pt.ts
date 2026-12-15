import type { NarrationLocale } from './narration.types';

export const pt: NarrationLocale = {
  language: 'pt',
  labels: {
    voice: 'Voz do sistema',
    voiceHint: 'Lê o texto na tela. A voz para quando você sai do reprodutor.',
    searching: 'Procurando uma voz…',
    unavailable: 'Voz indisponível. Você pode continuar lendo.',
    fullText: 'Texto completo',
    close: 'Fechar',
  },
  practices: {
    'sleep-descent': [
      'Encontre uma posição em que as costas possam descansar. Deixe passar uma respiração natural.',
      'Onde você sente melhor a saída do ar? Talvez nas narinas ou sob as costelas.',
      'Deixe o ar voltar sozinho. Acompanhe o caminho dele até o fim da expiração.',
      'Se for agradável, dê ao ar um pouco mais de tempo para sair.',
      'Escute o pequeno silêncio no fim da respiração. Deixe que ele dure o tempo que durar.',
      'A cada expiração, entregue um pouco mais do seu peso ao colchão.',
      'Os pensamentos podem ficar ao longe, como luzes no pé de uma colina.',
      'Agora deixe a respiração encontrar seu próprio ritmo. Você pode adormecer.',
    ],
    'sleep-quick-fall': [
      'Perceba a curva que sua cabeça desenha no travesseiro.',
      'Sinta o frescor do tecido em uma das bochechas ou na nuca.',
      'Deixe os olhos descansarem sob as pálpebras, como no fundo de dois barquinhos.',
      'Quando passar um pensamento, volte à maciez do tecido.',
      'Entregue ao travesseiro também o peso do maxilar.',
      'A noite pode cuidar do resto. Não há mais nada a acompanhar.',
    ],
    'stress-shoulders': [
      'Encontre um apoio para os antebraços. Deixe as mãos abertas ou levemente fechadas.',
      'Perceba a distância entre cada ombro e a orelha do mesmo lado.',
      'Ao soltar o ar, deixe um ombro descer alguns milímetros, se for confortável.',
      'Agora dê a mesma atenção ao outro ombro.',
      'Imagine que os cotovelos pesam um pouco mais. Observe o que muda na nuca.',
      'Mantenha esse apoio ao retomar sua atividade aos poucos.',
    ],
    'stress-unclench': [
      'Apoie as mãos onde elas precisem fazer o menor esforço possível.',
      'Leve a atenção aos dentes do fundo. Há espaço para um fio de ar entre eles?',
      'Deixe a ponta da língua encontrar seu lugar. Perceba o formato das bochechas.',
      'Sinta o polegar de uma das mãos. Deixe que ele se afaste um pouco do indicador.',
      'Passe para a outra mão. Deixe cada dedo descansar sobre a superfície que o sustenta.',
      'Mais abaixo, sinta o tecido sobre a barriga. Dê espaço para que ela se mova.',
      'Volte a esses três lugares. A boca, as mãos, a barriga.',
      'Escolha o gesto mais simples de repetir ao longo do dia.',
    ],
    'focus-morning': [
      'Observe a luz da manhã pousar sobre um objeto próximo.',
      'Percorra com os olhos uma de suas bordas, de uma ponta à outra.',
      'Que pequena tarefa merece o primeiro momento do seu dia?',
      'Imagine o primeiro gesto. Abrir um caderno, encher um copo, empurrar uma porta.',
      'Deixe as outras tarefas esperarem por algumas respirações.',
      'Volte à luz do ambiente. Faça aquele primeiro gesto no seu tempo.',
    ],
    'focus-one-thing': [
      'Escolha um ponto onde você sinta a respiração com facilidade.',
      'Fique ali por uma única respiração, do início ao fim.',
      'Na respiração seguinte, perceba o que muda exatamente nesse ponto.',
      'Se um pensamento levar você para longe, diga em silêncio “aqui” e volte ao mesmo ponto.',
      'Observe o instante em que o ar muda de direção.',
      'A cada distração, recomece com uma única respiração. Voltar faz parte da prática.',
      'Amplie a atenção para os sons do ambiente e mantenha esse ponto de referência.',
      'Leve essa maneira de voltar para a próxima atividade.',
    ],
    'anxiety-ground': [
      'Sinta o apoio do chão ou da cama. Localize um primeiro contato, talvez sob um calcanhar.',
      'Procure um segundo ponto do outro lado do corpo.',
      'Para o terceiro, sinta o peso do quadril sobre o apoio.',
      'Um quarto contato pode estar sob a palma de uma das mãos. A superfície é quente ou fresca?',
      'Encontre um quinto apoio à sua escolha, por mais leve que seja.',
      'Mantenha o contato mais nítido e olhe ao redor com calma.',
    ],
    'anxiety-wave': [
      'Escolha um ponto fixo no ambiente. Talvez um canto da janela.',
      'Sinta o apoio sob seu corpo. Você pode voltar a esse contato a qualquer momento.',
      'Se quiser, perceba uma sensação leve em uma das mãos.',
      'Observe os contornos dela. Onde começa a ficar menos nítida?',
      'Como a água sobre a areia, uma sensação pode avançar, recuar ou ficar um tempo no mesmo lugar.',
      'Volte a olhar para seu ponto de referência no ambiente. Deixe a mão descansar.',
      'Sinta novamente o peso do corpo. Ocupe todo o espaço de que precisar.',
      'Para terminar, escolha um som próximo e escute por alguns instantes.',
    ],
    'gratitude-three': [
      'Lembre de um pequeno prazer do dia. Um sabor, uma cor, um som.',
      'Deixe voltar um detalhe desse primeiro momento. Como estava a luz?',
      'Aparece uma segunda lembrança? Um gesto simples já basta.',
      'Procure um terceiro instante, talvez algo tão familiar que você quase não perceba.',
      'Fique com o momento que volta mais facilmente. Um só já basta.',
      'Dê a ele um nome de poucas palavras para encontrá-lo de novo à noite.',
    ],
    'gratitude-people': [
      'Pense em alguém cuja presença fez bem a você, mesmo que por um instante.',
      'Escolha uma cena em que essa pessoa fez algo por você.',
      'Onde você estava? Deixe o lugar tomar forma outra vez ao seu redor.',
      'Recupere um detalhe do gesto, o movimento de uma mão ou o tom de uma voz.',
      'O que esse gesto permitiu que você fizesse nos minutos seguintes?',
      'Formule um agradecimento com suas palavras, tão curto quanto quiser.',
      'Guarde essas palavras para você ou imagine que um dia vai dizê-las a essa pessoa.',
      'Volte aos sons ao seu redor. Deixe a lembrança se afastar aos poucos.',
    ],
    'dream-threshold': [
      'Acomode-se para a noite. Sinta onde as cobertas tocam seu corpo.',
      'Deixe os sons do quarto se misturarem aos de fora.',
      'Por trás das pálpebras, perceba uma nuance de luz ou de sombra.',
      'Pode aparecer uma forma, como um desenho nas nuvens. Deixe que ela mude.',
      'Se nada aparecer, fique apenas com a cor de fundo.',
      'Observe as imagens passarem de longe, como da plataforma de uma estação.',
      'Deixe os contornos se desfazerem. Você não precisa guardar nada.',
      'A próxima paisagem pode vir em um sonho. Descanse.',
    ],
    'dream-recall': [
      'Ao acordar, fique na mesma posição por alguns instantes, se estiver confortável.',
      'Que vestígio da noite ainda está aqui? Pode ser apenas uma emoção.',
      'Se uma imagem voltar, escolha um detalhe na borda da cena.',
      'O que estava acontecendo logo antes? Deixe voltar o que vier naturalmente.',
      'Dê um título a esse fragmento, mesmo que seja só uma cor.',
      'Quando quiser, você pode anotar essas poucas palavras.',
    ],
  },
  stories: {
    'story-forest': [
      {
        title: 'Uma folha dobrada',
        lines: [
          'Na beira da floresta, Lina cuidava da menor agência de correios do país. Uma caixa só, na altura de um esquilo.',
          'Toda tarde ela encontrava ali folhas de faia dobradas ao meio. As árvores escreviam umas às outras com a ponta de um espinho.',
          'Naquela tarde, um envelope trazia apenas um desenho no lugar do endereço. Três estrelas no fundo de uma xícara.',
        ],
      },
      {
        title: 'A entrega da tarde',
        lines: [
          'Lina guardou a carta no bolso e saiu com a lanterna. A trilha cheirava a pão quente e resina.',
          'Ao velho carvalho, entregou notícias das bolotas do vale. Depois mostrou a ele o desenho.',
          'O carvalho inclinou um galho em direção ao rio. Lá embaixo, sussurrou, às vezes se bebe o céu.',
        ],
      },
      {
        title: 'As xícaras da floresta',
        lines: [
          'Depois da chuva, cada toco tinha sua xícara. Lina encontrou uma cheia de musgo e outra cheia de avelãs.',
          'Na terceira dormia um caracol. Ela abaixou a lanterna para deixá-lo dormir.',
          'Então, bem perto da água, uma estrela pousou na cavidade de um salgueiro jovem. Depois vieram mais duas.',
        ],
      },
      {
        title: 'A primeira carta',
        lines: [
          'Lina colocou o envelope sobre a casca. O salgueiro abriu a carta tão devagar que as três estrelas ficaram no lugar.',
          'Era um convite das árvores grandes. A partir daquela noite o pequeno salgueiro podia juntar sua voz ao canto delas.',
          'Ele experimentou uma nota. Uma única folha vibrou e logo todas as outras encontraram o tom.',
        ],
      },
      {
        title: 'O caminho de volta',
        lines: [
          'No caminho de casa, Lina ouviu a nova nota viajar de galho em galho.',
          'Guardou a bolsa, apagou a lanterna e deixou uma fresta na janela, da largura exata de uma folha.',
          'A noite inteira, a cantiga entrou por aquela fresta. E na cavidade do salgueiro, três estrelas ficaram de vigília.',
        ],
      },
    ],
    'story-tide': [
      {
        title: 'Um quadrado azul',
        lines: [
          'Na hora em que o porto ficava lilás, Noé encontrou na gaveta um velho mapa da baía.',
          'Dobrou as pontas como a avó tinha ensinado. Logo havia um barquinho de papel na palma de sua mão.',
          'Na vela, um ponto dourado marcava uma ilha minúscula. Do cais, Noé nunca a tinha visto.',
        ],
      },
      {
        title: 'Na água',
        lines: [
          'No último degrau do porto, Noé colocou o barquinho sobre a água lisa como vidro.',
          'A maré levou o barco ao longo das casas. Em cada janela, alguém acendia uma luz.',
          'Noé caminhou ao lado dele, com uma das mãos no corrimão ainda morno de sol.',
        ],
      },
      {
        title: 'A passagem estreita',
        lines: [
          'O barquinho passou sob um arco de pedra. Noé subiu a pequena escada que passava por cima do arco.',
          'Do outro lado, encontrou de novo a vela azul entre duas boias. Ela girava devagar sobre si mesma.',
          'Naquele instante, a luz do farol varreu a baía e se demorou sobre uma rocha redonda.',
        ],
      },
      {
        title: 'A ilha do mapa',
        lines: [
          'Na maré baixa, a rocha mal aparecia acima da água. Um tufo de grama formava ali uma floresta minúscula.',
          'Noé reconheceu a curva desenhada na vela. Ali estava a ilha, a poucos passos de casa.',
          'Uma gaivota dobrou as asas na margem da ilha. O país inteiro era habitado.',
        ],
      },
      {
        title: 'A janela do porto',
        lines: [
          'Com a volta da maré, o barquinho veio bater de leve no degrau onde Noé esperava.',
          'Ele o colocou no peitoril da janela. Uma gota ainda brilhava na ponta da vela.',
          'Na cama, Noé fechou os olhos. Ao longe, o farol iluminava, um de cada vez, a gaivota, o mar e os sonhos dele.',
        ],
      },
    ],
  },
};
