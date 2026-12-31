// Die Vorgaben des Harness und die Beschreibung jeder Einstellung. Nichts davon steht noch einmal im Code: Wer eine Schwelle braucht, liest sie mit `value(settings, "speicher.befehle")`.
// Die Werte je Ebene (Profil, Projekt, Sitzung) stehen in LEVEL_FIELDS; leer (null) heißt: von der Ebene darüber. Alles andere gilt für alle Profile.
// `person: true` heißt: Nur ein Mensch ändert es, im Fenster oder in seinem Terminal; eine Sitzung nie (core/guards/settings.mjs hält sie an).
// Die vier Arbeitswege. „direkt“ erledigt nur Arbeit an einer Karte, die es schon gibt; darum gibt es ihn an der Karte (Etikett weg:direkt) und für eine Sitzung, nie als Vorgabe
// für ein Projekt oder ein Profil.
export const WAYS = ["direkt", "einfach", "erweitert", "software"];
export const WAY_NAMES = { direkt: "Direkter Weg", einfach: "Einfacher Weg", erweitert: "Erweiterter Weg", software: "Software-Weg" };
/** Die Wege, auf denen super-board mit eigenen Agenten ein Board abarbeitet. */
export const BOARD_WAYS = ["erweitert", "software"];
export const TYPES = ["orchestrator", "planer", "bauer", "pruefer", "tester"];
export const AGENT_NAMES = { orchestrator: "Orchestrator", planer: "Planer", bauer: "Bauer", pruefer: "Prüfer", tester: "Tester" };
/** Als was eine Sitzung arbeitet: einer der Agententypen oder, auf dem einfachen und dem direkten Weg, einfach die Sitzung des Menschen. */
export const ROLE_NAMES = { ...AGENT_NAMES, sitzung: "Sitzung" };
/** Wofür eine Sitzung da ist; das fragt der Harness einmal am Anfang (sessions/kind.mjs). */
export const KINDS = { neu: "Neues Projekt", bestehend: "Bestehendes Projekt", recherche: "Recherche", direkt: "Direkt" };
export const EFFORTS = ["low", "medium", "high", "xhigh", "max"];
export const LEVELS = ["aus", "hinweis", "sperre"];
/** Die Schalter, die aus der Freigabe-Sperre geworden sind: an heißt ohne Rückfrage, aus heißt nur mit dem Ja der Person (core/guards/release.mjs). */
export const RELEASE_SWITCHES = ["nachMain", "liveStellen", "datenbankNetz", "geldZugaenge"];
export const READY = ["weg", "herkunft", "jeder", "person"];
export const COLUMNS = ["Backlog", "Ready", "Building", "QA", "Review", "Blocked", "Done"];

/** Die Werte von super-board, die man je Ebene umstellen kann: Feld und Name in seiner Board-Datei. Was hier gilt, geht immer in die Board-Datei eines Laufs (software/local.mjs, boardValues). */
export const SUPER_BOARD = { laufart: "worker_backend", volumenGrenze: "usage_pause_pct", gegenpruefung: "truth_gate", pruefSchwelle: "truth_threshold" };

/** Die Fassung der Einstellungsdatei. 2: Der frühere Weg „direkt“ heißt „einfach“, „allgemein“ heißt „erweitert“. 3: Die oberste Ebene ist das Zugangs-Profil (settings.mjs zieht ältere Dateien nach). */
export const SETTINGS_VERSION = 3;

/** Eine leere Ebene: alles kommt von oben. */
export const emptyLevel = () => ({
  arbeitsweg: null,
  profil: null,
  ready: null,
  readyAus: null,
  zweigeHochladen: null,
  kartenInRootwork: null,
  ...Object.fromEntries(RELEASE_SWITCHES.map((name) => [name, null])),
  modelRouter: null,
  antwortform: null,
  karteLesen: null,
  rueckmeldung: null,
  subagenten: null,
  uhrMinuten: null,
  stillMinuten: null,
  anstoesse: null,
  autoModus: null,
  fragenSelbst: null,
  archivierenSelbst: null,
  ...Object.fromEntries(Object.keys(SUPER_BOARD).map((name) => [name, null])),
  agenten: Object.fromEntries(TYPES.map((type) => [type, { modell: null, aufwand: null, ...(type === "bauer" ? { leicht: null, schwer: null } : {}) }])),
});

