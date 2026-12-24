// Alle Anzeigewörter des Mods stehen in dieser Datei und nirgends sonst. Regeln des Owners dazu: übliche deutsche Software-Wörter, Namen kurz,
// keine internen Begriffe, keine Codes (Owner 29.09.2026 und 30.09.2026; Regel „Beschriftung in Nutzersprache“ und O20 der Werkbank).
// Die Wörter kommen aus den Worten des Owners und den Entscheidungen des Neubaus (docs/entscheidungen-orchestrator.md).
import type { Aufwand, DienstZustand, Ebene, ImportStatus, Ready, Rolle, Schritt, SperrenName, Stufe, Weg, Zugang } from '../types'

export const W = {
  fensterTitel: 'Rootwork Harness',
  befehlBeschreibung: 'Öffnet das Fenster des Rootwork Harness',
  /** Die Leiste über dem Eingabefeld: genau der Name (Owner 08.12.2026: „Mehr möchte ich da nicht.“). */
  leisteName: 'Rootwork Harness',
  liest: 'Der Stand wird gelesen …',
  laeuft: 'Wird ausgeführt …',
  auftragGegeben: 'Die Sitzung hat den Auftrag, ihre Arbeit zu sichern.',
  auftragNicht: (auftrag: string): string => `Der Auftrag ließ sich nicht an die Sitzung geben. Schreibe ihn selbst in den Chat: ${auftrag}`,
  befehlStumm: (befehl: string, sekunden: number): string => `Der Befehl „harness ${befehl}“ hat nicht geantwortet (Frist ${sekunden} Sekunden). Versuche es noch einmal.`,
  fensterZu: 'Das Fenster ließ sich nicht öffnen.',
  alterHarness: (befehl: string) => `In diesem Ordner läuft noch der alte Harness: Sperren und Regeln des neuen halten sich zurück. Umstellen in deinem Terminal: ${befehl}`,

  /** Die Reiter des Fensters. */
  reiter: { live: 'Live', einstellungen: 'Einstellungen', profile: 'Profile', harness: 'Harness' },

  /** Der Kopfstreifen: drei Kacheln, immer sichtbar. */
  kopf: {
    arbeitsspeicher: 'Arbeitsspeicher',
    frei: (gb: string): string => `${gb} frei`,
    vonGesamt: (gesamt: string): string => `von ${gesamt}`,
    genug: 'genug frei',
    zuWenig: 'zu wenig frei',
    version: 'Harness',
    neu: (v: string): string => `Neu: ${v}`,
    aktuell: 'aktuell',
    fehler: (satz: string): string => `Nicht aktualisiert: ${satz}`,
    hinweise: 'Hinweise',
    keineHinweise: 'Alles in Ordnung',
    anzahl: (n: number): string => (n === 1 ? '1 Hinweis' : `${n} Hinweise`),
    /** Die Gründe der Hinweise in einer kurzen Zeile in der Kachel (die Sätze stehen darunter im Warnrahmen). */
    /** Die kleine Form nennt die Zahl und den ersten Grund. */
    anzahlMitGrund: (n: number, grund: string): string => `${n === 1 ? '1 Hinweis' : `${n} Hinweise`}: ${grund}`,
    /** Der Knopf in der Kachel „Hinweise“ und der Knopf der Untergrenze in der Kachel „Arbeitsspeicher“ (Owner 19.12.2026: „bei Hinweise, Harness und Arbeitsspeicher“ je ein Knopf). */
    sichern: 'Jetzt sichern',
    ordner: 'Ordner zeigen',
    untergrenze: 'Untergrenze',
  },

  /** Die Leiste über dem Eingabefeld: je Angabe der Wert und darunter klein grau, was es ist. Der Name steht zuerst (Owner 08.12.2026); Sitzungstyp: Owner 19.12.2026, alles Weitere ist Empfehlung. */
  leiste: {
    typ: 'Sitzungstyp',
    weg: 'Arbeitsweg',
    modell: 'Modell und Aufwand',
    karte: 'Karte',
    keineKarte: 'keine Karte',
    modellUnbekannt: 'noch keine Antwort',
    speicherKnapp: 'Arbeitsspeicher knapp',
    /** Der Knopf der Leiste: Symbol der Seitenleiste mit dem Wort (Owner 08.12.2026: „dieses Fenster öffnen Icon“; 19.12.2026: das Zeichen allein „erklärt überhaupt nichts“). */
    fensterOeffnen: 'Mod',
    /** Was das Symbol des Knopfes darstellt, für alles, was das Bild nicht sieht. */
    seitenleiste: 'Seitenleiste',
    /** Die Meldung, wenn das Fenster sich nicht öffnen ließ; der Grund ist das Wort der App. */
    fensterNicht: (grund: string): string => `Das Fenster ließ sich nicht öffnen (${grund}).`,
  },
  /** Der Knopf, der eine Rückmeldung schließt. */
  schliessen: 'Schließen',

  oeffnen: {
    nicht: (adresse: string) => `Lässt sich hier nicht öffnen: ${adresse}`,
    ohneProjekt: 'Das Projekt ließ sich nicht vorwählen.',
  },
  live: {
    keine: 'Gerade arbeitet niemand an einer Karte.',
    still: (seit: string): string => `keine Meldung seit ${seit}`,
    minuten: (n: number): string => (n < 90 ? `${n} Minuten` : `${Math.round(n / 60)} Stunden`),
    /** Kurz plus Link (Owner 21.12.2026: „Ja, umbauen“): an der Karte nur die Zahl der Kommentare. */
    kommentare: (n: number): string => (n === 0 ? 'Keine Kommentare' : n === 1 ? '1 Kommentar' : `${n} Kommentare`),
    /** Entweder in Rootwork, wenn es verbunden ist, oder in der Roadmap des Harness; nie auf GitHub (Owner 19.12.2026: „auf GitHub arbeiten wir normalerweise nie“). */
    oeffnenRootwork: 'Karte in Rootwork öffnen',
    oeffnenRoadmap: 'Karte in der Roadmap öffnen',
    von: (erledigt: number, gesamt: number): string => `${erledigt} von ${gesamt}`,
    arbeitet: (typ: string): string => `${typ} arbeitet`,
    sitzungArbeitet: 'Die Sitzung arbeitet selbst',
    anzahl: (n: number): string => (n === 1 ? '1 Karte in Arbeit' : `${n} Karten in Arbeit`),
  },

  rechner: {
    genug: 'Genug frei: große Prozesse starten.',
    zuWenig: 'Zu wenig frei: große Prozesse warten.',
    gb: (n: number): string => `${n.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} GB`,
    gbGanz: (n: number): string => `${n} GB`,
  },

  hinweise: {
    repo: (repo: string, zweig: string): string => `${repo} · ${zweig}`,
  },

  einstellungen: {
    giltFuer: 'Gilt für',
    projekt: 'Projekt',
    sitzung: 'Sitzung',
    arbeitsweg: 'Arbeitsweg',
    profil: 'Zugangs-Profil',
    keinProfil: 'kein Profil',
    profilAbWann: 'Gilt für Befehle des Harness sofort, für Sitzungen ab ihrem nächsten Start.',
    allgemein: 'Allgemein',
    erinnernDateien: 'Erinnern ab so vielen ungesicherten Dateien',
    erinnernMinuten: 'Erinnern nach so vielen Minuten',
    warnTage: 'Vor Ablauf einer Anmeldung warnen (Tage)',
    zugaenge: (profil: string): string => `Zugänge im Profil „${profil}“`,
    agenten: 'Agententypen',
    orchestratorEigene: 'Gilt für das, was der Harness startet. Deine eigene Sitzung stellst du in der App ein oder hier auf der Ebene Sitzung.',
    sperren: 'Sperren',
    modell: 'Modell',
    aufwand: 'Aufwand',
    ohneAufwand: 'ohne Aufwand',
    erbtVon: (wert: string): string => `von oben: ${wert}`,
    giltHier: 'hier eingestellt',
    gilt: (wert: string, herkunft: string): string => `gilt: ${wert} · ${herkunft}`,
    nurHarness: 'Die Sperren gelten für den ganzen Harness; darum stehen sie nur auf der Ebene Harness.',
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
    spaltenWarnung: (namen: string): string => `Ungewöhnlich: Aus ${namen} nach Ready nimmt laufende oder fertige Arbeit zurück.`,
    zweige: 'Zweig je Karte hochladen',
    prueflaeufe: (projekt: string, satz: string): string => `${projekt}: ${satz}`,
    zweigeSatz: 'Nur für super-board im Software-Weg: Jede Karte darf ihren eigenen Zweig auf GitHub hochladen, nie main. Ohne dein Ja warten Vorhaben ab sechs Karten im Backlog.',
    an: 'An',
    aus: 'Aus',
    zustaendige: 'Zuständige für neue Karten',
    zustaendigeLeer: 'wer die Karte anlegt',
    gleichzeitig: 'Karten gleichzeitig',
    runden: 'Runden bis zur Rückfrage',
  },

  ebene: { harness: 'Harness', projekt: 'Projekt', sitzung: 'Sitzung' } satisfies Record<Ebene, string>,
  /** Woher ein geltender Wert kommt, als Nachsatz zu „gilt:“. */
  herkunft: {
    harness: 'vom Harness',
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
    freigabe: { name: 'Freigabe-Sperre', satz: 'Hochladen auf main, Zusammenführen, Veröffentlichen und Änderungen an Datenbanken ohne dein Ja.' },
    arbeitsweg: { name: 'Arbeitsweg-Sperre', satz: 'Dateien ändern ohne Karte, abschließen und ausliefern, solange an der Karte etwas offen ist.' },
  } satisfies Record<SperrenName, { name: string; satz: string }>,


  dienstZustand: { angemeldet: 'angemeldet', fehlt: 'fehlt', laeuftAb: 'läuft bald ab' } satisfies Record<DienstZustand, string>,
  keinKonto: 'kein Konto',

  profile: {
    neu: 'Neues Profil',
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
    keine: 'Es gibt noch kein Profil.',
    neuerName: (n: number): string => `Neues Profil ${n}`,
    konto: 'Konto',
    /** Die Auswahl, aus der ein Profil einen Zugang dazunimmt (Owner 19.12.2026: „in so einem Dropdown“). */
    zugangHinzufuegen: 'Zugang hinzufügen',
    zugangWaehlen: 'Zugang hinzufügen …',
    entfernen: 'Entfernen',
    keinZugang: 'Dieses Profil hat noch keinen Zugang.',
    alleDrin: 'Alle Zugänge sind schon in diesem Profil.',
  },

  harness: {
    version: 'Version',
    unbekannt: 'Version unbekannt',
    neuester: (v: string): string => `Neueste: ${v}`,
    aktuell: 'Du hast die neueste Version.',
    aktualisieren: 'Aktualisieren',
    aktualisierungTitel: 'Aktualisierung',
    aktualisierung: 'Automatisch aktualisieren',
    automatisch: 'An',
    handarbeit: 'Aus',
    /** Die Roadmap des ganzen Harness: entweder in Rootwork (verbunden) oder die Seite des Harness, nie beides (Entscheidung 8, Owner 19.12.2026). */
    roadmapTitel: 'Roadmap',
    roadmapRootwork: (konto: string): string => `Karten und Phasen stehen in Rootwork (${konto}).`,
    roadmapOhne: 'Rootwork ist nicht verbunden. Karten und Phasen zeigt die Roadmap des Harness.',
    roadmapWie: 'Verbunden wird über den Zugang Rootwork im Zugangs-Profil.',
    roadmapOeffnenRootwork: 'In Rootwork öffnen',
    roadmapOeffnen: 'Roadmap öffnen',
    keineRoadmap: 'Für diesen Harness ist noch keine Roadmap-Seite gebaut.',
  },

  /** Projekt importieren: ein Projekt wählen oder einen Pfad nennen, die Vorschau ansehen, dann bestätigen. */
  import: {
    titel: 'Projekt importieren',
    projekt: 'Projekt',
    liest: 'Die Projekte werden gelesen …',
    keine: 'Alle Projekte unter user-projects sind schon importiert.',
    pfad: 'Eigener Ordner oder Datei',
    pfadFeld: 'C:\\Pfad\\zum\\Projekt',
    vorschau: 'Vorschau zeigen',
    importieren: 'Importieren',
    abbrechen: 'Abbrechen',
    ziel: (ziel: string): string => `Ziel: ${ziel}`,
    zielRootwork: (konto: string): string => `Rootwork (${konto})`,
    zielRoadmap: 'Roadmap des Harness',
    phasen: (namen: string): string => `Projektphasen: ${namen}`,
    planpunkte: (n: number): string => (n === 1 ? '1 Planpunkt' : `${n} Planpunkte`),
    ohnePhase: (vorschlag: string | null): string => (vorschlag === null ? 'ohne Phase' : `ohne Phase, kommt unter „${vorschlag}“`),
    status: { neu: 'neu', schonDa: 'schon vorhanden', fehler: 'Fehler' } satisfies Record<ImportStatus, string>,
    zusammenfassung: (alle: number, neu: number, schonDa: number, fehler: number): string =>
      `${alle === 1 ? '1 Karte' : `${alle} Karten`}: ${neu} neu, ${schonDa} schon vorhanden, ${fehler} mit Fehler.`,
    ergebnisTitel: 'Ergebnis',
    nochEins: 'Noch ein Projekt importieren',
    weitermachen: 'Weitermachen',
    projektWaehlen: 'Projekt wählen …',
    pfadUebernehmen: 'Übernehmen',
    quelleFehlt: 'Wähle ein Projekt oder nenne einen Ordner oder eine Datei.',
    fehlerZeile: (titel: string, grund: string): string => `${titel}: ${grund}`,
    /** Der Auftrag an die Sitzung: Karten ohne Projektphase nach ihrem Inhalt einsortieren. */
    sortierAuftrag: (projekt: string, n: number): string =>
      `Beim Import von „${projekt}“ haben ${n} Karten noch keine Projektphase. Sortiere jede nach ihrem Inhalt ein: „harness import stand --projekt ${projekt}“ zeigt die Karten und Projektphasen, „harness import einsortieren --projekt ${projekt} --karte <Nummer> --phase <Name>“ hängt sie ein.`,
  },
}

