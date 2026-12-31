// Der Weg vom Fenster zum Harness: jeder Knopf und jedes Feld startet denselben Befehl wie eine Sitzung oder ein Mensch im Terminal (core/cli.mjs), mit dem Zeichen „aus dem Fenster“
// (ROOTWORK_HARNESS_FENSTER=1, damit er als Mensch gilt). Gewartet wird nie beim Zeichnen: Die Daten stehen in $.state, gelesen wird aus Ereignissen, Knöpfen und dem Takt, und der
// alte Stand bleibt stehen, bis der neue da ist. Geht ein Befehl schief, steht sein Satz oben im Fenster; startet er nicht oder braucht er zu lange, schreibt das Fenster den Satz. Lässt sich
// der Stand selbst nicht lesen, steht das in der Leiste und im Fenster, mit dem Knopf „Neu laden“.
import type { EngineInterface } from 'claude-code'

import type { Ebene, KartenStand, Lokal } from '../types'
import { boardProjekt, softwareWeg, zielDerWahl } from './erbe'
import { FENSTER_ID } from './kennung'
import { pulsPruefen } from './puls'
import { W, statuszeile } from './woerter'
import { leseKarten, leseLokal, leseReiter, leseWahl, setzeBoard, setzeKarten, setzeLokal, setzeMeldung, setzeStandFehler, setzeZweigeSatz } from './zustand'
import { neuerTakt, sichererZeitgeber, stoppeZeitgeber } from './zeitgeber'

export type Antwort = { ok: boolean; satz: string; code?: string; daten?: unknown }

/** Die Fristen, bevor die Einstellungen gelesen sind; danach gelten `fristen.*` (core/lib/defaults.mjs). */
const FRIST_SEK = { befehlSek: 60, langSek: 600, softwareSek: 600 }
type Frist = keyof typeof FRIST_SEK
/** Länger lässt die App keinen Aufruf laufen. */
const HOECHSTENS_SEK = 600

/** Startet einen Befehl des Harness und gibt seine Antwort zurück. Wirft nie. */
export async function befehl($: EngineInterface, args: readonly string[], art: Frist = 'befehlSek'): Promise<Antwort> {
  const sekunden = Math.min((await leseLokal($))?.werte.fristen[art] ?? FRIST_SEK[art], HOECHSTENS_SEK)
  try {
    const eigene = args.includes('--sitzung') ? [] : ['--sitzung', await $.session.id()]
    const lauf = await $.process.run(['node', `${$.plugin.root}/core/cli.mjs`, ...args, ...eigene, '--json'], { env: { ROOTWORK_HARNESS_FENSTER: '1' }, timeoutMs: sekunden * 1000 })
    return JSON.parse(lauf.stdout.trim().split('\n').pop() ?? '') as Antwort
  } catch {
    return { ok: false, satz: W.befehlStumm(args.slice(0, 2).join(' '), sekunden) }
  }
}

let lokalLaeuft: Promise<void> | null = null
let lokalNochmal = false

/** Liest alles ohne Netz neu (`fenster lokal`); ruft während eines Lesens noch einer, wird danach einmal mehr gelesen. */
export function ladeLokal($: EngineInterface): Promise<void> {
  if (lokalLaeuft !== null) {
    lokalNochmal = true
    return lokalLaeuft
  }
  lokalLaeuft = leseStand($).finally(() => {
    lokalLaeuft = null
  })
  return lokalLaeuft
}

async function leseStand($: EngineInterface): Promise<void> {
  do {
    lokalNochmal = false
    // Die Import-Liste dauert Sekunden; sie wird nur gelesen, wenn ihr Reiter offen ist.
    const mitImport = (await leseReiter($)) === 'harness'
    const antwort = await befehl($, ['fenster', 'lokal', ...(mitImport ? ['--mit-import'] : [])])
    await setzeStandFehler($, antwort.ok ? null : antwort.satz)
    if (!antwort.ok) continue
    const lokal = antwort.daten as Lokal
    await setzeLokal($, lokal)
    $.ui.status(lokal.repo === null ? undefined : statuszeile(lokal.repo.name, lokal.repo.zweig, lokal.repo.ungesichert))
  } while (lokalNochmal)
}

/** „Neu laden“, nachdem das Lesen gescheitert ist: Bis die Antwort da ist, steht wieder, dass gelesen wird. */
export async function neuLaden($: EngineInterface): Promise<void> {
  await setzeStandFehler($, null)
  await ladeLokal($)
}

