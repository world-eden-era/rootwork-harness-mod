// Alle Anzeigewörter des Mods stehen in dieser Datei und nirgends sonst. Regeln des Owners dazu: übliche deutsche Software-Wörter, Namen kurz,
// keine internen Begriffe, keine Codes (Owner 29.09.2026 und 30.09.2026; Regel „Beschriftung in Nutzersprache“ und O20 der Werkbank).
// Die Wörter kommen aus den Worten des Owners und den Entscheidungen des Neubaus (docs/entscheidungen-orchestrator.md).
import type { Aufwand, DienstZustand, Ebene, FreigabeName, ImportStatus, ModellEinsetzen, ProfilDienst, Ready, Rolle, Schritt, Sitzungsart, SperrenName, Stufe, Weg, Zugang } from '../types'

export const W = {
  fensterTitel: 'Rootwork Harness',
  befehlBeschreibung: 'Öffnet das Fenster des Rootwork Harness',
  /** Der Name in der Leiste über dem Eingabefeld (Owner 24.12.2026: „oben rechts harness daneben hinweis daneben mod“). */
  leisteName: 'Harness',
  liest: 'Der Stand wird gelesen …',
  /** Statt einer Fläche, die sich nicht zeichnen ließ. */
  nichtGezeichnet: (grund: string, claude: string | null): string =>
    `Der Harness kann hier nichts anzeigen, weil Claude${claude === null ? '' : ` ${claude}`} es nicht zeichnet (${grund}). Aktualisiere Claude und öffne die Sitzung neu.`,
  laeuft: 'Wird ausgeführt …',
  auftragGegeben: 'Die Sitzung hat den Auftrag, ihre Arbeit zu sichern.',
  auftragNicht: (auftrag: string): string => `Der Auftrag ließ sich nicht an die Sitzung geben. Schreibe ihn selbst in den Chat: ${auftrag}`,
  befehlStumm: (befehl: string, sekunden: number): string => `Der Befehl „harness ${befehl}“ hat nicht geantwortet (Frist ${sekunden} Sekunden). Versuche es noch einmal.`,
  fensterZu: 'Das Fenster ließ sich nicht öffnen.',
  alterHarness: (befehl: string) => `In diesem Ordner läuft noch der alte Harness: Sperren und Regeln des neuen halten sich zurück. Umstellen in deinem Terminal: ${befehl}`,

  /** Die Reiter des Fensters. */
  reiter: { live: 'Live', einstellungen: 'Einstellungen', profile: 'Profile', harness: 'Harness' },

  /** Der Kopf des Fensters: Arbeitsspeicher, Version, Repo und die Art der Sitzung, immer sichtbar, je mit seinem Knopf (Owner 19.12.2026: „bei Hinweise, Harness und Arbeitsspeicher“). */
  kopf: {
    arbeitsspeicher: 'Arbeitsspeicher',
    frei: (gb: string): string => `${gb} frei`,
    freiVon: (frei: string, gesamt: string): string => `${frei} von ${gesamt} frei`,
    /** Der Knopf zur Untergrenze: So viel muss frei sein, bevor große Prozesse starten. */
    mindestens: (gb: string): string => `Mindestens ${gb}`,
    version: 'Harness',
    neu: (v: string): string => `Neu: ${v}`,
    /** „Aktuell“ steht nur da, wenn wirklich nachgesehen wurde, und dann mit dem Zeitpunkt. */
    aktuell: (zeit: string): string => `Aktuell, Stand ${zeit}`,
    nieNachgesehen: 'Noch nicht nachgesehen',
    fehler: (satz: string): string => `Nicht aktualisiert: ${satz}`,
    repo: (repo: string, zweig: string): string => `${repo} · ${zweig}`,
    repoWort: 'Repo',
    artWort: 'Sitzung',
  },

  /** Die Hinweise im Wortlaut, jeder mit dem, was dagegen zu tun ist. */
  hinweise: {
    titel: 'Hinweise',
    /** Die kleine Form nennt die Zahl und den ersten Grund. */
    anzahlMitGrund: (n: number, grund: string): string => `${n === 1 ? '1 Hinweis' : `${n} Hinweise`}: ${grund}`,
    sichern: 'Jetzt sichern',
    ordner: 'Ordner öffnen',
    /** Der Harness meldet die Funde erst wieder, wenn etwas dazukommt. */
    soLassen: 'So lassen',
    fehlerZahl: (n: number): string => (n === 1 ? '1 Fehler gefunden' : `${n} Fehler gefunden`),
    selbstpruefung: (n: number): string => `Die Selbstprüfung hat ${n === 1 ? 'einen Fehler' : `${n} Fehler`} gefunden.`,
    ansehen: 'Ansehen',
    speicher: 'Zu wenig Arbeitsspeicher frei: große Prozesse warten.',
  },

  /** Die Frage am Anfang einer Sitzung, mit genau den vier Möglichkeiten des Owners (23.12.2026: „neues projekt, bestehendes projekt, recherche, oder direkt“). */
  start: {
    frage: 'Was für eine Sitzung?',
    art: { neu: 'Neues Projekt', bestehend: 'Bestehendes Projekt', recherche: 'Recherche', direkt: 'Direkt' } satisfies Record<Sitzungsart, string>,
    satz: {
      neu: 'Claude legt das Projekt an.',
      bestehend: 'Hier gelten dann die Einstellungen dieses Projekts.',
      recherche: 'Lesen und antworten. Eine Karte braucht es erst, wenn sich Dateien ändern sollen.',
      direkt: 'Arbeit an einer Karte, die es schon gibt.',
    } satisfies Record<Sitzungsart, string>,
    projekt: 'Projekt',
    projektWaehlen: 'Projekt wählen …',
    ohneProjekt: 'ohne Projekt',
    name: 'Name des neuen Projekts',
    keineProjekte: 'Auf diesem Rechner gibt es noch kein Projekt. Fang mit „Neues Projekt“ an.',
    uebernehmen: 'Übernehmen',
    aendern: 'Ändern',
  },

  /** Die Leiste über dem Eingabefeld. Sitzungstyp: Owner 19.12.2026, alles Weitere ist Empfehlung. */
  leiste: {
    typ: 'Sitzungstyp',
    weg: 'Arbeitsweg',
    modell: 'Modell und Aufwand',
    karte: 'Karte',
    modellUnbekannt: 'noch keine Antwort',
    speicherKnapp: 'Arbeitsspeicher knapp',
    ohneKarte: 'Arbeitet ohne Karte',
    karteUnfertig: 'An der Karte fehlt etwas',
    /** Eine Sitzung ohne eigene Karte, die an mehreren gearbeitet hat. */
    karten: (n: number): string => `${n} Karten`,
    alterHarness: 'Alter Harness läuft noch',
    /** Mehr Hinweise, als in die Zeile passen: der wichtigste und die Zahl der übrigen. */
    undMehr: (erster: string, weitere: number): string => `${erster} +${weitere}`,
    standFehlt: (satz: string): string => `Der Stand ließ sich nicht lesen: ${satz}`,
    neuLaden: 'Neu laden',
    veraltet: 'Stand veraltet, neu laden',
    /** Der Knopf der Leiste: Symbol der Seitenleiste mit dem Wort (Owner 08.12.2026: „dieses Fenster öffnen Icon“; 19.12.2026: das Zeichen allein „erklärt überhaupt nichts“). */
    fensterOeffnen: 'Mod',
    /** Die Meldung, wenn das Fenster sich nicht öffnen ließ; der Grund ist das Wort der App. */
    fensterNicht: (grund: string): string => `Das Fenster ließ sich nicht öffnen (${grund}).`,
  },
  /** Der Knopf, der eine Rückmeldung schließt. */
  schliessen: 'Schließen',

  /**
   * Eine Karte oder ein Projekt öffnen: entweder in Rootwork, wenn es verbunden ist, oder in der Roadmap des Harness; nie auf GitHub (Owner 19.12.2026: „auf GitHub arbeiten wir normalerweise
   * nie“).
   */
  oeffnen: {
    wo: (verbunden: boolean): string => (verbunden ? 'In Rootwork öffnen' : 'In Roadmap öffnen'),
    laedt: 'Roadmap wird geladen …',
    nicht: (adresse: string): string => `Das Browser-Fenster der App ließ sich nicht öffnen. Öffne die Seite selbst in deinem Browser: ${adresse}`,
    /** Alle Reiter des Browser-Fensters sind belegt; darunter steht je Reiter ein Knopf, der ihn schließt. */
    voll: (n: number): string => `Im Browser-Fenster dieser Sitzung sind schon ${n} Reiter offen, und mehr lässt die Claude-App nicht zu. Welcher darf zu? Danach geht die Seite gleich auf.`,
    reiter: (platz: number, name: string): string => `Reiter ${platz}${name === '' ? '' : `: ${name}`}`,
    reiterBleibt: (name: string): string => `${name} ließ sich nicht schließen. Schließe im Browser-Fenster selbst einen Reiter und klicke dann noch einmal.`,
    /** Der Knopf, der alle Reiter offen lässt. */
    keinen: 'Keinen',
  },
  live: {
    angehalten: 'Alles angehalten: Es gehen keine neuen Aufträge hinaus.',
    anhalten: 'Alles anhalten',
    uhr: (um: string | null): string => (um === null ? 'Uhr: kein Weckruf gestellt.' : `Uhr: nächster Weckruf um ${um} Uhr.`),
    uhrAusgefallen: (um: string): string => `Uhr: Der Weckruf um ${um} Uhr ist ausgefallen.`,
    weiterlaufen: 'Weiterlaufen',
    keine: 'Gerade arbeitet niemand an einer Karte.',
    still: (seit: string): string => `keine Meldung seit ${seit}`,
    minuten: (n: number): string => (n < 90 ? `${n} Minuten` : `${Math.round(n / 60)} Stunden`),
    /** Kurz plus Link (Owner 21.12.2026: „Ja, umbauen“): an der Karte nur die Zahl der Kommentare. */
    kommentare: (n: number): string => (n === 0 ? 'Keine Kommentare' : n === 1 ? '1 Kommentar' : `${n} Kommentare`),
    von: (erledigt: number, gesamt: number): string => `${erledigt} von ${gesamt}`,
    arbeitet: (typ: string): string => `${typ} arbeitet`,
    sitzungArbeitet: 'Die Sitzung arbeitet selbst',
    anzahl: (n: number): string => (n === 1 ? '1 Karte in Arbeit' : `${n} Karten in Arbeit`),
    /** Der Kopf eines Projekts: sein Name und wie viele seiner Karten in Arbeit sind; beim Suchen, wie viele passen. */
    projekt: (projekt: string, n: number, sucht = false): string => `${projekt} · ${n === 0 ? (sucht ? 'keine passt' : 'keine Karte') : n === 1 ? '1 Karte' : `${n} Karten`}`,
    /** Der Kopf eines Projekts, von dem keine Karte da ist, weil sie gerade nicht zu lesen waren; warum, steht darüber. */
    nichtGelesen: (projekt: string): string => `${projekt} · nicht gelesen`,
    diesesProjekt: 'Projekt dieser Sitzung',
    /** Der Kopf der Karte mit allen anderen Projekten; gehört die Sitzung zu keinem, sind es alle. */
    weitereProjekte: (neben: boolean, projekte: number, karten: number): string =>
      `${neben ? 'Weitere Projekte' : 'Projekte'} · ${projekte === 1 ? '1 Projekt' : `${projekte} Projekte`}, ${karten === 1 ? '1 Karte' : `${karten} Karten`}`,
    projekteGezeigt: (n: number, alle: number): string => `${n} von ${alle} Projekten`,
    /** Karten, an denen die Sitzung oder ihre Agenten gearbeitet haben und die gerade nicht in Arbeit sind. */
    kartenDerSitzung: 'Karten dieser Sitzung',
    saetzeGezeigt: (n: number, alle: number): string => `${n} von ${alle} Meldungen`,
    hierKeine: 'Hier arbeitet gerade niemand an einer Karte.',
    sucheFeld: 'Nummer, Titel, Projekt',
    nichtsGefunden: (gesucht: string): string => `Keine Karte passt zu „${gesucht}“.`,
    gezeigt: (n: number, alle: number): string => `${n} von ${alle} Karten`,
    eigeneOeffnen: 'Karte öffnen',
  },

  /** Lange Listen und Wahlfelder (lange-listen.tsx). */
  listen: {
    suche: 'Suchen',
    sucheFeld: 'Teil des Namens',
    sucheIn: (feld: string): string => `${feld} suchen`,
    gezeigt: (n: number, alle: number): string => `${n} von ${alle}`,
    weitere: (n: number): string => (n === 1 ? '1 weitere zeigen' : `${n} weitere zeigen`),
    zurWahl: (n: number, alle: number): string => `${n} von ${alle} stehen zur Wahl. Die übrigen findest du mit der Suche.`,
    nichts: (gesucht: string): string => `Nichts passt zu „${gesucht}“.`,
    /** Was das Zeichen am Kopf eines Blocks bedeutet, für ein Vorleseprogramm; das Wort liest es daneben. */
    klapp: (offen: boolean): string => (offen ? 'aufgeklappt' : 'zugeklappt'),
    /** Namen in einem Satz: die ersten und die Zahl der übrigen. */
    namen: (alle: readonly string[], hoechstens = 5): string => (alle.length <= hoechstens + 1 ? alle.join(', ') : `${alle.slice(0, hoechstens).join(', ')} und ${alle.length - hoechstens} weitere`),
  },

  rechner: {
    gb: (n: number): string => `${n.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} GB`,
    gbGanz: (n: number): string => `${n} GB`,
  },

  felder: {
    titel: 'Weitere Einstellungen',
    satz: 'Diese Einstellungen gelten für alle Profile.',
    alterHarness: 'Der Harness ist älter als diese Seitenleiste und nennt die weiteren Einstellungen nicht. Nach dem Aktualisieren stehen sie hier.',
    /** Der Titel je Gruppe, nach dem ersten Teil des Feldnamens; ohne Punkt im Namen: „Sonstiges“. */
    gruppen: {
      '': 'Sonstiges',
      quelle: 'Herkunft',
      umstellung: 'Umstellung',
      hinweise: 'Hinweise',
      selbstpruefung: 'Selbstprüfung',
      board: 'Board',
      live: 'Live-Anzeige',
      speicher: 'Speicher',
      lokal: 'Lokale Modelle',
      regeln: 'Agentenregeln',
      fristen: 'Fristen',
      freigabe: 'Freigabe-Sperre',
      zugangsdaten: 'Zugangsdaten',
      konten: 'Konten',
      import: 'Import',
      datenschutz: 'Datenschutz',
      runner: 'Runner',
      roadmap: 'Roadmap',
      aussehen: 'Aussehen',
    } as Record<string, string>,
    gruppe: (name: string, zahl: number): string => `${name} (${zahl})`,
    klappe: (offen: boolean): string => (offen ? 'Zuklappen' : 'Zeigen'),
    stand: (wert: string): string => `Jetzt: ${wert}`,
    mitgeliefert: 'Mitgeliefert, nicht umgestellt.',
    eingestellt: (mitgeliefert: string): string => `Eingestellt. Mitgeliefert ist: ${mitgeliefert}`,
    // Kurz, weil ein Knopf nicht umbricht.
    zurueck: 'Rücksetzen',
    leer: '(leer)',
    wahl: 'Wahl',
    neu: 'Neuer Wert',
    liste: (werte: string): string => `Mehrere mit Komma trennen. Möglich sind: ${werte}`,
    eingabe: {
      texte: 'Mehrere Einträge mit Komma trennen.',
      farbe: 'Eine Farbe wie #8a8a8a.',
      zuordnung: 'Als JSON-Objekt in einer Zeile, zum Beispiel {"Name": "Wert"}.',
      daten: 'Als JSON-Liste in einer Zeile.',
    },
  },
  einstellungen: {
    giltFuer: 'Gilt für',
    projekt: 'Projekt',
    sitzung: 'Sitzung',
    arbeitsweg: 'Arbeitsweg',
    profil: 'Zugangs-Profil',
    keinProfil: 'kein Profil',
    /** Auf der Ebene Profil: welches gilt, wenn weder Projekt noch Sitzung eines wählen. */
    standardProfil: 'Profil, wenn nichts anderes gewählt ist',
    profilWaehlen: 'Profil wählen …',
    alleProfile: 'Erinnerungen, Speichergrenze, die Zahlen des Boards, „Diese Modelle gelten“ und die Sperren stehen hier, gelten aber für alle Profile.',
    profilAbWann: 'Gilt für Befehle des Harness sofort, für Sitzungen ab ihrem nächsten Start.',
    allgemein: 'Allgemein',
    erinnernDateien: 'Erinnern ab so vielen ungesicherten Dateien',
    erinnernMinuten: 'Erinnern nach so vielen Minuten',
    warnTage: 'Vor Ablauf einer Anmeldung warnen (Tage)',
    untergrenze: 'So viel Arbeitsspeicher muss frei sein (GB)',
    bereich: (von: number, bis: number): string => `Ganze Zahl von ${von} bis ${bis}`,
    keineGanzeZahl: (eingabe: string, feld: string, von: number, bis: number): string => `„${eingabe}“ geht bei „${feld}“ nicht: Es muss eine ganze Zahl von ${von} bis ${bis} sein. Nichts ist geändert.`,
    /** Statt einer leeren Seite, wenn es zur gewählten Ebene nichts gibt. */
    ohneProjekt: 'In diesem Harness ist noch kein Projekt eingetragen. Trag hier eines ein, dann bekommt es eigene Einstellungen.',
    projektWaehlen: 'Projekt wählen …',
    projektFehlt: 'Zu diesem Fenster gehört kein Projekt. Wähle eines, dann stehen hier seine Einstellungen.',
    sitzungWaehlen: 'Sitzung wählen …',
    sitzungFehlt: 'Zu diesem Fenster gehört keine Sitzung, die der Harness kennt.',
    /** Eine andere Sitzung in der Auswahl: ihr Name und woran man sie sonst noch erkennt. */
    seit: (zeit: string): string => `seit ${zeit}`,
    ohneModelle: 'Die Liste der Modelle ließ sich nicht lesen. Eingestelltes gilt weiter; wählen kannst du erst, wenn sie da ist.',
    zugaenge: (profil: string): string => `Zugänge im Profil „${profil}“`,
    agenten: 'Agententypen',
    /** Wo Modell und Aufwand je Typ gelten (Fehler 87): Claude wählt das Modell einer Sitzung, die der Mensch selbst öffnet, solange er nicht „alle“ einstellt. */
    einsetzen: 'Diese Modelle gelten',
    eigeneModelle: 'Die Such-Helfer von Claude (Explore, Plan) und Agenten aus anderen Plugins behalten ihre eigenen Modelle.',
    einsatz: { gestartete: 'nur in Sitzungen, die der Harness startet', alle: 'auch in Sitzungen, die du öffnest', aus: 'nirgends' } satisfies Record<ModellEinsetzen, string>,
    einsatzSatz: {
      gestartete: 'Öffnest du eine Sitzung selbst, gilt das Modell, das du in Claude wählst. Für eine einzelne Sitzung stellst du es auf der Ebene Sitzung bei ihrem Typ ein; auf dem einfachen und dem direkten Weg ist das der Orchestrator.',
      alle: 'Der Harness setzt das Modell ihres Sitzungstyps auch in Sitzungen ein, die du selbst öffnest; auf dem einfachen und dem direkten Weg ist das der Orchestrator.',
      aus: 'Der Harness setzt keines dieser Modelle ein; überall gilt die Wahl in Claude.',
    } satisfies Record<ModellEinsetzen, string>,
    router: 'Model Router',
    autoModus: 'Auto-Modus',
    autoModusSatz: 'An: Der Orchestrator darf selbst, was darunter nicht eigens gewählt ist. Hauptzweig, Live stellen, Datenbank, Kaufen, Löschen und der Arbeitsweg bleiben, wie sie stehen.',
    fragenSelbst: 'Fragen selbst beantworten',
    fragenSelbstSatz: 'An: Der Orchestrator beantwortet Fragen aus Blocked und schreibt jede Antwort an die Karte. Aus: Er legt sie dir vor.',
    archivierenSelbst: 'Fertige Sitzungen ohne Rückfrage archivieren',
    archivierenSelbstSatz: 'Nur Sitzungen mit geprüfter Karte, in denen alles zusammengeführt ist und nichts mehr läuft.',
    wieAuto: (wert: string): string => `wie der Auto-Modus: ${wert}`,
    folgtAuto: (wert: string, herkunft: string): string => `gilt: ${wert} · folgt dem Auto-Modus (${herkunft})`,
    autoIstAus: 'aus',
    nachReady: (zeile: string): string => `Nach Ready ziehen (unter „Board“) ${zeile}`,
    antwortform: 'Antwortform',
    antwortformSatz: 'Die feste Form für Antworten: ganz am Anfang jeder Sitzung, nach jeder Zusammenfassung und in jedem Auftrag an eine eigene Sitzung, dazu ihre Stichpunkte bei jeder Nachricht.',
    rueckmeldung: 'Rollen melden sich beim Orchestrator zurück',
    rueckmeldungSatz: 'An: Planer, Bauer, Tester und Prüfer in eigener Sitzung schicken ihrem Orchestrator am Ende denselben Bericht, den sie an die Karte schreiben. Aus: nur der Bericht an der Karte. Gilt für Sitzungen, die danach starten.',
    karteLesen: 'Karte lesen, bevor etwas geändert wird',
    karteLesenSatz: 'An: Kam der Inhalt der Karte beim Start oder nach einer Zusammenfassung nicht an, hält der Harness die Sitzung einmal an, bevor sie etwas ändert oder eine Sitzung startet. Aus: nie.',
    subagenten: 'Subagenten und Hintergrund-Abläufe erlauben',
    subagentenSatz: 'Aus: Planer, Bauer, Tester und Prüfer laufen als eigene, sichtbare Sitzungen; der Harness startet dann keinen Agenten und keinen Workflow, auch keinen, der nur liest. An: super-board arbeitet mit seinen Agenten.',
    uhr: 'Uhr des Orchestrators (Minuten)',
    still: 'Minuten ohne Fortschritt',
    stillSatz: 'So lange darf es ohne Haken, Commit oder Notiz gehen, dann stößt der Orchestrator die Sitzung an; eine Antwort allein zählt nicht.',
    anstoesse: 'Anstöße',
    anstoesseSatz: 'So oft stößt er sie an, dann hält er sie an und legt sie dir vor.',
    uhrSatz: 'Alle wie viele Minuten der Orchestrator nach seinen Sitzungen und den Karten sieht (1 bis 60).',
    routerSatz:
      'An: Die Schwere der Karte bestimmt das Modell des Bauers – für leichte und schwere Karten die beiden Felder darunter, für mittlere sein Modell. Aus: Nichts wird eingestuft, es gilt sein Modell. Der Aufwand kommt immer aus der Einstellung. Ohne eigene Wahl an auf dem erweiterten und dem Software-Weg, aus auf dem einfachen und dem direkten.',
    routerMitgeliefert: (wert: string, weg: string): string => `mitgeliefert: ${wert} (${weg})`,
    modellSchwere: { leicht: 'Modell für leichte Karten', schwer: 'Modell für schwere Karten' },
    sperren: 'Sperren',
    modell: 'Modell',
    aufwand: 'Aufwand',
    ohneAufwand: 'ohne Aufwand',
    erbtVon: (wert: string): string => `von oben: ${wert}`,
    giltHier: 'hier eingestellt',
    giltClaude: 'gilt: was du in Claude wählst',
    gilt: (wert: string, herkunft: string): string => `gilt: ${wert} · ${herkunft}`,
    /** Nach der Wahl eines Modells für eine andere Sitzung (hooks/modell.ts). */
    abWannDort: (sitzung: string): string => `In der Sitzung „${sitzung}“ gilt das spätestens, wenn sie das nächste Mal eine Antwort beendet hat; erst dann liest sie ihre Einstellungen neu.`,
    nurProfil: 'Die Sperren gelten für alle Profile; darum stehen sie nur auf der Ebene Profil.',
    keinWert: 'kein Wert',
  },

  /** Der zweite Druck beim Abschwächen einer der vier Sperren nach außen. */
  abschwaechen: {
    hinweis: '„Hinweis“ lässt die Handlung durch und sagt es nur.',
    aus: '„Aus“ schützt gar nicht.',
    ja: 'Ja, so umstellen',
    nein: 'Abbrechen',
  },

  board: {
    titel: 'Board',
    keins: (projekt: string): string => `Das Projekt ${projekt} hat noch kein Board.`,
    einrichten: 'Board einrichten',
    ready: 'Wer zieht nach Ready?',
    stufe: { weg: 'Nach Arbeitsweg', herkunft: 'Nach Herkunft', jeder: 'Jeder Agent', person: 'Nur du' } satisfies Record<Ready, string>,
    satz: {
      weg: 'Auf den Wegen mit Board ziehst du. Auf dem einfachen Weg genügt dein Auftrag im Chat.',
      herkunft: 'Ein Agent zieht nur Karten aus deinem Auftrag nach Ready.',
      jeder: 'Jeder Agent darf Karten nach Ready ziehen.',
      person: 'Nur du ziehst Karten nach Ready.',
    } satisfies Record<Ready, string>,
    spalten: 'Aus welchen Spalten?',
    wieOben: 'Wie oben',
    letzteSpalte: 'Eine Spalte muss gewählt bleiben, sonst käme keine Karte mehr nach Ready. Wähle zuerst eine andere dazu. Soll kein Agent Karten nach Ready ziehen, stell darüber „Nur du“ ein.',
    spaltenWarnung: (namen: string): string => `Ungewöhnlich: Aus ${namen} nach Ready nimmt laufende oder fertige Arbeit zurück.`,
    zweige: 'Zweige ohne Rückfrage hochladen',
    prueflaeufe: (projekt: string, satz: string): string => `${projekt}: ${satz}`,
    rootwork: 'Karten in Rootwork öffnen',
    rootworkSatz: 'Schalte es ein, sobald das Board in Rootwork angebunden ist. Vorher kennt Rootwork die Karten nicht, und sie öffnen in der Roadmap auf diesem Rechner.',
    zweigeSatz: 'Zweige, die eine Karte nennen (karte-7, issue-7, auch der Auftragszweig), gehen ohne Rückfrage auf GitHub, nie main. Aus: Ihr Hochladen braucht dein Ja, andere Zweige hält das nicht auf, und auf dem Software-Weg beginnt super-board keine Karte, auch keine einzelne.',
    an: 'An',
    aus: 'Aus',
    zustaendige: 'Zuständige für neue Karten',
    zustaendigeLeer: 'wer die Karte anlegt',
    gleichzeitig: 'Karten gleichzeitig',
    runden: 'Runden bis zur Rückfrage',
    rundenSatz: 'super-board bekommt dieselbe Zahl: So oft darf dort derselbe Fehler an einer Karte nacheinander auftreten.',
    wahl: {
      laufart: {
        name: 'Laufart von super-board',
        satz: 'Ohne Sitzung startet super-board eigene Läufe von Claude (claude-p); dort gelten die Modelle je Rolle nicht.',
        werte: { workflow: 'In der offenen Sitzung', 'claude-p': 'Ohne Sitzung' },
      },
      gegenpruefung: {
        name: 'Gegenprüfung durch zwei weitere Prüfer',
        satz: 'Größer heißt: ab 10 geänderten Zeilen oder bei Sicherheit, Datenbank, Geld und Anmeldung.',
        werte: { off: 'Nie', 'non-trivial': 'Bei größeren Änderungen', always: 'Bei jeder Karte' },
      },
    },
    zahl: {
      volumenGrenze: {
        name: 'Keine neue Welle ab so viel Prozent Volumen',
        satz: 'Gemeint ist das Volumen von 5 Stunden oder der Woche. Wirkt nur in der offenen Sitzung und nur, wenn die Statuszeile den Verbrauch mitschreibt.',
      },
      pruefSchwelle: {
        name: 'Mindest-Sicherheit der Gegenprüfung (0 bis 100)',
        satz: 'Sind die Gegenprüfer unsicherer, geht die Karte nach Blocked.',
      },
    },
  },

  ebene: { profil: 'Profil', projekt: 'Projekt', sitzung: 'Sitzung' } satisfies Record<Ebene, string>,
  /** Woher ein geltender Wert kommt, als Nachsatz zu „gilt:“. */
  herkunft: {
    profil: (name: string): string => (name === '' ? 'von der Ebene Profil' : `vom Profil ${name}`),
    projekt: (name: string): string => `vom Projekt ${name}`,
    sitzung: (name: string): string => `von der Sitzung ${name}`,
  },

  /** Die vier Wege, benannt wie in der Grafik des Owners vom 24.12.2026. */
  weg: { direkt: 'Direkter Weg', einfach: 'Einfacher Weg', erweitert: 'Erweiterter Weg', software: 'Software-Weg' } satisfies Record<Weg, string>,

  agent: {
    orchestrator: 'Orchestrator',
    planer: 'Planer',
    bauer: 'Bauer',
    pruefer: 'Prüfer',
    tester: 'Tester',
    sitzung: 'Sitzung',
  } satisfies Record<Rolle, string>,

  /** Aufwand: „mittel“, „hoch“, „extra hoch“ sagt der Owner (20.10.2026), „max“ auch. */
  aufwand: { low: 'Niedrig', medium: 'Mittel', high: 'Hoch', xhigh: 'Extra hoch', max: 'Max' } satisfies Record<Aufwand, string>,

  stufe: { aus: 'Aus', hinweis: 'Hinweis', sperre: 'Sperre' } satisfies Record<Stufe, string>,

  /** Die Sperren mit einem Satz, was sie halten (Entscheidung 14 und 28). */
  sperre: {
    loeschschutz: { name: 'Löschschutz', satz: 'Löschen und Überschreiben auf GitHub.' },
    zugangsdaten: { name: 'Zugangsdaten-Wächter', satz: 'Lesen von Zugangsdateien und Schreiben echter Schlüssel.' },
    datenschutz: { name: 'Datenschutz-Wächter', satz: 'Geschützte Quellen ohne Anmeldung der Firma.' },
    arbeitsweg: { name: 'Arbeitsweg-Sperre', satz: 'Dateien ändern oder löschen ohne Karte, selbst bauen, wo ein Bauer bauen soll, abschließen und ausliefern, solange an der Karte etwas offen ist.' },
  } satisfies Record<SperrenName, { name: string; satz: string }>,

  /** Die Schalter, die aus der Freigabe-Sperre geworden sind (Owner 30.12.2026: „Ja, je einer“). */
  freigaben: {
    titel: 'Freigaben',
    satz: 'An: geht ohne Rückfrage. Aus: geht nur mit deinem Ja im Chat.',
    schalter: {
      nachMain: { name: 'Hauptzweig', satz: 'Auf main hochladen oder dort zusammenführen.' },
      liveStellen: { name: 'Live stellen', satz: 'Eine Seite live stellen, ein Paket oder ein Release veröffentlichen.' },
      datenbankNetz: { name: 'Datenbank im Netz', satz: 'Eine Datenbank im Netz ändern.' },
      geldZugaenge: { name: 'Kaufen', satz: 'Etwas kaufen, zum Beispiel eine Domain oder Guthaben.' },
    } satisfies Record<FreigabeName, { name: string; satz: string }>,
  },


  dienstZustand: { angemeldet: 'angemeldet', fehlt: 'fehlt', laeuftAb: 'läuft bald ab' } satisfies Record<DienstZustand, string>,
  /** Dieselben Worte wie im Satz des Harness (core/accounts/ablauf.mjs). */
  ablauf: (tage: number): string => (tage < 0 ? 'ist abgelaufen' : tage === 0 ? 'läuft heute ab' : tage === 1 ? 'läuft morgen ab' : `läuft in ${tage} Tagen ab`),
  keinKonto: 'kein Konto',

  profile: {
    neu: 'Neues Profil',
    /** Der Kopf eines Profils: sein Name und wie viele Zugänge es hat. */
    kopf: (name: string, zugaenge: number): string => `${name} · ${zugaenge === 1 ? '1 Zugang' : `${zugaenge} Zugänge`}`,
    giltHier: 'gilt in dieser Sitzung',
    /** Das Zeichen an einem zugeklappten Profil, für ein Vorleseprogramm. */
    etwasFehlt: 'Hier fehlt eine Anmeldung oder läuft bald ab',
    gezeigt: (n: number, alle: number): string => `${n} von ${alle} Profilen`,
    aendern: 'Ändern',
    umbenennen: 'Umbenennen',
    loeschen: 'Löschen',
    fertig: 'Fertig',
    abbrechen: 'Abbrechen',
    jaLoeschen: 'Ja, löschen',
    anmelden: 'Anmelden',
    verwaltetClaude: 'verwaltet Claude',
    adresse: 'Adresse',
    adresseFeld: 'https://…',
    speichern: 'Speichern',
    nichtZurWahl: (name: string, grund: string): string => `Nicht zur Wahl: ${name}. ${grund}`,
    name: 'Name',
    namensfeld: 'Name des Profils',
    loeschenFrage: (name: string): string => `Das Profil „${name}“ wirklich löschen?`,
    inBenutzung: (name: string, wo: string): string => `Das Profil „${name}“ gilt noch für ${wo}. Wähle dort zuerst ein anderes.`,
    keine: 'Es gibt noch kein Profil. Ein Profil sagt, unter welchem Konto gearbeitet wird; leg eines an oder nimm eine vorhandene Anmeldung.',
    /** Was auf diesem Rechner schon angemeldet ist, ob ein Profil es benutzt oder nicht. */
    anmeldungen: 'Vorhandene Anmeldungen',
    keineAnmeldung: 'Noch ist nirgends jemand angemeldet.',
    inProfilen: (namen: string): string => `im Profil ${namen}`,
    inKeinem: 'in keinem Profil',
    daraus: 'Profil daraus anlegen',
    darausFertig: (name: string): string => `Das Profil aus dem Konto „${name}“ ist angelegt. Es gilt, sobald du es unter „Einstellungen“ als Zugangs-Profil wählst.`,
    weiteres: 'Weiteres Konto',
    weiteresSatz: 'Ein zweites Konto beim selben Dienst, zum Beispiel für die Firma. Danach steht es in jedem Profil zur Wahl.',
    kontoName: 'Name des Kontos',
    kontoNameFeld: 'zum Beispiel Firma',
    dienst: 'Dienst',
    insProfil: 'Kommt ins Profil',
    inKeins: 'In keines',
    anlegenUndAnmelden: 'Anlegen und anmelden',
    kontoNameFehlt: 'Gib dem Konto zuerst einen Namen.',
    /** Warum die letzte Anmeldung nicht geklappt hat. */
    grund: (satz: string): string => `Letzte Anmeldung: ${satz}`,
    neuerName: (n: number): string => `Neues Profil ${n}`,
    wem: (wem: string | null): string => (wem === null ? 'Wem die Anmeldung gehört, lässt sich nicht feststellen.' : `Gehört ${wem}.`),
    zweckFrage: 'Ist dieses Profil für die Firma oder privat? Davon hängt ab, wie es heißt.',
    firma: 'Firma',
    privat: 'Privat',
    konto: 'Konto',
    /** Die Auswahl, aus der ein Profil einen Zugang dazunimmt (Owner 19.12.2026: „in so einem Dropdown“). */
    zugangHinzufuegen: 'Zugang hinzufügen',
    zugangWaehlen: 'Zugang hinzufügen …',
    entfernen: 'Entfernen',
    keinZugang: 'Dieses Profil hat noch keinen Zugang.',
    alleDrin: 'Alle Zugänge sind schon in diesem Profil.',
  },

  /** Ein Projekt eintragen: ein Ordner unter user-projects oder ein eigener Pfad. */
  projekt: {
    titel: 'Projekt eintragen',
    satz: 'Ein eingetragenes Projekt hat eigene Einstellungen, und Sitzungen dort laden den Harness. Am Projekt selbst ändert sich sonst nichts.',
    ordner: 'Ordner unter user-projects',
    ordnerWaehlen: 'Ordner wählen …',
    pfad: 'Oder ein anderer Ordner',
    pfadAllein: 'Ordner des Projekts',
    pfadFeld: 'C:\\Pfad\\zum\\Projekt',
    eintragen: 'Projekt eintragen',
    fehlt: 'Wähle einen Ordner oder nenne einen Pfad.',
  },

  harness: {
    unbekannt: 'Version unbekannt',
    aktualisieren: 'Aktualisieren',
    /** Die Selbstprüfung: Fehler rot, Hinweise gelb, je mit dem nächsten Schritt. */
    pruefung: 'Selbstprüfung',
    stufe: { fehler: 'Fehler', hinweis: 'Hinweis' },
    pruefungOk: 'Alles in Ordnung.',
    pruefungNie: 'Noch nicht geprüft.',
    pruefen: 'Jetzt prüfen',
    /** Fehlt einem Punkt nur eine Angabe, steht hier ihr Feld: je Angabe des Befehls ihr Name. */
    angabe: {
      '--git-name': 'Name für Git',
      '--git-email': 'E-Mail-Adresse für Git',
      '--rootwork': 'Adresse von Rootwork',
      '--roadmap': 'Adresse der Roadmap',
      '--agentenkonto': 'Name des Agenten bei GitHub',
    } as Readonly<Record<string, string>>,
    eintragen: 'Eintragen',
    angabeFehlt: (name: string): string => `Trag zuerst ein: ${name}.`,
    beheben: 'Beheben',
    schritt: (tun: string): string => `Nächster Schritt: ${tun}`,
    aktualisierungTitel: 'Aktualisierung',
    aktualisierung: 'Automatisch aktualisieren',
    installerSatz: 'Diese Wege öffnen den Installer für Windows. Dort bestätigst du, was geschieht.',
    installerWege: { reparieren: 'Reparieren', neu: 'Neu installieren', deinstallieren: 'Deinstallieren' },
    automatisch: 'An',
    handarbeit: 'Aus',
    /** Die Roadmap des ganzen Harness: entweder in Rootwork (verbunden) oder die Seite des Harness, nie beides (Entscheidung 8, Owner 19.12.2026). */
    roadmapTitel: 'Roadmap',
    roadmapRootwork: (konto: string): string => `Karten und Phasen stehen in Rootwork (${konto}).`,
    roadmapOhne: 'Karten und Phasen zeigt die Roadmap des Harness.',
    roadmapWie: 'Verbunden wird über den Zugang Rootwork im Zugangs-Profil.',
    /** Die veröffentlichte Seite, die auch andere sehen; anders als die Ansicht auf diesem Rechner braucht sie eine Anmeldung. */
    geteilt: 'Geteilte Roadmap öffnen',
    geteiltSatz: 'Die geteilte Roadmap liegt bei Claude und braucht dort eine Anmeldung.',
  },

  /** Projekt importieren: ein Projekt wählen oder einen Pfad nennen, die Vorschau ansehen, dann bestätigen. */
  import: {
    titel: 'Projekt importieren',
    projekt: 'Projekt',
    liest: 'Die Projekte werden gelesen …',
    keine: 'Alle Projekte unter user-projects sind schon importiert.',
    /** Steht nur da, wenn der Auftrag wirklich an die Sitzung geht; der Satz des Befehls verspricht es nicht, weil er auch im Terminal steht. */
    sortiert: 'Claude sortiert sie jetzt nach ihrem Inhalt ein.',
    pfad: 'Eigener Ordner oder Datei',
    pfadFeld: 'C:\\Pfad\\zum\\Projekt',
    vorschau: 'Vorschau zeigen',
    importieren: 'Importieren',
    abbrechen: 'Abbrechen',
    ziel: (ziel: string): string => `Ziel: ${ziel}`,
    zielRootwork: (konto: string): string => `Rootwork (${konto})`,
    zielRoadmap: 'Roadmap des Harness',
    phasen: (namen: string): string => `Projektphasen: ${namen}`,
    aus: (quelle: string): string => `aus ${quelle}`,
    planpunkte: (n: number): string => (n === 1 ? '1 Planpunkt' : `${n} Planpunkte`),
    ohnePhase: (vorschlag: string | null): string => (vorschlag === null ? 'ohne Phase' : `ohne Phase, kommt unter „${vorschlag}“`),
    status: { neu: 'neu', schonDa: 'schon vorhanden', fehler: 'Fehler' } satisfies Record<ImportStatus, string>,
    zusammenfassung: (alle: number, neu: number, schonDa: number, fehler: number): string =>
      `${alle === 1 ? '1 Karte' : `${alle} Karten`}: ${neu} neu, ${schonDa} schon vorhanden, ${fehler} mit Fehler.`,
    ergebnisTitel: 'Ergebnis',
    nochEins: 'Noch ein Projekt importieren',
    weitermachen: 'Weitermachen',
    projektWaehlen: 'Projekt wählen …',
    quelleFehlt: 'Wähle ein Projekt oder nenne einen Ordner oder eine Datei.',
    fehlerZeile: (titel: string, grund: string): string => `${titel}: ${grund}`,
    /** Der Auftrag an die Sitzung: Karten ohne Projektphase nach ihrem Inhalt einsortieren. */
    sortierAuftrag: (projekt: string, n: number): string =>
      `Beim Import von „${projekt}“ haben ${n} Karten noch keine Projektphase. Sortiere jede nach ihrem Inhalt ein: „harness import stand --projekt ${projekt}“ zeigt die Karten und Projektphasen, „harness import einsortieren --projekt ${projekt} --karte <Nummer> --phase <Name>“ hängt sie ein.`,
  },
}

