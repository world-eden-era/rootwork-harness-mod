// Öffnet, was hinter „öffnen“ steht, in der Claude-App selbst und gleich beim richtigen Projekt [Owner 21.12.2026: „ja aber der öffnet den artefakt im browser extern nicht intern,
// lieber intern“; „und es soll immer DIREKT das passende projekt geöffnet sein egal ob mit oder ohne rootwork“]. Das Element Link öffnet im Browser außerhalb der App, darum sind es Knöpfe.
// Roadmap (Artefakt): die Artefakt-Ansicht der App. Sie streicht „#…“ aus der Adresse, darum legt der Mod vorher den Wunsch { projekt, karte?, am } in die Datenbank der Seite (privater
// Bereich der Person); die Seite liest ihn mit, klickt das Projekt an und öffnet die Karte (core/roadmap/page.mjs).
// Rootwork (Web-App): das Browser-Fenster der App. Eine Karte hat dort einen festen Link (`#/projects?karte=<id>`), ein Projekt ebenso (`#/projects?projekt=<Name>`).
import type { EngineInterface } from 'claude-code'

import { FENSTER_ID } from './kennung'
import { W } from './woerter'

/** Die Seite Projekte in Rootwork mit dem gewünschten Projekt. */
export const rootworkProjekt = (adresse: string, projekt: string): string => `${adresse.replace(/\/+$/, '')}/#/projects?projekt=${encodeURIComponent(projekt)}`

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

async function merkeWunsch($: EngineInterface, adresse: string, wunsch: { projekt: string; karte?: number }): Promise<void> {
  const ziel = { url: adresse, collection: 'data/users/me', doc_id: 'projektwahl' } as const
  // Ein vorhandener Eintrag lässt sich nur mit seiner Nummer überschreiben.
  const stand = await $.tool.call({ tool: 'ArtifactData', action: 'get', ...ziel })
  const nummer = /"version":\s*(\d+)/.exec(stand.text ?? '')?.[1]
  const antwort = await $.tool.call({ tool: 'ArtifactData', action: 'set', ...ziel, data: { ...wunsch, am: await $.clock.now() }, ...(nummer === undefined ? {} : { if_version: Number(nummer) }) })
  if (abgelehnt(antwort)) throw new Error('abgelehnt')
}

/**
 * Die Roadmap in der Artefakt-Ansicht der App, beim Projekt und bei der Karte. Bietet die App diese Ansicht nicht an (Claude Code 2.1.355 hat das Werkzeug nicht mehr), öffnet die
 * Seite im Browser-Fenster der App; Projekt und Karte stehen dann hinter „#“, die Seite liest sie dort. Scheitert nur die Vorwahl, öffnet die Ansicht trotzdem und sagt es. Wirft nie.
 */
export async function oeffneRoadmap($: EngineInterface, adresse: string, projekt: string | null, karte?: number): Promise<void> {
  if (adresse === '') {
    $.ui.toast(W.harness.keineRoadmap)
    return
  }
  let vorgewaehlt = true
  if (projekt !== null) {
    try {
      await merkeWunsch($, adresse, { projekt, ...(karte === undefined ? {} : { karte }) })
    } catch {
      vorgewaehlt = false
    }
  }
  try {
    if (!abgelehnt(await $.tool.call({ tool: 'Artifact', action: 'open', url: adresse }))) {
      if (!vorgewaehlt) $.ui.toast(W.oeffnen.ohneProjekt)
      await nachVorne($, 'artifact')
      return
    }
  } catch {
    // Die App kennt das Werkzeug nicht: weiter zum Browser-Fenster.
  }
  const stelle = projekt === null ? '' : `#${projekt}${karte === undefined ? '' : `/${karte}`}`
  await oeffneRootwork($, `${adresse}${stelle}`)
}

/** Rootwork, und als Ersatz die Roadmap, im Browser-Fenster der App. Wirft nie. */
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