/** Liest die Karten in Arbeit von GitHub neu; was sich nicht lesen lässt, eine Karte, ein Projekt oder alles, bleibt stehen, wie es war, mit dem Satz dazu. */
export async function ladeKarten($: EngineInterface): Promise<void> {
  const antwort = await befehl($, ['fenster', 'karten'])
  if (antwort.ok) {
    const { karten, meldungen, unlesbar } = antwort.daten as { karten: KartenStand['liste'] } & Pick<KartenStand, 'meldungen' | 'unlesbar'>
    const fehlt = (a: KartenStand['liste'][number]): boolean => unlesbar.some(u => u.projekt === a.projekt && (u.nummer ?? a.nummer) === a.nummer)
    const alte = ((await leseKarten($))?.liste ?? []).filter(a => fehlt(a) && !karten.some(k => k.projekt === a.projekt && k.nummer === a.nummer))
    await setzeKarten($, { liste: [...karten, ...alte], meldungen, unlesbar, fehler: null })
  } else {
    const alt = await leseKarten($)
    await setzeKarten($, { liste: alt?.liste ?? [], meldungen: [], unlesbar: alt?.unlesbar ?? [], fehler: antwort.satz })
  }
  await pulsPruefen($)
}

/**
 * Was der Abschnitt „Board“ von außen braucht, erst wenn er zu sehen ist: ob das Projekt ein Board hat und, auf dem Software-Weg, ob beim Hochladen eines Zweigs Prüfläufe starten.
 * Beides sind Gänge zu GitHub, darum nie beim Zeichnen und nie im Takt.
 */
export async function pruefeBoard($: EngineInterface): Promise<void> {
  if ((await leseReiter($)) !== 'einstellungen') return
  const lokal = await leseLokal($)
  if (lokal === null) return
  const ziel = zielDerWahl(lokal, await leseWahl($))
  const projekt = boardProjekt(lokal, ziel)
  if (projekt === null) return
  await Promise.all([leseBoardStand($, projekt), softwareWeg(lokal, ziel) ? leseZweigeSatz($, projekt) : undefined])
}

async function leseBoardStand($: EngineInterface, projekt: string): Promise<void> {
  const antwort = await befehl($, ['fenster', 'board', '--projekt', projekt])
  if (antwort.ok) await setzeBoard($, projekt, (antwort.daten as { hatBoard: boolean }).hatBoard)
  else await setzeMeldung($, antwort.satz)
}

// Auch ein Fehlersatz steht an der Einstellung: ohne Auskunft soll niemand einschalten, ohne das zu wissen.
async function leseZweigeSatz($: EngineInterface, projekt: string): Promise<void> {
  await setzeZweigeSatz($, projekt, (await befehl($, ['fenster', 'zweige', '--projekt', projekt])).satz)
}

/** Ein Knopf oder Feld, das etwas ändert: Satz „läuft“, Befehl, sein Satz oben, dann der neue Stand. */
export async function aendern($: EngineInterface, args: readonly string[], art: Frist = 'befehlSek'): Promise<Antwort> {
  await setzeMeldung($, W.laeuft)
  const antwort = await befehl($, args, art)
  await setzeMeldung($, antwort.satz)
  await ladeLokal($)
  return antwort
}

/** Wofür eine Einstellung gilt: die Ebene und ihr Projekt, ihre Sitzung oder ihr Profil. */
export type Stelle = { ebene: Ebene; projekt: string; sitzung: string; profil?: string }

/** Ändert eine Einstellung; `wert` null heißt „von oben“ (auf der Ebene Profil: die Vorgabe). */
export function einstellen($: EngineInterface, stelle: Stelle, feld: string, wert: string | null): Promise<Antwort> {
  // Welches Profil ohne eigene Wahl gilt, steht an keinem Profil.
  const profil = stelle.profil && feld !== 'profil' ? ['--profil', stelle.profil] : []
  const ziel = stelle.ebene === 'projekt' ? ['--projekt', stelle.projekt] : stelle.ebene === 'sitzung' ? ['--sitzung', stelle.sitzung] : profil
  return aendern($, ['einstellung', 'setzen', '--feld', feld, ...(wert === null ? ['--von-oben'] : ['--wert', wert]), '--ebene', stelle.ebene, ...ziel])
}

/** Eine Einstellung ohne Ebene: Sie gilt für alle Profile. */
export function einstellenHarness($: EngineInterface, feld: string, wert: string | null): Promise<Antwort> {
  return einstellen($, { ebene: 'profil', projekt: '', sitzung: '' }, feld, wert)
}

/** „Jetzt sichern“: der Auftrag aus `harness repo sichern` geht an die Sitzung; sie sichert nur ihre eigenen Dateien. */
export async function sichern($: EngineInterface): Promise<void> {
  const antwort = await befehl($, ['repo', 'sichern'])
  await setzeMeldung($, antwort.ok ? W.auftragGegeben : antwort.satz)
  if (antwort.ok) gibAuftrag($, (antwort.daten as { auftrag: string }).auftrag)
}

/** „Alles anhalten“ und „Weiterlaufen“: erst merkt es sich der Harness, dann hört die Sitzung, was zu tun ist. */
export async function halteAn($: EngineInterface, weiter: boolean): Promise<void> {
  const antwort = await befehl($, ['sitzung', weiter ? 'weiter' : 'anhalten'])
  await setzeMeldung($, antwort.satz)
  if (!antwort.ok) return
  await ladeLokal($)
  gibAuftrag($, (antwort.daten as { auftrag: string }).auftrag)
}

