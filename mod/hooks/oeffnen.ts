// Öffnet, was hinter „öffnen“ steht, in der Claude-App selbst und gleich beim richtigen Projekt [Owner 21.12.2026: „ja aber der öffnet den artefakt im browser extern nicht intern,
// lieber intern“; „und es soll immer DIREKT das passende projekt geöffnet sein egal ob mit oder ohne rootwork“]. Das Element Link öffnet im Browser außerhalb der App, darum sind es Knöpfe.
// Roadmap (Artefakt): die Artefakt-Ansicht der App. Sie streicht „#…“ aus der Adresse, darum legt der Mod vorher den Wunsch { projekt, am } in die Datenbank der Seite (privater Bereich der
// Person); die Seite liest ihn mit und klickt das Projekt an (Zusatz PROJEKT_WAHL in roadmap-vorlage/sammeln.mjs).
// Rootwork (Web-App): das Browser-Fenster der App. Eine Karte hat dort einen festen Link (`#/projects?karte=<id>`); ein Projekt allein hat noch keinen (docs/liste-anzeigen-und-knoepfe.md).
import type { EngineInterface } from 'claude-code'

import { PROJEKTE, ROADMAP_ADRESSE, ROOTWORK_ADRESSE } from './beispieldaten'
import { FENSTER_ID } from './fensteroeffnen'
import { W } from './woerter'

const WUNSCH = { url: ROADMAP_ADRESSE, collection: 'data/users/me', doc_id: 'projektwahl' } as const

/** Kennung eines Projekts in der Roadmap: wie der Projektordner, außer das Projekt nennt eine andere. */
export const roadmapKennung = (projekt: string): string => PROJEKTE.find(p => p.id === projekt)?.roadmap ?? projekt

/** Die Seite Projekte in Rootwork mit dem gewünschten Projekt; den Zusatz `projekt` liest Rootwork noch nicht. */
export const rootworkProjekt = (projekt: string): string => `${ROOTWORK_ADRESSE}#/projects?projekt=${encodeURIComponent(projekt)}`

const abgelehnt = (antwort: { deny?: string; isError?: boolean }): boolean => antwort.deny !== undefined || antwort.isError === true

/**
 * Holt die eben geöffnete Ansicht nach vorne. Die App schiebt nichts vor den Reiter, in dem gerade geklickt wurde: Die Ansicht lag hinter dem Mod-Fenster, und es sah aus, als
 * passiere nichts (Owner 21.12.2026: „da kommt gar nix mehr“). Darum macht das Fenster Platz; der Knopf „Mod“ über dem Chat holt es zurück. Wirft nie.
 */
async function nachVorne($: EngineInterface, ansicht: 'artifact' | 'preview'): Promise<void> {
  try {
    await $.ui.close({ id: FENSTER_ID })
    await $.tool.call({ tool: 'mcp__ccd_view__show_pane', pane: ansicht })
  } catch {
    // Die Ansicht ist offen; bleibt sie hinten, zeigt ihr Reiter sie.
  }
}

async function merkeProjekt($: EngineInterface, projekt: string): Promise<void> {
  // Ein vorhandener Eintrag lässt sich nur mit seiner Nummer überschreiben.
  const stand = await $.tool.call({ tool: 'ArtifactData', action: 'get', ...WUNSCH })
  const nummer = /"version":\s*(\d+)/.exec(stand.text ?? '')?.[1]
  const antwort = await $.tool.call({ tool: 'ArtifactData', action: 'set', ...WUNSCH, data: { projekt, am: await $.clock.now() }, ...(nummer === undefined ? {} : { if_version: Number(nummer) }) })
  if (abgelehnt(antwort)) throw new Error('abgelehnt')
}

/** Die Roadmap in der Artefakt-Ansicht der App, beim Projekt. Scheitert die Vorwahl, öffnet sie trotzdem und sagt es. Wirft nie. */
export async function oeffneRoadmap($: EngineInterface, projekt: string): Promise<void> {
  try {
    await merkeProjekt($, roadmapKennung(projekt))
  } catch {
    $.ui.toast(W.oeffnen.ohneProjekt)
  }
  try {
    if (abgelehnt(await $.tool.call({ tool: 'Artifact', action: 'open', url: ROADMAP_ADRESSE }))) $.ui.toast(W.oeffnen.nicht(ROADMAP_ADRESSE))
    else await nachVorne($, 'artifact')
  } catch {
    $.ui.toast(W.oeffnen.nicht(ROADMAP_ADRESSE))
  }
}

/** Rootwork im Browser-Fenster der App. Wirft nie. */
export async function oeffneRootwork($: EngineInterface, adresse: string): Promise<void> {
  try {
    if (abgelehnt(await $.tool.call({ tool: 'mcp__Claude_Browser__preview_start', url: adresse }))) {
      $.ui.toast(W.oeffnen.nicht(adresse))
      return
    }
    await nachVorne($, 'preview')
  } catch {
    $.ui.toast(W.oeffnen.nicht(adresse))
  }
}
