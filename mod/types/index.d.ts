// Vertrag des Mods „rootwork-harness“: die Typen der Daten und die Werte in $.state.
// Der Mod hält keine zweite Wahrheit: Alles, was er zeigt, kommt aus den Befehlen des Harness (core/cli.mjs, Bereich `fenster`), alles, was er ändert, geht über sie.

/** Die drei Ebenen der Einstellungen: leer auf einer Ebene heißt „von der Ebene darüber“. */
export type Ebene = 'profil' | 'projekt' | 'sitzung'

/**
 * Die vier Arbeitswege. direkt: Arbeit an einer Karte, die es schon gibt; einfach: der Mensch und eine Sitzung auf einer Karte; erweitert: super-board mit Bauer, Tester und Prüfer;
 * software: dazu Code mit Pull Request und Prüfgate. Ein Etikett weg:… an der Karte geht jeder Einstellung vor.
 */
export type Weg = 'direkt' | 'einfach' | 'erweitert' | 'software'

/** Die fünf Agententypen. */
export type Agententyp = 'orchestrator' | 'planer' | 'bauer' | 'pruefer' | 'tester'

/** Als was eine Sitzung arbeitet: einer der Agententypen oder, auf dem einfachen und dem direkten Weg, einfach die Sitzung des Menschen. */
export type Rolle = Agententyp | 'sitzung'

/** Wofür eine Sitzung da ist; das fragt der Harness einmal am Anfang. */
export type Sitzungsart = 'neu' | 'bestehend' | 'recherche' | 'direkt'

/** Die Frage am Anfang einer Sitzung. `fragen`: sie ist noch offen; `art` und `projekt`: die Antwort (`harness sitzung art <Art> --projekt <Name>`); `projekte`: was zur Wahl steht. */
export type Start = { fragen: boolean; art: Sitzungsart | null; projekt: string | null; projekte: readonly string[] }

export type Aufwand = 'low' | 'medium' | 'high' | 'xhigh' | 'max'

/** Stufen einer Sperre: aus, Hinweis, Sperre. */
export type Stufe = 'aus' | 'hinweis' | 'sperre'

export type SperrenName = 'loeschschutz' | 'zugangsdaten' | 'datenschutz' | 'arbeitsweg'
/** Die Schalter, die aus der Freigabe-Sperre geworden sind: an heißt ohne Rückfrage (core/lib/defaults.mjs, RELEASE_SWITCHES). */
export type FreigabeName = 'nachMain' | 'liveStellen' | 'datenbankNetz' | 'geldZugaenge'

/** Wer Karten nach Ready zieht. */
export type Ready = 'weg' | 'herkunft' | 'jeder' | 'person'

/** Eine Spalte des Boards. */
export type Spalte = 'Backlog' | 'Ready' | 'Building' | 'QA' | 'Review' | 'Blocked' | 'Done'

export type ModellEinsetzen = 'gestartete' | 'alle' | 'aus'

/** Ein Zugang eines Zugangs-Profils, genannt nach seiner Kennung im Register des Harness. */
export type Dienst = string
export type DienstZustand = 'angemeldet' | 'fehlt' | 'laeuftAb'
/** Wie man sich anmeldet: der Harness startet es, eine Anleitung fürs Terminal, Claude verwaltet es, oder es zählt nur eine Adresse. */
export type Anmeldeweg = 'harness' | 'anleitung' | 'claude' | 'adresse'

/** Ein Zugang, den ein Profil bekommen kann, mit den Konten zur Wahl (nur Namen, nie ein Wert). */
export type Zugang = { id: Dienst; name: string; anmelden: Anmeldeweg; konten: readonly string[]; namen: Record<string, string> }
/** Ein Dienst, den es nicht zur Wahl gibt, mit dem Grund. */
export type NichtWaehlbar = { id: Dienst; name: string; grund: string }

/** Zustand eines Schritts im Plan einer Karte: grün erledigt, blau blinkend läuft, rot fehlgeschlagen, grau offen. */
export type SchrittStand = 'erledigt' | 'laeuft' | 'fehlgeschlagen' | 'offen'

export type Aktualisierung = 'automatisch' | 'handarbeit'

export type Schritt = { text: string; stand: SchrittStand }
export type Kommentar = { sitzung: string; zeit: string; text: string }