export const defaults = () => ({
  version: SETTINGS_VERSION,
  // Die Vorgaben der obersten Ebene. `harness.profil` nennt das Zugangs-Profil, das ohne eigene Wahl gilt; in der Datei stehen unter `harness` außerdem die Werte, solange kein Profil gilt.
  harness: {
    arbeitsweg: "erweitert",
    profil: null,
    // Ohne Wahl folgt es dem Auto-Modus (lib/settings.mjs, FOLGT_AUTO).
    ready: null,
    readyAus: ["Backlog", "Ready", "Blocked"],
    zweigeHochladen: true,
    kartenInRootwork: false,
    ...Object.fromEntries(RELEASE_SWITCHES.map((name) => [name, false])),
    // Ohne Wahl gilt der Wert des Arbeitswegs (lib/settings.mjs, routerOn).
    modelRouter: null,
    antwortform: true,
    karteLesen: true,
    rueckmeldung: true,
    subagenten: false,
    autoModus: false,
    fragenSelbst: null,
    archivierenSelbst: null,
    uhrMinuten: 15,
    stillMinuten: 30,
    anstoesse: 3,
    // Die Werte, mit denen super-board rechnet (SUPER_BOARD).
    laufart: "workflow",
    volumenGrenze: 95,
    gegenpruefung: "non-trivial",
    pruefSchwelle: 70,
    agenten: {
      orchestrator: { modell: "claude-opus", aufwand: "medium" },
      planer: { modell: "claude-opus", aufwand: "medium" },
      bauer: { modell: "claude-sonnet", aufwand: "xhigh", leicht: "claude-haiku", schwer: "claude-opus" },
      pruefer: { modell: "claude-haiku", aufwand: "xhigh" },
      tester: { modell: "claude-haiku", aufwand: "medium" },
    },
  },
  projekte: {},
  sitzungen: {},
  profile: [],
  untergrenzeGb: 4,
  sperren: { loeschschutz: "sperre", zugangsdaten: "sperre", datenschutz: "sperre", arbeitsweg: "sperre" },
  aktualisierung: "handarbeit",
  quelle: { repo: "", zweig: "" },
  umstellung: { alteHooks: [] },
  hinweise: { dateien: 8, minuten: 120, namen: 3, ruheMinuten: 15, gedaechtnis: 10 },
  selbstpruefung: { minuten: 60, nennen: 5 },
  anmeldungWarnTage: 30,
  zugaengeUebersicht: true,
  board: { zustaendige: [], agentenkonto: "", gleichzeitig: 3, runden: 3, titelMax: 70, listeMax: 200, notizen: 5, statuskommentar: true, gewaehlt: {}, spalten: {}, felder: {} },
  live: { taktSekunden: 60, spalten: ["Building", "QA", "Review"], hoechstens: 12 },
  speicher: {
    sitzungGb: 1,
    befehle: [
      { name: "ComfyUI", muster: "\\bcomfyui\\b", bedarfGb: 9.8 },
      { name: "Ollama-Modell", muster: "\\bollama\\s+run\\b", bedarfGb: "modell" },
      { name: "Prüflauf", muster: "\\b(npm\\s+(run\\s+)?test|vitest|playwright|npm\\s+run\\s+build)\\b", bedarfGb: 0 },
      { name: "Entwicklungsserver", muster: "\\b(vite|next\\s+dev|npm\\s+run\\s+(dev|start))\\b", bedarfGb: 0 },
      { name: "ffmpeg", muster: "\\bffmpeg\\b", bedarfGb: 0 },
    ],
  },
  regeln: { hoechstens: 15, rolleZeichen: 110, leseagenten: ["Explore", "Plan", "web-fetch", "claude-code-guide"] },
  modellEinsetzen: "gestartete",
  startfrage: true,
  sitzungenTage: 30,
  fristen: { befehlSek: 60, langSek: 600, softwareSek: 600, karteSek: 4 },
  freigabe: { nachrichten: 6, zweige: ["main", "master"], testziele: [], woerter: {} },
  zugangsdaten: { dateien: [] },
  konten: {
    ordner: ".accounts", standard: null, modus: "uebergang", bindung: {}, behalte: [], jahreszugang: true, anmeldepruefung: true, anmeldefristMin: 10,
    mcp: { port: 8001, pakete: {} }, alle: { wurzeln: ["user-projects"], tiefe: 3 },
  },
  import: { titelVorsatz: "✨ [feature] import: ", erledigte: true, pauseSek: 1, aufgabenlisten: ["TODO.md", "AUFGABEN.md", "docs/TODO.md", "docs/AUFGABEN.md"], trelloListen: {} },
  datenschutz: { stilleMinuten: 30, modell: "sonnet", aufwand: "medium" },
  runner: { modell: "sonnet", fristMinuten: 10, klonenMinuten: 15, installierenMinuten: 10, probeSek: 180, rootworkSek: 15 },
  roadmap: { adresse: "", uebergang: true, vorlage: "", art: "" },
  lokal: { typen: ["planer", "bauer", "tester"] },
  aussehen: {
    farben: { grau: "#8a8a8a", gelb: "#fbb315", gruen: "#3f9c60", rot: "#e5534b" },
    symbole: {},
    durchsicht: { flaeche: 12, feld: 32, hinweis: 16 },
    mindestbreiten: { kachel: 22, feld: 30, karte: 44, umschalter: 36 },
    beschriftungApp: false,
    beschriftungTerminal: true,
  },
});

