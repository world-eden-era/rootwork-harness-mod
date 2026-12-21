// Die Beispieldaten des Prototyps, in der Form der echten Daten (types/index.d.ts). Nichts davon kommt aus dem echten Harness: die Namen der Projekte sind die
// der Werkbank, die Karten, Kommentare, Konten und Zahlen sind ausgedacht und dienen nur dazu, dass jede Anzeige und jeder Knopf zu sehen und zu bedienen ist.
// Wo die echten Daten später herkommen und welcher Befehl beim Klick läuft, steht je Anzeige in docs/liste-anzeigen-und-knoepfe.md.
import type { Agententyp, AgentenWahl, Ebenenwerte, ImportQuelle, Karte, Modell, Profil, Projekt, Sitzung, Werte, Zugang } from '../types'

/** Projekt und Sitzung des offenen Fensters: die Vorauswahl der Einstellungen (Owner 18.12.2026: „mit B als Vorauswahl selbstverständlich“). */
export const AKTUELL = { projekt: 'rootwork-harness-mod', sitzung: 'frontend-sitzung' } as const

/** Form der Ausgabe von `harness-core/self-update/update-cli.mjs status` (Installiert, Neuester bekannter Stand), gekürzt auf die zwei Felder, die die Leiste braucht. */
export const VERSION: { installiert: string; neuester: string } = { installiert: '0.2.0-beispiel', neuester: '0.2.1-beispiel' }

/** Form der Ausgabe von `node harness-core/tools/measure.mjs ram` (am 18.12.2026 gemessen: {"freeGb":10.89,"totalGb":31.66}); der freie Wert ist hier so gewählt, dass beide Zustände zu sehen sind (Untergrenze 4 GB: zu wenig, 3 GB: genug). */
export const RECHNER: { freeGb: number; totalGb: number } = { freeGb: 3.6, totalGb: 31.66 }

/** Was die Statuszeile und die Hinweise aus dem Git-Stand der eigenen Sitzung zeigen (alte Statuszeile `.claude/statusline.js`: Repo · Zweig · Sicherungsstand). */
export const REPO: { name: string; zweig: string; ungesichert: number } = { name: 'rootwork-harness-mod', zweig: 'main', ungesichert: 3 }
/** Funde der Warnung vor Fremdmaterial im Benutzerordner. */
export const FREMDMATERIAL: { funde: number } = { funde: 2 }

/** Die Roadmap des ganzen Harness (Owner-Regel O31 der Werkbank). */
export const ROADMAP_ADRESSE = 'https://claude.ai/artifact/XFYUAwoGwpv5QW2odLEiXw'
/** Die Startseite von Rootwork im Beispiel: ausgedacht (`.example` führt nirgendwohin); die echte Adresse liefert später das Backend aus dem Zugang Rootwork. */
export const ROOTWORK_ADRESSE = 'https://rootwork.example/'

export const PROJEKTE: readonly Projekt[] = [
  { id: 'rootwork-harness-mod', name: 'rootwork-harness-mod', roadmap: 'rootwork-harness' },
  { id: 'rootwork', name: 'rootwork' },
  { id: 'wl-bikerental', name: 'wl-bikerental' },
  { id: 'star-citizen-mod', name: 'star-citizen-mod' },
  { id: 'bible-story-map', name: 'bible-story-map' },
]

export const SITZUNGEN: readonly Sitzung[] = [
  { id: 'frontend-sitzung', name: 'Frontend-Sitzung', projekt: 'rootwork-harness-mod', agententyp: 'bauer' },
  { id: 'harness-orchestrator', name: 'Harness-Orchestrator', projekt: 'rootwork-harness-mod', agententyp: 'orchestrator' },
  { id: 'bankabgleich', name: 'Bankabgleich', projekt: 'rootwork', agententyp: 'orchestrator' },
  { id: 'fundraising-board', name: 'Fundraising Board', projekt: 'rootwork', agententyp: 'orchestrator' },
  { id: 'wl-orchestrator', name: 'WL-Orchestrator', projekt: 'wl-bikerental', agententyp: 'orchestrator' },
  { id: 'sc-orchestrator', name: 'Star-Citizen-Orchestrator', projekt: 'star-citizen-mod', agententyp: 'orchestrator' },
]

