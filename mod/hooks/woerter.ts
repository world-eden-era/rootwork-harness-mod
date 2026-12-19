// Alle Anzeigewörter des Mods stehen in dieser Datei und nirgends sonst. Regeln des Owners dazu: übliche deutsche Software-Wörter, Namen kurz,
// keine internen Begriffe, keine Codes (Owner 29.09.2026 und 30.09.2026; Regel „Beschriftung in Nutzersprache“ und O20 der Werkbank).
// Die Wörter kommen aus den Worten des Owners, dem Konzept und den Entscheidungen des Neubaus; wo ein Wort abgeleitet ist, steht es unten mit „abgeleitet“
// und in docs/klaerung.md als offene Frage.
import type { Agententyp, Aufwand, DienstZustand, Ebene, ImportStatus, Schritt, SperrenName, Stufe, Weg } from '../types'
import { MODELLE, ZUGAENGE } from './beispieldaten'

export const W = {
  fensterTitel: 'Rootwork Harness',
  befehlBeschreibung: 'Öffnet das Fenster des Rootwork Harness',
  /** Die Leiste über dem Eingabefeld: genau der Name (Owner 08.12.2026: „Mehr möchte ich da nicht.“). */
  leisteName: 'Rootwork Harness',
  /** Oben im Fenster, solange es nur Beispieldaten sind. */
  prototyp: 'Prototyp mit Beispieldaten. Nichts hier ändert den echten Harness.',
  /** Eine Messzeile unter dem Satz, solange der Prototyp geprüft wird: auf welcher Fläche und in welchem Sitz die App das Fenster zeichnet. Sie fällt weg, sobald das geklärt ist. */
  messzeile: (flaeche: string, sitz: string, zellen: number): string => `Anzeige: ${flaeche} · Sitz: ${sitz} · ${zellen} Zellen breit`,
  ohneWirkung: (was: string): string => `Im Prototyp ohne Wirkung: ${was}`,

  abschnitte: {
    live: 'Live',
    rechner: 'Rechner',
    hinweise: 'Hinweise',
    einstellungen: 'Einstellungen',
    profile: 'Zugangs-Profile',
    harness: 'Harness',
  },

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
    hinweise: 'Hinweise',
    keineHinweise: 'Alles in Ordnung',
    anzahl: (n: number): string => (n === 1 ? '1 Hinweis' : `${n} Hinweise`),
    /** Die Gründe der Hinweise in einer kurzen Zeile in der Kachel (die Sätze stehen darunter im Warnrahmen). */
    ungesichertKurz: (n: number): string => (n === 1 ? '1 Datei nicht gesichert' : `${n} Dateien nicht gesichert`),
    fremdKurz: (n: number): string => (n === 1 ? '1 Fund im Benutzerordner' : `${n} Funde im Benutzerordner`),
    /** Der Knopf in der Kachel „Hinweise“ und der Knopf der Untergrenze in der Kachel „Arbeitsspeicher“ (Owner 19.12.2026: „bei Hinweise, Harness und Arbeitsspeicher“ je ein Knopf). */
    sichern: 'Jetzt sichern',
    untergrenze: 'Untergrenze',
  },

  /** Die Leiste über dem Eingabefeld: je Angabe der Wert und darunter klein grau, was es ist. Der Name steht zuerst (Owner 08.12.2026); Sitzungstyp: Owner 19.12.2026, alles Weitere ist Empfehlung. */
  leiste: {
    typ: 'Sitzungstyp',
    weg: 'Arbeitsweg',
    modell: 'Modell und Aufwand',
    karte: 'Karte',
    keineKarte: 'keine Karte',
    speicherKnapp: 'Arbeitsspeicher knapp',
    /** Der Knopf der Leiste: Symbol der Seitenleiste mit dem Wort (Owner 08.12.2026: „dieses Fenster öffnen Icon“; 19.12.2026: das Zeichen allein „erklärt überhaupt nichts“). */
    fensterOeffnen: 'Fenster öffnen',
    /** Was das Symbol des Knopfes darstellt, für alles, was das Bild nicht sieht. */
    seitenleiste: 'Seitenleiste',
    /** Die Meldung, wenn das Fenster sich nicht öffnen ließ; der Grund ist das Wort der App. */
    fensterNicht: (grund: string): string => `Das Fenster ließ sich nicht öffnen (${grund}).`,
  },
  /** Der Knopf, der eine Rückmeldung schließt. */
  schliessen: 'Schließen',

  live: {
    keine: 'Gerade arbeitet niemand an einer Karte.',
    plan: 'Plan',
    kommentare: 'Kommentare der Sitzungen',
    keineKommentare: 'Noch kein Kommentar.',
    /** Statt eines kleinen Zeigers vor dem Namen: ein Knopf mit Wort (Owner 19.12.2026: „diese komischen kleinen Aufklapppfeile“ gefallen nicht). */
    mehr: 'Mehr anzeigen',
    weniger: 'Weniger anzeigen',
    /** Entweder in Rootwork, wenn es verbunden ist, oder in der Roadmap des Harness; nie auf GitHub (Owner 19.12.2026: „auf GitHub arbeiten wir normalerweise nie“). */
    oeffnenRootwork: 'Karte in Rootwork öffnen',
    oeffnenRoadmap: 'Karte in der Roadmap öffnen',
    von: (erledigt: number, gesamt: number): string => `${erledigt} von ${gesamt}`,
    arbeitet: (typ: string): string => `${typ} arbeitet`,
    sitzungArbeitet: 'Die Sitzung arbeitet selbst',
    anzahl: (n: number): string => (n === 1 ? '1 Karte in Arbeit' : `${n} Karten in Arbeit`),
  },

  rechner: {
    frei: 'Freier Arbeitsspeicher',
    titel: 'Arbeitsspeicher',
    untergrenze: 'Untergrenze',
    genug: 'Genug frei: große Prozesse starten.',
    zuWenig: 'Zu wenig frei: große Prozesse warten.',
    gb: (n: number): string => `${n.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} GB`,
    gbGanz: (n: number): string => `${n} GB`,
    von: (frei: string, gesamt: string): string => `${frei} von ${gesamt}`,
  },

  hinweise: {
    repo: (repo: string, zweig: string): string => `${repo} · ${zweig}`,
    gesichert: 'Alles gesichert.',
    ungesichert: (n: number): string => (n === 1 ? 'Ungesicherte Arbeit: 1 Datei dieser Arbeitskopie ist noch nicht gesichert.' : `Ungesicherte Arbeit: ${n} Dateien dieser Arbeitskopie sind noch nicht gesichert.`),
    fremd: (n: number): string => (n === 1 ? 'Im Benutzerordner liegt Fremdmaterial: 1 Fund, er gehört nicht zum Harness.' : `Im Benutzerordner liegt Fremdmaterial: ${n} Funde, sie gehören nicht zum Harness.`),
  },

  einstellungen: {
    giltFuer: 'Gilt für',
    projekt: 'Projekt',
    sitzung: 'Sitzung',
    arbeitsweg: 'Arbeitsweg',
    profil: 'Zugangs-Profil',
    /** Der Titel der Karte mit Arbeitsweg, Zugangs-Profil und Untergrenze des Arbeitsspeichers (abgeleitet, übliches Wort einer Einstellungsseite). */
    allgemein: 'Allgemein',
    /** Der Titel der Karte mit den Zugängen des geltenden Profils (abgeleitet). */
    zugaenge: (profil: string): string => `Zugänge im Profil „${profil}“`,
    agenten: 'Agententypen',
    sperren: 'Sperren',
    modell: 'Modell',
    aufwand: 'Aufwand',
    ohneAufwand: 'ohne Aufwand',
    erbtVon: (wert: string): string => `von oben: ${wert}`,
    giltHier: 'hier eingestellt',
    gilt: (wert: string, herkunft: string): string => `gilt: ${wert} · ${herkunft}`,
    nurHarness: 'Die Sperren und die Untergrenze des Arbeitsspeichers gelten für den ganzen Harness; darum stehen sie nur auf der Ebene Harness.',
    keinWert: 'kein Wert',
  },

  ebene: { harness: 'Harness', projekt: 'Projekt', sitzung: 'Sitzung' } satisfies Record<Ebene, string>,
  /** Woher ein geltender Wert kommt, als Nachsatz zu „gilt:“. */
  herkunft: {
    harness: 'vom Harness',
    projekt: (name: string): string => `vom Projekt ${name}`,
    sitzung: (name: string): string => `von der Sitzung ${name}`,
  },

  /** Die drei Wege: Namen aus den Worten des Owners („der allgemeine Weg“, „Softwareweg“, Entscheidung 25). */
  weg: { direkt: 'Direkter Weg', allgemein: 'Allgemeiner Weg', software: 'Software-Weg' } satisfies Record<Weg, string>,

  agent: {
    orchestrator: 'Orchestrator',
    planer: 'Planer',
    bauer: 'Bauer',
    pruefer: 'Prüfer',
    tester: 'Tester',
  } satisfies Record<Agententyp, string>,

  /** Aufwand: „mittel“, „hoch“, „extra hoch“ sagt der Owner (20.10.2026), „max“ auch. */
  aufwand: { low: 'Niedrig', medium: 'Mittel', high: 'Hoch', xhigh: 'Extra hoch', max: 'Max' } satisfies Record<Aufwand, string>,

  stufe: { aus: 'Aus', hinweis: 'Hinweis', sperre: 'Sperre' } satisfies Record<Stufe, string>,

  /** Die Sperren mit einem Satz, was sie halten (Entscheidung 14 und 28). */
  sperre: {
    loeschschutz: { name: 'Löschschutz', satz: 'Löschen und Überschreiben auf GitHub.' },
    zugangsdaten: { name: 'Zugangsdaten-Wächter', satz: 'Lesen von Zugangsdateien und Schreiben echter Schlüssel.' },
    datenschutz: { name: 'Datenschutz-Wächter', satz: 'Geschützte Quellen ohne Anmeldung der Firma.' },
    freigabe: { name: 'Freigabe-Sperre', satz: 'Push auf main und Release ohne dein Ja.' },
    arbeitsweg: { name: 'Arbeitsweg-Sperre', satz: 'Abschließen und Ausliefern ohne Karte mit Plan.' },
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
    neuester: (v: string): string => `Neueste: ${v}`,
    aktuell: 'Du hast die neueste Version.',
    aktualisieren: 'Aktualisieren',
    /** Der Titel der Karte mit Version und Schalter (abgeleitet; das Wort steht im Namen des Knopfes „Aktualisieren“ und im Wort des Owners „abgedatet hält“). */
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
  },

  /** Projekt importieren: ein Projekt wählen, die Vorschau ansehen, dann bestätigen (Empfehlung der Klärung: „zuerst die Vorschau, dann das Ja“). */
  import: {
    titel: 'Projekt importieren',
    projekt: 'Projekt',
    keine: 'Alle gefundenen Projekte sind schon im Harness.',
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
    angelegt: (n: number, ziel: string): string => (n === 1 ? `1 Karte angelegt (${ziel}).` : `${n} Karten angelegt (${ziel}).`),
    einsortiert: (n: number): string => (n === 1 ? '1 Karte ohne Phase einer Phase zugeordnet.' : `${n} Karten ohne Phase einer Phase zugeordnet.`),
    uebersprungen: (schonDa: number, fehler: number): string => `Nicht angelegt: ${schonDa} schon vorhanden, ${fehler} mit Fehler.`,
    nichtAngelegt: 'Im Prototyp ist nichts angelegt worden.',
    nochEins: 'Noch ein Projekt importieren',
  },

  /** Die Sätze zu Aktionen, die im Prototyp nichts tun. */
  aktion: {
    anmelden: (dienst: string): string => `hier öffnet sich der Browser zur Anmeldung bei ${dienst}; zustimmen tust du dort.`,
    aktualisieren: 'hier würde der Harness auf die neueste Version gebracht.',
    sichern: 'hier würde der Stand dieser Arbeitskopie gesichert (ein Commit, nie ein Push).',
  },
}

