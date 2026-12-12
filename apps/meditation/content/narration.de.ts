import type { NarrationLocale } from './narration.types';

export const de: NarrationLocale = {
  language: 'de',
  labels: {
    voice: 'Systemstimme',
    voiceHint: 'Liest den angezeigten Text vor. Beim Verlassen des Players verstummt die Stimme.',
    searching: 'Stimme wird gesucht…',
    unavailable: 'Keine Stimme verfügbar. Du kannst mitlesen.',
    fullText: 'Ganzer Text',
    close: 'Schließen',
  },
  practices: {
    'sleep-descent': [
      'Mach es dir so bequem, dass dein Rücken ruhen kann. Atme einmal ganz gewöhnlich.',
      'Wo spürst du die ausströmende Luft am deutlichsten? An der Nase vielleicht oder unter den Rippen.',
      'Lass die Luft von selbst zurückkommen. Folge ihr bis zum Ende des Ausatmens.',
      'Wenn es angenehm ist, gib der Luft ein wenig mehr Zeit, um auszuströmen.',
      'Lausche der kleinen Stille am Ende des Atemzugs. Lass sie so lange dauern, wie sie dauert.',
      'Überlasse der Matratze mit jedem Ausatmen ein wenig mehr Gewicht.',
      'Gedanken dürfen in der Ferne bleiben, wie Lichter am Fuß eines Hügels.',
      'Lass den Atem jetzt sein eigenes Maß finden. Du darfst einschlafen.',
    ],
    'sleep-quick-fall': [
      'Spüre die Mulde, die dein Kopf im Kissen bildet.',
      'Fühle den kühlen Stoff an einer Wange oder im Nacken.',
      'Lass die Augen unter den Lidern ruhen, geborgen wie in zwei kleinen Booten.',
      'Wenn ein Gedanke vorbeizieht, kehre zum weichen Stoff zurück.',
      'Überlasse dem Kissen auch das Gewicht deines Kiefers.',
      'Die Nacht übernimmt jetzt. Du brauchst nichts mehr zu verfolgen.',
    ],
    'stress-shoulders': [
      'Lege deine Unterarme ab. Die Hände dürfen offen oder locker geschlossen sein.',
      'Spüre den Abstand zwischen jeder Schulter und dem Ohr darüber.',
      'Lass beim Ausatmen eine Schulter ein paar Millimeter sinken, wenn es sich gut anfühlt.',
      'Schenke jetzt der anderen Schulter dieselbe Aufmerksamkeit.',
      'Stell dir vor, deine Ellenbogen werden etwas schwerer. Was verändert sich im Nacken?',
      'Spüre diesen Halt, während du dich langsam wieder deinem Tag zuwendest.',
    ],
    'stress-unclench': [
      'Lege die Hände dort ab, wo sie am wenigsten zu tun haben.',
      'Spüre deine Backenzähne. Hat ein Hauch von Luft zwischen ihnen Platz?',
      'Lass die Zungenspitze ihren Platz finden. Spüre die Form deiner Wangen.',
      'Spüre den Daumen einer Hand. Lass ihn ein wenig vom Zeigefinger wegrücken.',
      'Wende dich der anderen Hand zu. Lass jeden Finger auf seiner Unterlage ruhen.',
      'Spüre weiter unten den Stoff am Bauch. Gib dem Bauch Raum für Bewegung.',
      'Besuche diese drei Stellen noch einmal. Den Mund, die Hände, den Bauch.',
      'Wähle die einfachste Bewegung, die du im Lauf des Tages wiederholen kannst.',
    ],
    'focus-morning': [
      'Betrachte das Morgenlicht auf einem Gegenstand in deiner Nähe.',
      'Folge einer seiner Kanten mit den Augen von einem Ende zum anderen.',
      'Welcher kleinen Sache möchtest du den ersten Augenblick des Tages schenken?',
      'Stell dir die erste Bewegung vor. Ein Heft öffnen, ein Glas füllen, eine Tür aufschieben.',
      'Lass die anderen Aufgaben ein paar Atemzüge lang warten.',
      'Kehre zum Licht im Raum zurück. Mach diese erste Bewegung in deinem Tempo.',
    ],
    'focus-one-thing': [
      'Wähle eine Stelle, an der du den Atem leicht spüren kannst.',
      'Bleib für einen einzigen Atemzug dort, vom Anfang bis zum Ende.',
      'Spüre beim nächsten Atemzug, was sich genau an dieser Stelle verändert.',
      'Wenn ein Gedanke dich fortträgt, sag im Stillen „hier“ und kehre zu derselben Stelle zurück.',
      'Beobachte den Augenblick, in dem die Luft die Richtung wechselt.',
      'Beginne bei jeder Ablenkung wieder mit einem Atemzug. Die Rückkehr gehört zur Übung.',
      'Nimm auch die Geräusche im Raum wahr und behalte dabei deinen Bezugspunkt.',
      'Nimm diese Art zurückzukehren mit in deine nächste Tätigkeit.',
    ],
    'anxiety-ground': [
      'Lass dich vom Boden oder vom Bett tragen. Spüre eine erste Berührung, etwa unter einer Ferse.',
      'Suche einen zweiten Punkt auf der anderen Körperseite.',
      'Spüre als Drittes das Gewicht deines Beckens auf der Unterlage.',
      'Ein vierter Kontakt kann unter einer Handfläche liegen. Fühlt er sich warm oder kühl an?',
      'Finde eine fünfte Stelle deiner Wahl, selbst wenn die Berührung ganz zart ist.',
      'Bleib bei der deutlichsten Berührung und schau dich in Ruhe um.',
    ],
    'anxiety-wave': [
      'Wähle einen festen Punkt im Raum. Vielleicht eine Ecke des Fensters.',
      'Spüre die Unterlage unter deinem Körper. Du kannst jederzeit zu dieser Berührung zurückkehren.',
      'Wenn du magst, nimm eine leichte Empfindung in einer Hand wahr.',
      'Beobachte ihre Ränder. Wo wird sie allmählich undeutlich?',
      'Wie Wasser auf Sand kann eine Empfindung näher kommen, zurückweichen oder eine Weile an einer Stelle bleiben.',
      'Finde mit den Augen deinen festen Punkt im Raum wieder. Lass die Hand ruhen.',
      'Spüre erneut das Gewicht deines Körpers. Nimm dir so viel Platz, wie du brauchst.',
      'Wähle zum Abschluss ein Geräusch in deiner Nähe und lausche ihm eine Weile.',
    ],
    'gratitude-three': [
      'Erinnere dich an eine kleine Freude des Tages. Einen Geschmack, eine Farbe, einen Klang.',
      'Lass ein Detail dieses ersten Augenblicks wiederkehren. Wie war das Licht?',
      'Taucht eine zweite Erinnerung auf? Eine einfache Geste genügt.',
      'Suche einen dritten Augenblick, vielleicht etwas so Vertrautes, dass du es kaum bemerkst.',
      'Bleib bei dem Augenblick, der am leichtesten zurückkehrt. Einer genügt.',
      'Gib ihm einen kurzen Namen, damit du ihn heute Abend wiederfindest.',
    ],
    'gratitude-people': [
      'Denk an jemanden, dessen Nähe dir gutgetan hat, wenn auch nur für einen Moment.',
      'Wähle eine bestimmte Szene, in der diese Person etwas für dich getan hat.',
      'Wo warst du? Lass die Umgebung wieder um dich herum entstehen.',
      'Erinnere dich an ein Detail der Geste, eine Handbewegung oder den Klang einer Stimme.',
      'Was hat dir die Geste in den Minuten danach ermöglicht?',
      'Formuliere einen Dank in deinen eigenen Worten, so kurz du magst.',
      'Behalte diese Worte für dich oder stell dir vor, sie der Person eines Tages zu sagen.',
      'Kehre zu den Geräuschen um dich herum zurück. Lass die Erinnerung langsam verblassen.',
    ],
    'dream-threshold': [
      'Mach es dir für die Nacht bequem. Spüre, wo die Decke deinen Körper berührt.',
      'Lass die Geräusche im Zimmer mit denen von draußen verschmelzen.',
      'Achte hinter den Lidern auf eine Nuance von Licht oder Schatten.',
      'Vielleicht erscheint eine Form wie eine Zeichnung in den Wolken. Lass sie sich verändern.',
      'Wenn keine Form erscheint, bleib einfach bei der Farbe des Hintergrunds.',
      'Sieh den Bildern aus der Ferne beim Vorbeiziehen zu, wie von einem Bahnsteig aus.',
      'Lass die Konturen verschwimmen. Du brauchst dir nichts zu merken.',
      'Die nächste Landschaft kommt vielleicht im Traum. Ruh dich aus.',
    ],
    'dream-recall': [
      'Bleib beim Aufwachen noch einen Augenblick liegen, wenn du bequem liegst.',
      'Welche Spur der Nacht ist noch da? Schon eine Stimmung genügt.',
      'Wenn ein Bild zurückkehrt, wähle ein Detail am Rand der Szene.',
      'Was geschah unmittelbar davor? Lass zurückkehren, was von selbst kommt.',
      'Gib diesem Bruchstück einen Titel, selbst wenn es nur eine Farbe ist.',
      'Wenn du bereit bist, kannst du diese wenigen Worte aufschreiben.',
    ],
  },
  stories: {
    'story-forest': [
      {
        title: 'Ein gefaltetes Blatt',
        lines: [
          'Am Waldrand führte Lina das kleinste Postamt des Landes. Ein einziger Briefkasten, genau auf Eichhörnchenhöhe.',
          'Jeden Abend fand sie darin gefaltete Buchenblätter. Die Bäume schrieben einander mit der Spitze eines Dorns.',
          'An diesem Abend trug ein Umschlag als Adresse nur eine kleine Zeichnung. Drei Sterne auf dem Grund einer Tasse.',
        ],
      },
      {
        title: 'Die Abendrunde',
        lines: [
          'Lina steckte den Brief ein und machte sich mit ihrer Laterne auf den Weg. Der Pfad duftete nach warmem Brot und Harz.',
          'Der alten Eiche brachte sie Nachrichten von den Eicheln im Tal. Dann zeigte sie ihr die Zeichnung.',
          'Die Eiche neigte einen Ast zum Fluss. Dort unten, flüsterte sie, trinken sie manchmal den Himmel.',
        ],
      },
      {
        title: 'Die Tassen des Waldes',
        lines: [
          'Nach dem Regen hatte jeder Baumstumpf seine Tasse. Lina fand eine voller Moos und eine zweite voller Haselnüsse.',
          'In der dritten schlief eine Schnecke. Lina senkte die Laterne, damit sie weiterschlafen konnte.',
          'Da ließ sich dicht am Wasser ein Stern in der Mulde einer jungen Weide nieder. Zwei weitere folgten.',
        ],
      },
      {
        title: 'Der erste Brief',
        lines: [
          'Lina legte den Umschlag auf die Rinde. Die Weide öffnete ihn so behutsam, dass alle drei Sterne an ihrem Platz blieben.',
          'Es war eine Einladung der großen Bäume. Von dieser Nacht an durfte die kleine Weide bei ihrem Lied mitsingen.',
          'Sie probierte einen Ton. Ein einziges Blatt zitterte, dann fanden auch die anderen die Melodie.',
        ],
      },
      {
        title: 'Der Heimweg',
        lines: [
          'Auf dem Heimweg hörte Lina den neuen Ton von Ast zu Ast wandern.',
          'Sie verstaute ihre Tasche, löschte die Laterne und ließ das Fenster einen Spalt offen, genau ein Blatt breit.',
          'Die ganze Nacht kam das Lied durch diesen kleinen Spalt herein. Und in der Mulde der Weide hielten drei Sterne Wache.',
        ],
      },
    ],
    'story-tide': [
      {
        title: 'Ein blaues Quadrat',
        lines: [
          'Als der Hafen sich lila färbte, fand Noah in seiner Schublade eine alte Seekarte der Bucht.',
          'Er faltete die Ecken, wie seine Großmutter es ihm gezeigt hatte. Bald lag ein Papierboot in seiner Hand.',
          'Auf dem Segel markierte ein goldener Punkt eine winzige Insel. Vom Kai aus hatte Noah sie noch nie gesehen.',
        ],
      },
      {
        title: 'Die erste Fahrt',
        lines: [
          'Auf der untersten Hafenstufe setzte Noah das Boot auf das spiegelglatte Wasser.',
          'Die Strömung trug es an den Häusern entlang. In jedem Fenster zündete jemand eine Lampe an.',
          'Noah ging nebenher, eine Hand am Geländer, das noch warm von der Sonne war.',
        ],
      },
      {
        title: 'Die schmale Durchfahrt',
        lines: [
          'Das Boot glitt unter einem Steinbogen hindurch. Noah stieg die kleine Treppe darüber hinauf.',
          'Auf der anderen Seite entdeckte er das blaue Segel zwischen zwei Bojen wieder. Es drehte sich langsam im Kreis.',
          'In diesem Augenblick strich das Leuchtfeuer über die Bucht und verweilte auf einem runden Felsen.',
        ],
      },
      {
        title: 'Die Insel auf der Karte',
        lines: [
          'Bei Ebbe ragte der Felsen gerade aus dem Wasser. Ein Büschel Gras bildete einen winzigen Wald darauf.',
          'Noah erkannte den Bogen auf dem Segel wieder. Da lag also die Insel, nur ein paar Schritte von zu Hause entfernt.',
          'Am Ufer der Insel legte eine Möwe die Flügel an. Das ganze Land war bewohnt.',
        ],
      },
      {
        title: 'Das Fenster am Hafen',
        lines: [
          'Mit der Flut kam das Boot zurück und klopfte sacht an die Stufe, auf der Noah wartete.',
          'Er stellte es auf die Fensterbank. An der Segelspitze glänzte noch ein Wassertropfen.',
          'Im Bett schloss Noah die Augen. In der Ferne beleuchtete der Leuchtturm abwechselnd die Möwe, das Meer und seine Träume.',
        ],
      },
    ],
  },
};
