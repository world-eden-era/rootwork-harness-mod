// Öffnet, was hinter „öffnen“ steht, in der Claude-App selbst: im Browser-Fenster rechts, an der Stelle des Mod-Fensters, gleich beim richtigen Projekt und bei der richtigen Karte (Owner
// 21.12.2026: „ja aber der öffnet den artefakt im browser extern nicht intern, lieber intern“; „und es soll immer DIREKT das passende projekt geöffnet sein egal ob mit oder ohne rootwork“;
// 24.12.2026: „Das sollte innerhalb von Claude rechts neben der Plugin-Seite im internen Browser geöffnet werden. Warum müssen wir uns dafür anmelden?“). Das Element Link öffnet im Browser
// außerhalb der App, darum sind es Knöpfe.
// Roadmap: `harness roadmap zeigen` schreibt sie als Datei auf diesen Rechner und nennt ihre Adresse; eine Anmeldung braucht sie nicht. Rootwork, wenn es für das Projekt verbunden ist: Eine
// Karte hat dort einen festen Link, ein Projekt ebenso (`#/projects?projekt=<Name>`).
// Was dabei zu sagen ist, steht an dem Knopf, auf den geklickt wurde (oeffnung.tsx): Oben im Fenster sieht es niemand, der zu einer Karte weiter unten gerollt hat (Owner 25.12.2026 mit
// Bildschirmfoto: „dieser knopf geht nicht“).
import type { EngineInterface } from 'claude-code'

import type { Lokal, Oeffnung } from '../types'
import { verbindungFuer } from './erbe'
import { oeffneFenster } from './fensteroeffnen'
import { befehl } from './harness'
import { FENSTER_ID } from './kennung'
import { W } from './woerter'
import { setzeOeffnung } from './zustand'

/** Was geöffnet werden soll: ein Projekt (null: alle), darin eine Karte; `adresse` ist der feste Link der Karte in Rootwork, falls bekannt. */
export type Wunsch = { projekt: string | null; nummer?: number; adresse?: string }

type Reiter = NonNullable<Oeffnung>['reiter']

/** Der Knopf in der Leiste über dem Chat. Dort ist für eine Antwort kein Platz: Sie steht oben im Fenster, sonst als kurze Meldung. */
export const LEISTE_KNOPF = 'leiste'

/** So viele Reiter lässt die App im Browser-Fenster einer Sitzung zu; jede weitere Seite lehnt sie ab (gemessen am 25.12.2026 in der App 2.1.358). */
const REITER_GRENZE = 9

const rootworkSeite = (adresse: string, projekt: string | null): string => (projekt === null ? adresse : `${adresse.replace(/\/+$/, '')}/#/projects?projekt=${encodeURIComponent(projekt)}`)

const abgelehnt = (antwort: { deny?: string; isError?: boolean }): boolean => antwort.deny !== undefined || antwort.isError === true

/** Ein Satz am Knopf `bei`; ist das Fenster zu, als kurze Meldung. Wirft nie. */
async function sage($: EngineInterface, bei: string, satz: string, laedt = false): Promise<void> {
  try {
    if ((await $.ui.panes()).some(p => p.id === FENSTER_ID)) await setzeOeffnung($, { bei, satz, laedt, adresse: '', hinweis: null, reiter: [] })
    else $.ui.toast(satz)
  } catch {
    // Der Mod stört die Sitzung nie.
  }
}