/**
 * Wo eine Karte zu öffnen ist (Owner 19.12.2026: „Karte auf rootwork öffnen oder wenn rootwork nicht verbunden ist, Karte auf Roadmap öffnen, weil auf GitHub arbeiten wir normalerweise nie“).
 * Die Roadmap-Adresse ist die echte Seite des Harness; die Rootwork-Adresse ist ausgedacht (`.example` führt nirgendwohin), die echte liefert später das Backend.
 */
const adresse = (n: number): Karte['adresse'] => ({ rootwork: `${ROOTWORK_ADRESSE}#/projects?karte=karte-${n}`, roadmap: ROADMAP_ADRESSE })

/** Karten in Arbeit: das Issue samt Plan. Je Karte ein Agententyp, der gerade daran arbeitet (null: die Sitzung selbst, Direkter Weg). */
export const KARTEN: readonly Karte[] = [
  {
    nummer: 12,
    titel: 'Frontend-Prototyp des Plugins',
    projekt: 'rootwork-harness-mod',
    weg: 'direkt',
    agententyp: null,
    plan: [
      { text: 'Vorlagen und Entscheidungen lesen', stand: 'erledigt' },
      { text: 'Mit dem Owner klären, was angezeigt wird', stand: 'erledigt' },
      { text: 'Beispieldaten anlegen', stand: 'erledigt' },
      { text: 'Mod bauen', stand: 'laeuft' },
      { text: 'Prüfen und ansehen', stand: 'offen' },
      { text: 'Liste der Anzeigen und Knöpfe schreiben', stand: 'offen' },
    ],
    kommentare: [
      { sitzung: 'Frontend-Sitzung', zeit: 'vor 4 Min', text: 'Einstellungen mit Umschalter Harness, Projekt, Sitzung stehen; Profile folgen.' },
      { sitzung: 'Harness-Orchestrator', zeit: 'vor 2 Std', text: 'Entscheidungen 13 bis 29 gelten für den Bau; Unlazy fällt komplett raus.' },
    ],
    adresse: adresse(12),
  },
  {
    nummer: 66,
    titel: 'Import: Partner-Termine',
    projekt: 'rootwork',
    weg: 'allgemein',
    agententyp: 'bauer',
    plan: [
      { text: 'Quelle der Termine festlegen', stand: 'erledigt' },
      { text: 'Tabelle für Termine anlegen', stand: 'erledigt' },
      { text: 'Import schreiben', stand: 'laeuft' },
      { text: 'Fehlerfälle behandeln', stand: 'offen' },
      { text: 'Prüfen', stand: 'offen' },
    ],
    kommentare: [{ sitzung: 'Fundraising Board', zeit: 'vor 25 Min', text: 'Die Quelle liefert Termine ohne Uhrzeit; der Import setzt dann 00:00.' }],
    adresse: adresse(66),
  },
  {
    nummer: 71,
    titel: 'Roadmap: Karten sortieren',
    projekt: 'rootwork-harness-mod',
    weg: 'allgemein',
    agententyp: 'pruefer',
    plan: [
      { text: 'Karten ohne Phase finden', stand: 'erledigt' },
      { text: 'Phasen zuordnen', stand: 'erledigt' },
      { text: 'Zuordnung prüfen', stand: 'laeuft' },
      { text: 'Roadmap neu schreiben', stand: 'offen' },
    ],
    kommentare: [],
    adresse: adresse(71),
  },
  {
    nummer: 58,
    titel: 'Spenden-Export prüfen',
    projekt: 'rootwork',
    weg: 'software',
    agententyp: 'tester',
    plan: [
      { text: 'Export auslösen', stand: 'erledigt' },
      { text: 'Spalten gegen Vorgabe prüfen', stand: 'fehlgeschlagen' },
      { text: 'Randfälle durchklicken', stand: 'offen' },
    ],
    kommentare: [{ sitzung: 'Bankabgleich', zeit: 'vor 1 Std', text: 'Die Spalte „Betrag“ fehlt im Export für Sammelspenden.' }],
    adresse: adresse(58),
  },
]

/** Die Modelle, die der Harness anbietet (Owner-Regel: nur Kurznamen, immer das neueste; Ollama bleibt als Einstellung offen, Owner 09.11.2026). */
export const MODELLE: readonly Modell[] = [
  { wert: 'claude-opus', name: 'Claude · Opus (Neueste)', mitAufwand: true },
  { wert: 'claude-sonnet', name: 'Claude · Sonnet (Neueste)', mitAufwand: true },
  { wert: 'claude-haiku', name: 'Claude · Haiku (Neueste)', mitAufwand: true },
  { wert: 'ollama-lokal', name: 'Ollama · lokales Modell', mitAufwand: false },
]

