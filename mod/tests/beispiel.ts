// Die Beispieldaten der Tests, in der Form der echten Befehle (`fenster lokal`, `fenster karten`; types/index.d.ts). Alles ist ausgedacht: Namen, Karten, Konten, Zahlen und Adressen
// (`.example` führt nirgendwohin).
import { defaults } from '../core/lib/defaults.mjs'
import { harnessFelder } from '../core/lib/felder.mjs'
import type { AgentenWahl, Agententyp, Ebenenwerte, Karte, Lokal } from '../types'

export const SITZUNG = 'diese-sitzung'
export const ROADMAP = 'https://claude.ai/artifact/BEISPIEL'
export const ROOTWORK = 'https://rootwork.example/'
/** Die Roadmap auf diesem Rechner, wie `roadmap zeigen` sie nennt. */
export const ANSICHT = 'file:///C:/harness/runtime/roadmap/ansicht.html?stand=1'
export const AUFTRAG = 'Sichere jetzt deine Arbeit: committe nur die Dateien dieser Sitzung und lade nichts hoch.'

const wahl = (modell: string | null, aufwand: AgentenWahl['aufwand']): AgentenWahl => ({ modell, aufwand })
export const leer = (): Record<Agententyp, AgentenWahl> => ({ orchestrator: wahl(null, null), planer: wahl(null, null), bauer: wahl(null, null), pruefer: wahl(null, null), tester: wahl(null, null) })
export const leereEbene = (teil: Partial<Ebenenwerte> = {}): Ebenenwerte => ({ arbeitsweg: null, profil: null, ready: null, readyAus: null, zweigeHochladen: null, kartenInRootwork: null, nachMain: null, liveStellen: null, datenbankNetz: null, geldZugaenge: null, modelRouter: null, antwortform: null, karteLesen: null, rueckmeldung: null, subagenten: null, uhrMinuten: null, stillMinuten: null, anstoesse: null, autoModus: null, fragenSelbst: null, archivierenSelbst: null, laufart: null, volumenGrenze: null, gegenpruefung: null, pruefSchwelle: null, agenten: leer(), ...teil })

const CLAUDE = ['opus', 'sonnet', 'haiku'].map(f => ({
  wert: `claude-${f}`,
  name: `Claude · ${f.charAt(0).toUpperCase()}${f.slice(1)} (Neueste)`,
  mitAufwand: true,
  typen: ['orchestrator', 'planer', 'bauer', 'pruefer', 'tester'] as const,
}))

/** Die oberste Ebene: so steht sie ohne Profil und an jedem Profil. */
const oben = (): Ebenenwerte => ({
  arbeitsweg: 'erweitert',
  profil: 'privat',
  ready: 'herkunft',
  readyAus: ['Backlog', 'Ready', 'Blocked'],
  zweigeHochladen: false,
  kartenInRootwork: false,
  nachMain: false,
  liveStellen: false,
  datenbankNetz: false,
  geldZugaenge: false,
  modelRouter: null,
  antwortform: true,
  karteLesen: true,
  rueckmeldung: true,
  subagenten: false,
  uhrMinuten: 15,
  stillMinuten: 30,
  anstoesse: 3,
  autoModus: false,
  fragenSelbst: null,
  archivierenSelbst: null,
  laufart: 'workflow',
  volumenGrenze: 95,
  gegenpruefung: 'non-trivial',
  pruefSchwelle: 70,
  agenten: {
    orchestrator: wahl('claude-opus', 'medium'),
    planer: wahl('claude-opus', 'medium'),
    bauer: { ...wahl('claude-sonnet', 'xhigh'), leicht: 'claude-haiku', schwer: 'claude-opus' },
    pruefer: wahl('claude-haiku', 'xhigh'),
    tester: wahl('claude-haiku', 'medium'),
  },
})

