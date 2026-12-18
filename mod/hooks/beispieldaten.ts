// Die Beispieldaten des Prototyps, in der Form der echten Daten (types/index.d.ts). Nichts davon kommt aus dem echten Harness: die Namen der Projekte sind die
// der Werkbank, die Karten, Kommentare, Konten und Zahlen sind ausgedacht und dienen nur dazu, dass jede Anzeige und jeder Knopf zu sehen und zu bedienen ist.
// Wo die echten Daten später herkommen und welcher Befehl beim Klick läuft, steht je Anzeige in docs/liste-anzeigen-und-knoepfe.md.
import type { Agententyp, AgentenWahl, Dienst, Ebenenwerte, Karte, Modell, Profil, Projekt, Sitzung, Werte } from '../types'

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

export const PROJEKTE: readonly Projekt[] = [
  { id: 'rootwork-harness-mod', name: 'rootwork-harness-mod' },
  { id: 'rootwork', name: 'rootwork' },
  { id: 'wl-bikerental', name: 'wl-bikerental' },
  { id: 'star-citizen-mod', name: 'star-citizen-mod' },
  { id: 'bible-story-map', name: 'bible-story-map' },
]

export const SITZUNGEN: readonly Sitzung[] = [
  { id: 'frontend-sitzung', name: 'Frontend-Sitzung', projekt: 'rootwork-harness-mod' },
  { id: 'harness-orchestrator', name: 'Harness-Orchestrator', projekt: 'rootwork-harness-mod' },
  { id: 'bankabgleich', name: 'Bankabgleich', projekt: 'rootwork' },
  { id: 'fundraising-board', name: 'Fundraising Board', projekt: 'rootwork' },
  { id: 'wl-orchestrator', name: 'WL-Orchestrator', projekt: 'wl-bikerental' },
  { id: 'sc-orchestrator', name: 'Star-Citizen-Orchestrator', projekt: 'star-citizen-mod' },
]

const adresse = (n: number): string => `https://github.com/world-eden-era/rootwork-harness-mod/issues/${n}`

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

/** Konten, die ein Profil je Dienst nehmen kann (im Harness-Ordner abgelegt, hier nur Namen, nie ein Wert). */
export const KONTEN: Readonly<Record<Dienst, readonly string[]>> = {
  github: ['coastcoder439', 'lpoesken-agent-wee', 'wee-agent'],
  supabase: ['Konto privat', 'Konto Firma'],
  claude: ['Abo privat', 'Jahres-Zugang Firma'],
  apis: ['Schlüssel privat', 'Schlüssel Firma'],
}

const profile: Profil[] = [
  {
    id: 'privat',
    name: 'Privat',
    dienste: {
      github: { konto: 'coastcoder439', zustand: 'angemeldet' },
      supabase: { konto: 'Konto privat', zustand: 'angemeldet' },
      claude: { konto: 'Abo privat', zustand: 'angemeldet' },
      apis: { konto: 'Schlüssel privat', zustand: 'fehlt' },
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
    rootwork: { ...leerEbene(), arbeitsweg: 'software' },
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