/** Die Einstellungen, die jede Ebene hat: Pfad, erlaubte Werte, Erklärung. `<typ>` steht für jeden Agententyp. */
export const LEVEL_FIELDS = {
  arbeitsweg: { werte: WAYS, nurSitzung: ["direkt"], person: true, text: "Der Arbeitsweg: einfach (du und eine Sitzung, eine Karte), erweitert (super-board: Agenten arbeiten ein Board ab) oder software (super-board mit Code und Pull Request); für eine Sitzung auch direkt (sie erledigt die Arbeit an einer Karte, die es schon gibt). Ein Etikett weg:… an der Karte geht vor." },
  profil: { art: "profil", text: "Das Zugangs-Profil: welches Konto je Dienst gilt." },
  ready: { werte: READY, person: true, text: "Wer Karten nach Ready zieht: weg (auf dem einfachen Weg gibt dein Auftrag im Chat frei, auf dem erweiterten und dem Software-Weg ziehst nur du), herkunft (Agenten nur Karten mit deinem Wortlaut), jeder (jeder Agent) oder person (nur du). Ohne eigene Wahl gilt weg, mit Auto-Modus jeder." },
  readyAus: { art: "liste", werte: COLUMNS, person: true, text: "Aus welchen Spalten eine Karte nach Ready darf." },
  zweigeHochladen: { art: "jaNein", person: true, text: "Ob Zweige, die eine Karte nennen (karte-<Nummer>, issue-<Nummer>, auch der Auftragszweig), ohne Rückfrage auf GitHub gehen, nie main; mitgeliefert an. Aus braucht ihr Hochladen dein Ja; andere Zweige hält diese Einstellung nicht auf. Auf dem Software-Weg beginnt dann /super-board run keine Karte, auch keine einzelne; bis fünf Karten baut /implement-spec auf einem gemeinsamen Zweig." },
  kartenInRootwork: { art: "jaNein", text: "Ob das Board dieses Projekts in Rootwork angebunden ist. Nur dann öffnen Karten dort; sonst öffnen sie in der Roadmap auf diesem Rechner, denn Rootwork sagt zu einer Karte ohne angebundenes Board nur, dass es sie nicht gibt." },
  nachMain: { art: "jaNein", person: true, text: "Hauptzweig: auf main hochladen oder dort zusammenführen. An heißt ohne Rückfrage, aus heißt nur mit deinem Ja." },
  liveStellen: { art: "jaNein", person: true, text: "Live stellen: eine Seite live stellen, ein Paket oder ein Release veröffentlichen. An heißt ohne Rückfrage, aus heißt nur mit deinem Ja." },
  datenbankNetz: { art: "jaNein", person: true, text: "Datenbank im Netz ändern. An heißt ohne Rückfrage, aus heißt nur mit deinem Ja." },
  geldZugaenge: { art: "jaNein", person: true, text: "Kaufen. An heißt ohne Rückfrage, aus heißt nur mit deinem Ja." },
  modelRouter: { art: "jaNein", person: true, text: "Model Router: An bestimmt die Schwere der Karte das Modell des Bauers, aus gilt sein eingestelltes Modell; der Aufwand kommt immer aus der Einstellung. Ohne eigene Wahl ist er auf dem erweiterten und dem Software-Weg an, sonst aus." },
  antwortform: { art: "jaNein", person: true, text: "Antwortform: An bekommt jede Sitzung am Anfang und nach jeder Zusammenfassung die ganze Form für ihre Antworten und bei jeder Nachricht die Stichpunkte dazu, und jeder Auftrag an eine eigene Sitzung trägt sie. Aus kommt nichts davon." },
  karteLesen: { art: "jaNein", person: true, text: "Karte lesen, bevor etwas geändert wird: An hält der Harness eine Sitzung einmal an, wenn der Inhalt ihrer Karte beim Start oder nach einer Zusammenfassung nicht ankam und sie etwas ändern oder eine Sitzung starten will. Aus hält er dafür nie an." },
  rueckmeldung: { art: "jaNein", person: true, text: "Rollen melden sich beim Orchestrator zurück: An schickt jede Rollensitzung ihrem Orchestrator am Ende denselben vollen Bericht, den sie an die Karte schreibt. Aus bleibt nur der Bericht an der Karte. Gilt für Sitzungen, die danach starten." },
  subagenten: { art: "jaNein", person: true, text: "Subagenten und Hintergrund-Abläufe erlauben: Aus laufen Planer, Bauer, Tester und Prüfer als eigene, sichtbare Sitzungen; der Harness startet dann keinen Agenten und keinen Workflow, auch keinen, der nur liest. An läuft „/super-board run“ mit seinen Agenten. Läufe ohne Bedienung betrifft es nicht." },
  autoModus: { art: "jaNein", person: true, text: "Auto-Modus: An darf der Orchestrator selbst, was du darunter nicht eigens gewählt hast: Karten nach Ready ziehen, Fragen aus Blocked beantworten, fertige Sitzungen archivieren. Hauptzweig, Live stellen, Datenbank, Kaufen, Löschen und der Arbeitsweg bleiben, wie sie stehen." },
  fragenSelbst: { art: "jaNein", person: true, text: "Fragen selbst beantworten: An beantwortet der Orchestrator Fragen aus Blocked und schreibt jede Antwort an die Karte. Aus legt er sie dir vor. Ohne eigene Wahl folgt es dem Auto-Modus." },
  archivierenSelbst: { art: "jaNein", person: true, text: "Fertige Sitzungen ohne Rückfrage archivieren. Ohne eigene Wahl folgt es dem Auto-Modus." },
  uhrMinuten: { art: "zahl", min: 1, max: 60, person: true, text: "Uhr des Orchestrators: alle wie viele Minuten er nach seinen Sitzungen und den Karten sieht." },
  stillMinuten: { art: "zahl", min: 1, max: 1440, person: true, text: "Minuten ohne Fortschritt: Nach so vielen ohne Haken, Commit oder Notiz stößt der Orchestrator eine Sitzung an; eine Antwort allein zählt nicht. Ab da steht in der Live-Anzeige, dass sie sich nicht gemeldet hat, und so lange zählen die Karten eines Laufs von super-board höchstens mit." },
  anstoesse: { art: "zahl", min: 1, max: 20, person: true, text: "Anstöße: So oft stößt der Orchestrator eine Sitzung ohne Fortschritt an, dann hält er sie an und legt sie dir vor." },
  laufart: { werte: ["workflow", "claude-p"], person: true, text: "Laufart von super-board: workflow arbeitet in der offenen Sitzung, claude-p startet stattdessen eigene Läufe von Claude ohne sie, und dort gelten die Modelle je Rolle nicht." },
  volumenGrenze: { art: "zahl", min: 1, max: 100, person: true, text: "Ab wie viel Prozent des Volumens (5 Stunden oder Woche) super-board keine neue Welle startet. Wirkt nur bei der Laufart workflow und nur, wenn die Statuszeile den Verbrauch mitschreibt." },
  gegenpruefung: { werte: ["off", "non-trivial", "always"], person: true, text: "Wann der Prüfer von super-board zwei Gegenprüfer dazuholt: off nie, non-trivial ab 10 geänderten Zeilen oder bei Sicherheit, Datenbank, Geld und Anmeldung, always bei jeder Karte." },
  pruefSchwelle: { art: "zahl", min: 0, max: 100, person: true, text: "Wie sicher die Gegenprüfer mindestens sein müssen (0 bis 100), darunter geht die Karte nach Blocked." },
  "agenten.<typ>.modell": { art: "modell", text: "Das Modell dieses Agententyps." },
  "agenten.<typ>.aufwand": { werte: EFFORTS, text: "Der Aufwand dieses Agententyps." },
  "agenten.bauer.leicht": { art: "modell", text: "Das Modell des Bauers für leichte Karten." },
  "agenten.bauer.schwer": { art: "modell", text: "Das Modell des Bauers für schwere Karten; für alle anderen gilt sein Modell." },
};

