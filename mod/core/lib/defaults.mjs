// Die Vorgaben des Harness und die Beschreibung jeder Einstellung. Nichts davon steht noch einmal im Code: Wer eine Schwelle braucht, liest sie mit `value(settings, "speicher.befehle")`.
// Die Werte je Ebene (Harness, Projekt, Sitzung) stehen in LEVEL_FIELDS; leer (null) heißt: von der Ebene darüber. Alles andere gilt für den ganzen Harness.
// `person: true` heißt: Nur ein Mensch ändert es, im Fenster oder in seinem Terminal; eine Sitzung nie (core/guards/settings.mjs hält sie an).
export const WAYS = ["direkt", "allgemein", "software"];
export const TYPES = ["orchestrator", "planer", "bauer", "pruefer", "tester"];
export const AGENT_NAMES = { orchestrator: "Orchestrator", planer: "Planer", bauer: "Bauer", pruefer: "Prüfer", tester: "Tester" };
export const EFFORTS = ["low", "medium", "high", "xhigh", "max"];
export const LEVELS = ["aus", "hinweis", "sperre"];
export const READY = ["herkunft", "jeder", "person"];
export const COLUMNS = ["Backlog", "Ready", "Building", "QA", "Review", "Blocked", "Done"];

/** Eine leere Ebene: alles kommt von oben. */
export const emptyLevel = () => ({
  arbeitsweg: null,
  profil: null,
  ready: null,
  readyAus: null,
  zweigeHochladen: null,
  agenten: Object.fromEntries(TYPES.map((type) => [type, { modell: null, aufwand: null }])),
});