/** Der Anzeigename eines Zugangs aus dem Register; ein unbekannter zeigt seine Kennung. */
export const zugangName = (id: string, zugaenge: readonly Zugang[]): string => zugaenge.find(z => z.id === id)?.name ?? id

/** Der kurze Name eines Modells: die Claude-Familie („Sonnet“), bei Ollama der Name des Modells. */
export const modellKurz = (wert: string): string => {
  const familie = /opus|sonnet|haiku|fable/i.exec(wert)?.[0]
  return familie === undefined ? wert.replace(/^ollama:/, '') : familie.charAt(0).toUpperCase() + familie.slice(1).toLowerCase()
}

/** Der Anzeigename eines Weges oder „kein Wert“. */
export const wegName = (w: Weg | null): string => (w === null ? W.einstellungen.keinWert : W.weg[w])

/** Die Zeile für die Statuszeile: Repo · Zweig · Sicherungsstand (wie die alte Statuszeile `.claude/statusline.js`). */
export const statuszeile = (repo: string, zweig: string, ungesichert: number): string => `${repo} · ${zweig} · ${ungesichert === 0 ? 'gesichert' : `${ungesichert} ungesichert`}`

/** Der Plan als Zahlen: erledigte und alle Schritte. */
export function planZahlen(plan: readonly Schritt[]): { erledigt: number; gesamt: number } {
  return { erledigt: plan.filter(s => s.stand === 'erledigt').length, gesamt: plan.length }
}