/** Gibt der Sitzung einen Auftrag, ohne zu warten: läuft gerade eine Antwort, kommt er danach. */
export function gibAuftrag($: EngineInterface, text: string): void {
  $.clock.after(0, () => reicheEin($, text))
}

async function reicheEin($: EngineInterface, text: string): Promise<void> {
  try {
    await $.prompt.submit({ text })
  } catch {
    await setzeMeldung($, W.auftragNicht(text))
  }
}

/** Zeigt den Ordner der Funde im Benutzerordner im Dateimanager (`harness fenster ordner`). */
export async function zeigeOrdner($: EngineInterface): Promise<void> {
  await setzeMeldung($, (await befehl($, ['fenster', 'ordner'])).satz)
}

/**
 * „Anmelden“: startet die Anmeldung und nennt sofort, was zu tun ist; bei einer Anleitung stehen ihre Zeilen darunter. Wartet der Harness danach auf die Zustimmung im Browser, sagt das
 * Fenster, wie es ausgegangen ist; warum eine Anmeldung zuletzt nicht geklappt hat, steht außerdem beim Zugang.
 */
export async function anmelden($: EngineInterface, dienst: string, ziel: { konto: string | null; profil: string | null; neuesKonto?: string }): Promise<Antwort> {
  await setzeMeldung($, W.laeuft)
  const konto = ziel.neuesKonto !== undefined ? ['--neues-konto', ziel.neuesKonto] : ziel.konto !== null ? ['--konto', ziel.konto] : []
  // Ein genanntes Konto steht im Profil schon; ein neues oder keines braucht es noch.
  const profil = ziel.konto === null && ziel.profil !== null ? ['--profil', ziel.profil] : []
  const antwort = await befehl($, ['konto', 'login', dienst, ...konto, ...profil])
  const daten = (antwort.daten ?? {}) as { zeilen?: string[]; konto?: string; stand?: string }
  await setzeMeldung($, [antwort.satz, ...(daten.zeilen ?? [])].join('\n'))
  await ladeLokal($)
  if (antwort.ok && daten.stand === 'wartet' && daten.konto !== undefined) $.clock.after(0, () => sageErgebnis($, dienst, daten.konto ?? ''))
  return antwort
}

async function sageErgebnis($: EngineInterface, dienst: string, konto: string): Promise<void> {
  const antwort = await befehl($, ['konto', 'warten', dienst, '--konto', konto], 'langSek')
  // Ohne Antwort in der Frist läuft die Anmeldung noch; dann steht nichts Falsches da.
  if (antwort.ok || antwort.code !== undefined) await setzeMeldung($, antwort.satz)
  await ladeLokal($)
}

const takt = neuerTakt()

/** Solange das Fenster offen ist, alle `live.taktSekunden` neu lesen. Wirft nie. */
export async function taktPruefen($: EngineInterface): Promise<void> {
  try {
    if (!(await $.ui.panes()).some(p => p.id === FENSTER_ID)) {
      stoppeZeitgeber(takt)
      return
    }
    const sekunden = (await leseLokal($))?.werte.live.taktSekunden ?? 60
    sichererZeitgeber($, takt, sekunden * 1000, () => taktSchlag($))
  } catch {
    // Der Mod stört die Sitzung nie.
  }
}

async function taktSchlag($: EngineInterface): Promise<void> {
  try {
    await taktPruefen($)
    if (takt.griff === null) return
    await Promise.all([ladeLokal($), ladeKarten($)])
  } catch {
    // Der Mod stört die Sitzung nie.
  }
}

/** Beim Öffnen des Fensters: beides frisch lesen und den Takt starten, ohne den Knopf warten zu lassen. */
export function ladeImHintergrund($: EngineInterface): void {
  $.clock.after(0, () => allesLaden($))
}

async function allesLaden($: EngineInterface): Promise<void> {
  try {
    await Promise.all([ladeLokal($), ladeKarten($)])
    await pruefeBoard($)
    await taktPruefen($)
  } catch {
    // Der Mod stört die Sitzung nie.
  }
}

/** Beim Start der Sitzung: den Stand ohne Netz lesen (Leiste und Statuszeile); steht das Fenster noch offen, auch die Karten. */
export function ladeBeimStart($: EngineInterface): void {
  $.clock.after(0, () => startLaden($))
}

async function startLaden($: EngineInterface): Promise<void> {
  try {
    if ((await $.ui.panes()).some(p => p.id === FENSTER_ID)) await allesLaden($)
    else await ladeLokal($)
  } catch {
    // Der Mod stört die Sitzung nie.
  }
}

export function taktStopp(): void {
  stoppeZeitgeber(takt)
}