export const LOKAL: Lokal = {
  projekt: 'rootwork-harness-mod',
  sitzung: SITZUNG,
  werte: {
    harness: oben(),
    profile: [
      { id: 'privat', name: 'Privat', werte: oben() },
      { id: 'firma', name: 'Firma', werte: oben() },
      { id: 'agent', name: 'Agent', werte: oben() },
    ],
    projekte: {
      'rootwork-harness-mod': leereEbene({ arbeitsweg: 'einfach', agenten: { ...leer(), bauer: wahl(null, 'high') } }),
      // Das Projekt rootwork nimmt das Profil „Firma“, das den Zugang Rootwork hat, und sein Board ist dort angebunden.
      rootwork: leereEbene({ arbeitsweg: 'software', profil: 'firma', kartenInRootwork: true }),
    },
    sitzungen: { bankabgleich: { ...leereEbene(), projekt: 'rootwork' } },
    untergrenzeGb: 4,
    sperren: { loeschschutz: 'sperre', zugangsdaten: 'sperre', datenschutz: 'sperre', arbeitsweg: 'sperre' },
    aktualisierung: 'handarbeit',
    hinweise: { dateien: 8, minuten: 120, namen: 3 },
    anmeldungWarnTage: 30,
    board: { zustaendige: [], gleichzeitig: 3, runden: 3 },
    live: { taktSekunden: 60, hoechstens: 12 },
    modellEinsetzen: 'gestartete',
    startfrage: true,
    fristen: { befehlSek: 60, langSek: 600, softwareSek: 600 },
    aussehen: {
      farben: { grau: '#8a8a8a', gelb: '#fbb315', gruen: '#3f9c60', rot: '#e5534b' },
      symbole: {},
      durchsicht: { flaeche: 12, feld: 32, hinweis: 16 },
      mindestbreiten: { kachel: 22, feld: 30, karte: 44, umschalter: 36 },
      beschriftungApp: false,
      beschriftungTerminal: true,
    },
  },
  // Die echte Liste der Einstellungen, mit ihren mitgelieferten Werten.
  felder: harnessFelder(defaults()),
  grenzen: {
    'hinweise.dateien': { von: 1, bis: 1000 },
    'hinweise.minuten': { von: 1, bis: 10080 },
    anmeldungWarnTage: { von: 1, bis: 365 },
    untergrenzeGb: { von: 1, bis: 64 },
    'board.gleichzeitig': { von: 1, bis: 20 },
    'board.runden': { von: 1, bis: 20 },
  },
  profile: [
    {
      id: 'privat',
      name: 'Privat',
      dienste: {
        github: { konto: 'person', zustand: 'angemeldet', anmelden: 'harness' },
        claude: { konto: 'person', zustand: 'angemeldet', anmelden: 'claude' },
        vercel: { konto: 'person', zustand: 'fehlt', anmelden: 'anleitung' },
      },
    },
    {
      id: 'firma',
      name: 'Firma',
      dienste: {
        github: { konto: 'firma', zustand: 'laeuftAb', anmelden: 'harness' },
        rootwork: { konto: ROOTWORK, zustand: 'angemeldet', anmelden: 'adresse' },
      },
    },
    { id: 'agent', name: 'Agent', dienste: {} },
  ],
  zugaenge: [
    { id: 'github', name: 'GitHub', anmelden: 'harness', konten: ['person', 'firma'], namen: { person: 'beispiel-person' } },
    { id: 'claude', name: 'Claude', anmelden: 'claude', konten: [], namen: {} },
    { id: 'vercel', name: 'Vercel', anmelden: 'anleitung', konten: ['person', 'firma'], namen: {} },
    { id: 'rootwork', name: 'Rootwork', anmelden: 'adresse', konten: [], namen: {} },
    { id: 'canva', name: 'Canva', anmelden: 'anleitung', konten: ['person'], namen: {} },
  ],
  nichtWaehlbar: [{ id: 'shopify', name: 'Shopify', grund: 'Die Anmeldung lässt sich nicht in den Harness-Ordner legen.' }],
  anmeldungen: [
    {
      konto: 'person',
      dienste: [
        { id: 'github', text: 'GitHub (beispiel-person)' },
        { id: 'claude', text: 'Claude' },
      ],
    },
    { konto: 'verein', dienste: [{ id: 'github', text: 'GitHub (beispiel-verein)' }] },
  ],
  projekte: [
    { id: 'rootwork-harness-mod', name: 'rootwork-harness-mod' },
    { id: 'rootwork', name: 'rootwork' },
  ],
  nichtEingetragen: [{ id: 'wee-business-plan', ordner: 'C:\\harness\\user-projects\\wee-business-plan' }],
  sitzungen: [
    { id: SITZUNG, name: 'Diese Sitzung', projekt: 'rootwork-harness-mod', agententyp: 'bauer' },
    { id: 'bankabgleich', name: 'Bankabgleich', projekt: 'rootwork', agententyp: 'orchestrator', karte: 66, seit: Date.UTC(2026, 11, 18, 7, 5) },
  ],
  karte: { nummer: 12, titel: 'Frontend-Prototyp des Plugins', projekt: 'rootwork-harness-mod', weg: 'einfach', adresse: { rootwork: `${ROOTWORK}#/projects?karte=karte-12`, roadmap: ROADMAP } },
  anhalten: { an: false },
  uhr: null,
  start: { fragen: false, art: 'bestehend', projekt: 'rootwork-harness-mod', projekte: ['rootwork-harness-mod', 'rootwork'] },
  kartenHinweis: null,
  fassung: { installiert: '0.2.0', neuester: '0.2.1', neuer: true, fehler: null, geprueft: '2026-12-18T11:00:00.000Z' },
  selbstpruefung: [],
  speicher: { freeGb: 3.6, totalGb: 31.66 },
  repo: { name: 'rootwork-harness-mod', zweig: 'main', ungesichert: 3 },
  hinweise: [
    { art: 'ungesichert', grund: '3 Dateien nicht gesichert', satz: 'Ungesicherte Arbeit: a.ts, b.ts, c.ts sind noch nicht gesichert.' },
    { art: 'fremdmaterial', grund: '2 Funde im Benutzerordner', satz: 'Im Benutzerordner liegt Fremdmaterial: 2 eigene Regeln, sie gehören nicht zum Harness.' },
  ],
  modelle: [
    ...CLAUDE,
    { wert: 'ollama', name: 'Lokal (Ollama): kein Modell installiert', mitAufwand: false, typen: [], grund: 'Lade in Ollama ein Modell herunter, dann steht es hier zur Wahl.' },
  ],
  gesperrt: { orchestrator: 'Der Orchestrator ist deine eigene Sitzung in der App; dort wählst du das Modell.', pruefer: 'Prüfungen laufen nur mit Haiku.' },
  quellen: [
    { id: 'wee-business-plan', name: 'wee-business-plan', phasen: [], karten: [] },
    { id: 'bible-story-map', name: 'bible-story-map', phasen: [], karten: [] },
  ],
  roadmap: ROADMAP,
  alterHarness: false,
  umstellen: 'node "C:/harness/cli.mjs" umstellung einschalten',
  meldungen: [],
}

