// Tests des Reiters „Harness“: Selbstprüfung, Aktualisierung, Roadmap und Importieren.
import { expect } from 'claude-code/testing'

import { harnessBefehl } from '../hooks/abschnitt-harness'
import { W } from '../hooks/woerter'
import { alleKnoten, gibt, mitSchluessel, textVon, textZeilen } from './baum'
import { LOKAL, ROADMAP, VORSCHAU } from './beispiel'
import { ansicht, befehle, browserRufe, kopie, mit, oeffne, rufe, starte, text, zuReiter } from './welt'
import { test } from './zeit'

test('Harness: der Schalter der Aktualisierung und die Roadmap beim Projekt der Sitzung, ohne Anmeldung', async ($, on) => {
  const w = await starte($, on)
  const ui = await oeffne($, w)
  await zuReiter(ui, 'harness')
  await w.warte()
  await ui.select({ key: 'harness-aktualisierung', value: 'automatisch' })
  expect(befehle(w.log)).toEqual([mit('einstellung setzen --feld aktualisierung --wert automatisch --ebene harness')])
  await ui.press({ key: 'harness-roadmap-oeffnen' })
  expect(befehle(w.log)).toEqual([mit('roadmap zeigen --projekt rootwork-harness-mod')])
  expect(rufe(w.log)).toEqual(browserRufe(ansicht(['--projekt', 'rootwork-harness-mod'])))
  // Die geteilte Roadmap hat ihren eigenen Knopf und sagt, dass sie eine Anmeldung braucht.
  expect(await text(ui)).toContain(W.harness.geteiltSatz)
  await ui.press({ key: 'harness-roadmap-geteilt-oeffnen' })
  expect(rufe(w.log)).toEqual(browserRufe(ROADMAP))
  expect(befehle(w.log)).toEqual([])
  await ui.unmount()
})

test('Harness: ohne eine geteilte Roadmap steht kein Knopf dafür da', async ($, on) => {
  const w = await starte($, on, { lokal: { ...kopie(LOKAL), roadmap: '' } })
  const ui = await oeffne($, w)
  await zuReiter(ui, 'harness')
  expect(gibt(await ui.drawn(), 'harness-roadmap-oeffnen')).toBe(true)
  expect(gibt(await ui.drawn(), 'harness-roadmap-geteilt')).toBe(false)
  await ui.unmount()
})

test('Harness: die Selbstprüfung zeigt Fehler rot vor Hinweisen gelb; was ein Befehl des Harness behebt, hat einen Knopf, der danach neu prüft', async ($, on) => {
  const lokal = kopie(LOKAL)
  lokal.selbstpruefung = [
    { id: 'ollama', stufe: 'hinweis', satz: 'Ollama ist nicht installiert.', tun: 'Installiere Ollama von ollama.com.' },
    { id: 'zeile', stufe: 'fehler', satz: 'Die Statuszeile zeigt auf einen Ordner, den es nicht gibt.', tun: 'node "C:/Mein Harness/plugin/core/cli.mjs" rechner anschliessen --ordner "C:/Mein Harness"' },
    { id: 'platz', stufe: 'hinweis', satz: 'Nur zur Kenntnis.', tun: null },
  ]
  const w = await starte($, on, { lokal, antworten: args => (args[1] === 'anschliessen' ? { ok: true, satz: 'Die Statuszeile ist angeschlossen.' } : undefined) })
  const ui = await oeffne($, w)
  // Über den Reitern steht nur, dass es Fehler gibt, mit dem Weg dorthin; im Reiter selbst steht es nicht noch einmal.
  expect(await text(ui)).toContain(W.hinweise.selbstpruefung(1))
  await ui.press({ key: 'hinweis-pruefung-ansehen' })
  await w.warte()
  expect(w.log.gelesen).toContain(mit('fenster lokal --mit-import'))
  const b = await ui.drawn()
  expect(textZeilen(b)).not.toContain(W.hinweise.selbstpruefung(1))
  expect(textZeilen(mitSchluessel(b, 'harness-pruefung'))).toEqual([
    W.harness.pruefung,
    'Die Statuszeile zeigt auf einen Ordner, den es nicht gibt.',
    W.harness.beheben,
    'Ollama ist nicht installiert.',
    'Nächster Schritt: Installiere Ollama von ollama.com.',
    'Nur zur Kenntnis.',
    W.harness.pruefen,
  ])
  const farbe = (nr: number) => String(alleKnoten(mitSchluessel(b, `pruefpunkt-${nr}`), k => k.type === 'Svg')[0]?.props?.source)
  expect(farbe(0)).toContain(LOKAL.werte.aussehen.farben.rot)
  expect(farbe(1)).toContain(LOKAL.werte.aussehen.farben.gelb)
  w.stand.lokal.selbstpruefung = []
  await ui.press({ key: 'pruefpunkt-0-beheben' })
  expect(befehle(w.log)).toEqual(['rechner anschliessen --ordner C:/Mein Harness', 'rechner pruefen'].map(mit))
  expect(await text(ui)).toContain('Die Statuszeile ist angeschlossen.')
  expect(await text(ui)).toContain(W.harness.pruefungOk)
  w.stand.lokal.selbstpruefung = null
  await ui.press({ key: 'harness-pruefen' })
  expect(befehle(w.log)).toEqual([mit('rechner pruefen')])
  expect(await text(ui)).toContain(W.harness.pruefungNie)
  await ui.unmount()
})