/** Eine Karte in Arbeit: das Issue auf GitHub samt Plan. */
export type Karte = {
  nummer: number
  titel: string
  projekt: string
  weg: Weg
  /** Nach welchem Weg sie getestet, geprüft und abgeschlossen wird; beim direkten Weg der der Auftragskarte. */
  danach?: Weg
  /** Die Spalte auf dem Board; fehlt: das Projekt hat keines. */
  spalte?: Spalte | null
  /** Der Agententyp, der gerade daran arbeitet; null: die Sitzung selbst. */
  agententyp: Agententyp | null
  plan: Schritt[]
  kommentare: Kommentar[]
  /** Wann der Statuskommentar der Sitzung zuletzt geschrieben wurde (Millisekunden seit 1970); fehlt: es gibt keinen. */
  zuletzt?: number
  /** Wo die Karte zu öffnen ist: in Rootwork, wenn Rootwork verbunden ist, sonst in der Roadmap des Harness. */
  adresse: { rootwork: string; roadmap: string }
}

/** Eine Karte, an der diese Sitzung oder einer ihrer Agenten gearbeitet hat; `laeuft`: gerade jetzt. `titel` null: noch nicht gelesen. */
export type SitzungsKarte = { nummer: number; titel: string | null; projekt: string | null; laeuft: boolean; adresse?: Karte['adresse'] | null }

export type EigeneKarte = { nummer: number; titel?: string; projekt?: string | null; weg?: Weg | null; adresse?: Karte['adresse'] | null }

export type Projekt = { id: string; name: string }
/** Eine Sitzung des Harness mit der Rolle, in der sie arbeitet. `name`: ihr Titel in der App, sonst ihre Karte; `karte`: deren Nummer; `seit`: ihr Beginn (Millisekunden seit 1970). */
export type Sitzung = { id: string; name: string; projekt: string | null; agententyp: Rolle; karte?: number | null; seit?: number | null }

/** Ein Konto, das irgendwo angemeldet ist, ob ein Profil es benutzt oder nicht; `text` ist der Dienst mit dem Namen dort, zum Beispiel „GitHub (beispiel)“. */
export type Anmeldung = { konto: string; dienste: readonly { id: Dienst | null; text: string }[] }

/** `grund`: ein Satz, warum die letzte Anmeldung nicht geklappt hat; fehlt: es gibt nichts zu sagen. `tage`: nur bei `laeuftAb`, die Tage bis dahin, unter 0 ist sie abgelaufen. */
/** `wem`: nur bei einer Anmeldung; wem sie gehört, null: lässt sich nicht feststellen. */
export type ProfilDienst = { konto: string | null; zustand: DienstZustand; anmelden?: Anmeldeweg | null; grund?: string | null; tage?: number; wem?: string | null }
/** `zweckOffen`: Der Harness weiß nicht, ob das Profil für die Firma oder privat ist, und fragt. */
export type Profil = { id: string; name: string; zweckOffen?: boolean; dienste: Record<Dienst, ProfilDienst> }

/** `typen`: für welche Agententypen ein Modell wählbar ist; `grund`: warum es noch gar nicht wählbar ist. */
export type Modell = { wert: string; name: string; mitAufwand: boolean; typen: readonly Agententyp[]; grund?: string }

/** Wie schwer eine Karte ist, wenn es für die Wahl des Modells zählt; alle anderen sind gewöhnliche. */
export type Schwere = 'leicht' | 'schwer'

/** Modell und Aufwand eines Agententyps auf einer Ebene; null: von der Ebene darüber. `leicht` und `schwer` hat nur der Bauer: sein Modell für leichte und schwere Karten. */
export type AgentenWahl = { modell: string | null; aufwand: Aufwand | null; leicht?: string | null; schwer?: string | null }