/** Eine Adresse so, wie die App ihre Reiter nennt: bei einer Datei ihr Pfad, sonst nur Protokoll und Rechner. */
const ort = (adresse: string): string => (adresse.startsWith('file:') ? decodeURI(adresse.replace(/[?#].*$/, '')) : new URL(adresse).origin)

/** Die Reiter im Browser-Fenster dieser Sitzung, von links nach rechts. Wirft, wenn die App sie nicht nennt. */
async function leseBrowserReiter($: EngineInterface): Promise<{ tabId: string; origin: string; isActive: boolean }[]> {
  const { text = '' } = await $.tool.call({ tool: 'mcp__Claude_Browser__tabs_context' })
  // Hinter den Angaben steht noch ein Satz, ob das Fenster zu sehen ist.
  return (JSON.parse(text.slice(0, text.lastIndexOf('}') + 1)) as { tabs: { tabId: string; origin: string; isActive: boolean }[] }).tabs
}

/**
 * Wählt im Browser-Fenster den Reiter mit dieser Seite: Eine neue Seite öffnet die App hinter dem Reiter, der dort gerade vorne ist (gemessen am 24.12.2026 mit zwei Dateien), und der Mensch
 * sähe eine andere als die, auf die er geklickt hat. Ist sie schon vorne, bleibt es dabei.
 */
async function waehleSeite($: EngineInterface, adresse: string): Promise<void> {
  const passend = (await leseBrowserReiter($)).filter(t => ort(t.origin) === ort(adresse))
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
    await setzeOeffnung($, null)
    await $.ui.close({ id: FENSTER_ID })
    await $.tool.call({ tool: 'mcp__ccd_view__show_pane', pane: 'preview' })
  } catch {
    // Die Seite ist offen; bleibt sie hinten, zeigt ihr Reiter sie.
  }
}

/** Wie ein Reiter im Fenster heißt: sein Platz von links und seine Datei oder sein Rechner. */
function reiterName(origin: string, platz: number): string {
  let name = ''
  try {
    name = origin.startsWith('file:') ? (ort(origin).split('/').at(-1) ?? '') : new URL(origin).host
  } catch {
    // Ein leerer Reiter hat keine Adresse.
  }
  return W.oeffnen.reiter(platz, name)
}

/** Die offenen Reiter, wenn kein weiterer mehr aufgeht; sonst keine. `voll`: Die App hat es selbst gesagt; dann zählen auch gemerkte Reiter mit, die sie nicht nennt. Wirft nie. */
async function belegteReiter($: EngineInterface, voll: boolean): Promise<Reiter> {
  try {
    const offen = await leseBrowserReiter($)
    return offen.length < REITER_GRENZE && !voll ? [] : offen.map((t, i) => ({ id: t.tabId, name: reiterName(t.origin, i + 1) }))
  } catch {
    return []
  }
}

/**
 * Öffnet eine Seite im Browser-Fenster der App; was dabei zu sagen ist, steht am Knopf `bei`. Sind dort alle Reiter belegt, wählt der Mensch, welcher zugeht; von selbst schließt der Mod
 * keinen (Owner 28.11.2026: „Ich möchte nicht, dass du die Tabs schließt.“). `hinweis`: was die Seite nicht zeigen kann. Wirft nie.
 */
export async function oeffneSeite($: EngineInterface, adresse: string, bei: string, hinweis: string | null = null): Promise<void> {
  let voll = false
  try {
    const antwort = await $.tool.call({ tool: 'mcp__Claude_Browser__preview_start', url: adresse })
    voll = /\btab cap\b/iu.test(antwort.text ?? '')
    if (!abgelehnt(antwort)) {
      await nachVorne($, adresse)
      if (hinweis !== null) $.ui.toast(hinweis)
      return
    }
  } catch {
    // Die App hat hier kein Browser-Fenster, zum Beispiel auf dem Terminal.
  }
  const reiter = await belegteReiter($, voll)
  if (reiter.length === 0) return sage($, bei, W.oeffnen.nicht(adresse))
  const satz = W.oeffnen.voll(Math.max(reiter.length, REITER_GRENZE))
  try {
    // Die Wahl braucht das Fenster; aus der Leiste geklickt, ist es vielleicht noch zu.
    if (!(await $.ui.panes()).some(p => p.id === FENSTER_ID) && !(await oeffneFenster($))) return
    await setzeOeffnung($, { bei, satz, laedt: false, adresse, hinweis, reiter })
  } catch {
    await sage($, bei, satz)
  }
}

/** Schließt den Reiter, den der Mensch gewählt hat, und öffnet an seiner Stelle die Seite, die wartet. Wirft nie. */
export async function machePlatz($: EngineInterface, { bei, adresse, hinweis }: NonNullable<Oeffnung>, reiter: Reiter[number]): Promise<void> {
  try {
    if (!abgelehnt(await $.tool.call({ tool: 'mcp__Claude_Browser__tabs_close', tabId: reiter.id }))) return await oeffneSeite($, adresse, bei, hinweis)
  } catch {
    // Diese Fassung der App schließt keinen Reiter für den Mod.
  }
  await sage($, bei, W.oeffnen.reiterBleibt(reiter.name))
}

/** Der Klick, dessen Seite gerade lädt; null: keiner, oder etwas anderes hat ihn abgelöst. */
let klick: { wunsch: Wunsch; bei: string } | null = null
/** Es läuft schon eine Schleife, die `klick` abarbeitet; nie zwei zugleich. */
let laeuft = false
export const laedtGerade = (): boolean => klick !== null

/**
 * Baut die Ansicht der Roadmap frisch und öffnet sie; jeder Klick lädt neu. Ein zweiter Klick auf denselben Knopf, während sie noch lädt, tut nichts; einer auf einen anderen löst den ersten
 * ab: Dort steht dann, dass sie lädt, und geöffnet wird, worauf der Mensch zuletzt geklickt hat. Wirft nie.
 */
async function zeigeRoadmap($: EngineInterface, wunsch: Wunsch, bei: string): Promise<void> {
  if (klick?.bei === bei) return
  klick = { wunsch, bei }
  await sage($, bei, W.oeffnen.laedt, true)
  if (laeuft) return
  laeuft = true
  try {
    while (klick !== null) {
      const dran: { wunsch: Wunsch; bei: string } = klick
      const { projekt, nummer } = dran.wunsch
      const antwort = await befehl($, ['roadmap', 'zeigen', ...(projekt === null ? [] : ['--projekt', projekt]), ...(nummer === undefined ? [] : ['--karte', String(nummer)])], 'langSek')
      if (klick !== dran) continue
      if (antwort.ok) {
        // `hinweis`: was die Seite nicht zeigen kann, zum Beispiel weil GitHub nicht erreichbar ist oder die Karte dort noch nicht steht.
        const { adresse, hinweis } = antwort.daten as { adresse: string; hinweis?: string | null }
        await oeffneSeite($, adresse, dran.bei, hinweis ?? null)
      } else await sage($, dran.bei, antwort.satz)
      if (klick === dran) klick = null
    }
  } finally {
    klick = null
    laeuft = false
  }
}

/** Öffnet die Karte oder das Projekt dort, wo es steht: in Rootwork, wenn es verbunden ist, sonst in der Roadmap. `bei` ist der Knopf, auf den geklickt wurde. Wirft nie. */
export async function oeffne($: EngineInterface, lokal: Lokal, wunsch: Wunsch, bei: string): Promise<void> {
  const { adresse } = verbindungFuer(lokal, wunsch.projekt)
  // Eine Karte ohne Projekt findet nur der Link nach Rootwork, den der Kern ihr mitgibt; die Roadmap nähme das Projekt der Sitzung und öffnete dort eine fremde mit derselben Nummer.
  const nurDort = wunsch.projekt === null && Boolean(wunsch.adresse)
  if (adresse === null && !nurDort) return await zeigeRoadmap($, wunsch, bei)
  // Auch hier gilt der letzte Klick: Eine Roadmap, die noch lädt, schiebt sich nicht später davor.
  klick = null
  await oeffneSeite($, wunsch.adresse || rootworkSeite(adresse ?? '', wunsch.projekt), bei)
}
