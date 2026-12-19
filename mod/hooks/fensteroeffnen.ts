// Das Seitenfenster öffnet nie von selbst, nur auf Wunsch der Person: Knopf in der Leiste oder /rootwork-harness.
import type { EngineInterface } from 'claude-code'

import { W } from './woerter'

/** Die Kennung des Fensters; register.tsx trägt dieselbe wörtlich (Test). */
export const FENSTER_ID = 'rootwork-harness-mod'

/**
 * Öffnet das Fenster frisch; true, wenn es jetzt gezeichnet wird. Wirft nie.
 * Ein zweites Öffnen einer schon offenen Kennung ändert nur den Titel (Typen der App: „an open id retitles“): blieb das Fenster in der kleinen Form oder stand es hinter
 * einem anderen Fenster, schien der Knopf tot (Owner 19.12.2026: „funktioniert der Fenster-Öffnen-Knopf da jetzt nicht mehr“). Darum wird ein offenes Fenster erst geschlossen
 * und dann neu geöffnet: es sitzt wie beim ersten Öffnen und zeichnet sich neu. Lässt es sich nicht öffnen, sagt eine kurze Meldung warum.
 */
export async function oeffneFenster($: EngineInterface): Promise<boolean> {
  try {
    const offene = await $.ui.panes()
    if (offene.some(p => p.id === FENSTER_ID)) await $.ui.close({ id: FENSTER_ID })
    const ergebnis = await $.ui.open({ id: FENSTER_ID, title: W.fensterTitel })
    if (ergebnis.isPlaced) return true
    $.ui.toast(W.leiste.fensterNicht(ergebnis.reason))
    return false
  } catch (fehler) {
    try {
      $.ui.toast(W.leiste.fensterNicht(fehler instanceof Error ? fehler.message : 'unbekannt'))
    } catch {
      // Auch die Meldung fehlt dann; der Mod stört die Sitzung nie.
    }
    return false
  }
}