/**
 * Der Katalog der Zugänge, aus denen ein Profil wählt (Owner 19.12.2026: „zum Beispiel Canva oder Versal, wenn ich Lust habe, oder da gibt es ja zig Sachen“, Sprachdiktat für Vercel; „Wären ja dann auch in so einem Dropdown“). Im Harness steht
 * die Liste im Register `harness-core/accounts/register.json` (am 19.12.2026 gemessen: 21 Zugänge von Kommandozeilen, davon u. a. gh, claude, vercel, supabase, rootwork, stripe, netlify); dazu kommen
 * Verbindungen ohne Kommandozeile wie Canva. Hier ein Ausschnitt mit Namen von Konten, nie ein Wert. Ein neuer Zugang ist ein neuer Eintrag im Register, kein neuer Code im Mod.
 */
export const ZUGAENGE: readonly Zugang[] = [
  { id: 'github', name: 'GitHub', konten: ['coastcoder439', 'lpoesken-agent-wee', 'wee-agent'] },
  { id: 'supabase', name: 'Supabase', konten: ['Konto privat', 'Konto Firma'] },
  { id: 'claude', name: 'Claude', konten: ['Abo privat', 'Jahres-Zugang Firma'] },
  { id: 'apis', name: 'APIs', konten: ['Schlüssel privat', 'Schlüssel Firma'] },
  { id: 'vercel', name: 'Vercel', konten: ['Team privat', 'Team Firma'] },
  { id: 'rootwork', name: 'Rootwork', konten: ['privat-rootwork', 'wee-rootwork'] },
  { id: 'google', name: 'Google Workspace', konten: ['Konto privat', 'Konto Firma'] },
  { id: 'canva', name: 'Canva', konten: ['Konto privat'] },
  { id: 'stripe', name: 'Stripe', konten: ['Konto Firma'] },
  { id: 'netlify', name: 'Netlify', konten: ['Konto privat'] },
]

/** Der Zugang, der den Harness mit Rootwork verbindet (Register: „rootwork (Lese- und Verbindungstoken)“). Hat das geltende Profil ihn mit einem Konto, ist Rootwork verbunden. */
export const ROOTWORK_ZUGANG = 'rootwork'

const profile: Profil[] = [
  {
    id: 'privat',
    name: 'Privat',
    dienste: {
      github: { konto: 'coastcoder439', zustand: 'angemeldet' },
      supabase: { konto: 'Konto privat', zustand: 'angemeldet' },
      claude: { konto: 'Abo privat', zustand: 'angemeldet' },
      apis: { konto: 'Schlüssel privat', zustand: 'fehlt' },
      vercel: { konto: 'Team privat', zustand: 'angemeldet' },
      canva: { konto: 'Konto privat', zustand: 'angemeldet' },
    },
  },
  {
    id: 'firma',
    name: 'Firma',
    dienste: {
      github: { konto: 'lpoesken-agent-wee', zustand: 'angemeldet' },
      supabase: { konto: 'Konto Firma', zustand: 'angemeldet' },
      claude: { konto: 'Jahres-Zugang Firma', zustand: 'laeuftAb' },
      apis: { konto: 'Schlüssel Firma', zustand: 'angemeldet' },
      vercel: { konto: 'Team Firma', zustand: 'angemeldet' },
      rootwork: { konto: 'wee-rootwork', zustand: 'angemeldet' },
    },
  },
  {
    id: 'agent',
    name: 'Agent (nur lesen)',
    dienste: {
      github: { konto: 'wee-agent', zustand: 'angemeldet' },
      supabase: { konto: null, zustand: 'fehlt' },
      claude: { konto: 'Abo privat', zustand: 'angemeldet' },
      apis: { konto: null, zustand: 'fehlt' },
    },
  },
]

/**
 * Projekte, die der Harness noch nicht eingelesen hat, mit dem, was ein Import anlegen würde (Entscheidung 22: „ein Import-Skill für Projekte, der Roadmap, Karten und die Arbeitspakete
 * der Karten anlegt und sauber einsortiert“; Owner 19.12.2026: „Projekte importieren würde ich mal gerne dann sehen, was passiert“). Ausgedacht, in der Form der Vorschau des alten
 * Importers (`node harness-core/importer/cli.mjs vorschau <pfad>`: je Quelle Titel, Plan, Hinweise, am Ende die Zusammenfassung).
 */