/** Was auf einer Ebene eingestellt ist; null: von der Ebene darüber. Auf der Ebene Profil steht außer beim Profil immer ein Wert. */
export type Ebenenwerte = {
  arbeitsweg: Weg | null
  profil: string | null
  ready: Ready | null
  readyAus: Spalte[] | null
  zweigeHochladen: boolean | null
  /** Ob das Board in Rootwork angebunden ist; nur dann öffnen Karten dort. */
  kartenInRootwork: boolean | null
  nachMain: boolean | null
  liveStellen: boolean | null
  datenbankNetz: boolean | null
  geldZugaenge: boolean | null
  /** Model Router; null: je Arbeitsweg mitgeliefert. */
  modelRouter: boolean | null
  antwortform: boolean | null
  karteLesen: boolean | null
  rueckmeldung: boolean | null
  subagenten: boolean | null
  uhrMinuten: number | null
  stillMinuten: number | null
  anstoesse: number | null
  autoModus: boolean | null
  /** null: folgt dem Auto-Modus, wie auch `ready`. */
  fragenSelbst: boolean | null
  archivierenSelbst: boolean | null
  /** Die Werte für super-board; null: es gilt seine Board-Datei, sonst sein eigener Wert. */
  laufart: 'workflow' | 'claude-p' | null
  volumenGrenze: number | null
  gegenpruefung: 'off' | 'non-trivial' | 'always' | null
  pruefSchwelle: number | null
  agenten: Record<Agententyp, AgentenWahl>
}

export type Aussehen = {
  farben: { grau: string; gelb: string; gruen: string; rot: string }
  symbole: Record<string, string>
  durchsicht: { flaeche: number; feld: number; hinweis: number }
  mindestbreiten: { kachel: number; feld: number; karte: number; umschalter: number }
  beschriftungApp: boolean
  beschriftungTerminal: boolean
}

/** Die Einstellungen mit allen Vorgaben, wie `fenster lokal` sie liefert (core/lib/defaults.mjs); hier nur, was das Fenster liest. */
export type Werte = {
  /** Die oberste Ebene, solange kein Profil gilt; `harness.profil`: welches gilt, wenn weder Projekt noch Sitzung eines wählen. */
  harness: Ebenenwerte
  /** Die oberste Ebene je Zugangs-Profil. */
  profile: readonly { id: string; name: string; werte: Ebenenwerte }[]
  projekte: Record<string, Ebenenwerte>
  sitzungen: Record<string, Ebenenwerte & { projekt?: string }>
  untergrenzeGb: number
  sperren: Record<SperrenName, Stufe>
  aktualisierung: Aktualisierung
  hinweise: { dateien: number; minuten: number; namen: number }
  anmeldungWarnTage: number
  board: { zustaendige: string[]; gleichzeitig: number; runden: number }
  live: { taktSekunden: number; hoechstens: number }
  modellEinsetzen: ModellEinsetzen
  startfrage: boolean
  fristen: { befehlSek: number; langSek: number; softwareSek: number }
  aussehen: Aussehen
}

export type Hinweis = { art: 'ungesichert' | 'fremdmaterial'; grund: string; satz: string; namen?: string[]; weitere?: number; funde?: { satz: string; ordner: string }[] }

/** Eine Karte, die ein Import aus einem Projekt anlegen würde. */
export type ImportStatus = 'neu' | 'schonDa' | 'fehler'
/** `quelle`: die Datei, aus der die Karte kommt; `hinweis`: was an ihr zu beachten ist, bei `fehler` der Grund. */
export type ImportKarte = { titel: string; phase: string | null; vorschlag: string | null; planpunkte: number; status: ImportStatus; hinweis: string | null; quelle?: string }
/** Ein Projekt, das sich importieren lässt, mit der Vorschau seiner Karten. `hinweise`: je ein Satz, was der Import aus dieser Quelle nicht übernimmt; `pfad`: die eigene Quelle, die gelesen wurde, auch die gemerkte eines unterbrochenen Imports. */
export type ImportQuelle = { id: string; name: string; phasen: readonly string[]; karten: readonly ImportKarte[]; hinweise?: readonly string[]; pfad?: string | null }

/** Ein Punkt der Selbstprüfung: was fehlt oder falsch ist, und was dagegen zu tun ist (null: nichts, nur zur Kenntnis). */
export type Pruefpunkt = { id: string; stufe: 'fehler' | 'hinweis'; satz: string; tun: string | null }

/** Eine Einstellung, die für alle Profile gilt: ihre Art, ihr Erklärsatz, der geltende und der mitgelieferte Wert, beide so geschrieben, wie der Befehl sie liest. `werte`: was zur Wahl steht; `von` und `bis`: der Bereich einer Zahl. */
export type Feld = {
  feld: string
  art: 'jaNein' | 'werte' | 'zahl' | 'text' | 'texte' | 'liste' | 'farbe' | 'zuordnung' | 'daten'
  text: string
  werte?: readonly string[]
  von?: number
  bis?: number
  wert: string
  mitgeliefert: string
  eingestellt: boolean
}