const adresse = (n: number): Karte['adresse'] => ({ rootwork: `${ROOTWORK}#/projects?karte=karte-${n}`, roadmap: ROADMAP })

export const KARTEN: Karte[] = [
  {
    nummer: 12,
    titel: 'Frontend-Prototyp des Plugins',
    projekt: 'rootwork-harness-mod',
    weg: 'einfach',
    spalte: 'Building',
    agententyp: null,
    plan: [
      { text: 'Vorlagen lesen', stand: 'erledigt' },
      { text: 'Mod bauen', stand: 'laeuft' },
      { text: 'Prüfen', stand: 'offen' },
    ],
    kommentare: [
      { sitzung: 'Frontend-Sitzung', zeit: 'vor 4 Min', text: 'Einstellungen stehen; Profile folgen.' },
      { sitzung: 'Harness-Orchestrator', zeit: 'vor 2 Std', text: 'Die Entscheidungen gelten.' },
    ],
    adresse: adresse(12),
  },
  {
    nummer: 66,
    titel: 'Import: Partner-Termine',
    projekt: 'rootwork',
    weg: 'erweitert',
    spalte: 'Building',
    agententyp: 'bauer',
    plan: [
      { text: 'Quelle festlegen', stand: 'erledigt' },
      { text: 'Import schreiben', stand: 'laeuft' },
    ],
    kommentare: [],
    adresse: adresse(66),
  },
]

/** Die Vorschau eines Imports, wie `import vorschau` sie liefert. */
export const VORSCHAU = {
  id: 'wee-business-plan',
  name: 'wee-business-plan',
  phasen: ['Grundlagen', 'Finanzplan'],
  karten: [
    { titel: 'Zielgruppen beschreiben', phase: 'Grundlagen', vorschlag: null, planpunkte: 4, status: 'neu', hinweis: null },
    { titel: 'Spendenziele festlegen', phase: null, vorschlag: 'Finanzplan', planpunkte: 3, status: 'neu', hinweis: null },
    { titel: 'Kurzfassung', phase: 'Grundlagen', vorschlag: null, planpunkte: 1, status: 'schonDa', hinweis: null },
    { titel: 'Anhang', phase: null, vorschlag: null, planpunkte: 0, status: 'fehler', hinweis: 'Kein Auftrag in der Quelle gefunden' },
  ],
}
