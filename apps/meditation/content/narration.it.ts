import type { NarrationLocale } from './narration.types';

export const it: NarrationLocale = {
  language: 'it',
  labels: {
    voice: 'Voce di sistema',
    voiceHint: 'Legge il testo sullo schermo. La voce si ferma quando esci dal lettore.',
    searching: 'Cerco una voce…',
    unavailable: 'Voce non disponibile. Puoi continuare a leggere.',
    fullText: 'Testo completo',
    close: 'Chiudi',
  },
  practices: {
    'sleep-descent': [
      'Trova una posizione in cui la schiena possa riposare. Lascia passare un respiro naturale.',
      'Dove senti meglio l’aria che esce? Forse nelle narici o sotto le costole.',
      'Lascia che l’aria torni da sé. Segui il suo percorso fino alla fine dell’espirazione.',
      'Se ti fa piacere, dai all’aria un po’ più di tempo per uscire.',
      'Ascolta il piccolo silenzio alla fine del respiro. Lascia che duri quanto vuole.',
      'A ogni espirazione, affida al materasso un po’ più del tuo peso.',
      'I pensieri possono restare lontani, come luci ai piedi di una collina.',
      'Ora lascia che il respiro trovi il suo ritmo. Puoi addormentarti.',
    ],
    'sleep-quick-fall': [
      'Nota l’incavo che la testa disegna nel cuscino.',
      'Senti la freschezza della stoffa su una guancia o dietro la nuca.',
      'Lascia riposare gli occhi sotto le palpebre, come sul fondo di due barchette.',
      'Quando passa un pensiero, torna alla morbidezza della stoffa.',
      'Affida al cuscino anche il peso della mandibola.',
      'Ora la notte può fare il resto. Non c’è più nulla da seguire.',
    ],
    'stress-shoulders': [
      'Trova un appoggio per gli avambracci. Lascia le mani aperte o appena raccolte.',
      'Nota la distanza fra ogni spalla e l’orecchio dello stesso lato.',
      'Mentre espiri, lascia scendere una spalla di qualche millimetro, se ti è comodo.',
      'Ora dedica la stessa attenzione all’altra spalla.',
      'Immagina che i gomiti pesino un po’ di più. Osserva cosa cambia nella nuca.',
      'Conserva questo appoggio mentre riprendi con calma la tua attività.',
    ],
    'stress-unclench': [
      'Appoggia le mani dove devono fare meno fatica.',
      'Porta l’attenzione ai molari. C’è spazio per un filo d’aria fra loro?',
      'Lascia che la punta della lingua trovi il suo posto. Senti la forma delle guance.',
      'Senti il pollice di una mano. Lascia che si allontani un poco dall’indice.',
      'Passa all’altra mano. Lascia riposare ogni dito sulla superficie che lo sostiene.',
      'Più in basso, senti il tessuto sulla pancia. Lascia spazio al suo movimento.',
      'Torna in questi tre punti. La bocca, le mani, la pancia.',
      'Scegli il gesto più semplice da ritrovare nel corso della giornata.',
    ],
    'focus-morning': [
      'Guarda la luce del mattino posarsi su un oggetto vicino.',
      'Segui con gli occhi uno dei suoi bordi, da un capo all’altro.',
      'Quale piccola cosa merita il primo momento della tua giornata?',
      'Immagina il primo gesto. Aprire un quaderno, riempire un bicchiere, spingere una porta.',
      'Lascia che gli altri impegni aspettino per qualche respiro.',
      'Torna alla luce nella stanza. Fai quel primo gesto con i tuoi tempi.',
    ],
    'focus-one-thing': [
      'Scegli un punto in cui senti facilmente il respiro.',
      'Resta lì per un solo respiro, dall’inizio alla fine.',
      'Al respiro successivo, nota cosa cambia proprio in quel punto.',
      'Se un pensiero ti porta altrove, ripeti tra te «qui» e torna allo stesso punto.',
      'Osserva l’istante in cui l’aria cambia direzione.',
      'A ogni distrazione, ricomincia con un solo respiro. Tornare fa parte della pratica.',
      'Allarga l’attenzione ai suoni della stanza mantenendo quel punto di riferimento.',
      'Porta questo modo di tornare in quello che farai dopo.',
    ],
    'anxiety-ground': [
      'Lasciati sostenere dal pavimento o dal letto. Trova un primo contatto, magari sotto un tallone.',
      'Cerca un secondo punto sull’altro lato del corpo.',
      'Per il terzo, senti il peso del bacino sull’appoggio.',
      'Un quarto contatto può trovarsi sotto il palmo di una mano. È caldo o fresco?',
      'Trova un quinto appoggio a tua scelta, anche leggerissimo.',
      'Mantieni il contatto più chiaro e guardati intorno con calma.',
    ],
    'anxiety-wave': [
      'Scegli un riferimento stabile nella stanza. Magari un angolo della finestra.',
      'Senti il sostegno sotto il corpo. Puoi tornare a questo contatto quando vuoi.',
      'Se ti va, nota una lieve sensazione in una mano.',
      'Osservane i contorni. Dove comincia a farsi meno nitida?',
      'Come l’acqua sulla sabbia, una sensazione può avanzare, ritirarsi o restare per un po’ nello stesso punto.',
      'Ritrova con gli occhi il tuo riferimento nella stanza. Lascia riposare la mano.',
      'Senti di nuovo il peso del corpo. Prenditi tutto lo spazio che ti serve.',
      'Per finire, scegli un suono vicino e ascoltalo per qualche istante.',
    ],
    'gratitude-three': [
      'Ritrova un piccolo piacere della giornata. Un sapore, un colore, un suono.',
      'Lascia tornare un dettaglio di quel primo momento. Com’era la luce?',
      'Affiora un secondo ricordo? Basta un gesto semplice.',
      'Cerca un terzo istante, magari qualcosa di così familiare che lo noti appena.',
      'Conserva il momento che torna più facilmente. Ne basta uno.',
      'Dagli un nome di poche parole per ritrovarlo stasera.',
    ],
    'gratitude-people': [
      'Pensa a qualcuno la cui presenza ti ha fatto bene, anche solo per un momento.',
      'Scegli una scena precisa in cui questa persona ha fatto qualcosa per te.',
      'Dove ti trovavi? Lascia che il luogo riprenda forma intorno a te.',
      'Ritrova un dettaglio del gesto, il movimento di una mano o il tono di una voce.',
      'Cosa ti ha permesso di fare quel gesto nei minuti successivi?',
      'Formula un grazie con parole tue, breve quanto vuoi.',
      'Tieni queste parole per te o immagina di dirle un giorno a quella persona.',
      'Torna ai suoni intorno a te. Lascia che il ricordo si allontani piano.',
    ],
    'dream-threshold': [
      'Mettiti a tuo agio per la notte. Senti dove le coperte toccano il corpo.',
      'Lascia che i rumori della stanza si mescolino a quelli di fuori.',
      'Dietro le palpebre, nota una sfumatura di luce o d’ombra.',
      'Può apparire una forma, come un disegno fra le nuvole. Lascia che cambi.',
      'Se non appare nulla, resta semplicemente con il colore di fondo.',
      'Guarda da lontano le immagini che passano, come dalla banchina di una stazione.',
      'Lascia sfumare i contorni. Non devi ricordare nulla.',
      'Il prossimo paesaggio potrebbe arrivare in sogno. Riposa.',
    ],
    'dream-recall': [
      'Al risveglio, resta nella stessa posizione per qualche istante, se ti è comoda.',
      'Che traccia della notte è ancora qui? Può bastare uno stato d’animo.',
      'Se torna un’immagine, scegli un dettaglio al margine della scena.',
      'Cosa succedeva poco prima? Lascia che torni quello che vuole tornare.',
      'Dai un titolo a questo frammento, anche se è solo un colore.',
      'Quando vuoi, puoi annotare queste poche parole.',
    ],
  },
  stories: {
    'story-forest': [
      {
        title: 'Una foglia piegata',
        lines: [
          'Ai margini del bosco, Lina gestiva il più piccolo ufficio postale del paese. Una sola cassetta, ad altezza di scoiattolo.',
          'Ogni sera ci trovava foglie di faggio piegate a metà. Gli alberi si scrivevano con la punta di una spina.',
          'Quella sera, una busta aveva per indirizzo solo un disegnino. Tre stelle in fondo a una tazza.',
        ],
      },
      {
        title: 'Il giro della sera',
        lines: [
          'Lina infilò la lettera in tasca e partì con la lanterna. Il sentiero profumava di pane caldo e di resina.',
          'Alla vecchia quercia portò notizie delle ghiande della valle. Poi le mostrò il disegno.',
          'La quercia chinò un ramo verso il fiume. Laggiù, le sussurrò, a volte bevono il cielo.',
        ],
      },
      {
        title: 'Le tazze del bosco',
        lines: [
          'Dopo la pioggia ogni ceppo aveva la sua tazza. Lina ne trovò una piena di muschio e un’altra piena di nocciole.',
          'Nella terza dormiva una lumaca. Lina abbassò la lanterna per lasciarla dormire.',
          'Allora, proprio vicino all’acqua, una stella si posò nell’incavo di un giovane salice. Poi altre due.',
        ],
      },
      {
        title: 'La prima lettera',
        lines: [
          'Lina appoggiò la busta sulla corteccia. Il salice la aprì così piano che le tre stelle rimasero al loro posto.',
          'Era un invito dei grandi alberi. Da quella notte il piccolo salice poteva unire la sua voce al loro canto.',
          'Provò una nota. Vibrò una sola foglia, poi tutte le altre trovarono il tono.',
        ],
      },
      {
        title: 'La via di casa',
        lines: [
          'Sulla via di casa, Lina sentì la nuova nota viaggiare di ramo in ramo.',
          'Mise via la borsa, spense la lanterna e lasciò la finestra socchiusa, appena lo spazio di una foglia.',
          'Per tutta la notte il canto entrò da quella fessura. E nell’incavo del salice vegliarono tre stelle.',
        ],
      },
    ],
    'story-tide': [
      {
        title: 'Un quadrato azzurro',
        lines: [
          'All’ora in cui il porto si tingeva di lilla, Noè trovò nel cassetto una vecchia carta della baia.',
          'Piegò gli angoli come gli aveva insegnato la nonna. Presto ebbe in mano una barchetta di carta.',
          'Sulla vela, un punto dorato indicava un’isola minuscola. Dal molo Noè non l’aveva mai vista.',
        ],
      },
      {
        title: 'In acqua',
        lines: [
          'Sull’ultimo gradino del porto, Noè posò la barchetta sull’acqua liscia come il vetro.',
          'La marea la spinse lungo le case. A ogni finestra qualcuno accendeva una lampada.',
          'Noè le camminava accanto, con una mano sulla ringhiera ancora tiepida di sole.',
        ],
      },
      {
        title: 'Il passaggio stretto',
        lines: [
          'La barchetta passò sotto un arco di pietra. Noè prese la scaletta che saliva sopra l’arco.',
          'Dall’altra parte ritrovò la vela azzurra fra due boe. Girava piano su se stessa.',
          'Proprio allora la luce del faro attraversò la baia e indugiò su uno scoglio rotondo.',
        ],
      },
      {
        title: 'L’isola della carta',
        lines: [
          'Con la bassa marea, lo scoglio affiorava appena dall’acqua. Un ciuffo d’erba formava una foresta minuscola.',
          'Noè riconobbe la curva disegnata sulla vela. Ecco l’isola, a pochi passi da casa.',
          'Un gabbiano ripiegò le ali sulla riva dell’isola. Tutto il paese era abitato.',
        ],
      },
      {
        title: 'La finestra sul porto',
        lines: [
          'Al ritorno della marea, la barchetta tornò a bussare piano al gradino dove Noè l’aspettava.',
          'La posò sul davanzale della finestra. Una goccia brillava ancora sulla punta della vela.',
          'A letto, Noè chiuse gli occhi. In lontananza il faro illuminava a turno il gabbiano, il mare e i suoi sogni.',
        ],
      },
    ],
  },
};