/** Warum die letzte Eingabe an einer der weiteren Einstellungen nicht ging; steht an ihrem Feld. */
export type FeldFehler = { feld: string; satz: string } | null

/** Alles, was `fenster lokal` liefert. Ein Teil, der sich nicht lesen ließ, ist leer und steht mit einem Satz in `meldungen`. */
export type Lokal = {
  projekt: string | null
  sitzung: string | null
  werte: Werte
  /** Der erlaubte Bereich jeder Zahl unter den Einstellungen, nach ihrem Feld („hinweise.dateien“). */
  grenzen: Record<string, { von: number; bis: number }>
  /** Jede Einstellung für alle Profile, wie das Fenster sie zeichnet. Fehlt: der Harness ist älter als dieser Mod. */
  felder?: Feld[]
  profile: Profil[]
  zugaenge: Zugang[]
  nichtWaehlbar: NichtWaehlbar[]
  anmeldungen: Anmeldung[]
  projekte: Projekt[]
  /** Ordner unter user-projects, die noch nicht zum Harness gehören. */
  nichtEingetragen: { id: string; ordner: string }[]
  sitzungen: Sitzung[]
  /** Die Karte, an der diese Sitzung arbeitet, mit dem Weg, der hier für sie gilt; null: sie hat keine. */
  karte: EigeneKarte | null
  /** Alle Karten, an denen diese Sitzung und ihre Agenten gearbeitet haben, die laufenden zuerst. Fehlt: der Harness ist älter als dieser Mod. */
  kartenDerSitzung?: SitzungsKarte[]
  /** „Alles anhalten“: ob es gerade gilt; null, wo es den Knopf nicht gibt. */
  anhalten: { an: boolean } | null
  /** Beim Orchestrator: für wann der nächste Weckruf gestellt ist (Millisekunden seit 1970), `weckruf` null: keiner; das Ganze null: keine Uhr zu zeigen. */
  uhr: { weckruf: number | null; ausgefallen?: number } | null
  start: Start
  /** Ein Satz für den Menschen: Die Sitzung hat etwas ohne Karte geändert, oder an ihrer Karte fehlt etwas; null: nichts. */
  kartenHinweis?: string | null
  /** `geprueft`: wann zuletzt erfolgreich nachgesehen wurde (ISO-Zeit); null oder fehlt: noch nie. */
  fassung: { installiert: string | null; neuester: string | null; neuer: boolean; art?: Aktualisierung; fehler: string | null; geprueft?: string | null; aktualisiert?: string | null } | null
  /** Was die Selbstprüfung zuletzt gefunden hat; leer: alles in Ordnung; fehlt oder null: noch nicht geprüft. */
  selbstpruefung?: Pruefpunkt[] | null
  speicher: { freeGb: number; totalGb: number } | null
  repo: { name: string; zweig: string; ungesichert: number } | null
  hinweise: Hinweis[]
  modelle: Modell[]
  gesperrt: Partial<Record<Agententyp, string>>
  /** null: noch nicht gelesen (dauert Sekunden; nur der Reiter „Harness“ liest sie). */
  quellen: ImportQuelle[] | null
  roadmap: string
  alterHarness: boolean
  /** Der Befehl zum Umstellen, wie ihn der Mensch in seinem eigenen Terminal eingibt. */
  umstellen: string
  meldungen: string[]
}

/** Die Karten in Arbeit, wie `fenster karten` sie liefert; `fehler`: der Satz, warum es nicht ging. */
/** `unlesbar`: was beim letzten Lesen nicht zu bekommen war, eine einzelne Karte oder (ohne Nummer) alle eines Projekts; in der Liste steht davon, was vorher da war. */
export type KartenStand = { liste: Karte[]; meldungen: string[]; unlesbar: { projekt: string; nummer: number | null }[]; fehler: string | null }

/** Welche Ebene die Einstellungen im Fenster zeigen und für welches Projekt und welche Sitzung; leer: das Projekt und die Sitzung des Fensters. */
export type Wahl = { ebene: Ebene; projekt: string; sitzung: string; profil: string }

