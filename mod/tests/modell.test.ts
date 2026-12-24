// Tests zu Modell und Aufwand der eigenen Sitzung (hooks/modell.ts): was der Harness einsetzt, und dass die Leiste zeigt, womit die Sitzung wirklich läuft.
import { expect } from 'claude-code/testing'

import { textZeilen } from './baum'
import { LOKAL, SITZUNG, leereEbene } from './beispiel'
import { kopie, mountLeiste, starte, strom } from './welt'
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

test('Modell: vor der ersten Antwort nennt die Leiste das Modell, das in Claude gewählt ist, nicht das aus den Einstellungen', async ($, on) => {
  const lokal = kopie(LOKAL)
  lokal.werte.harness.agenten.bauer = { ...lokal.werte.harness.agenten.bauer, modell: 'claude-opus' }
  await starte($, on, { lokal })
  const leiste = await mountLeiste($, 'desktop')
  expect(textZeilen(await leiste.drawn())).toContain('Sonnet')
  await leiste.unmount()
})
