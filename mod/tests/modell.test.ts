// Tests zu Modell und Aufwand der eigenen Sitzung (hooks/modell.ts): was der Harness einsetzt, und dass die Leiste zeigt, womit die Sitzung wirklich läuft.
import { expect } from 'claude-code/testing'

import { W } from '../hooks/woerter'
import { textZeilen } from './baum'
import { LOKAL, SITZUNG, leereEbene } from './beispiel'
import { kopie, mountLeiste, oeffne, starte, strom, text, zuReiter } from './welt'
import { test } from './zeit'

test('Modell: nur was für diese Sitzung eingestellt ist, wird eingesetzt; die Leiste zeigt, womit sie lief', async ($, on) => {
  const lokal = kopie(LOKAL)
  lokal.werte.sitzungen[SITZUNG] = leereEbene({ agenten: { ...leereEbene().agenten, bauer: { modell: 'claude-haiku', aufwand: null } } })
  const w = await starte($, on, { lokal })
  await strom($)
  await strom($, 'agent-1')
  expect(w.log.schritte).toEqual([
    { model: 'haiku', effort: 'high' },
    { model: 'claude-sonnet-5-5', effort: 'high' },
  ])
  const leiste = await mountLeiste($, 'desktop')
  expect(textZeilen(await leiste.drawn())).toContain('Haiku · Hoch')
  await leiste.unmount()
})

test('Modell: „alle“ setzt Modell und Aufwand des Sitzungstyps ein, „aus“ nie', async ($, on) => {
  const lokal = kopie(LOKAL)
  lokal.werte.modellEinsetzen = 'alle'
  const w = await starte($, on, { lokal })
  await strom($)
  expect(w.log.schritte.at(-1)).toEqual({ model: 'sonnet', effort: 'high' })
  w.stand.lokal.werte.modellEinsetzen = 'aus'
  await $.turn.complete({ turnId: 't', reason: 'end_turn', messages: [] } as never)
  await w.warte()
  await strom($)
  expect(w.log.schritte.at(-1)).toEqual({ model: 'claude-sonnet-5-5', effort: 'high' })
})

for (const weg of ['einfach', 'direkt'] as const) {
  test(`Modell: auf dem Weg „${weg}“ gilt für die eigene Sitzung, was beim Orchestrator steht, für sie allein und mit „alle“; „aus“ setzt nichts ein`, async ($, on) => {
    const lokal = kopie(LOKAL)
    lokal.sitzungen = lokal.sitzungen.map(s => (s.id === SITZUNG ? { ...s, agententyp: 'sitzung' as const } : s))
    const agenten = { ...leereEbene().agenten, orchestrator: { modell: 'claude-haiku', aufwand: 'low' as const }, bauer: { modell: 'claude-opus', aufwand: 'max' as const } }
    lokal.werte.sitzungen[SITZUNG] = leereEbene({ arbeitsweg: weg, agenten })
    const w = await starte($, on, { lokal })
    await strom($)
    expect(w.log.schritte.at(-1)).toEqual({ model: 'haiku', effort: 'low' })
    const leiste = await mountLeiste($, 'desktop')
    expect(textZeilen(await leiste.drawn())).toContain('Haiku · Niedrig')
    await leiste.unmount()
    const naechste = async (): Promise<void> => {
      await $.turn.complete({ turnId: 't', reason: 'end_turn', messages: [] } as never)
      await w.warte()
      await strom($)
    }
    // Nichts für diese Sitzung: Es gilt die Wahl in Claude, bis der Mensch „alle“ einstellt.
    w.stand.lokal.werte.sitzungen[SITZUNG] = leereEbene({ arbeitsweg: weg })
    await naechste()
    expect(w.log.schritte.at(-1)).toEqual({ model: 'claude-sonnet-5-5', effort: 'high' })
    w.stand.lokal.werte.modellEinsetzen = 'alle'
    await naechste()
    expect(w.log.schritte.at(-1)).toEqual({ model: 'opus', effort: 'medium' })
    w.stand.lokal.werte.modellEinsetzen = 'aus'
    w.stand.lokal.werte.sitzungen[SITZUNG] = leereEbene({ arbeitsweg: weg, agenten })
    await naechste()
    expect(w.log.schritte.at(-1)).toEqual({ model: 'claude-sonnet-5-5', effort: 'high' })
  })
}