/**
 * Was zum letzten Klick auf „öffnen“ zu sagen ist. `bei`: der Knopf, an dem es steht; `adresse`: die Seite, die auf einen freien Platz wartet; `reiter`: die offenen Reiter des Browser-Fensters
 * der App, aus denen der Mensch einen zum Schließen wählt (leer: daran liegt es nicht); `hinweis`: was die Seite nicht zeigen kann, gesagt, sobald sie offen ist.
 */
export type Oeffnung = { bei: string; satz: string; laedt: boolean; adresse: string; hinweis: string | null; reiter: { id: string; name: string }[] } | null

/** Die Reiter des Seitenfensters; immer ist genau einer sichtbar. */
export type Reiter = 'live' | 'einstellungen' | 'profile' | 'harness'

/** Was im Reiter „Profile“ gerade bearbeitet wird. */
export type ProfilArbeit = { modus: 'keiner' | 'aendern' | 'umbenennen' | 'loeschen'; id: string | null }

/** Was der Mensch in den langen Listen des Fensters gewählt hat, je Schlüssel der Liste, des Blocks oder des Suchfelds (lange-listen.tsx). */
export type ListenAnsicht = {
  /** Wie viele Einträge über die ersten hinaus zu sehen sind. */
  mehr: Record<string, number>
  /** Was auf- (true) oder zugeklappt (false) ist; ohne Eintrag gilt die Vorgabe des Blocks. */
  klapp: Record<string, boolean>
  /** Wonach gesucht wird. */
  suche: Record<string, string>
}

/** Die Frage „Was für eine Sitzung?“ im Fenster: `offen`: wieder gestellt mit „Ändern“; `art`: schon gewählt, das Projekt (`projekt`, leer: keines) noch nicht bestätigt. */
export type StartArbeit = { offen: boolean; art: Sitzungsart | null; projekt: string }

/** Wo das Importieren steht: Quelle wählen oder Pfad nennen (was getippt ist, steht in hooks/eingaben.ts), die Vorschau ansehen, das Ergebnis lesen. */
export type ImportArbeit = {
  schritt: 'wahl' | 'vorschau' | 'fertig'
  quelle: string
  vorschau: ImportQuelle | null
  /** `zeilen`: je Eintrag, der sich nicht anlegen ließ, Titel und Grund; `weiter`: es fehlt noch etwas. */
  ergebnis: { projekt: string; satz: string; zeilen: string[]; weiter: boolean } | null
}

/** Eine Sperre, deren Abschwächen, oder ein Freigabe-Schalter, dessen Anschalten auf den zweiten Druck wartet. */
export type SperreWartet =
  | { sperre: SperrenName; stufe: Stufe }
  | { schalter: FreigabeName; wert: string | null; ebene: Ebene; projekt: string; sitzung: string; profil?: string }
  | null

/** Modell und Aufwand, mit denen die Sitzung zuletzt wirklich lief. */
export type Lauf = { modell: string; aufwand: string | null } | null

declare module 'claude-code' {
  interface PluginState {
    'rootwork-harness': {
      lokal: Shaped<Lokal | null>
      karten: Shaped<KartenStand | null>
      wahl: Shaped<Wahl>
      /** Der sichtbare Reiter des Fensters. */
      reiter: Reiter
      /** Wechsel des Blinkens: true = Farbe des Zustands, false = grau. Nur der Takt schreibt ihn. */
      puls: boolean
      /** Der Satz zur letzten Aktion; null: keiner. */
      meldung: Shaped<string | null>
      oeffnung: Shaped<Oeffnung>
      profilArbeit: Shaped<ProfilArbeit>
      importArbeit: Shaped<ImportArbeit>
      boards: Record<string, boolean>
      zweigeSaetze: Record<string, string>
      sperreWartet: Shaped<SperreWartet>
      feldFehler: Shaped<FeldFehler>
      lauf: Shaped<Lauf>
      /** Der Satz, warum der Stand sich zuletzt nicht lesen ließ; null: er ließ sich lesen. */
      standFehler: Shaped<string | null>
      listen: Shaped<ListenAnsicht>
      startArbeit: Shaped<StartArbeit>
      /** Der Dienst, bei dem sich das weitere Konto anmelden soll; leer: der erste. */
      kontoDienst: string
      /** Das Profil, in das das weitere Konto kommt; leer: in keines. */
      kontoProfil: string
      /** Der Ordner unter user-projects, der eingetragen werden soll; leer: keiner gewählt. */
      eintragOrdner: string
    }
  }
}