/** Der Anzeigename eines Zugangs aus dem Katalog; ein unbekannter zeigt seine Kennung. */
export const zugangName = (id: string): string => ZUGAENGE.find(z => z.id === id)?.name ?? id

/** Der kurze Name eines Modells („Sonnet“, „lokales Modell“): der Teil nach dem Anbieter, ohne den Zusatz „(Neueste)“. */
export const modellKurz = (wert: string | null): string => {
  const m = MODELLE.find(x => x.wert === wert)
  if (m === undefined) return W.einstellungen.keinWert
  return (m.name.split("·").pop() ?? m.name).replace(/\(.*\)/, "").trim()
}

/** Der Anzeigename eines Weges oder „kein Wert“. */
export const wegName = (w: Weg | null): string => (w === null ? W.einstellungen.keinWert : W.weg[w])

/** Die Zeile für die Statuszeile: Repo · Zweig · Sicherungsstand (wie die alte Statuszeile `.claude/statusline.js`). */
export const statuszeile = (repo: string, zweig: string, ungesichert: number): string => `${repo} · ${zweig} · ${ungesichert === 0 ? 'gesichert' : `${ungesichert} ungesichert`}`

/** Der Plan als Zahlen: erledigte und alle Schritte. */
export function planZahlen(plan: readonly Schritt[]): { erledigt: number; gesamt: number } {
  return { erledigt: plan.filter(s => s.stand === 'erledigt').length, gesamt: plan.length }
}
