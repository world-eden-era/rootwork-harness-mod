// Nachgezählt am gezeichneten Fenster: Jede Einstellung aus defaults.mjs lässt sich dort umstellen. Jedes Wahlfeld, Textfeld und jeder Knopf im Reiter „Einstellungen“ (Ebene Profil,
// alle Gruppen offen) und beim Aktualisieren im Reiter „Harness“ wird einmal betätigt; gezählt wird, welche Felder dabei als `einstellung setzen --feld …` abgeschickt werden.
import type { Engine } from 'claude-code/testing'
import { expect, test } from 'claude-code/testing'

import { HARNESS_FIELDS, LEVEL_FIELDS, TYPES } from '../core/lib/defaults.mjs'
import { alleKnoten, schluessel } from './baum'
import { type Fenster, befehle, oeffne, starte, zuReiter } from './welt'

// Die Zeile mit der Zahl ist zum Nachmessen da; die Typen der Testumgebung kennen `console` nicht.
declare const console: { log(text: string): void }

/** Fällt mit einem späteren Auftrag ganz weg; die einzige erlaubte Ausnahme. */
const AUSNAHMEN = ['regeln.konzept']
/** Diese Knöpfe schalten nur das Fenster um oder stellen zurück; sie zählen nicht. */
const NICHT_BETAETIGT = /^(ebene-|reiter-)|-klappe$|-zurueck$/

/** Alle Namen aus den beiden Listen; was je Rolle gilt, für jede Rolle einzeln. */
const namen = (): string[] => [...Object.keys(LEVEL_FIELDS).flatMap(n => (n.includes('<typ>') ? TYPES.map(t => n.replace('<typ>', t)) : [n])), ...Object.keys(HARNESS_FIELDS)]

/** Je Bedienelement ein Eintrag mit dem Feld, das es abschickt. */
async function betaetige($: Engine, ui: Fenster, w: Awaited<ReturnType<typeof starte>>): Promise<string[]> {
  const felder: string[] = []
  for (const [reiter, wurzel] of [['einstellungen', 'einstellungen'], ['harness', 'harness-aktualisierung-abschnitt']] as const) {
    await zuReiter(ui, reiter)
    for (const k of alleKnoten(await ui.drawn(), k => k.type === 'Button' && /^felder-.*-klappe$/.test(schluessel(k)))) await ui.press({ key: schluessel(k) })
    const [kasten] = alleKnoten(await ui.drawn(), k => schluessel(k) === wurzel)
    const elemente = alleKnoten(kasten, k => ['Select', 'Input', 'Button'].includes(String(k.type)) && !NICHT_BETAETIGT.test(schluessel(k)))
    for (const k of elemente) {
      befehle(w.log)
      const key = schluessel(k)
      if (k.type === 'Select') await ui.select({ key, value: String(k.props?.value) })
      else if (k.type === 'Input') await ui.input({ key, text: String(k.props?.value ?? '') })
      else await ui.press({ key })
      await w.warte()
      for (const befehl of befehle(w.log)) {
        const feld = /^einstellung setzen --feld (\S+)/.exec(befehl)?.[1]
        if (feld !== undefined) felder.push(feld)
      }
    }
  }
  return felder
}

test('jede Einstellung aus LEVEL_FIELDS und HARNESS_FIELDS lässt sich im Fenster umstellen, und keine für alle Profile steht doppelt da', { timeoutMs: 60_000 }, async ($, on) => {
  const w = await starte($, on)
  const ui = await oeffne($, w)
  const abgeschickt = await betaetige($, ui, w)
  const alle = namen()
  console.log(`Im Fenster umzustellen: ${alle.filter(n => abgeschickt.includes(n)).length} von ${alle.length} Einstellungen`)
  expect(alle.filter(n => !AUSNAHMEN.includes(n) && !abgeschickt.includes(n))).toEqual([])
  expect(Object.keys(HARNESS_FIELDS).filter(n => abgeschickt.filter(a => a === n).length > 1)).toEqual([])
  await ui.unmount()
})