/** Der Zustand eines Zugangs in Worten; läuft er ab, mit den Tagen, wenn der Harness sie nennt. */
export const zustandsWort = ({ zustand, tage }: ProfilDienst): string => (tage === undefined ? W.dienstZustand[zustand] : W.ablauf(tage))

/** Der Anzeigename eines Zugangs aus dem Register; ein unbekannter zeigt seine Kennung. */
export const zugangName = (id: string, zugaenge: readonly Zugang[]): string => zugaenge.find(z => z.id === id)?.name ?? id

/** Der kurze Name eines Modells: die Claude-Familie („Sonnet“), bei Ollama der Name des Modells. */
export const modellKurz = (wert: string): string => {
  const familie = /opus|sonnet|haiku|fable/i.exec(wert)?.[0]
  return familie === undefined ? wert.replace(/^ollama:/, '') : familie.charAt(0).toUpperCase() + familie.slice(1).toLowerCase()
}

/** Ein Zeitpunkt, kurz: „24.12., 14:05“. */
export const zeitpunkt = (zeit: string | number): string => new Date(zeit).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

/** Der Anzeigename eines Weges oder „kein Wert“. */
export const wegName = (w: Weg | null): string => (w === null ? W.einstellungen.keinWert : W.weg[w])

/** Die Zeile für die Statuszeile: Repo · Zweig · Sicherungsstand (wie die alte Statuszeile `.claude/statusline.js`). */
export const statuszeile = (repo: string, zweig: string, ungesichert: number): string => `${repo} · ${zweig} · ${ungesichert === 0 ? 'gesichert' : `${ungesichert} ungesichert`}`

/** Der Plan als Zahlen: erledigte und alle Schritte. */
export function planZahlen(plan: readonly Schritt[]): { erledigt: number; gesamt: number } {
  return { erledigt: plan.filter(s => s.stand === 'erledigt').length, gesamt: plan.length }
}
