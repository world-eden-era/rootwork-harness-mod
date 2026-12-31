// Echte Antworten des Kerns für die Tests des Fensters, nichts davon ist ausgedacht: tests/window-kern.test.mjs führt dieselben Befehle in einem eingerichteten Harness aus und wird rot,
// sobald der Kern anders antwortet. Zeiten, Ordner und Adressen stehen fest.
import type { Lokal } from '../types'
import type { Antwort } from './welt'

type Stand = Pick<Lokal, 'fassung' | 'selbstpruefung' | 'hinweise' | 'profile' | 'zugaenge'>

export const KERN: { anfang: Stand; antworten: Record<string, Antwort>; danach: Stand; gescheitert: Pick<Stand, 'fassung'> } = {
  anfang: {
    fassung: { installiert: '0.2.0', neuester: '0.2.0', neuer: false, art: 'handarbeit', geprueft: null, aktualisiert: null, fehler: null },
    selbstpruefung: [
      {
        id: 'git-name-person',
        stufe: 'fehler',
        satz: 'Git hat für das Konto person noch keinen Eintrag für Name und E-Mail. Bis dahin kann Windows beim Hochladen ein Anmeldefenster öffnen.',
        tun: 'node "C:/harness/.rootwork-harness/plugin/rootwork-harness/core/cli.mjs" rechner anschliessen --git-name "<Name>" --git-email "<Adresse>"',
      },
      {
        id: 'rootwork-adresse',
        stufe: 'hinweis',
        satz: 'Die Adresse von Rootwork fehlt.',
        tun: 'node "C:/harness/.rootwork-harness/plugin/rootwork-harness/core/cli.mjs" rechner anschliessen --rootwork "<Adresse>"',
      },
    ],
    hinweise: [
      {
        art: 'fremdmaterial',
        grund: '1 Fund im Benutzerordner',
        satz: 'Im Benutzerordner liegt Fremdmaterial, das nicht zum Harness gehört: ~/.claude/skills: fremde Skills fremd.',
        namen: ['~/.claude/skills: fremde Skills fremd'],
        weitere: 0,
        funde: [{ satz: '~/.claude/skills: fremde Skills fremd', ordner: 'C:/Users/beispiel/.claude/skills' }],
      },
    ],
    profile: [
      { id: 'kunde', name: 'Kunde', dienste: { vercel: { konto: 'kunde', zustand: 'laeuftAb', anmelden: 'anleitung', grund: null, tage: -2, wem: null } } },
      {
        id: 'person',
        name: 'Person',
        dienste: {
          github: {
            konto: 'person',
            zustand: 'angemeldet',
            anmelden: 'harness',
            grund: null,
            wem: 'beispiel-person',
          },
          claude: { konto: 'person', zustand: 'angemeldet', anmelden: 'anleitung', grund: null, wem: null },
          vercel: { konto: 'person', zustand: 'laeuftAb', anmelden: 'anleitung', grund: null, tage: 5, wem: null },
        },
      },
      {
        id: 'firma',
        name: 'Firma',
        dienste: {
          github: { konto: null, zustand: 'fehlt', anmelden: 'harness', grund: 'Die Anmeldung wurde im Browser abgelehnt; nichts wurde geschrieben.' },
          vercel: { konto: 'kunde', zustand: 'laeuftAb', anmelden: 'anleitung', grund: null, tage: -2, wem: null },
        },
      },
    ],
    zugaenge: [
      { id: 'github', name: 'GitHub', anmelden: 'harness', konten: ['person', 'kunde'], namen: { person: 'beispiel-person' } },
      { id: 'claude', name: 'Claude', anmelden: 'anleitung', konten: ['person', 'kunde'], namen: {} },
      { id: 'vercel', name: 'Vercel', anmelden: 'anleitung', konten: ['person', 'kunde'], namen: {} },
    ],
  },
  antworten: {
    'konto login github --neues-konto Meine Firma --profil firma': {
      ok: true,
      satz: 'GitHub ist noch nicht angemeldet. Öffne https://github.example/login/device und gib den Code ABCD-1234 ein. Der Harness wartet bis 14:05 Uhr; sobald du im Browser zugestimmt hast, gilt die Anmeldung für das Konto meine-firma und im Profil „Firma“.',
      daten: {
        dienst: 'github',
        konto: 'meine-firma',
        seit: '2026-12-18T11:00:00.000Z',
        stand: 'wartet',
        adresse: 'https://github.example/login/device',
        code: 'ABCD-1234',
        bis: '2026-12-18T11:00:00.000Z',
        warten: 'harness konto warten github --konto meine-firma',
      },
    },
    'konto warten github --konto meine-firma': {
      ok: true,
      satz: 'Angemeldet als beispiel-firma. Noch offen: Git hat für das Konto meine-firma noch keinen Eintrag für Name und E-Mail. Bis dahin kann Windows beim Hochladen ein Anmeldefenster öffnen. Git hat für das Konto person noch keinen Eintrag für Name und E-Mail. Bis dahin kann Windows beim Hochladen ein Anmeldefenster öffnen. Was zu tun ist, sagt: harness rechner pruefen.',
      daten: {
        dienst: 'github',
        konto: 'meine-firma',
        seit: '2026-12-18T11:00:00.000Z',
        stand: 'fertig',
        name: 'beispiel-firma',
        satz: 'Angemeldet als beispiel-firma. Noch offen: Git hat für das Konto meine-firma noch keinen Eintrag für Name und E-Mail. Bis dahin kann Windows beim Hochladen ein Anmeldefenster öffnen. Git hat für das Konto person noch keinen Eintrag für Name und E-Mail. Bis dahin kann Windows beim Hochladen ein Anmeldefenster öffnen. Was zu tun ist, sagt: harness rechner pruefen.',
      },
    },
    'konto login vercel --konto kunde': {
      ok: true,
      satz: 'Vercel meldest du selbst im Terminal an (Konto kunde).',
      daten: {
        dienst: 'vercel',
        konto: 'kunde',
        stand: 'terminal',
        zeilen: [
          'Gibt es auf diesem Rechner schon eine Anmeldung: node "C:/harness/.rootwork-harness/plugin/rootwork-harness/core/cli.mjs" konto uebernehmen --konto kunde --clis vercel --von vercel=<Konfigurationsordner> (ohne --von nennt der Befehl nur die früheren Orte; danach die Anmeldung nur noch in diesem Konto benutzen)',
          'Sonst: node "C:/harness/.rootwork-harness/plugin/rootwork-harness/core/cli.mjs" konto run --konto kunde --anmelden -- vercel login',
          '(harness konto run setzt --global-config C:/harness/.accounts/kunde/vercel; VERCEL_TOKEN gehört nie in den env-Block)',
        ],
      },
    },
    'repo so-lassen': { ok: true, satz: 'Ein Fund bleibt, wie er ist. Der Harness meldet sich erst wieder, wenn etwas dazukommt.' },
    'rechner anschliessen --git-name Erika Muster --git-email erika@example.invalid': {
      ok: true,
      satz: 'Git-Angaben für das Konto person: Erika Muster, erika@example.invalid. Anmeldungen angeschlossen: Konto person. Die Selbstprüfung hat 2 Fehler gefunden. Dazu kommen 3 Hinweise.',
    },
    'rechner anschliessen --rootwork https://rootwork.example/': { ok: true, satz: 'Adresse von Rootwork eingetragen: https://rootwork.example/. Die Selbstprüfung hat 2 Fehler gefunden.' },
  },
  danach: {
    fassung: {
      installiert: '0.2.0',
      neuester: '0.2.0',
      neuer: false,
      art: 'handarbeit',
      geprueft: '2026-12-18T11:00:00.000Z',
      aktualisiert: null,
      fehler: null,
    },
    selbstpruefung: [],
    hinweise: [],
    profile: [
      { id: 'kunde', name: 'Kunde', zweckOffen: true, dienste: { vercel: { konto: 'kunde', zustand: 'laeuftAb', anmelden: 'anleitung', grund: null, tage: -2, wem: null } } },
      {
        id: 'person',
        name: 'Person',
        zweckOffen: true,
        dienste: {
          github: {
            konto: 'person',
            zustand: 'angemeldet',
            anmelden: 'harness',
            grund: null,
            wem: 'beispiel-person',
          },
          claude: { konto: 'person', zustand: 'angemeldet', anmelden: 'anleitung', grund: null, wem: null },
          vercel: { konto: 'person', zustand: 'laeuftAb', anmelden: 'anleitung', grund: null, tage: 5, wem: null },
          rootwork: { konto: 'https://rootwork.example/', zustand: 'angemeldet', anmelden: 'adresse', wem: null },
        },
      },
      {
        id: 'firma',
        name: 'Firma',
        dienste: {
          github: { konto: 'meine-firma', zustand: 'angemeldet', anmelden: 'harness', grund: null, wem: 'beispiel-firma' },
          vercel: { konto: 'kunde', zustand: 'laeuftAb', anmelden: 'anleitung', grund: null, tage: -2, wem: null },
        },
      },
    ],
    zugaenge: [
      {
        id: 'github',
        name: 'GitHub',
        anmelden: 'harness',
        konten: ['person', 'kunde', 'meine-firma'],
        namen: { person: 'beispiel-person', 'meine-firma': 'beispiel-firma' },
      },
      { id: 'claude', name: 'Claude', anmelden: 'anleitung', konten: ['person', 'kunde', 'meine-firma'], namen: {} },
      { id: 'vercel', name: 'Vercel', anmelden: 'anleitung', konten: ['person', 'kunde', 'meine-firma'], namen: {} },
    ],
  },
  gescheitert: {
    fassung: {
      installiert: '0.2.0',
      neuester: '0.2.0',
      neuer: false,
      art: 'handarbeit',
      geprueft: null,
      aktualisiert: null,
      fehler: "Die neueste Fassung ließ sich nicht holen: Git meldet „'C:/quelle' does not appear to be a git repository“.",
    },
  },
}