test('Harness: nur ein fertiger Befehl des Harness bekommt einen Knopf, nie ein anderes Programm, ein Platzhalter oder ein Satz', () => {
  expect(harnessBefehl('harness rechner anschliessen')).toEqual(['rechner', 'anschliessen'])
  expect(harnessBefehl('node "C:/a b/core/cli.mjs" sitzung art neu --projekt "Mein Fest"')).toEqual(['sitzung', 'art', 'neu', '--projekt', 'Mein Fest'])
  expect(harnessBefehl('node C:\\harness\\core\\cli.mjs repo so-lassen')).toEqual(['repo', 'so-lassen'])
  for (const tun of [
    'Installiere Git.',
    'npm install -g etwas',
    'node "C:/a/update/install.mjs" install --target "C:/a"',
    'harness konto login github --konto <Name>',
    'harness konto run --konto person -- del alles',
    'harness rechner pruefen && del alles',
    'harness',
  ])
    expect(harnessBefehl(tun), tun).toBeNull()
})

test('Harness: ein unterbrochener Import macht auf Knopfdruck weiter', async ($, on) => {
  let laeufe = 0
  const w = await starte($, on, {
    antworten: args => {
      if (args[1] === 'vorschau') return { ok: true, satz: 'Vorschau gelesen.', daten: VORSCHAU }
      if (args[1] !== 'ausfuehren') return undefined
      laeufe += 1
      return laeufe === 1 ? { ok: true, satz: 'Der Import ist unterbrochen.', daten: { unterbrochen: 'GitHub ist gerade nicht erreichbar.' } } : { ok: true, satz: '2 Karten angelegt.', daten: { unterbrochen: null } }
    },
  })
  const ui = await oeffne($, w)
  await zuReiter(ui, 'harness')
  await w.warte()
  await ui.select({ key: 'import-quelle', value: 'wee-business-plan' })
  await ui.press({ key: 'import-vorschau' })
  await ui.press({ key: 'import-ja' })
  befehle(w.log)
  await ui.press({ key: 'import-weiter' })
  expect(befehle(w.log)).toEqual([mit('import ausfuehren --projekt wee-business-plan')])
  expect(await text(ui)).toContain('2 Karten angelegt.')
  expect(gibt(await ui.drawn(), 'import-weiter')).toBe(false)
  await ui.unmount()
})

test('Harness: importieren in drei Schritten; der Knopf im Ergebnis öffnet das Projekt, Karten ohne Phase sortiert Claude ein', async ($, on) => {
  const w = await starte($, on, {
    antworten: args => {
      if (args[1] === 'vorschau') return { ok: true, satz: 'Vorschau gelesen.', daten: VORSCHAU }
      if (args[1] === 'ausfuehren') return { ok: true, satz: '2 Karten angelegt.', daten: { fehler: [{ titel: 'Anhang', grund: 'GitHub lehnt ab' }], ohnePhase: [{ nummer: 4, titel: 'Spendenziele' }] } }
      return undefined
    },
  })
  const ui = await oeffne($, w)
  await zuReiter(ui, 'harness')
  await w.warte()
  await ui.press({ key: 'import-vorschau' })
  expect(befehle(w.log)).toEqual([])
  expect(textVon(await ui.drawn())).toContain(W.import.quelleFehlt)
  await ui.select({ key: 'import-quelle', value: 'wee-business-plan' })
  await ui.press({ key: 'import-vorschau' })
  expect(befehle(w.log)).toEqual([mit('import vorschau --projekt wee-business-plan')])
  let t = await text(ui)
  expect(t).toContain('Ziel: Roadmap des Harness')
  expect(t).toContain('ohne Phase, kommt unter „Finanzplan“ · 3 Planpunkte')
  expect(t).toContain('Fehler: Kein Auftrag in der Quelle gefunden')
  expect(t).toContain('4 Karten: 2 neu, 1 schon vorhanden, 1 mit Fehler.')
  await ui.press({ key: 'import-ja' })
  await w.warte()
  expect(befehle(w.log)).toEqual([mit('import ausfuehren --projekt wee-business-plan')])
  t = await text(ui)
  expect(t).toContain('2 Karten angelegt.')
  expect(t).toContain('Anhang: GitHub lehnt ab')
  expect(w.log.auftraege).toEqual([W.import.sortierAuftrag('wee-business-plan', 1)])
  rufe(w.log)
  await ui.press({ key: 'import-oeffnen' })
  expect(rufe(w.log)).toEqual(browserRufe(ansicht(['--projekt', 'wee-business-plan'])))
  expect(befehle(w.log)).toEqual([mit('roadmap zeigen --projekt wee-business-plan')])
  await ui.press({ key: 'import-nochmal' })
  // Der getippte Pfad gilt, ohne dass jemand „Übernehmen“ drückt.
  await ui.input({ key: 'import-pfad', text: 'C:/Projekte/liste.md', kind: 'change' })
  await ui.press({ key: 'import-vorschau' })
  expect(befehle(w.log)).toEqual([mit('import vorschau --projekt wee-business-plan --pfad C:/Projekte/liste.md')])
  await ui.unmount()
})

test('Harness: die Vorschau nennt, was der Import aus dieser Quelle nicht übernimmt; ein Pfad allein genügt', async ($, on) => {
  const satz = 'Unteraufgaben aus Vikunja werden Kästchen in ihrer Karte, keine eigenen Karten.'
  const w = await starte($, on, { antworten: args => (args[1] === 'vorschau' ? { ok: true, satz: 'Vorschau gelesen.', daten: { ...VORSCHAU, hinweise: [satz] } } : undefined) })
  const ui = await oeffne($, w)
  await zuReiter(ui, 'harness')
  await w.warte()
  await ui.input({ key: 'import-pfad', text: 'C:/Daten/export.zip' })
  expect(befehle(w.log)).toEqual([mit('import vorschau --pfad C:/Daten/export.zip')])
  expect(await text(ui)).toContain(satz)
  await ui.unmount()
})