/** Die Einstellungen, die es einmal für alle Profile gibt. */
export const HARNESS_FIELDS = {
  untergrenzeGb: { art: "zahl", min: 1, max: 64, person: true, text: "So viel Arbeitsspeicher bleibt frei; große Prozesse warten sonst." },
  "sperren.loeschschutz": { werte: LEVELS, person: true, text: "Löschen und Überschreiben auf GitHub nur mit deinem Wort." },
  "sperren.zugangsdaten": { werte: LEVELS, person: true, text: "Zugangsdateien lesen und echte Schlüssel schreiben." },
  "sperren.datenschutz": { werte: LEVELS, person: true, text: "Geschützte Quellen liest nur die Anmeldung der Firma." },
  "sperren.arbeitsweg": { werte: LEVELS, person: true, text: "Was die Arbeitsweg-Sperre tut, wenn eine Sitzung ohne Karte Dateien ändert, löscht oder festhält, eine Karte an der Prüfung vorbei schließt oder verschiebt, selbst baut, wo ein Bauer bauen soll, oder beim Abschließen und Ausliefern etwas an der Karte fehlt." },
  aktualisierung: { werte: ["automatisch", "handarbeit"], person: true, text: "Ob der Harness sich beim Start einer Sitzung selbst aktualisiert; unter Windows geht dafür der Installer auf, sobald es eine neuere Fassung gibt." },
  "quelle.repo": { art: "text", person: true, text: "Aus welchem Git-Repo neue Fassungen des Harness kommen; leer heißt: aus dem, aus dem er eingerichtet wurde." },
  "quelle.zweig": { art: "text", person: true, text: "Aus welchem Zweig neue Fassungen des Harness kommen; leer heißt: aus dem, aus dem er eingerichtet wurde." },
  "umstellung.alteHooks": { art: "texte", person: true, text: "Weitere Hooks des alten Harness (Dateiname ohne .js), die beim Umstellen abgeschaltet werden. Die mitgelieferte Liste gilt immer." },
  "hinweise.dateien": { art: "zahl", min: 1, max: 1000, text: "Ab wie vielen ungesicherten Dateien Claude erinnert." },
  "hinweise.minuten": { art: "zahl", min: 1, max: 10080, text: "Nach wie vielen Minuten ohne Sicherung Claude erinnert." },
  "hinweise.namen": { art: "zahl", min: 1, max: 20, text: "Wie viele Dateien der Hinweis beim Namen nennt." },
  "hinweise.ruheMinuten": { art: "zahl", min: 0, max: 1440, text: "Wie viele Minuten der Harness nach einer Erinnerung an ungesicherte Arbeit schweigt." },
  "hinweise.gedaechtnis": { art: "zahl", min: 0, max: 100, text: "Wie viele Stellen im Gedächtnis von Claude, die Arbeitsregeln enthalten, der Harness am Anfang einer Sitzung höchstens nennt." },
  "selbstpruefung.minuten": { art: "zahl", min: 0, max: 10080, text: "Wie alt die letzte Selbstprüfung am Anfang einer Sitzung sein darf, bevor der Harness im Hintergrund neu nachsieht; 0 heißt: nie von selbst." },
  "selbstpruefung.nennen": { art: "zahl", min: 1, max: 50, text: "Wie viele Fehler der Selbstprüfung am Anfang einer Sitzung höchstens stehen; alle zeigt „harness rechner pruefen“." },
  anmeldungWarnTage: { art: "zahl", min: 1, max: 365, text: "Wie viele Tage vor dem Ablauf einer Anmeldung gewarnt wird." },
  zugaengeUebersicht: { art: "jaNein", text: "Ob am Anfang einer Sitzung die Zugänge des Harness genannt werden." },
  "board.agentenkonto": { art: "text", text: "Das GitHub-Konto, das super-board auf diesem Rechner an seine Karten einträgt; es darf nicht dein eigenes sein. Auf einem Firmenrechner, auf dem nur der Agent arbeitet, ist es das Konto, mit dem der Agent dort angemeldet ist. Leer heißt: das Konto aus der Board-Datei des Projekts." },
  "board.zustaendige": { art: "texte", text: "Wer an neue Karten als Zuständiger kommt; leer heißt: wer die Karte anlegt." },
  "board.gleichzeitig": { art: "zahl", min: 1, max: 20, text: "Wie viele Karten auf dem erweiterten Weg und dem Software-Weg höchstens gleichzeitig laufen." },
  "board.runden": { art: "zahl", min: 1, max: 20, text: "Nach wie vielen Runden mit Befund du gefragt wirst. super-board bekommt dieselbe Zahl: So oft darf dort derselbe Fehler an einer Karte nacheinander auftreten." },
  "board.titelMax": { art: "zahl", min: 20, max: 200, text: "Die Länge eines Kartentitels." },
  "board.listeMax": { art: "zahl", min: 10, max: 2000, text: "Wie viele Karten einer Spalte höchstens gelesen werden; bleibt etwas ungelesen, sagt der Harness es." },
  "board.notizen": { art: "zahl", min: 1, max: 20, text: "Wie viele der neuesten Notizen einer Karte eine Sitzung in der Antwort bekommt, wenn sie die Karte beginnt." },
  "board.gewaehlt": { art: "zuordnung", person: true, text: "Welches Board gilt, wenn ein Repo mehrere hat: Repo und Nummer. Setzt der Knopf „Board verbinden“." },
  "board.statuskommentar": { art: "jaNein", text: "Ob jede Sitzung ihren Stand als einen Kommentar an der Karte hält; ohne ihn sieht man „läuft“ nur auf dem eigenen Rechner." },
  "board.spalten": { art: "zuordnung", text: "Eigene Namen der Spalten, zum Beispiel Building = In Arbeit; leer heißt wie auf dem Board." },
  "board.felder": { art: "zuordnung", text: "Eigene Namen der Felder auf dem Board; leer heißt wie auf dem Board." },
  "live.taktSekunden": { art: "zahl", min: 15, max: 3600, text: "Wie oft die Live-Anzeige die Karten neu liest, solange das Fenster offen ist." },
  "live.spalten": { art: "liste", werte: COLUMNS, text: "Welche Spalten in der Live-Anzeige als in Arbeit gelten." },
  "live.hoechstens": { art: "zahl", min: 1, max: 200, text: "Wie viele Karten die Live-Anzeige je Projekt auf einmal zeigt; die übrigen kommen auf Knopfdruck." },
  "speicher.befehle": { art: "daten", person: true, text: "Große Prozesse, vor deren Start der freie Arbeitsspeicher geprüft wird, mit ihrem Bedarf in GB („modell“ heißt: die Größe des Modells); eine leere Liste schaltet die Prüfung ab." },
  "speicher.sitzungGb": { art: "zahl", min: 0, max: 16, text: "So viel Arbeitsspeicher rechnet der Harness für jede Sitzung, die er selbst im Hintergrund startet." },
  "lokal.typen": { art: "liste", werte: TYPES, person: true, text: "Welche Agententypen ein lokales Modell (Ollama) bekommen dürfen." },
  "regeln.hoechstens": { art: "zahl", min: 1, max: 100, text: "Ab wie vielen Regeln im Regelblock für die Arbeit, der bei jeder Nachricht kommt, der Harness meldet, dass es zu viele werden." },
  "regeln.rolleZeichen": { art: "zahl", min: 20, max: 500, text: "Wie viele Zeichen je Rolle aus der Rollentabelle am Anfang einer Sitzung stehen." },
  "regeln.leseagenten": { art: "texte", text: "Agenten von Claude, die nur lesen und dem Harness keine Arbeit an Karten abnehmen; sie bekommen beim Start statt des Regelblocks nur die Regeln fürs Lesen." },
  modellEinsetzen: { werte: ["gestartete", "alle", "aus"], person: true, text: "Wo der Harness Modell und Aufwand je Agententyp einsetzt: gestartete (nur, was er startet; in eigenen Sitzungen gilt die Wahl der App), alle (auch in Sitzungen, die du selbst öffnest) oder aus." },
  startfrage: { art: "jaNein", text: "Ob der Harness am Anfang einer Sitzung fragt, was es für eine ist: neues Projekt, bestehendes Projekt, Recherche oder direkt." },
  sitzungenTage: { art: "zahl", min: 0, max: 3650, text: "Nach wie vielen Tagen Einstellungen unbenutzter Sitzungen weggeräumt werden; 0 heißt nie." },
  "fristen.befehlSek": { art: "zahl", min: 5, max: 600, text: "Wie lange das Fenster auf einen Befehl wartet." },
  "fristen.langSek": { art: "zahl", min: 30, max: 600, text: "Wie lange das Fenster auf Import und Aktualisieren wartet." },
  "fristen.softwareSek": { art: "zahl", min: 30, max: 600, text: "Wie lange das Laden und das Einrichten von super-board je dauern dürfen." },
  "fristen.karteSek": { art: "zahl", min: 1, max: 10, text: "Wie lange der Anfang einer Sitzung und jede Nachricht höchstens auf GitHub warten, um Weg, Inhalt und Notizen der eigenen Karte zu lesen." },
  "freigabe.nachrichten": { art: "zahl", min: 1, max: 50, person: true, text: "Wie viele deiner letzten Nachrichten die Freigabe-Sperre nach deinem Ja durchsucht." },
  "freigabe.zweige": { art: "texte", person: true, text: "Auf welche Zweige das Hochladen und das erzwungene Überschreiben dein Ja braucht; Löschen braucht es bei jedem Zweig. Leer heißt: main und master." },
  "freigabe.testziele": { art: "texte", person: true, text: "Projekte bei Vercel oder Supabase (Kennung oder Name), die nur zum Testen da sind; dort braucht es dein Ja nicht." },
  "freigabe.woerter": { art: "zuordnung", person: true, text: "Eigene Wörter, an denen die Freigabe-Sperre dein Ja, dein Nein und die Handlung erkennt (hochladen, zusammenfuehren, veroeffentlichen, live, datenbank, loeschen, ueberschreiben, kaufen, ja, nein); leer heißt wie mitgeliefert." },
  "zugangsdaten.dateien": { art: "texte", person: true, text: "Weitere Namen von Zugangsdateien, die Claude nicht lesen darf; * steht für beliebige Zeichen. Die mitgelieferte Liste gilt immer." },
  "konten.ordner": { art: "text", person: true, text: "Der Ordner im Harness, in dem die Anmeldungen liegen." },
  "konten.standard": { art: "text", person: true, text: "Das Konto, das gilt, wenn kein Zugangs-Profil etwas anderes sagt." },
  "konten.modus": { werte: ["uebergang", "strikt"], person: true, text: "Was ohne Anmeldung im Harness passiert: uebergang (warnen und die Anmeldung des Rechners nehmen) oder strikt (anhalten)." },
  "konten.bindung": { art: "zuordnung", person: true, text: "Welches Konto in welchem Ordner gilt; leer heißt: überall das Standardkonto." },
  "konten.behalte": { art: "texte", person: true, text: "Umgebungsvariablen mit Zugängen, die der Harness nicht entfernt." },
  "konten.jahreszugang": { art: "jaNein", person: true, text: "Ob Läufe ohne Bedienung den Jahres-Zugang von Claude benutzen." },
  "konten.anmeldepruefung": { art: "jaNein", person: true, text: "Ob am Anfang einer Sitzung geprüft wird, ob die Anmeldungen noch gelten." },
  "konten.anmeldefristMin": { art: "zahl", min: 10, max: 120, text: "Wie viele Minuten der Harness auf deine Zustimmung im Browser wartet. Bei GitHub gilt zusätzlich, wie lange GitHub seinen Code gelten lässt (15 Minuten)." },
  "konten.mcp": { art: "zuordnung", person: true, text: "Anschluss und feste Fassungen der Google-Server." },
  "konten.alle": { art: "zuordnung", person: true, text: "In welchen Ordnern und wie tief der Harness nach Projekten sucht, für die er das Konto einträgt." },
  "import.titelVorsatz": { art: "text", text: "Was vor dem Titel einer importierten Karte steht." },
  "import.erledigte": { art: "jaNein", text: "Ob der Import auch erledigte Karten übernimmt." },
  "import.pauseSek": { art: "zahl", min: 0, max: 60, text: "Wie viele Sekunden der Import zwischen zwei Karten wartet, damit GitHub ihn nicht bremst." },
  "import.aufgabenlisten": { art: "texte", text: "Welche Dateien der Import als Aufgabenliste liest." },
  "import.trelloListen": { art: "zuordnung", text: "Welche Trello-Liste welche Spalte meint, zum Beispiel In Arbeit = Building; leer heißt: der Harness erkennt übliche Namen." },
  "datenschutz.modell": { werte: ["opus", "sonnet", "haiku"], person: true, text: "Mit welchem Modell ein Lese-Auftrag an die Anmeldung der Firma läuft." },
  "datenschutz.aufwand": { werte: EFFORTS, person: true, text: "Mit welchem Aufwand ein Lese-Auftrag an die Anmeldung der Firma läuft." },
  "runner.modell": { werte: ["opus", "sonnet", "haiku"], text: "Mit welchem Modell der Agent auf einem Firmenrechner arbeitet, wo das Board nichts anderes sagt." },
  "runner.fristMinuten": { art: "zahl", min: 1, max: 120, text: "Wie viele Minuten der Agent auf einem Firmenrechner zum sauberen Anhalten hat, bevor der Harness seinen Lauf beendet." },
  "runner.klonenMinuten": { art: "zahl", min: 1, max: 120, text: "Wie lange beim Einrichten des Agenten das Holen des Projekts von GitHub dauern darf." },
  "runner.installierenMinuten": { art: "zahl", min: 1, max: 120, text: "Wie lange das Installieren eines Programms für den Agenten dauern darf." },
  "runner.probeSek": { art: "zahl", min: 10, max: 600, text: "Wie lange der Agent auf die Antwort von Claude wartet, wenn er nach dem Stand des Limits fragt." },
  "runner.rootworkSek": { art: "zahl", min: 1, max: 120, text: "Wie lange der Agent auf seine Grenzen aus Rootwork wartet." },
  "datenschutz.stilleMinuten": { art: "zahl", min: 1, max: 1440, text: "Nach wie vielen Minuten ohne Ausgabe und ohne Rechenarbeit ein Lese-Auftrag an die Anmeldung der Firma als hängend gilt und beendet wird; eine Gesamtdauer gibt es nicht." },
  "roadmap.adresse": { art: "text", text: "Die Adresse der Roadmap-Seite dieses Harness." },
  "roadmap.vorlage": { art: "text", text: "Eine eigene Vorlage der Roadmap-Seite; leer heißt die mitgelieferte." },
  "roadmap.art": { werte: ["", "firma", "privat"], text: "Ob dieser Harness in der Roadmap als firma oder privat steht; leer heißt: der Harness erkennt es am Firmenprofil." },
  "roadmap.uebergang": { art: "jaNein", text: "Ob noch nicht importierte Projekte aus ihrer Projektdatei gezeigt werden." },
  ...Object.fromEntries(["grau", "gelb", "gruen", "rot"].map((name) => [`aussehen.farben.${name}`, { art: "farbe", text: "Eine Farbe der Symbole im Fenster, zum Beispiel #8a8a8a." }])),
  "aussehen.symbole": { art: "zuordnung", text: "Andere Symbole für einzelne Angaben, zum Beispiel modell = cpu; leer heißt wie mitgeliefert. Zur Wahl stehen die Symbole, die der Harness mitbringt." },
  "aussehen.durchsicht.flaeche": { art: "zahl", min: 0, max: 100, text: "Wie kräftig das Grau der Flächen ist, in Prozent." },
  "aussehen.durchsicht.feld": { art: "zahl", min: 0, max: 100, text: "Wie kräftig das Grau der Felder in den Flächen ist, in Prozent." },
  "aussehen.durchsicht.hinweis": { art: "zahl", min: 0, max: 100, text: "Wie kräftig das Gelb einer Fläche ist, die auf etwas hinweist, in Prozent." },
  "aussehen.mindestbreiten.kachel": { art: "zahl", min: 10, max: 200, text: "Wie viele Zeichen breit eine Angabe im Kopf des Fensters mindestens ist; daneben steht die nächste, solange beide in die Zeile passen." },
  ...Object.fromEntries(["feld", "karte", "umschalter"].map((name) => [`aussehen.mindestbreiten.${name}`, { art: "zahl", min: 10, max: 200, text: "Ab wie vielen Zeichen Breite Blöcke nebeneinander stehen." }])),
  "aussehen.beschriftungApp": { art: "jaNein", text: "Ob in der Leiste der App vor jedem Wert steht, was er ist; dafür muss in der Zeile Platz sein." },
  "aussehen.beschriftungTerminal": { art: "jaNein", text: "Dasselbe für die Leiste im Terminal, das keine Symbole zeichnet." },
};