export const IMPORT_QUELLEN: readonly ImportQuelle[] = [
  {
    id: 'wee-business-plan',
    name: 'wee-business-plan',
    phasen: ['Grundlagen', 'Finanzplan', 'Veröffentlichung'],
    karten: [
      { titel: 'Zielgruppen beschreiben', phase: 'Grundlagen', vorschlag: null, planpunkte: 4, status: 'neu', hinweis: null },
      { titel: 'Kostenplan aufstellen', phase: 'Finanzplan', vorschlag: null, planpunkte: 6, status: 'neu', hinweis: null },
      { titel: 'Spendenziele festlegen', phase: null, vorschlag: 'Finanzplan', planpunkte: 3, status: 'neu', hinweis: null },
      { titel: 'Kurzfassung für die Webseite', phase: 'Veröffentlichung', vorschlag: null, planpunkte: 2, status: 'schonDa', hinweis: null },
      { titel: 'Anhang mit Zahlen', phase: null, vorschlag: null, planpunkte: 0, status: 'fehler', hinweis: 'Kein Auftrag in der Quelle gefunden' },
    ],
  },
  {
    id: 'bible-story-map',
    name: 'bible-story-map',
    phasen: ['Karte', 'Geschichten'],
    karten: [
      { titel: 'Ansicht Geschichte', phase: 'Karte', vorschlag: null, planpunkte: 5, status: 'neu', hinweis: null },
      { titel: 'Ansicht Ursprung', phase: null, vorschlag: 'Karte', planpunkte: 4, status: 'neu', hinweis: null },
      { titel: 'Geschichten einlesen', phase: 'Geschichten', vorschlag: null, planpunkte: 3, status: 'schonDa', hinweis: null },
    ],
  },
]

const leer = (): Record<Agententyp, AgentenWahl> => ({
  orchestrator: { modell: null, aufwand: null },
  planer: { modell: null, aufwand: null },
  bauer: { modell: null, aufwand: null },
  pruefer: { modell: null, aufwand: null },
  tester: { modell: null, aufwand: null },
})
const leerEbene = (): Ebenenwerte => ({ arbeitsweg: null, profil: null, agenten: leer() })

/**
 * Die Anfangswerte: auf der Ebene Harness steht überall ein Wert (Modell und Aufwand nach den Regeln der Werkbank: Orchestrator Opus, Bauer und Prüfer Sonnet
 * auf Extra hoch, Tester ein günstigeres Modell, Entscheidung 20); auf Projekt und Sitzung stehen nur einzelne Werte, damit die Vererbung („von oben“) zu sehen ist.
 */
export const START_WERTE: Werte = {
  harness: {
    arbeitsweg: 'allgemein',
    profil: 'privat',
    agenten: {
      orchestrator: { modell: 'claude-opus', aufwand: 'high' },
      planer: { modell: 'claude-opus', aufwand: 'high' },
      bauer: { modell: 'claude-sonnet', aufwand: 'xhigh' },
      pruefer: { modell: 'claude-sonnet', aufwand: 'xhigh' },
      tester: { modell: 'claude-haiku', aufwand: 'medium' },
    },
  },
  projekte: {
    'rootwork-harness-mod': { ...leerEbene(), arbeitsweg: 'direkt', agenten: { ...leer(), bauer: { modell: null, aufwand: 'high' } } },
    // Das Projekt rootwork nimmt das Profil „Firma“, das den Zugang Rootwork hat: seine Karten öffnen in Rootwork; die der anderen Projekte in der Roadmap des Harness.
    rootwork: { ...leerEbene(), arbeitsweg: 'software', profil: 'firma' },
    'wl-bikerental': leerEbene(),
    'star-citizen-mod': leerEbene(),
    'bible-story-map': leerEbene(),
  },
  sitzungen: {
    'frontend-sitzung': leerEbene(),
    'harness-orchestrator': leerEbene(),
    bankabgleich: { ...leerEbene(), profil: 'firma' },
    'fundraising-board': leerEbene(),
    'wl-orchestrator': { ...leerEbene(), profil: 'firma' },
    'sc-orchestrator': leerEbene(),
  },
  profile,
  untergrenzeGb: 4,
  sperren: { loeschschutz: 'sperre', zugangsdaten: 'sperre', datenschutz: 'sperre', freigabe: 'sperre', arbeitsweg: 'hinweis' },
  aktualisierung: 'handarbeit',
}
