import type { PracticalDreamGuide } from '@/apps/dreamer/features/guides/types';

// Keep all four chapters in the same order in every language. A bookmark belongs
// to a guide, even if a reader changes languages between visits.
export const PRACTICAL_DREAM_GUIDES: readonly PracticalDreamGuide[] = [
  {
    kind: 'practical',
    id: 'understand-dreams',
    en: {
      title: 'Why do we dream?',
      metaDescription: 'The main scientific theories about dreams, memory, emotions and consciousness.',
      intro: 'You finished school ten years ago. Last night someone handed you an exam paper. You even remembered the squeak of your old chair. Why would your sleeping brain send you back there now?',
      sections: [
        {
          heading: 'What can we learn about dreams?',
          paragraphs: [
            'To study dreaming in the lab, researchers can wake people at different points in the night and ask what was going through their minds just before they woke. They hear vivid stories, brief scenes and sometimes little more than a feeling.',
            'Dream reports are common in REM sleep, when the eyes move rapidly beneath the eyelids. They also occur in other stages of sleep. A morning with no memory of dreaming leaves open what happened overnight.',
            'Scientists are still exploring what dreams do. To see how several explanations might fit, follow the changes in the room around the blank page.',
          ],
        },
        {
          heading: 'Where did the classroom come from?',
          paragraphs: [
            'The paper stays blank. The chalk squeaks. It turns into the sound of a marker and the desks come together. You recognise the room where you’ll present your project tomorrow.',
            'Researchers comparing daytime diaries with dream journals have found fragments of waking experience in dreams. A replay of a whole event, just as it happened, is much rarer.',
            'Sleep helps consolidate memories. Dreaming might reflect some of that work. How much dreaming itself contributes to what you remember is still an open question.',
          ],
        },
        {
          heading: 'What if the feeling is familiar?',
          paragraphs: [
            'Imagine two endings. In one, someone is collecting the papers. Your stomach tightens. In the other, you remember you already graduated and walk outside laughing.',
            'The first might ring true if you’re worried about a question at tomorrow’s meeting. The second might capture the relief of finishing a long project. The same desk and paper could belong to either story.',
            'Some theories suggest that dreams let us rehearse difficult situations. Others explore how the brain weaves a story from spontaneous activity. None can tell you how tomorrow will go.',
          ],
        },
        {
          heading: 'Try two ways of reading a scene',
          paragraphs: [
            'Take a short passage from a dream. Write down what happened, then what it brings to mind. See whether you can think of two connections, even if the first seems obvious.',
          ],
          notes: [
            { label: 'What I remember', text: '“I’m covering the paper with my arm. I wish they’d give me one more minute.”' },
            { label: 'What comes to mind', text: '“I haven’t finished my presentation. I also came across a class photo yesterday.”' },
          ],
        },
      ],
      outro: 'You can leave more than one possibility open. Try asking “When did I last feel that way?” If nothing comes to mind, keep the scene as you remember it.',
    },
    fr: {
      title: 'Pourquoi rêvons-nous ?',
      metaDescription: 'Les principales théories scientifiques sur les rêves, la mémoire, les émotions et la conscience.',
      intro: 'Tu as quitté le lycée il y a dix ans. Cette nuit, pourtant, on t’a tendu une copie double. Tu as même retrouvé le grincement de ta chaise. Pourquoi ton cerveau a-t-il choisi ce matin pour te faire repasser le bac ?',
      sections: [
        {
          heading: 'Que sait-on des rêves ?',
          paragraphs: [
            'En laboratoire, pour savoir si quelqu’un rêvait, on peut le réveiller à différents moments de la nuit et lui demander ce qui lui passait par la tête juste avant. On recueille ainsi des histoires très vivantes, mais aussi des scènes brèves, une pensée, parfois une impression difficile à raconter.',
            'Ces récits sont fréquents pendant le sommeil paradoxal, la phase où les yeux bougent rapidement sous les paupières. On en recueille aussi dans d’autres phases. Et un matin sans souvenir ne permet pas de conclure que tu n’as pas rêvé.',
            'Reste la question du rôle des rêves. Les chercheurs en discutent encore. Pour voir pourquoi plusieurs explications peuvent coexister, regarde ce qui change autour de la copie.',
          ],
        },
        {
          heading: 'D’où vient cette salle de classe ?',
          paragraphs: [
            'Sur la table, la feuille est blanche. Au tableau, une craie grince. Le son devient celui d’un feutre et les rangées de tables se rejoignent. Tu reconnais la salle où tu dois présenter ton projet demain.',
            'Ce mélange donne une piste. En comparant des journaux de journée et de nuit, des chercheurs ont retrouvé des fragments de la vie éveillée dans les rêves. La reprise à l’identique de toute une journée est beaucoup plus rare.',
            'Le sommeil participe à la consolidation des souvenirs. Le rêve pourrait refléter une partie de ce travail. Reste à savoir si le fait de rêver joue lui-même un rôle dans ce que tu retiens.',
          ],
        },
        {
          heading: 'Et si c’était la même émotion ?',
          paragraphs: [
            'Imagine deux fins. Dans la première, la surveillante ramasse les copies. Tu as le ventre noué. Dans la seconde, tu réalises que tu as déjà ton diplôme et tu sors dans la cour en riant.',
            'Même table, même feuille, deux expériences très différentes. Si tu redoutes une question en réunion, la première scène te parlera peut-être. Si tu viens de terminer un gros projet, ce sera peut-être le soulagement de la seconde.',
            'D’autres hypothèses proposent que le rêve mette en scène des situations difficiles ou que le cerveau donne une forme d’histoire à son activité spontanée. Aucune de ces idées ne permet de déduire ce qui va t’arriver demain.',
          ],
        },
        {
          heading: 'Comment explorer ton propre rêve ?',
          paragraphs: [
            'Relis une scène courte. Mets les faits sur une ligne et les rapprochements qui te viennent sur une autre. Essaie de trouver deux explications possibles, même si la première te semble évidente.',
          ],
          notes: [
            { label: 'Ce dont je me souviens', text: '« Je cache ma feuille avec le bras. Je voudrais qu’on me laisse encore une minute. »' },
            { label: 'Ce que ça m’évoque', text: '« Je n’ai pas fini ma présentation. Et hier, j’ai retrouvé une photo de classe. Les deux me reviennent. »' },
          ],
        },
      ],
      outro: 'Tu peux garder plusieurs pistes ouvertes. Une bonne question pour commencer est souvent « Quand ai-je ressenti cela pour la dernière fois ? » Si rien ne te vient, tu peux garder le récit tel quel.',
    },
    es: {
      title: '¿Por qué soñamos?',
      metaDescription: 'Las principales teorías científicas sobre los sueños, la memoria, las emociones y la consciencia.',
      intro: 'Terminaste el instituto hace diez años. Sin embargo, anoche te entregaron una hoja de examen. Hasta reconociste el chirrido de tu silla. ¿Por qué has vuelto a esa aula precisamente ahora?',
      sections: [
        {
          heading: '¿Qué sabemos de los sueños?',
          paragraphs: [
            'En el laboratorio, los investigadores pueden despertar a una persona en distintos momentos de la noche y preguntarle qué le pasaba por la cabeza justo antes. Recogen historias muy vivas, escenas fugaces y, a veces, apenas una sensación.',
            'Estos relatos son frecuentes durante el sueño REM, cuando los ojos se mueven rápidamente bajo los párpados. También aparecen en otras fases. Una mañana sin recuerdos deja abierta la posibilidad de que hayas soñado.',
            'La función de los sueños sigue siendo una pregunta abierta. Para ver cómo pueden encajar varias explicaciones, fíjate en lo que cambia alrededor de la hoja.',
          ],
        },
        {
          heading: '¿De dónde viene esa aula?',
          paragraphs: [
            'La hoja sigue en blanco. El chirrido de la tiza se convierte en el sonido de un rotulador y los pupitres se juntan. Reconoces la sala donde presentarás tu proyecto mañana.',
            'Al comparar diarios de la vida cotidiana con diarios de sueños, los investigadores encuentran fragmentos de experiencias reales. Es mucho menos frecuente revivir un episodio entero tal como sucedió.',
            'Dormir ayuda a consolidar los recuerdos. Los sueños podrían reflejar parte de ese trabajo. Sigue sin estar claro qué papel desempeña el propio acto de soñar en lo que recuerdas.',
          ],
        },
        {
          heading: '¿Y si reconoces la emoción?',
          paragraphs: [
            'Imagina dos finales. En uno empiezan a recoger los exámenes y sientes un nudo en el estómago. En el otro recuerdas que ya tienes el título y sales al patio riéndote.',
            'La primera escena puede resultarte familiar si temes una pregunta en la reunión. Si acabas de terminar un proyecto largo, quizá reconozcas el alivio de la segunda. La mesa y la hoja son idénticas.',
            'Otras teorías exploran cómo ensayamos situaciones difíciles en sueños o cómo el cerebro construye un relato a partir de su actividad espontánea. Ninguna permite adivinar qué pasará mañana.',
          ],
        },
        {
          heading: 'Busca dos conexiones posibles',
          paragraphs: [
            'Elige una escena breve. Separa lo que ocurrió de lo que te sugiere. Prueba a encontrar dos posibles conexiones aunque la primera te parezca evidente.',
          ],
          notes: [
            { label: 'Lo que recuerdo', text: '«Tapo la hoja con el brazo. Ojalá me den un minuto más».' },
            { label: 'Lo que me sugiere', text: '«Me falta terminar la presentación. Además, ayer encontré una foto de clase».' },
          ],
        },
      ],
      outro: 'Puedes dejar varias posibilidades abiertas. Pregúntate cuándo te sentiste así por última vez. Si no se te ocurre nada, guarda la escena tal como la recuerdas.',
    },
    de: {
      title: 'Warum träumen wir?',
      metaDescription: 'Die wichtigsten wissenschaftlichen Theorien über Träume, Gedächtnis, Emotionen und Bewusstsein.',
      intro: 'Dein Schulabschluss ist zehn Jahre her. Trotzdem hat dir letzte Nacht jemand einen Prüfungsbogen hingelegt. Sogar das Quietschen deines Stuhls war wieder da. Warum schickt dich dein Gehirn ausgerechnet jetzt zurück in die Schule?',
      sections: [
        {
          heading: 'Was wissen wir über Träume?',
          paragraphs: [
            'Im Schlaflabor können Forschende Menschen zu unterschiedlichen Zeiten wecken und fragen, was ihnen gerade durch den Kopf ging. Manche erzählen lebhafte Geschichten, andere erinnern sich an eine kurze Szene oder nur an ein schwer zu beschreibendes Gefühl.',
            'Im REM-Schlaf, wenn sich die Augen unter den Lidern schnell bewegen, berichten besonders viele von Träumen. Auch in anderen Schlafphasen wird geträumt. Wenn dir morgens nichts einfällt, kannst du also trotzdem geträumt haben.',
            'Welche Aufgabe Träume erfüllen, ist noch offen. Achte einmal darauf, was sich um das leere Blatt herum verändert. An dieser Szene lassen sich mehrere Erklärungen durchspielen.',
          ],
        },
        {
          heading: 'Woher kommt das Klassenzimmer?',
          paragraphs: [
            'Das Blatt bleibt leer. Aus dem Quietschen der Kreide wird das Geräusch eines Filzstifts. Die Tische rücken zusammen. Du erkennst den Raum, in dem du morgen dein Projekt vorstellst.',
            'Beim Vergleich von Tagesaufzeichnungen und Traumtagebüchern finden Forschende in Träumen Bruchstücke von Erlebnissen aus dem Alltag. Viel seltener spielt sich ein ganzes Ereignis genauso ab, wie es passiert ist.',
            'Im Schlaf festigen sich Erinnerungen. Träume könnten einen Teil dieser Arbeit widerspiegeln. Wie viel das Träumen selbst dazu beiträgt, was wir behalten, wird noch erforscht.',
          ],
        },
        {
          heading: 'Kommt dir das Gefühl bekannt vor?',
          paragraphs: [
            'Stell dir zwei Ausgänge vor. Im ersten werden die Bögen eingesammelt. Dir wird flau im Magen. Im zweiten fällt dir ein, dass du dein Zeugnis schon hast. Lachend gehst du auf den Hof.',
            'Vielleicht kennst du das erste Gefühl, weil du morgen eine schwierige Frage erwartest. Hast du gerade ein langes Projekt abgeschlossen, trifft es vielleicht eher die Erleichterung in der zweiten Szene.',
            'Andere Theorien befassen sich damit, ob wir im Traum schwierige Situationen durchspielen oder ob das Gehirn aus spontaner Aktivität eine Geschichte formt. Wie die Besprechung morgen läuft, verrät dir keine davon.',
          ],
        },
        {
          heading: 'Finde zwei mögliche Verbindungen',
          paragraphs: [
            'Greif eine kurze Szene heraus. Halte getrennt fest, was geschehen ist und woran es dich erinnert. Suche auch dann nach einer zweiten Idee, wenn die erste offensichtlich scheint.',
          ],
          notes: [
            { label: 'Was ich noch weiß', text: '„Ich verdecke das Blatt mit dem Arm. Wenn ich doch noch eine Minute hätte.“' },
            { label: 'Was mir dazu einfällt', text: '„Meine Präsentation ist noch nicht fertig. Außerdem habe ich gestern ein altes Klassenfoto gefunden.“' },
          ],
        },
      ],
      outro: 'Du kannst mehrere Möglichkeiten offenlassen. Frag dich, wann du dich zuletzt so gefühlt hast. Fällt dir nichts ein, darf die Szene einfach für sich stehen.',
    },
    it: {
      title: 'Perché sogniamo?',
      metaDescription: 'Le principali teorie scientifiche su sogni, memoria, emozioni e coscienza.',
      intro: 'Hai finito la scuola dieci anni fa. Eppure stanotte ti hanno consegnato un foglio per l’esame di maturità. Hai riconosciuto perfino il cigolio della sedia. Perché sei di nuovo in quell’aula proprio adesso?',
      sections: [
        {
          heading: 'Cosa sappiamo dei sogni?',
          paragraphs: [
            'In laboratorio si può svegliare una persona in momenti diversi della notte e chiederle cosa le passava per la mente poco prima. C’è chi racconta una storia vivida, chi descrive una breve scena e chi ricorda appena una sensazione.',
            'Questi racconti sono frequenti durante il sonno REM, quando gli occhi si muovono rapidamente sotto le palpebre. Si sogna anche in altre fasi. Una mattina senza ricordi non basta per concludere che tu non abbia sognato.',
            'La funzione dei sogni resta una domanda aperta. Per capire come possano convivere spiegazioni diverse, osserva cosa cambia intorno a quel foglio.',
          ],
        },
        {
          heading: 'Da dove viene l’aula?',
          paragraphs: [
            'Il foglio resta bianco. Lo stridio del gesso diventa il rumore di un pennarello e i banchi si uniscono. Riconosci la sala dove domani presenterai il tuo progetto.',
            'Confrontando i diari della giornata con quelli dei sogni, i ricercatori ritrovano nei sogni frammenti di vita quotidiana. Rivivere un intero episodio esattamente come si è svolto è molto più raro.',
            'Il sonno contribuisce a consolidare i ricordi. Il sogno potrebbe riflettere parte di questo lavoro. Resta da capire quanto l’atto di sognare contribuisca a ciò che ricordi.',
          ],
        },
        {
          heading: 'E se riconoscessi l’emozione?',
          paragraphs: [
            'Immagina due finali. Nel primo stanno ritirando i fogli e senti un nodo allo stomaco. Nel secondo ti ricordi che hai già il diploma ed esci in cortile ridendo.',
            'Se temi una domanda durante la riunione, forse ti ritrovi nella prima scena. Se hai appena finito un lungo progetto, magari riconosci il sollievo della seconda. Il banco e il foglio sono gli stessi.',
            'Altre ipotesi esplorano come in sogno si possano simulare situazioni difficili o come il cervello costruisca una storia a partire dall’attività spontanea. Nessuna può dirti come andrà domani.',
          ],
        },
        {
          heading: 'Cerca due possibili collegamenti',
          paragraphs: [
            'Scegli una breve scena. Scrivi cosa è successo e poi, a parte, cosa ti fa venire in mente. Prova a trovare due collegamenti anche se il primo ti sembra evidente.',
          ],
          notes: [
            { label: 'Cosa ricordo', text: '«Copro il foglio col braccio. Vorrei che mi lasciassero ancora un minuto.»' },
            { label: 'Cosa mi viene in mente', text: '«Devo finire la presentazione. E ieri ho ritrovato una foto di classe.»' },
          ],
        },
      ],
      outro: 'Puoi lasciare aperte più possibilità. Prova a chiederti quando hai provato quella sensazione per l’ultima volta. Se non ti viene in mente nulla, conserva la scena così com’è.',
    },
    pt: {
      title: 'Por que sonhamos?',
      metaDescription: 'As principais teorias científicas sobre os sonhos, a memória, as emoções e a consciência.',
      intro: 'Você terminou a escola há dez anos. Mesmo assim, ontem à noite alguém entregou a você uma folha de prova. Até o rangido da cadeira parecia familiar. Por que voltar àquela sala justo agora?',
      sections: [
        {
          heading: 'O que sabemos sobre os sonhos?',
          paragraphs: [
            'No laboratório, os pesquisadores podem acordar uma pessoa em vários momentos da noite e perguntar o que passava pela cabeça dela logo antes. Há quem conte uma história vívida, quem descreva uma cena breve e quem se lembre apenas de uma sensação.',
            'Esses relatos são frequentes no sono REM, quando os olhos se movem rapidamente sob as pálpebras. Também há sonhos em outras fases. Mesmo sem nenhuma lembrança pela manhã, você pode ter sonhado.',
            'A função dos sonhos continua em aberto. Para entender como várias explicações podem fazer sentido ao mesmo tempo, repare no que muda ao redor da folha em branco.',
          ],
        },
        {
          heading: 'De onde veio essa sala de aula?',
          paragraphs: [
            'A folha continua em branco. O chiado do giz vira o som de uma caneta e as carteiras se juntam. Você reconhece a sala onde vai apresentar seu projeto amanhã.',
            'Ao comparar anotações sobre o dia com diários de sonhos, pesquisadores encontram nos sonhos fragmentos de experiências da vida cotidiana. É bem mais raro reviver um episódio inteiro exatamente como aconteceu.',
            'O sono ajuda a consolidar memórias. Os sonhos podem refletir parte desse trabalho. Ainda se estuda o papel do próprio ato de sonhar naquilo que a gente guarda na memória.',
          ],
        },
        {
          heading: 'E se a emoção for familiar?',
          paragraphs: [
            'Imagine dois finais. No primeiro, começam a recolher as provas e você sente um aperto no estômago. No segundo, você se lembra de que já tem o diploma e sai rindo para o pátio.',
            'Se você teme uma pergunta na reunião, talvez se reconheça na primeira cena. Se acabou de concluir um projeto longo, talvez reconheça o alívio da segunda. A carteira e a folha são as mesmas.',
            'Outras hipóteses exploram como ensaiamos situações difíceis nos sonhos ou como o cérebro cria uma história a partir da atividade espontânea. Nenhuma delas prevê o que vai acontecer amanhã.',
          ],
        },
        {
          heading: 'Experimente duas leituras da cena',
          paragraphs: [
            'Escolha uma cena curta. Anote o que aconteceu e, separadamente, o que isso traz à memória. Procure duas ligações possíveis mesmo que a primeira pareça óbvia.',
          ],
          notes: [
            { label: 'O que lembro', text: '“Cubro a folha com o braço. Queria que me dessem mais um minuto.”' },
            { label: 'O que me vem à cabeça', text: '“Ainda preciso terminar a apresentação. E ontem encontrei uma foto da turma.”' },
          ],
        },
      ],
      outro: 'Você pode deixar mais de uma possibilidade em aberto. Pergunte quando sentiu algo parecido pela última vez. Se nada vier à mente, guarde a cena como ela apareceu.',
    },
  },
  {
    kind: 'practical',
    id: 'remember-dreams',
    en: {
      title: 'How to remember your dreams',
      metaDescription: 'A gentle wake-up routine to capture dream fragments before they fade.',
      intro: 'You open your eyes. You know you’ve been dreaming, but all that’s left is a light in the mist. Where do you start when the whole story has disappeared?',
      sections: [
        {
          heading: 'Start with what’s left',
          paragraphs: [
            '“What did I dream about?” can feel like a huge question. Bring it down to a single moment. What was the last thing you saw, heard or felt?',
            'If you’re comfortable, give yourself a few seconds in bed. Perhaps you can picture a lit window, hear footsteps or recall a feeling of floating. Pick the easiest detail to name.',
            'Only an emotion left? Write “relief”. You can come back to that word even if you have no idea what you were relieved about.',
          ],
        },
        {
          heading: 'How do you describe a fading image?',
          paragraphs: [
            'Two people could watch the same scene. One writes “lighthouse, sea, calm”. The other remembers a white flash and the worry of losing sight of the shore. Both have the start of a note.',
            'Now try working backwards. “Just before I saw the light, where was I?” If another image comes, give it a few words. If it doesn’t, leave a gap in the story.',
          ],
        },
        {
          heading: 'Keep the words you woke up with',
          paragraphs: [
            'Speak or write a few words in your journal, whichever feels easiest. Here’s how one entry might look at two different points in the morning.',
          ],
          notes: [
            { label: 'On waking · 7:12 am', text: '“Lighthouse. Very dark sea. I feel calm.”' },
            { label: 'A detail returns · 9:40 am', text: '“I heard the keys in my pocket and pictured myself at the lighthouse door. I had a key in my hand. I can’t remember whether I went inside.”' },
          ],
        },
        {
          heading: 'Make tomorrow’s first step easy',
          paragraphs: [
            'Keep the first note and add what came back later. That way you can tell which details were there on waking. If you have an idea about the meaning, add a separate question. “Does that lighthouse remind me of summers with my grandmother?”',
            'Tonight, choose where you’ll leave your note. Put a notebook by the bed if you share a room and prefer silence. If you like telling stories aloud, find the record button before you go to sleep.',
            'In the morning, ask “What’s left?” A colour or a word is enough. There’s no need to set an extra alarm or finish the story right away.',
          ],
        },
      ],
      outro: 'A blank morning is fine. Start your day. If a detail returns over breakfast or on the bus, catch it then. Otherwise you can leave the page empty.',
    },
    fr: {
      title: 'Se souvenir de ses rêves',
      metaDescription: 'Une routine douce au réveil pour capter les fragments avant qu’ils ne s’effacent.',
      intro: 'Tu ouvres les yeux. Tu sais que tu viens de rêver, mais il ne reste qu’une lumière dans la brume. Par où commencer quand toute l’histoire a disparu ?',
      sections: [
        {
          heading: 'Pars de ce qui reste',
          paragraphs: [
            '« De quoi ai-je rêvé ? » La question est vaste. Ramène-la à un seul instant. Quelle est la dernière chose que tu as vue, entendue ou ressentie ?',
            'Si tu es bien dans ton lit, accorde-toi quelques secondes. Tu revois une fenêtre éclairée, tu entends des pas, tu as la sensation de flotter. Choisis ce qui te revient le plus facilement et donne-lui un nom.',
            'Il ne te reste qu’une émotion ? Écris « soulagement ». Tu pourras y revenir même si tu ignores encore ce qui t’a soulagé.',
          ],
        },
        {
          heading: 'Comment raconter une image qui s’efface ?',
          paragraphs: [
            'Deux personnes peuvent avoir vu la même scène. L’une écrit « phare, mer, calme ». L’autre se rappelle surtout un éclat blanc et l’inquiétude de ne plus voir le rivage. Les deux ont de quoi commencer une note.',
            'Tu peux ensuite remonter le fil. Demande-toi « Et juste avant cette lumière, où étais-je ? » Si une autre image apparaît, donne-lui quelques mots. Si rien ne vient, laisse un blanc dans ton récit.',
          ],
        },
        {
          heading: 'Garde les mots du réveil',
          paragraphs: [
            'En quelques secondes, tu peux dicter ce dont tu te souviens ou l’écrire dans ton journal. Choisis ce qui te demande le moins d’effort. Voici à quoi pourrait ressembler la même note à deux moments de la journée.',
          ],
          notes: [
            { label: 'Au réveil · 7 h 12', text: '« Phare. Mer très sombre. Je me sens calme. »' },
            { label: 'Un détail revient · 9 h 40', text: '« En entendant les clés dans ma poche, je me revois devant la porte du phare. J’avais une clé dans la main. Je ne sais plus si je suis entré. »' },
          ],
        },
        {
          heading: 'Prépare le premier geste ce soir',
          paragraphs: [
            'Garde la première note et ajoute ce qui t’est revenu. Tu sauras ainsi quels détails étaient déjà là au réveil. Si tu as une idée du sens, écris-la à part, sous forme de question. « Est-ce que ce phare me rappelle les vacances chez ma grand-mère ? »',
            'Choisis avant de te coucher où tu laisseras ta note. Si tu dors à deux et que tu préfères le silence, pose un carnet près du lit. Si tu aimes raconter à voix haute, repère le bouton de l’enregistreur pour le retrouver facilement demain.',
            'Au prochain réveil, reprends simplement la question du début. « Qu’est-ce qui me reste ? » Une couleur ou un mot suffit. Tu n’as besoin ni de programmer un réveil supplémentaire ni de finir ton récit sur le moment.',
          ],
        },
      ],
      outro: 'Et les matins où rien ne revient ? Tu peux commencer ta journée. Si un détail ressurgit dans le bus ou au petit déjeuner, note-le à ce moment-là. Sinon, laisse cette page vide.',
    },
    es: {
      title: 'Cómo recordar tus sueños',
      metaDescription: 'Una rutina suave al despertar para capturar fragmentos antes de que desaparezcan.',
      intro: 'Abres los ojos. Sabes que acabas de soñar y solo queda una luz entre la niebla. ¿Por dónde empezar si ha desaparecido toda la historia?',
      sections: [
        {
          heading: 'Empieza por lo que queda',
          paragraphs: [
            '«¿Qué he soñado?» es una pregunta enorme. Redúcela a un instante. ¿Qué fue lo último que viste, oíste o sentiste?',
            'Si estás a gusto en la cama, date unos segundos. Quizá veas una ventana iluminada, oigas pasos o recuerdes la sensación de flotar. Elige el detalle más fácil de nombrar.',
            '¿Solo queda una emoción? Escribe «alivio». Podrás volver a esa palabra aunque aún no sepas qué te alivió.',
          ],
        },
        {
          heading: '¿Cómo contar una imagen que se borra?',
          paragraphs: [
            'Dos personas pueden ver la misma escena. Una apunta «faro, mar, calma». La otra recuerda un destello blanco y la inquietud de perder de vista la orilla. Ambas tienen un punto de partida.',
            'Intenta retroceder un instante. «Justo antes de ver esa luz, ¿dónde estaba?» Si aparece otra imagen, descríbela en pocas palabras. Si no llega, deja un hueco en el relato.',
          ],
        },
        {
          heading: 'Conserva las palabras del despertar',
          paragraphs: [
            'Dicta lo que recuerdas o escríbelo en el diario. Elige lo que te cueste menos. Así podría quedar la misma nota en dos momentos de la mañana.',
          ],
          notes: [
            { label: 'Al despertar · 7:12', text: '«Faro. Mar muy oscuro. Siento calma».' },
            { label: 'Vuelve un detalle · 9:40', text: '«Al oír las llaves en el bolsillo, vuelvo a verme ante la puerta del faro. Tenía una llave en la mano. No recuerdo si entré».' },
          ],
        },
        {
          heading: 'Prepara el primer gesto esta noche',
          paragraphs: [
            'Conserva la nota original y añade lo que te vino después. Así sabrás qué detalles ya estaban al despertar. Si piensas en un significado, escríbelo aparte como pregunta. «¿Me recuerda ese faro a los veranos con mi abuela?»',
            'Antes de acostarte elige dónde escribirás. Si compartes habitación y prefieres el silencio, deja una libreta junto a la cama. Si te gusta hablar, localiza el botón de grabación esta noche.',
            'Mañana vuelve a la pregunta inicial. «¿Qué me queda?» Un color o una palabra bastan. Puedes dejar el relato a medias sin poner otra alarma.',
          ],
        },
      ],
      outro: 'Si no vuelve nada, empieza el día. Quizá recuerdes un detalle al desayunar o en el autobús. Apúntalo entonces. También puedes dejar la página en blanco.',
    },
    de: {
      title: 'So erinnerst du dich an Träume',
      metaDescription: 'Eine ruhige Aufwachroutine, um Traumfragmente festzuhalten, bevor sie verblassen.',
      intro: 'Du öffnest die Augen und weißt, dass du gerade geträumt hast. Geblieben ist ein Licht im Nebel. Wo anfangen, wenn die ganze Geschichte verschwunden ist?',
      sections: [
        {
          heading: 'Beginne mit dem, was noch da ist',
          paragraphs: [
            '„Was habe ich geträumt?“ kann eine riesige Frage sein. Nimm dir einen einzigen Augenblick vor. Was hast du zuletzt gesehen, gehört oder gespürt?',
            'Wenn du bequem liegst, gönn dir ein paar Sekunden. Vielleicht siehst du ein erleuchtetes Fenster, hörst Schritte oder erinnerst dich ans Schweben. Gib dem Detail einen Namen, das dir am leichtesten einfällt.',
            'Ist nur ein Gefühl geblieben? Schreib „Erleichterung“. Du kannst darauf zurückkommen, auch wenn du noch nicht weißt, was dich erleichtert hat.',
          ],
        },
        {
          heading: 'Wie beschreibst du ein verblassendes Bild?',
          paragraphs: [
            'Zwei Menschen können dieselbe Szene sehen. Einer schreibt „Leuchtturm, Meer, Ruhe“. Dem anderen bleibt ein weißes Aufleuchten und die Sorge, das Ufer aus den Augen zu verlieren. Beides ist ein Anfang.',
            'Geh dann einen Schritt zurück. „Wo war ich, kurz bevor ich das Licht sah?“ Taucht ein weiteres Bild auf, beschreibe es mit wenigen Worten. Sonst lass die Lücke stehen.',
          ],
        },
        {
          heading: 'Bewahre die ersten Worte auf',
          paragraphs: [
            'Sprich deine Erinnerung ein oder schreib sie ins Tagebuch. Wähle, was dir leichter fällt. So könnte dieselbe Notiz zu zwei Zeitpunkten aussehen.',
          ],
          notes: [
            { label: 'Beim Aufwachen · 7:12 Uhr', text: '„Leuchtturm. Sehr dunkles Meer. Ich bin ganz ruhig.“' },
            { label: 'Ein Detail kehrt zurück · 9:40 Uhr', text: '„Als die Schlüssel in meiner Tasche klirren, sehe ich mich vor der Tür des Leuchtturms. Ich hatte einen Schlüssel in der Hand. Ob ich hineinging, weiß ich nicht mehr.“' },
          ],
        },
        {
          heading: 'Bereite den Morgen heute Abend vor',
          paragraphs: [
            'Behalte die erste Notiz und ergänze, was später wiederkommt. Dann weißt du, was schon beim Aufwachen da war. Eine mögliche Bedeutung kannst du als eigene Frage festhalten. „Erinnert mich der Leuchtturm an die Ferien bei meiner Oma?“',
            'Entscheide vor dem Schlafengehen, wo du deine Notiz hinterlässt. Wenn du leise bleiben möchtest, leg ein Heft neben das Bett. Erzählst du lieber laut, schau heute schon nach der Aufnahmetaste.',
            'Frag dich morgen nur „Was ist noch da?“ Eine Farbe oder ein Wort genügt. Du brauchst weder einen zusätzlichen Wecker noch eine fertige Geschichte.',
          ],
        },
      ],
      outro: 'An manchen Morgen bleibt die Seite leer. Beginne deinen Tag. Fällt dir beim Frühstück oder im Bus doch noch etwas ein, halte es dann fest.',
    },
    it: {
      title: 'Come ricordare i tuoi sogni',
      metaDescription: 'Una routine dolce al risveglio per catturare i frammenti prima che svaniscano.',
      intro: 'Apri gli occhi. Sai di aver appena sognato, ma resta solo una luce nella nebbia. Da dove cominciare quando tutta la storia è svanita?',
      sections: [
        {
          heading: 'Parti da quello che resta',
          paragraphs: [
            '«Cosa ho sognato?» è una domanda enorme. Riducila a un solo istante. Qual è l’ultima cosa che hai visto, sentito o provato?',
            'Se stai bene a letto, concediti qualche secondo. Forse rivedi una finestra illuminata, senti dei passi o ricordi la sensazione di galleggiare. Scegli il dettaglio più facile da nominare.',
            'È rimasta solo un’emozione? Scrivi «sollievo». Potrai tornare a quella parola anche se ancora non sai cosa ti abbia dato sollievo.',
          ],
        },
        {
          heading: 'Come raccontare un’immagine che svanisce?',
          paragraphs: [
            'Due persone possono guardare la stessa scena. Una scrive «faro, mare, calma». L’altra ricorda un lampo bianco e il timore di perdere di vista la riva. Entrambe hanno un punto da cui cominciare.',
            'Prova a fare un passo indietro. «Dov’ero un attimo prima di vedere la luce?» Se compare un’altra immagine, descrivila in poche parole. Se non arriva, lascia uno spazio nel racconto.',
          ],
        },
        {
          heading: 'Conserva le parole del risveglio',
          paragraphs: [
            'Puoi dettare quello che ricordi o scriverlo nel diario. Scegli il modo più semplice per te. Ecco come potrebbe apparire lo stesso appunto in due momenti della mattina.',
          ],
          notes: [
            { label: 'Al risveglio · 7:12', text: '«Faro. Mare molto scuro. Sento una grande calma.»' },
            { label: 'Torna un dettaglio · 9:40', text: '«Al tintinnio delle chiavi in tasca mi rivedo davanti alla porta del faro. Avevo una chiave in mano. Non ricordo se ho aperto.»' },
          ],
        },
        {
          heading: 'Prepara il primo gesto stasera',
          paragraphs: [
            'Conserva il primo appunto e aggiungi quello che ti torna in mente. Così distinguerai i dettagli già presenti al risveglio. Se pensi a un significato, scrivilo a parte come domanda. «Questo faro mi ricorda le estati dalla nonna?»',
            'Prima di coricarti scegli dove lasciare la nota. Se condividi la stanza e preferisci il silenzio, tieni un quaderno accanto al letto. Se ti piace raccontare a voce, cerca già stasera il tasto per registrare.',
            'Domani riprendi la domanda iniziale. «Cosa mi resta?» Bastano un colore o una parola. Non serve puntare un’altra sveglia né terminare subito il racconto.',
          ],
        },
      ],
      outro: 'Se non torna nulla, comincia la giornata. Magari ricorderai qualcosa a colazione o sull’autobus. Annotalo allora. Puoi anche lasciare la pagina bianca.',
    },
    pt: {
      title: 'Como lembrar dos seus sonhos',
      metaDescription: 'Uma rotina suave ao acordar para capturar os fragmentos antes que eles desapareçam.',
      intro: 'Você abre os olhos. Sabe que acabou de sonhar, mas só sobrou uma luz na névoa. Por onde começar quando a história inteira sumiu?',
      sections: [
        {
          heading: 'Comece pelo que ficou',
          paragraphs: [
            '“Com o que eu sonhei?” pode parecer uma pergunta enorme. Volte a um único instante. Qual foi a última coisa que você viu, ouviu ou sentiu?',
            'Se estiver confortável na cama, espere alguns segundos. Talvez apareça uma janela iluminada, o som de passos ou a sensação de flutuar. Escolha o detalhe mais fácil de nomear.',
            'Só ficou uma emoção? Escreva “alívio”. Você pode voltar a essa palavra mesmo que ainda não saiba o que trouxe esse alívio.',
          ],
        },
        {
          heading: 'Como contar uma imagem que está sumindo?',
          paragraphs: [
            'Duas pessoas podem ver a mesma cena. Uma escreve “farol, mar, calma”. A outra lembra de um clarão branco e do medo de perder a praia de vista. As duas têm por onde começar.',
            'Tente voltar um pouco no tempo. “Onde eu estava logo antes de ver aquela luz?” Se vier outra imagem, descreva em poucas palavras. Se nada vier, deixe uma lacuna na história.',
          ],
        },
        {
          heading: 'Guarde as palavras do despertar',
          paragraphs: [
            'Dite o que lembra ou escreva no diário. Escolha o que exigir menos esforço. Veja como uma mesma anotação pode ficar em dois momentos da manhã.',
          ],
          notes: [
            { label: 'Ao acordar · 7h12', text: '“Farol. Mar muito escuro. Sinto uma calma enorme.”' },
            { label: 'Um detalhe volta · 9h40', text: '“Quando ouço as chaves no bolso, me vejo de novo na porta do farol. Tinha uma chave na mão. Não lembro se entrei.”' },
          ],
        },
        {
          heading: 'Facilite o primeiro gesto de amanhã',
          paragraphs: [
            'Guarde a primeira anotação e acrescente o que voltou depois. Assim você distingue o que já estava na memória ao acordar. Se pensar em um significado, escreva uma pergunta à parte. “Será que o farol me lembra as férias na casa da minha avó?”',
            'Antes de dormir, escolha onde vai deixar a anotação. Se você divide o quarto e prefere silêncio, deixe um caderno ao lado da cama. Se gosta de contar em voz alta, encontre o botão de gravar hoje à noite.',
            'Pela manhã, volte à pergunta inicial. “O que ficou?” Uma cor ou uma palavra basta. Você pode deixar a história pela metade e manter o alarme de sempre.',
          ],
        },
      ],
      outro: 'Se nada voltar, comece o dia. Talvez um detalhe apareça no café da manhã ou no ônibus. Anote nessa hora. Também pode deixar a página em branco.',
    },
  },
  {
    kind: 'practical',
    id: 'dream-journal',
    en: {
      title: 'Start a dream journal',
      metaDescription: 'A simple template and sustainable routine for recording dreams each morning.',
      intro: '“The lighthouse again.” On Tuesday you knew exactly what you meant. Three weeks later, you can’t remember whether you were trying to reach it or get away. What words would bring the scene back?',
      sections: [
        {
          heading: 'Write for your future self',
          paragraphs: [
            'Choose something you’ll want to use again tomorrow. A notebook works well in a quiet room. A voice note can help when images come faster than words. In Noctalia you can begin with one sentence and come back later.',
            'Imagine a friend asking where you were, what you were doing and how you felt. Answer the question that brings an image to mind. Leave the others open.',
            '“A lighthouse” gives you a subject. “I swim towards the lighthouse, but with every stroke it gets further away” puts you back in the water. A verb can make the difference.',
          ],
        },
        {
          heading: 'What actually comes back?',
          paragraphs: [
            'Read these entries from one journal. Look for the detail they share. Then read them again, paying attention to the distance between the dreamer and the light.',
          ],
          notes: [
            { label: 'Monday · Against the current', text: '“I swim towards the lighthouse. The current pulls me out to sea. I’m afraid the light will go out before I get there.”' },
            { label: 'Thursday · A room by the water', text: '“The beam sweeps across the ceiling. I count the seconds between passes and drift peacefully back to sleep.”' },
          ],
        },
        {
          heading: 'Read for differences too',
          paragraphs: [
            'If both entries were called “The lighthouse”, you might miss the most interesting change. On Monday you have to reach the light. On Thursday it comes all the way to your bed.',
            'Once you have two dreams, read them side by side. Choose one shared element, then look at your actions. Are you still running? Is someone with you this time? Has the place changed while the feeling stayed the same?',
            'If you see a connection, add a question. “What helped me feel safe on Thursday?” You can return to it after a few more nights.',
          ],
        },
        {
          heading: 'Find a rhythm you can keep',
          paragraphs: [
            'Pick a small occasion to look back, perhaps Sunday breakfast. Give one entry a title that includes an action. If you’ve written a lot, choose just two pages that catch your attention.',
            'Missed a few days? Start again with today’s date. If an older dream returns, mention that you’re writing from memory. You can use initials if you’d rather keep names to yourself.',
          ],
        },
      ],
      outro: 'For your first page, try “I’m in… I’m doing… I feel…” Any one of these openings can be enough. The best detail is one that brings the scene back when you reread it.',
    },
    fr: {
      title: 'Commencer un journal de rêves',
      metaDescription: 'Un modèle simple et une routine durable pour noter ses rêves chaque matin.',
      intro: 'Tu ouvres ton journal. « Encore le phare », as-tu écrit mardi. Sur le moment, tu savais exactement de quoi tu parlais. Trois semaines plus tard, impossible de te rappeler si tu cherchais à l’atteindre ou à le fuir. Quels mots auraient fait revenir la scène ?',
      sections: [
        {
          heading: 'Écris pour la personne qui te relira',
          paragraphs: [
            'Choisis le support que tu auras envie de reprendre demain. Un carnet si tu préfères le silence, ta voix si les images arrivent plus vite que les mots. Dans Noctalia, tu peux commencer par une phrase et garder la suite pour plus tard.',
            'Imagine qu’un ami te demande où tu étais, ce que tu faisais et comment tu te sentais. Réponds à la première question qui déclenche une image. Tu peux laisser les deux autres en suspens.',
            '« Un phare » te donne un sujet. « Je nage vers le phare, mais à chaque brassée il recule » te remet dans le rêve. Un verbe peut faire toute la différence.',
          ],
        },
        {
          heading: 'Qu’est-ce qui revient vraiment ?',
          paragraphs: [
            'Voici deux pages d’un même journal. Lis-les une première fois en cherchant le point commun. Puis relis-les en prêtant attention à la distance entre la personne qui rêve et la lumière.',
          ],
          notes: [
            { label: 'Lundi · À contre-courant', text: '« Je nage vers le phare. Le courant me ramène au large. J’ai peur que la lumière s’éteigne avant que j’arrive. »' },
            { label: 'Jeudi · Une chambre au bord de l’eau', text: '« La lumière du phare passe sur le plafond. Je compte les secondes entre deux passages et je me rendors, tranquille. »' },
          ],
        },
        {
          heading: 'Relis les différences aussi',
          paragraphs: [
            'Si tu donnais aux deux entrées le titre « Le phare », la différence la plus intéressante risquerait de t’échapper. Lundi, il faut atteindre la lumière. Jeudi, elle vient jusqu’au lit.',
            'Quand tu as deux rêves, pose-les côte à côte. Repère un élément commun, puis cherche ce que tu fais différemment. Est-ce que tu cours encore ? Cette fois, quelqu’un t’accompagne-t-il ? Le lieu a-t-il changé alors que la sensation est restée la même ?',
            'Si une piste personnelle se dessine, ajoute-la sous une question. « Qu’est-ce qui m’a rassuré jeudi ? » Tu pourras la reprendre en relisant d’autres nuits.',
          ],
        },
        {
          heading: 'Trouve un rythme que tu peux garder',
          paragraphs: [
            'Choisis une occasion simple de relire tes notes, par exemple le dimanche au petit déjeuner. Donne à une entrée un titre qui contient une action. Si tu as beaucoup écrit, choisis deux pages qui te donnent envie de t’arrêter.',
            'Tu as laissé passer plusieurs jours ? Reprends à la date d’aujourd’hui. Si une image d’une nuit précédente te revient, précise simplement que tu la notes de mémoire. Tu peux aussi garder les noms des personnes pour toi en utilisant une initiale.',
          ],
        },
      ],
      outro: 'Pour ta première page, complète à ta façon « Je suis… Je fais… Je ressens… ». Un seul de ces débuts peut suffire. Le meilleur repère sera celui qui te rendra la scène quand tu la reliras.',
    },
    es: {
      title: 'Empezar un diario de sueños',
      metaDescription: 'Una plantilla sencilla y una rutina sostenible para anotar tus sueños cada mañana.',
      intro: '«Otra vez el faro». El martes sabías exactamente qué querías decir. Tres semanas después ya no recuerdas si querías llegar hasta él o escapar. ¿Qué palabras te devolverían la escena?',
      sections: [
        {
          heading: 'Escribe para cuando vuelvas a leer',
          paragraphs: [
            'Elige un medio que te apetezca volver a usar mañana. Una libreta si prefieres el silencio, tu voz si las imágenes llegan más rápido que las palabras. En Noctalia puedes empezar con una frase y seguir más tarde.',
            'Imagina que alguien te pregunta dónde estabas, qué hacías y cómo te sentías. Responde a lo primero que te traiga una imagen. Puedes dejar las otras preguntas abiertas.',
            '«Un faro» te da un tema. «Nado hacia el faro, pero con cada brazada se aleja» te devuelve al agua. Un verbo puede cambiarlo todo.',
          ],
        },
        {
          heading: '¿Qué se repite de verdad?',
          paragraphs: [
            'Lee estas dos entradas de un mismo diario. Busca primero lo que tienen en común. Después fíjate en la distancia entre la persona que sueña y la luz.',
          ],
          notes: [
            { label: 'Lunes · A contracorriente', text: '«Nado hacia el faro. La corriente me arrastra mar adentro. Temo que la luz se apague antes de que llegue».' },
            { label: 'Jueves · Una habitación junto al mar', text: '«La luz del faro recorre el techo. Cuento los segundos entre dos destellos y vuelvo a dormirme en paz».' },
          ],
        },
        {
          heading: 'Lee también las diferencias',
          paragraphs: [
            'Si titularas ambas entradas «El faro», quizá pasarías por alto el cambio más interesante. El lunes tienes que alcanzar la luz. El jueves llega hasta tu cama.',
            'Cuando tengas dos sueños, ponlos uno al lado del otro. Elige un elemento común y observa tus acciones. ¿Sigues corriendo? ¿Esta vez te acompaña alguien? ¿Ha cambiado el lugar y se mantiene la sensación?',
            'Si encuentras una conexión, añade una pregunta. «¿Qué me tranquilizó el jueves?» Puedes retomarla al releer otras noches.',
          ],
        },
        {
          heading: 'Busca un ritmo que puedas mantener',
          paragraphs: [
            'Elige un momento sencillo para revisar el diario, como el desayuno del domingo. Pon a una entrada un título con una acción. Si has escrito mucho, detente en dos páginas que te llamen la atención.',
            '¿Han pasado varios días? Retoma el diario con la fecha de hoy. Si vuelve una imagen más antigua, señala que escribes de memoria. Puedes usar iniciales si prefieres reservarte los nombres.',
          ],
        },
      ],
      outro: 'Para la primera página, prueba «Estoy en… Hago… Siento…». Basta con uno de estos comienzos. La mejor pista será la que te devuelva la escena al releerla.',
    },
    de: {
      title: 'Ein Traumtagebuch beginnen',
      metaDescription: 'Eine einfache Vorlage und eine nachhaltige Routine, um Träume jeden Morgen festzuhalten.',
      intro: '„Schon wieder der Leuchtturm.“ Am Dienstag wusstest du genau, was du meintest. Drei Wochen später fragst du dich, ob du hinwolltest oder vor ihm geflohen bist. Welche Worte hätten dir die Szene zurückgebracht?',
      sections: [
        {
          heading: 'Schreib für dein späteres Ich',
          paragraphs: [
            'Wähle etwas, das du morgen gern wieder zur Hand nimmst. Ein Heft eignet sich für einen stillen Morgen, eine Sprachnotiz für Bilder, die schneller kommen als die Worte. In Noctalia kannst du mit einem Satz beginnen und später weiterschreiben.',
            'Stell dir vor, jemand fragt dich, wo du warst, was du getan und wie du dich gefühlt hast. Beantworte die Frage, bei der ein Bild auftaucht. Die anderen können warten.',
            '„Ein Leuchtturm“ nennt das Thema. „Ich schwimme zum Leuchtturm, aber mit jedem Zug entfernt er sich“ versetzt dich zurück ins Wasser. Ein Verb kann den Unterschied machen.',
          ],
        },
        {
          heading: 'Was kehrt wirklich wieder?',
          paragraphs: [
            'Lies beide Einträge aus demselben Tagebuch. Suche zunächst die Gemeinsamkeit. Achte beim zweiten Lesen auf den Abstand zwischen der träumenden Person und dem Licht.',
          ],
          notes: [
            { label: 'Montag · Gegen die Strömung', text: '„Ich schwimme zum Leuchtturm. Die Strömung treibt mich aufs Meer hinaus. Ich habe Angst, dass das Licht ausgeht, bevor ich ankomme.“' },
            { label: 'Donnerstag · Ein Zimmer am Meer', text: '„Das Licht streift die Decke. Ich zähle die Sekunden, bis es wiederkommt, und schlafe friedlich ein.“' },
          ],
        },
        {
          heading: 'Achte auch auf Unterschiede',
          paragraphs: [
            'Hießen beide Einträge „Leuchtturm“, könntest du die spannendste Veränderung übersehen. Am Montag musst du das Licht erreichen. Am Donnerstag kommt es bis an dein Bett.',
            'Lies zwei Träume nebeneinander. Wähle eine Gemeinsamkeit und schau dann auf dein Verhalten. Rennst du immer noch? Begleitet dich diesmal jemand? Ist der Ort ein anderer, obwohl das Gefühl geblieben ist?',
            'Wenn dir eine Verbindung auffällt, ergänze eine Frage. „Was hat mich am Donnerstag beruhigt?“ Du kannst sie beim Lesen weiterer Einträge wieder aufgreifen.',
          ],
        },
        {
          heading: 'Finde deinen Rhythmus',
          paragraphs: [
            'Wähle einen ruhigen Moment zum Nachlesen, etwa das Sonntagsfrühstück. Gib einem Eintrag einen Titel, in dem etwas passiert. Hast du viel geschrieben, reichen zwei Seiten, bei denen du hängen bleibst.',
            'Ein paar Tage ausgelassen? Fang mit dem heutigen Datum wieder an. Bei älteren Bildern kannst du vermerken, dass du aus der Erinnerung schreibst. Für Namen reichen auch Initialen.',
          ],
        },
      ],
      outro: 'Versuch es auf der ersten Seite mit „Ich bin in… Ich tue… Ich fühle…“. Schon ein Satzanfang reicht. Ein gutes Detail bringt dir die Szene beim Lesen zurück.',
    },
    it: {
      title: 'Iniziare un diario dei sogni',
      metaDescription: 'Un modello semplice e una routine sostenibile per annotare i sogni ogni mattina.',
      intro: '«Di nuovo il faro.» Martedì sapevi esattamente cosa volevi dire. Tre settimane dopo non ricordi se cercavi di raggiungerlo o di fuggire. Quali parole ti avrebbero restituito la scena?',
      sections: [
        {
          heading: 'Scrivi pensando a quando rileggerai',
          paragraphs: [
            'Scegli uno strumento che avrai voglia di riprendere domani. Un quaderno se preferisci il silenzio, la voce se le immagini arrivano più in fretta delle parole. In Noctalia puoi cominciare con una frase e aggiungere il resto più tardi.',
            'Immagina che qualcuno ti chieda dove ti trovavi, cosa facevi e come ti sentivi. Rispondi alla prima domanda che suscita un’immagine. Le altre possono aspettare.',
            '«Un faro» indica il soggetto. «Nuoto verso il faro, ma a ogni bracciata si allontana» ti riporta in acqua. Un verbo può fare la differenza.',
          ],
        },
        {
          heading: 'Cosa ritorna davvero?',
          paragraphs: [
            'Leggi queste due pagine dello stesso diario. Cerca prima il punto in comune. Poi rileggile prestando attenzione alla distanza tra chi sogna e la luce.',
          ],
          notes: [
            { label: 'Lunedì · Controcorrente', text: '«Nuoto verso il faro. La corrente mi trascina al largo. Temo che la luce si spenga prima che io arrivi.»' },
            { label: 'Giovedì · Una stanza sul mare', text: '«La luce del faro attraversa il soffitto. Conto i secondi tra un passaggio e l’altro e mi riaddormento in pace.»' },
          ],
        },
        {
          heading: 'Rileggi anche le differenze',
          paragraphs: [
            'Se intitolassi entrambe le pagine «Il faro», potresti perdere il cambiamento più interessante. Lunedì devi raggiungere la luce. Giovedì è lei ad arrivare fino al letto.',
            'Quando hai due sogni, mettili a confronto. Scegli un elemento comune e osserva cosa fai di diverso. Corri ancora? Stavolta qualcuno ti accompagna? Il luogo è cambiato mentre la sensazione è rimasta la stessa?',
            'Se intravedi un legame, aggiungi una domanda. «Cosa mi ha dato sicurezza giovedì?» Potrai riprenderla rileggendo altre notti.',
          ],
        },
        {
          heading: 'Trova un ritmo sostenibile',
          paragraphs: [
            'Scegli un momento per rileggere il diario, magari la colazione della domenica. Dai a un sogno un titolo che contenga un’azione. Se hai scritto molto, soffermati su due pagine che ti incuriosiscono.',
            'È passato qualche giorno? Riprendi con la data di oggi. Se torna un’immagine di una notte precedente, precisa che scrivi a memoria. Per i nomi puoi usare le iniziali.',
          ],
        },
      ],
      outro: 'Per la prima pagina prova «Mi trovo… Faccio… Sento…». Basta anche un solo inizio. Il dettaglio migliore sarà quello che ti restituirà la scena quando rileggerai.',
    },
    pt: {
      title: 'Comece um diário de sonhos',
      metaDescription: 'Um modelo simples e uma rotina sustentável para registrar os sonhos todas as manhãs.',
      intro: '“O farol de novo.” Na terça você sabia exatamente o que queria dizer. Três semanas depois, já não lembra se queria chegar até ele ou fugir. Que palavras trariam a cena de volta?',
      sections: [
        {
          heading: 'Escreva pensando em quando for reler',
          paragraphs: [
            'Escolha algo que dê vontade de usar de novo amanhã. Um caderno se preferir silêncio, a voz se as imagens vierem mais rápido que as palavras. No Noctalia, você pode começar com uma frase e voltar depois.',
            'Imagine que alguém perguntou onde você estava, o que fazia e como se sentia. Responda à pergunta que trouxer uma imagem à mente. As outras podem esperar.',
            '“Um farol” dá um assunto. “Nado até o farol, mas a cada braçada ele se afasta” coloca você de volta na água. Um verbo pode fazer toda a diferença.',
          ],
        },
        {
          heading: 'O que se repete de verdade?',
          paragraphs: [
            'Leia estas duas páginas de um mesmo diário. Procure primeiro o que elas têm em comum. Na segunda leitura, observe a distância entre a pessoa que sonha e a luz.',
          ],
          notes: [
            { label: 'Segunda · Contra a corrente', text: '“Nado em direção ao farol. A corrente me leva para o alto-mar. Tenho medo de que a luz se apague antes de eu chegar.”' },
            { label: 'Quinta · Um quarto à beira-mar', text: '“A luz do farol passa pelo teto. Conto os segundos entre as passagens e volto a dormir em paz.”' },
          ],
        },
        {
          heading: 'Repare também nas diferenças',
          paragraphs: [
            'Se as duas páginas tivessem o título “O farol”, talvez você perdesse a mudança mais interessante. Na segunda é preciso alcançar a luz. Na quinta ela chega até a cama.',
            'Quando tiver dois sonhos, coloque um ao lado do outro. Escolha algo em comum e observe o que você faz de diferente. Continua correndo? Desta vez alguém vai junto? O lugar mudou e a sensação continuou a mesma?',
            'Se uma ligação fizer sentido, acrescente uma pergunta. “O que me trouxe tranquilidade na quinta?” Volte a ela quando reler outras noites.',
          ],
        },
        {
          heading: 'Encontre um ritmo que funcione',
          paragraphs: [
            'Escolha um momento simples para reler o diário, como o café da manhã de domingo. Dê a um sonho um título com uma ação. Se tiver escrito muito, escolha duas páginas que despertem curiosidade.',
            'Ficou alguns dias sem escrever? Retome com a data de hoje. Se surgir uma imagem mais antiga, indique que escreveu de memória. Você pode usar iniciais se preferir guardar os nomes para si.',
          ],
        },
      ],
      outro: 'Para a primeira página, experimente “Estou em… Faço… Sinto…”. Um começo já pode bastar. A melhor pista será aquela que trouxer a cena de volta na hora de reler.',
    },
  },
  {
    kind: 'practical',
    id: 'lucid-dreaming',
    en: {
      title: 'Lucid dreaming for beginners',
      metaDescription: 'A safe introduction to dream journaling, reality checks and the MILD technique.',
      intro: 'You open your eyes in your room. The curtain moves and the clock glows by the bed. You’re about to get up when a detail makes you hesitate. Could you still be asleep?',
      sections: [
        {
          heading: 'When does a dream become lucid?',
          paragraphs: [
            'A lucid dream begins when you know you’re dreaming while the dream is still happening. You might realise it a second before you wake up or stay in the scene for a while. Either can be a moment of lucidity.',
            'Recognising the dream and directing it are different experiences. You might know you’re dreaming and still be unable to stop the curtain moving. You might also fly without once doubting that you’re awake.',
            'As you watch, notice the difference between surprise at an odd detail and the realisation that you’re dreaming.',
          ],
        },
        {
          heading: 'When you think you’ve woken up',
          paragraphs: [
            'The first awakening happens inside the dream. This is called a false awakening. You might get up, look for your slippers and worry about being late before waking up in bed.',
            'Here the clock reads 7:82. The time catches the dreamer’s attention. Lucidity begins with the thought “I’m dreaming!” Thinking “That clock is broken” could just as easily have kept the dream going without that insight.',
            'In the morning, try to recall what you thought at the time. “I knew I was dreaming” and “Looking back, that was strange” describe different experiences.',
          ],
        },
        {
          heading: 'Find your own clues',
          paragraphs: [
            'Look through a few entries. Find a detail that comes back, perhaps an extra room in your flat or a train leaving from your living room. In the dream it might seem perfectly ordinary.',
            'During the day, when a familiar detail catches your attention, think back to what you were just doing. Read a line or look at a clock twice. Treat this reality check as an exercise in curiosity. It can’t guarantee a lucid dream.',
          ],
        },
        {
          heading: 'Set an intention before bed',
          paragraphs: [
            'One idea behind the MILD technique is remembering to recognise a future dream. At bedtime, picture a recent dream and imagine noticing the clue. “Next time I find that extra room, I’ll remember to ask if I’m dreaming.”',
            'Then let sleep come. If you become lucid, you can simply look around. If you wake right away, write down what tipped you off. It’s fine to be unsure.',
          ],
        },
      ],
      outro: 'Keep your usual sleep routine. There’s no need to wake yourself up on purpose. If the exercise leaves you tired or uneasy, set it aside. Keeping a journal for the pleasure of remembering is enough.',
    },
    fr: {
      title: 'Le rêve lucide pour débuter',
      metaDescription: 'Une introduction prudente au journal, aux tests de réalité et à la méthode MILD.',
      intro: 'Tu ouvres les yeux dans ta chambre. Le rideau bouge, le réveil brille sur la table de nuit. Tu es sur le point de te lever quand un détail te fait hésiter. Et si tu dormais encore ?',
      sections: [
        {
          heading: 'À quel moment le rêve devient-il lucide ?',
          paragraphs: [
            'Un rêve est lucide quand tu sais que tu rêves pendant que le rêve continue. Tu peux avoir cette certitude une seconde avant de te réveiller ou rester un moment dans la scène. La durée ne change rien à cette distinction.',
            'Reconnaître le rêve et le diriger sont deux expériences différentes. Tu peux savoir que tu rêves et voir le rideau continuer à bouger malgré ton envie de l’arrêter. Tu peux aussi voler sans jamais douter que tu es éveillé.',
            'Pendant la scène, regarde ce qui attire ton attention dans la chambre. Essaie de distinguer la surprise devant un détail étrange de la certitude que tu es en train de rêver.',
          ],
        },
        {
          heading: 'Quand tu crois te réveiller',
          paragraphs: [
            'Le premier réveil fait partie du rêve. C’est ce qu’on appelle un faux réveil. On peut se lever, chercher ses chaussons et même se croire en retard avant de se réveiller pour de bon.',
            'Dans cet exemple, le réveil affiche 7 h 82. L’heure impossible attire l’attention. Le moment lucide arrive quand la personne reconnaît qu’elle rêve. Si elle avait simplement pensé « Le réveil est cassé », elle aurait pu poursuivre son rêve sans devenir lucide.',
            'Au matin, essaie de te rappeler ce que tu pensais sur le moment. « Je savais que je rêvais » et « En y repensant, c’était bizarre » racontent deux expériences différentes.',
          ],
        },
        {
          heading: 'Comment repérer tes propres indices ?',
          paragraphs: [
            'Feuillette quelques notes. Cherche un détail qui revient, comme une pièce en trop dans ton appartement ou un train qui part de ton salon. Ton indice peut être très ordinaire dans le rêve.',
            'En journée, quand un détail familier attire ton attention, prends un instant pour retrouver ce que tu faisais juste avant. Tu peux relire une ligne ou regarder une horloge deux fois. Ce petit test de réalité sert à exercer ta curiosité. Aucun résultat ne garantit que tu sauras reconnaître un rêve.',
          ],
        },
        {
          heading: 'Une intention avant de dormir',
          paragraphs: [
            'Une idée de la méthode MILD consiste à se souvenir, dans un prochain rêve, de reconnaître qu’on rêve. Au coucher, repense à une scène récente. Rejoue-la en imaginant que tu remarques l’indice. « La prochaine fois que je verrai cette pièce en trop, je penserai à me demander si je rêve. »',
            'Puis laisse venir le sommeil. Si tu deviens lucide, tu peux simplement regarder autour de toi. Si tu te réveilles aussitôt, note ce qui t’a mis sur la piste. Un souvenir incertain peut rester incertain.',
          ],
        },
      ],
      outro: 'Garde ton rythme de sommeil habituel. Inutile de te réveiller exprès. Si l’exercice te fatigue ou te met mal à l’aise, laisse-le de côté. Tu peux aussi tenir ton journal pour le seul plaisir de retrouver tes rêves.',
    },
    es: {
      title: 'Sueños lúcidos para principiantes',
      metaDescription: 'Una introducción prudente al diario, las pruebas de realidad y la técnica MILD.',
      intro: 'Abres los ojos en tu habitación. Se mueve la cortina y el reloj brilla junto a la cama. Estás a punto de levantarte cuando algo te hace dudar. ¿Y si sigues durmiendo?',
      sections: [
        {
          heading: '¿Cuándo se vuelve lúcido un sueño?',
          paragraphs: [
            'Un sueño es lúcido cuando sabes que sueñas mientras el sueño continúa. Puedes darte cuenta un segundo antes de despertar o quedarte un rato en la escena. Ambas experiencias cuentan.',
            'Reconocer el sueño y dirigirlo son capacidades distintas. Puedes saber que sueñas sin lograr detener la cortina. También puedes volar sin dudar ni un instante de que estás despierto.',
            'Mientras observas la escena, distingue entre la sorpresa ante un detalle extraño y la certeza de estar soñando.',
          ],
        },
        {
          heading: 'Cuando crees haber despertado',
          paragraphs: [
            'El primer despertar ocurre dentro del sueño. Se llama falso despertar. Puedes levantarte, buscar las zapatillas y pensar que llegas tarde antes de despertar de verdad.',
            'Aquí el reloj marca las 7:82. La hora imposible llama la atención. El momento lúcido llega al pensar «¡Estoy soñando!». Pensar «Se ha estropeado el reloj» habría permitido seguir soñando sin reconocerlo.',
            'Por la mañana, recuerda qué pensabas entonces. «Sabía que soñaba» y «Ahora que lo pienso, era extraño» describen dos experiencias diferentes.',
          ],
        },
        {
          heading: 'Encuentra tus propias pistas',
          paragraphs: [
            'Relee algunas notas. Busca un detalle recurrente, como una habitación de más en tu casa o un tren que sale del salón. Dentro del sueño puede parecerte de lo más normal.',
            'Durante el día, cuando algo familiar te llame la atención, recuerda qué hacías justo antes. Puedes leer una frase o mirar la hora dos veces. Toma esta prueba de realidad como un ejercicio de curiosidad. Ningún resultado garantiza la lucidez.',
          ],
        },
        {
          heading: 'Una intención antes de dormir',
          paragraphs: [
            'Una idea de la técnica MILD es acordarte de reconocer un sueño futuro. Al acostarte, imagina un sueño reciente y vuelve a vivirlo prestando atención a la pista. «La próxima vez que vea esa habitación de más, me acordaré de preguntarme si estoy soñando».',
            'Luego deja que llegue el sueño. Si te das cuenta de que sueñas, puedes limitarte a observar. Si despiertas enseguida, anota qué te dio la pista. Puedes dejar tus dudas abiertas.',
          ],
        },
      ],
      outro: 'Conserva tu horario habitual. No necesitas despertarte a propósito. Si el ejercicio te cansa o te incomoda, déjalo. También puedes llevar un diario por el simple placer de recordar tus sueños.',
    },
    de: {
      title: 'Klarträumen für Anfänger',
      metaDescription: 'Eine vorsichtige Einführung in Traumtagebuch, Realitätschecks und die MILD-Technik.',
      intro: 'Du öffnest die Augen in deinem Zimmer. Der Vorhang bewegt sich, der Wecker leuchtet. Gerade willst du aufstehen, da lässt dich etwas zögern. Könntest du noch schlafen?',
      sections: [
        {
          heading: 'Wann wird ein Traum zum Klartraum?',
          paragraphs: [
            'Ein Klartraum beginnt, wenn du noch im Traum weißt, dass du träumst. Vielleicht merkst du es eine Sekunde vor dem Aufwachen. Vielleicht bleibst du noch eine Weile in der Szene. Beides zählt.',
            'Den Traum zu erkennen und ihn zu steuern sind unterschiedliche Erfahrungen. Du kannst wissen, dass du träumst, und der Vorhang bewegt sich trotzdem weiter. Du kannst auch fliegen und dabei fest davon überzeugt sein, wach zu sein.',
            'Achte beim Schauen auf den Unterschied zwischen der Überraschung über ein merkwürdiges Detail und der Gewissheit, dass du träumst.',
          ],
        },
        {
          heading: 'Wenn du glaubst, wach zu sein',
          paragraphs: [
            'Das erste Erwachen gehört zum Traum. Man spricht von falschem Erwachen. Du kannst aufstehen, deine Hausschuhe suchen und dich schon verspäten, bevor du tatsächlich aufwachst.',
            'Hier zeigt die Uhr 7:82. Die unmögliche Zeit fällt auf. Der Klartraum beginnt mit dem Gedanken „Ich träume!“ Beim Gedanken „Der Wecker ist kaputt“ hätte der Traum auch unbemerkt weitergehen können.',
            'Erinnere dich morgens an deine Gedanken im Traum. „Ich wusste, dass ich träume“ und „Im Nachhinein war das seltsam“ beschreiben verschiedene Erlebnisse.',
          ],
        },
        {
          heading: 'Entdecke deine eigenen Hinweise',
          paragraphs: [
            'Blättere durch deine Notizen. Gibt es ein wiederkehrendes Detail? Vielleicht hat deine Wohnung ein zusätzliches Zimmer oder ein Zug fährt aus dem Wohnzimmer ab. Im Traum kann das ganz gewöhnlich wirken.',
            'Wenn dir tagsüber etwas Vertrautes auffällt, erinnere dich kurz, was du gerade getan hast. Lies eine Zeile oder schau zweimal auf die Uhr. Ein solcher Realitätscheck übt die Neugier. Er garantiert keinen Klartraum.',
          ],
        },
        {
          heading: 'Ein Vorsatz vor dem Schlafen',
          paragraphs: [
            'Eine Idee der MILD-Technik ist, im nächsten Traum daran zu denken, ihn zu erkennen. Stell dir beim Zubettgehen eine kürzlich geträumte Szene vor. Diesmal bemerkst du den Hinweis. „Wenn ich das zusätzliche Zimmer wiedersehe, denke ich daran, mich zu fragen, ob ich träume.“',
            'Lass dann den Schlaf kommen. Wirst du im Traum klar, kannst du dich einfach umschauen. Wachst du sofort auf, notiere, was dir aufgefallen ist. Du darfst unsicher bleiben.',
          ],
        },
      ],
      outro: 'Behalte deinen gewohnten Schlafrhythmus bei. Du brauchst dich nicht extra zu wecken. Wenn dich die Übung müde macht oder verunsichert, leg sie beiseite. Ein Tagebuch darf auch einfach Freude am Erinnern machen.',
    },
    it: {
      title: 'Sogni lucidi per principianti',
      metaDescription: 'Un’introduzione prudente al diario, ai test di realtà e alla tecnica MILD.',
      intro: 'Apri gli occhi nella tua stanza. La tenda si muove e la sveglia brilla sul comodino. Stai per alzarti quando un dettaglio ti fa esitare. E se stessi ancora dormendo?',
      sections: [
        {
          heading: 'Quando un sogno diventa lucido?',
          paragraphs: [
            'Un sogno è lucido quando sai di sognare mentre il sogno continua. Puoi accorgertene un secondo prima del risveglio oppure restare nella scena per un po’. Entrambe le esperienze contano.',
            'Riconoscere il sogno e dirigerlo sono due esperienze diverse. Puoi sapere di sognare senza riuscire a fermare la tenda. Puoi anche volare senza dubitare per un istante di essere nella realtà.',
            'Mentre osservi la scena, prova a distinguere la sorpresa davanti a un dettaglio strano dalla certezza di stare sognando.',
          ],
        },
        {
          heading: 'Quando credi di svegliarti',
          paragraphs: [
            'Il primo risveglio avviene nel sogno. Si chiama falso risveglio. Puoi alzarti, cercare le pantofole e credere di essere in ritardo prima di svegliarti davvero.',
            'Qui l’orologio segna le 7:82. L’ora impossibile attira l’attenzione. La lucidità arriva con il pensiero «Sto sognando!». Se pensassi «La sveglia è rotta», il sogno potrebbe continuare senza che tu te ne accorga.',
            'Al mattino cerca di ricordare cosa pensavi in quel momento. «Sapevo di sognare» e «A ripensarci era strano» raccontano due esperienze diverse.',
          ],
        },
        {
          heading: 'Cerca i tuoi indizi',
          paragraphs: [
            'Sfoglia qualche pagina. Cerca un dettaglio ricorrente, come una stanza in più in casa o un treno che parte dal salotto. Nel sogno potrebbe sembrarti del tutto normale.',
            'Di giorno, quando qualcosa di familiare attira la tua attenzione, ricorda cosa stavi facendo poco prima. Puoi rileggere una frase o guardare l’ora due volte. Prendi questo test di realtà come un esercizio di curiosità. Nessun risultato garantisce la lucidità.',
          ],
        },
        {
          heading: 'Un’intenzione prima di dormire',
          paragraphs: [
            'Una delle idee della tecnica MILD è ricordarsi di riconoscere un sogno futuro. Quando vai a letto, ripensa a un sogno recente. Immagina di notare l’indizio. «La prossima volta che vedrò quella stanza in più, mi ricorderò di chiedermi se sto sognando.»',
            'Poi lascia che arrivi il sonno. Se riconosci il sogno, puoi limitarti a guardarti intorno. Se ti svegli subito, annota cosa ti ha dato l’indizio. Anche il dubbio ha il suo posto.',
          ],
        },
      ],
      outro: 'Mantieni il tuo solito ritmo di sonno. Non occorre svegliarsi apposta. Se l’esercizio ti stanca o ti mette a disagio, lascialo da parte. Puoi tenere il diario anche solo per il piacere di ricordare.',
    },
    pt: {
      title: 'Sonhos lúcidos para iniciantes',
      metaDescription: 'Uma introdução segura ao diário de sonhos, aos testes de realidade e à técnica MILD.',
      intro: 'Você abre os olhos no seu quarto. A cortina se mexe e o relógio brilha ao lado da cama. Você está prestes a levantar quando um detalhe chama a atenção. Será que ainda está dormindo?',
      sections: [
        {
          heading: 'Quando o sonho se torna lúcido?',
          paragraphs: [
            'Um sonho é lúcido quando você sabe que está sonhando enquanto o sonho continua. Pode perceber isso um segundo antes de acordar ou continuar na cena por um tempo. As duas experiências contam.',
            'Reconhecer o sonho e controlar o que acontece são experiências diferentes. Você pode saber que está sonhando e ainda assim não conseguir parar a cortina. Também pode voar sem desconfiar que está dormindo.',
            'Ao assistir, tente distinguir a surpresa diante de um detalhe estranho da certeza de estar sonhando.',
          ],
        },
        {
          heading: 'Quando você acha que acordou',
          paragraphs: [
            'O primeiro despertar acontece dentro do sonho. É o chamado falso despertar. Você pode levantar, procurar os chinelos e achar que está se atrasando antes de acordar de verdade.',
            'Aqui o relógio marca 7h82. A hora impossível chama a atenção. A lucidez começa com o pensamento “Estou sonhando!”. Se a pessoa pensasse “O relógio quebrou”, poderia continuar sonhando sem perceber.',
            'Pela manhã, tente se lembrar do que pensou naquela hora. “Eu sabia que estava sonhando” e “Agora que penso nisso, foi estranho” descrevem experiências diferentes.',
          ],
        },
        {
          heading: 'Encontre suas próprias pistas',
          paragraphs: [
            'Releia algumas anotações. Procure um detalhe que se repete, como um cômodo a mais no apartamento ou um trem que sai da sala. No sonho isso pode parecer perfeitamente normal.',
            'Durante o dia, quando algo familiar chamar sua atenção, lembre o que estava fazendo pouco antes. Você pode reler uma linha ou olhar a hora duas vezes. Encare esse teste de realidade como um exercício de curiosidade. Nenhum resultado garante a lucidez.',
          ],
        },
        {
          heading: 'Uma intenção antes de dormir',
          paragraphs: [
            'Uma ideia da técnica MILD é lembrar de reconhecer um sonho futuro. Ao deitar, pense em uma cena recente. Imagine que dessa vez você percebe a pista. “Quando eu vir aquele cômodo a mais, vou me lembrar de perguntar se estou sonhando.”',
            'Depois deixe o sono chegar. Se reconhecer o sonho, você pode simplesmente olhar em volta. Se acordar logo, anote o que deu a pista. Tudo bem continuar em dúvida.',
          ],
        },
      ],
      outro: 'Mantenha seu ritmo de sono habitual. Não é preciso acordar de propósito. Se o exercício trouxer cansaço ou desconforto, deixe de lado. Você pode manter o diário só pelo prazer de recordar seus sonhos.',
    },
  },
];