test('Modell: das Fenster sagt, welche Wahl für die eigene Sitzung gilt, auch auf dem einfachen und dem direkten Weg', async ($, on) => {
  const w = await starte($, on)
  const ui = await oeffne($, w)
  await zuReiter(ui, 'einstellungen')
  await ui.press({ key: 'ebene-sitzung' })
  const satz = 'auf dem einfachen und dem direkten Weg ist das der Orchestrator'
  expect(await text(ui)).toContain(satz)
  w.stand.lokal.werte.modellEinsetzen = 'alle'
  await ui.press({ key: 'ebene-profil' })
  await ui.select({ key: 'agenten-einsatz-wahl', value: 'alle' })
  expect(await text(ui)).toContain(satz)
  expect(await text(ui)).not.toContain('bleibt deine Wahl in Claude')
  await ui.unmount()
})

test('Modell: vor der ersten Antwort nennt die Leiste das Modell, das in Claude gewählt ist, nicht das aus den Einstellungen', async ($, on) => {
  const lokal = kopie(LOKAL)
  lokal.werte.profile[0]!.werte.agenten.bauer = { ...lokal.werte.profile[0]!.werte.agenten.bauer, modell: 'claude-opus' }
  await starte($, on, { lokal })
  const leiste = await mountLeiste($, 'desktop')
  expect(textZeilen(await leiste.drawn())).toContain('Sonnet')
  await leiste.unmount()
})

test('Modell: wählt ein anderes Fenster für diese Sitzung ein Modell, gilt es hier nach der nächsten fertigen Antwort', async ($, on) => {
  const w = await starte($, on)
  // Das andere Fenster hat gespeichert; diese Sitzung hat davon noch nichts gelesen.
  w.stand.lokal.werte.sitzungen[SITZUNG] = leereEbene({ agenten: { ...leereEbene().agenten, bauer: { modell: 'claude-haiku', aufwand: null } } })
  await strom($)
  expect(w.log.schritte.at(-1)?.model).toBe('claude-sonnet-5-5')
  await $.turn.complete({ turnId: 't', reason: 'end_turn', messages: [] } as never)
  await w.warte()
  await strom($)
  expect(w.log.schritte.at(-1)?.model).toBe('haiku')
})

test('Modell: nach der Wahl für eine andere Sitzung sagt das Fenster, ab wann sie dort gilt, aber nur, wo sie dort auch wirkt', async ($, on) => {
  const satz = W.einstellungen.abWannDort('Bankabgleich')
  const w = await starte($, on)
  const ui = await oeffne($, w)
  await zuReiter(ui, 'einstellungen')
  await ui.press({ key: 'ebene-sitzung' })
  // Die eigene Sitzung liest gleich neu; da gibt es nichts zu sagen.
  await ui.select({ key: 'agent-bauer-modell', value: 'claude-haiku' })
  expect(await text(ui)).not.toContain(satz)
  await ui.select({ key: 'wahl-sitzung', value: 'bankabgleich' })
  // Sie ist Orchestrator: Das Modell des Bauers gilt nur für Agenten, die sie startet.
  await ui.select({ key: 'agent-bauer-modell', value: 'claude-haiku' })
  expect(await text(ui)).not.toContain(satz)
  await ui.select({ key: 'agent-orchestrator-modell', value: 'claude-haiku' })
  expect(await text(ui)).toContain(`einstellung setzen: erledigt. ${satz}`)
  await ui.select({ key: 'agent-orchestrator-aufwand', value: 'low' })
  expect(await text(ui)).toContain(satz)
  // Auf dem einfachen und dem direkten Weg gilt dort dieselbe Wahl für die Sitzung selbst.
  w.stand.lokal.sitzungen = w.stand.lokal.sitzungen.map(s => (s.id === 'bankabgleich' ? { ...s, agententyp: 'sitzung' as const } : s))
  await ui.select({ key: 'agent-bauer-modell', value: 'claude-opus' })
  expect(await text(ui)).not.toContain(satz)
  await ui.select({ key: 'agent-orchestrator-modell', value: 'claude-sonnet' })
  expect(await text(ui)).toContain(satz)
  // Steht der Schalter auf „nirgends“, setzt der Harness dort nichts ein.
  w.stand.lokal.werte.modellEinsetzen = 'aus'
  await ui.select({ key: 'agent-bauer-modell', value: 'claude-haiku' })
  await ui.select({ key: 'agent-orchestrator-modell', value: 'claude-opus' })
  expect(await text(ui)).not.toContain(satz)
  await ui.unmount()
})
