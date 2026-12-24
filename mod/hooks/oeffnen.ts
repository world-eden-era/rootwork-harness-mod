// Öffnet, was hinter „öffnen“ steht, in der Claude-App selbst: im Browser-Fenster rechts, an der Stelle des Mod-Fensters, gleich beim richtigen Projekt und bei der richtigen Karte (Owner
// 21.12.2026: „ja aber der öffnet den artefakt im browser extern nicht intern, lieber intern“; „und es soll immer DIREKT das passende projekt geöffnet sein egal ob mit oder ohne rootwork“;
// 24.12.2026: „Das sollte innerhalb von Claude rechts neben der Plugin-Seite im internen Browser geöffnet werden. Warum müssen wir uns dafür anmelden?“). Das Element Link öffnet im Browser
// außerhalb der App, darum sind es Knöpfe.
// Roadmap: `harness roadmap zeigen` schreibt sie als Datei auf diesen Rechner und nennt ihre Adresse; eine Anmeldung braucht sie nicht. Rootwork, wenn es für das Projekt verbunden ist: Eine
// Karte hat dort einen festen Link, ein Projekt ebenso (`#/projects?projekt=<Name>`).
import type { EngineInterface } from 'claude-code'

import type { Lokal } from '../types'
import { verbindungFuer } from './erbe'
import { befehl } from './harness'
import { FENSTER_ID } from './kennung'
import { W } from './woerter'
import { setzeMeldung } from './zustand'

/** Was geöffnet werden soll: ein Projekt (null: alle), darin eine Karte; `adresse` ist der feste Link der Karte in Rootwork, falls bekannt. */
export type Wunsch = { projekt: string | null; nummer?: number; adresse?: string }

const rootworkSeite = (adresse: string, projekt: string | null): string => (projekt === null ? adresse : `${adresse.replace(/\/+$/, '')}/#/projects?projekt=${encodeURIComponent(projekt)}`)

const abgelehnt = (antwort: { deny?: string; isError?: boolean }): boolean => antwort.deny !== undefined || antwort.isError === true

/** Ein Satz dort, wo der Mensch gerade hinsieht: oben im offenen Fenster, sonst als kurze Meldung. Wirft nie. */
async function sage($: EngineInterface, satz: string): Promise<void> {
  try {
    if ((await $.ui.panes()).some(p => p.id === FENSTER_ID)) await setzeMeldung($, satz)
    else $.ui.toast(satz)
  } catch {
    // Der Mod stört die Sitzung nie.
  }
}

/** Eine Adresse so, wie die App ihre Reiter nennt: bei einer Datei ihr Pfad, sonst nur Protokoll und Rechner. */
const ort = (adresse: string): string => (adresse.startsWith('file:') ? decodeURI(adresse.replace(/[?#].*$/, '')) : new URL(adresse).origin)

/**
 * Wählt im Browser-Fenster den Reiter mit dieser Seite: Eine neue Seite öffnet die App hinter dem Reiter, der dort gerade vorne ist (gemessen am 24.12.2026 mit zwei Dateien), und der Mensch
 * sähe eine andere als die, auf die er geklickt hat. Ist sie schon vorne, bleibt es dabei.
 */
async function waehleSeite($: EngineInterface, adresse: string): Promise<void> {
  const { text = '' } = await $.tool.call({ tool: 'mcp__Claude_Browser__tabs_context' })
  // Hinter den Angaben steht noch ein Satz, ob das Fenster zu sehen ist.
  const { tabs } = JSON.parse(text.slice(0, text.lastIndexOf('}') + 1)) as { tabs: { tabId: string; origin: string; isActive: boolean }[] }
  const passend = tabs.filter(t => ort(t.origin) === ort(adresse))
  const letzter = passend.at(-1)
  if (letzter !== undefined && !passend.some(t => t.isActive)) await $.tool.call({ tool: 'mcp__Claude_Browser__tabs_select', tabId: letzter.tabId })
}

/**
 * Holt die eben geöffnete Seite nach vorne. Die App schiebt nichts vor den Reiter, in dem gerade geklickt wurde: Die Seite lag hinter dem Mod-Fenster, und es sah aus, als passiere nichts
 * (Owner 21.12.2026: „da kommt gar nix mehr“). Darum macht das Fenster Platz; der Knopf „Mod“ über dem Chat holt es zurück. Wirft nie.
 */
async function nachVorne($: EngineInterface, adresse: string): Promise<void> {
  try {
    await waehleSeite($, adresse)
  } catch {
    // Diese Fassung der App nennt ihre Reiter nicht so; die Seite ist offen, nur vielleicht nicht der vorderste.
  }
  try {
    await setzeMeldung($, null)
    await $.ui.close({ id: FENSTER_ID })
    await $.tool.call({ tool: 'mcp__ccd_view__show_pane', pane: 'preview' })
  } catch {
    // Die Seite ist offen; bleibt sie hinten, zeigt ihr Reiter sie.
  }
}

/** Öffnet eine Seite im Browser-Fenster der App und gibt zurück, ob es geklappt hat; wenn nicht, nennt ein Satz ihre Adresse. Wirft nie. */
export async function oeffneSeite($: EngineInterface, adresse: string): Promise<boolean> {
  try {
    if (!abgelehnt(await $.tool.call({ tool: 'mcp__Claude_Browser__preview_start', url: adresse }))) {
      await nachVorne($, adresse)
      return true
    }
  } catch {
    // Die App hat hier kein Browser-Fenster, zum Beispiel auf dem Terminal.
  }
  await sage($, W.oeffnen.nicht(adresse))
  return false
}

let laedt = false

/** Baut die Ansicht der Roadmap frisch und öffnet sie; jeder Klick lädt neu. Ein zweiter Klick, während sie noch lädt, tut nichts. Wirft nie. */
async function zeigeRoadmap($: EngineInterface, { projekt, nummer }: Wunsch): Promise<void> {
  if (laedt) return
  laedt = true
  try {
    await sage($, W.oeffnen.laedt)
    const antwort = await befehl($, ['roadmap', 'zeigen', ...(projekt === null ? [] : ['--projekt', projekt]), ...(nummer === undefined ? [] : ['--karte', String(nummer)])], 'langSek')
    if (!antwort.ok) {
      await sage($, antwort.satz)
      return
    }
    // `hinweis`: was die Seite nicht zeigen kann, zum Beispiel weil GitHub nicht erreichbar ist oder die Karte dort noch nicht steht.
    const { adresse, hinweis } = antwort.daten as { adresse: string; hinweis?: string | null }
    if ((await oeffneSeite($, adresse)) && hinweis != null) $.ui.toast(hinweis)
  } finally {
    laedt = false
  }
}

/** Öffnet die Karte oder das Projekt dort, wo es steht: in Rootwork, wenn es verbunden ist, sonst in der Roadmap. Wirft nie. */
export async function oeffne($: EngineInterface, lokal: Lokal, wunsch: Wunsch): Promise<void> {
  const { adresse } = verbindungFuer(lokal, wunsch.projekt)
  if (adresse === null) await zeigeRoadmap($, wunsch)
  else await oeffneSeite($, wunsch.adresse || rootworkSeite(adresse, wunsch.projekt))
}