export const defaults = () => ({
  version: 1,
  harness: {
    arbeitsweg: "allgemein",
    profil: null,
    ready: "herkunft",
    readyAus: ["Backlog", "Ready", "Blocked"],
    zweigeHochladen: false,
    agenten: {
      orchestrator: { modell: "claude-opus", aufwand: "medium" },
      planer: { modell: "claude-opus", aufwand: "medium" },
      bauer: { modell: "claude-sonnet", aufwand: "xhigh" },
      pruefer: { modell: "claude-haiku", aufwand: "xhigh" },
      tester: { modell: "claude-haiku", aufwand: "medium" },
    },
  },
  projekte: {},
  sitzungen: {},
  profile: [],
  untergrenzeGb: 4,
  sperren: { loeschschutz: "sperre", zugangsdaten: "sperre", datenschutz: "sperre", freigabe: "sperre", arbeitsweg: "hinweis" },
  aktualisierung: "handarbeit",
  hinweise: { dateien: 8, minuten: 120, namen: 3 },
  anmeldungWarnTage: 30,
  zugaengeUebersicht: true,
  board: { zustaendige: [], agentenkonto: "", gleichzeitig: 3, runden: 3, titelMax: 70, spalten: {}, felder: {} },
  live: { taktSekunden: 60, spalten: ["Building", "QA", "Review"], stillMinuten: 30 },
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
  regeln: { hoechstens: 15 },
  modellEinsetzen: "gestartete",
  sitzungenTage: 30,
  fristen: { befehlSek: 60, langSek: 600 },
  freigabe: { nachrichten: 6 },
  datenschutz: { stilleMinuten: 30 },
  roadmap: { adresse: "", uebergang: true },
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
  arbeitsweg: { werte: WAYS, person: true, text: "Der Arbeitsweg: direkt (eine Sitzung mit dir), allgemein (Agenten arbeiten ein Board ab) oder software (super-board mit Code)." },
  profil: { art: "profil", text: "Das Zugangs-Profil: welches Konto je Dienst gilt." },
  ready: { werte: READY, person: true, text: "Wer Karten nach Ready zieht: herkunft (nur Karten aus deinem Auftrag), jeder (jeder Agent) oder person (nur du)." },
  readyAus: { art: "liste", werte: COLUMNS, person: true, text: "Aus welchen Spalten eine Karte nach Ready darf." },
  zweigeHochladen: { art: "jaNein", person: true, text: "Ob super-board im Software-Weg je Karte ihren eigenen Zweig auf GitHub hochladen darf (nie main); ohne dieses Ja warten dort Vorhaben ab sechs Karten im Backlog; kleinere laufen auf einem gemeinsamen Zweig." },
  "agenten.<typ>.modell": { art: "modell", text: "Das Modell dieses Agententyps." },
  "agenten.<typ>.aufwand": { werte: EFFORTS, text: "Der Aufwand dieses Agententyps." },
};

/** Die Einstellungen, die es einmal für den ganzen Harness gibt. */
export const HARNESS_FIELDS = {
  untergrenzeGb: { art: "zahl", min: 1, max: 64, person: true, text: "So viel Arbeitsspeicher bleibt frei; große Prozesse warten sonst." },
  "sperren.loeschschutz": { werte: LEVELS, person: true, text: "Löschen und Überschreiben auf GitHub nur mit deinem Wort." },
  "sperren.zugangsdaten": { werte: LEVELS, person: true, text: "Zugangsdateien lesen und echte Schlüssel schreiben." },
  "sperren.datenschutz": { werte: LEVELS, person: true, text: "Geschützte Quellen liest nur die Anmeldung der Firma." },
  "sperren.freigabe": { werte: LEVELS, person: true, text: "Hochladen auf main und Release nur mit deinem Ja." },
  "sperren.arbeitsweg": { werte: LEVELS, person: true, text: "Was die Arbeitsweg-Sperre tut, wenn beim Abschließen oder Ausliefern etwas an der Karte fehlt." },
  aktualisierung: { werte: ["automatisch", "handarbeit"], person: true, text: "Ob der Harness sich beim Start einer Sitzung selbst aktualisiert." },
  "hinweise.dateien": { art: "zahl", min: 1, max: 1000, text: "Ab wie vielen ungesicherten Dateien Claude erinnert." },
  "hinweise.minuten": { art: "zahl", min: 1, max: 10080, text: "Nach wie vielen Minuten ohne Sicherung Claude erinnert." },
  "hinweise.namen": { art: "zahl", min: 1, max: 20, text: "Wie viele Dateien der Hinweis beim Namen nennt." },
  anmeldungWarnTage: { art: "zahl", min: 1, max: 365, text: "Wie viele Tage vor dem Ablauf einer Anmeldung gewarnt wird." },
  zugaengeUebersicht: { art: "jaNein", text: "Ob am Anfang einer Sitzung die Zugänge des Harness genannt werden." },
  "board.agentenkonto": { art: "text", text: "Das GitHub-Konto, das super-board auf diesem Rechner an seine Karten einträgt; es darf nicht das Konto des Zugangs-Profils sein. Leer heißt: das Konto aus der Board-Datei des Projekts." },
  "board.zustaendige": { art: "texte", text: "Wer an neue Karten als Zuständiger kommt; leer heißt: wer die Karte anlegt." },
  "board.gleichzeitig": { art: "zahl", min: 1, max: 20, text: "Wie viele Karten auf dem allgemeinen Weg gleichzeitig laufen." },
  "board.runden": { art: "zahl", min: 1, max: 20, text: "Nach wie vielen Runden mit Befund du gefragt wirst." },
  "board.titelMax": { art: "zahl", min: 20, max: 200, text: "Die Länge eines Kartentitels." },
  "board.spalten": { art: "zuordnung", text: "Eigene Namen der Spalten, zum Beispiel Building = In Arbeit; leer heißt wie auf dem Board." },
  "board.felder": { art: "zuordnung", text: "Eigene Namen der Felder auf dem Board; leer heißt wie auf dem Board." },
  "live.taktSekunden": { art: "zahl", min: 15, max: 3600, text: "Wie oft die Live-Anzeige die Karten neu liest, solange das Fenster offen ist." },
  "live.spalten": { art: "liste", werte: COLUMNS, text: "Welche Spalten in der Live-Anzeige als in Arbeit gelten." },
  "live.stillMinuten": { art: "zahl", min: 1, max: 1440, text: "Ab wann statt „läuft“ steht, dass eine Sitzung sich nicht mehr gemeldet hat." },
  "speicher.befehle": { art: "daten", person: true, text: "Große Prozesse, vor deren Start der freie Arbeitsspeicher geprüft wird, mit ihrem Bedarf in GB („modell“ heißt: die Größe des Modells); eine leere Liste schaltet die Prüfung ab." },
  "speicher.sitzungGb": { art: "zahl", min: 0, max: 16, text: "So viel Arbeitsspeicher rechnet der Harness für jede Sitzung, die er selbst im Hintergrund startet." },
  "lokal.typen": { art: "liste", werte: TYPES, person: true, text: "Welche Agententypen ein lokales Modell (Ollama) bekommen dürfen." },
  "regeln.hoechstens": { art: "zahl", min: 1, max: 100, text: "Ab wie vielen Regeln bei jeder Nachricht der Harness meldet, dass es zu viele werden." },
  modellEinsetzen: { werte: ["gestartete", "alle", "aus"], person: true, text: "Wo der Harness Modell und Aufwand je Agententyp einsetzt: gestartete (nur, was er startet; in eigenen Sitzungen gilt die Wahl der App), alle (auch in Sitzungen, die du selbst öffnest) oder aus." },
  sitzungenTage: { art: "zahl", min: 0, max: 3650, text: "Nach wie vielen Tagen Einstellungen unbenutzter Sitzungen weggeräumt werden; 0 heißt nie." },
  "fristen.befehlSek": { art: "zahl", min: 5, max: 600, text: "Wie lange das Fenster auf einen Befehl wartet." },
  "fristen.langSek": { art: "zahl", min: 30, max: 600, text: "Wie lange das Fenster auf Import und Aktualisieren wartet." },
  "freigabe.nachrichten": { art: "zahl", min: 1, max: 50, person: true, text: "Wie viele deiner letzten Nachrichten die Freigabe-Sperre nach deinem Ja durchsucht." },
  "datenschutz.stilleMinuten": { art: "zahl", min: 1, max: 1440, text: "Nach wie vielen Minuten ohne Ausgabe und ohne Rechenarbeit ein Lese-Auftrag an die Anmeldung der Firma als hängend gilt und beendet wird; eine Gesamtdauer gibt es nicht." },
  "roadmap.adresse": { art: "text", text: "Die Adresse der Roadmap-Seite dieses Harness." },
  "roadmap.uebergang": { art: "jaNein", text: "Ob noch nicht importierte Projekte aus ihrer Projektdatei gezeigt werden." },
  ...Object.fromEntries(["grau", "gelb", "gruen", "rot"].map((name) => [`aussehen.farben.${name}`, { art: "farbe", text: "Eine Farbe der Symbole im Fenster, zum Beispiel #8a8a8a." }])),
  "aussehen.symbole": { art: "zuordnung", text: "Andere Symbole für einzelne Angaben, zum Beispiel modell = cpu; leer heißt wie mitgeliefert. Zur Wahl stehen die Symbole, die der Harness mitbringt." },
  "aussehen.durchsicht.flaeche": { art: "zahl", min: 0, max: 100, text: "Wie kräftig das Grau der Flächen ist, in Prozent." },
  "aussehen.durchsicht.feld": { art: "zahl", min: 0, max: 100, text: "Wie kräftig das Grau der Felder in den Flächen ist, in Prozent." },
  "aussehen.durchsicht.hinweis": { art: "zahl", min: 0, max: 100, text: "Wie kräftig das Gelb einer Fläche ist, die auf etwas hinweist, in Prozent." },
  ...Object.fromEntries(["kachel", "feld", "karte", "umschalter"].map((name) => [`aussehen.mindestbreiten.${name}`, { art: "zahl", min: 10, max: 200, text: "Ab wie vielen Zeichen Breite Blöcke nebeneinander stehen." }])),
  "aussehen.beschriftungApp": { art: "jaNein", text: "Ob in der Leiste der App unter jedem Wert steht, was er ist." },
  "aussehen.beschriftungTerminal": { art: "jaNein", text: "Dasselbe für die Leiste im Terminal, das keine Symbole zeichnet." },
};
