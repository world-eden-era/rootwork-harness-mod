// „Weitere Einstellungen“: Gruppen auf und zu, je Art ein Feld umstellen und zurückstellen, ein falscher Wert, und schmal wie breit ohne abgeschnittenen Text.
import type { Engine } from 'claude-code/testing'
import { expect, test } from 'claude-code/testing'

import type { Lokal } from '../types'
import { W } from '../hooks/woerter'
import { lege } from './auslegung'
import { alleKnoten, schluessel, textZeilen } from './baum'
import { LOKAL } from './beispiel'
import { type Antwort, type Fenster, FENSTER, OBERFLAECHEN, befehle, kopie, mit, oeffne, starte, zuReiter } from './welt'

const BREITEN = [24, 30, 40, 60, 100, 160] as const

const gruppen = async (ui: Fenster): Promise<string[]> => alleKnoten(await ui.drawn(), k => k.type === 'Button' && /^felder-.*-klappe$/.test(schluessel(k))).map(schluessel)
/** Der Text eines Kastens, eine Zeile je Text. */
const textIn = async (ui: Fenster, key: string): Promise<string> => textZeilen(alleKnoten(await ui.drawn(), k => schluessel(k) === key)).join('\n')
const gibtEs = async (ui: Fenster, key: string): Promise<boolean> => alleKnoten(await ui.drawn(), k => schluessel(k) === key).length > 0

/** Öffnet das Fenster auf dem Reiter „Einstellungen“; „einstellung setzen“ ändert die Antwort auf „fenster lokal“, wie der Harness es täte. */
async function einstellungen($: Engine, on: Parameters<typeof starte>[1], ablehnen: (wert: string) => string | null = () => null) {
  const stand: { lokal: Lokal | null } = { lokal: null }
  const antworten = (args: string[]): Antwort | undefined => {
    if (args[0] !== 'einstellung' || args[1] !== 'setzen' || stand.lokal === null) return undefined
    const angabe = (name: string): string => args[args.indexOf(name) + 1] ?? ''
    const feld = stand.lokal.felder!.find(f => f.feld === angabe('--feld'))!
    const zurueck = args.includes('--von-oben')
    const satz = zurueck ? null : ablehnen(angabe('--wert'))
    if (satz !== null) return { ok: false, satz, code: 'WERT_FALSCH' }
    feld.wert = zurueck ? feld.mitgeliefert : angabe('--wert')
    feld.eingestellt = !zurueck
    return { ok: true, satz: 'Gespeichert.' }
  }
  const w = await starte($, on, { antworten })
  stand.lokal = w.stand.lokal
  const ui = await oeffne($, w)
  await zuReiter(ui, 'einstellungen')
  befehle(w.log)
  return { w, ui }
}

test('Gruppen: am Anfang alle zu, jede mit deutschem Titel und Zahl; ein Druck klappt auf, der nächste wieder zu; nur auf der Ebene Profil', async ($, on) => {
  const { ui } = await einstellungen($, on)
  const koepfe = await gruppen(ui)
  expect(koepfe.length).toBeGreaterThan(10)
  expect(await gibtEs(ui, 'feld-hinweise.namen')).toBe(false)
  const titel = Object.values(W.felder.gruppen)
  for (const kopf of koepfe) {
    const name = await textIn(ui, kopf.replace('-klappe', '-kopf'))
    expect(titel.some(t => name.includes(`${t} (`)), name).toBe(true)
  }
  await ui.press({ key: 'felder-hinweise-klappe' })
  for (const feld of ['hinweise.namen', 'hinweise.ruheMinuten', 'hinweise.gedaechtnis']) expect(await gibtEs(ui, `feld-${feld}`), feld).toBe(true)
  // Was oben schon steht, kommt nicht noch einmal.
  expect(await gibtEs(ui, 'feld-hinweise.dateien')).toBe(false)
  expect(await textIn(ui, 'feld-hinweise.namen')).toContain('Wie viele Dateien der Hinweis beim Namen nennt.')
  expect(await textIn(ui, 'feld-hinweise.namen')).toContain(W.felder.mitgeliefert)
  await ui.press({ key: 'felder-hinweise-klappe' })
  expect(await gibtEs(ui, 'feld-hinweise.namen')).toBe(false)
  await ui.press({ key: 'ebene-projekt' })
  expect(await gibtEs(ui, 'einst-weitere')).toBe(false)
  await ui.unmount()
})

/** Je Art ein Feld: seine Gruppe, der neue Wert und, bei einer festen Auswahl, dass er gewählt statt getippt wird. */
const JE_ART = [
  ['jaNein', 'sonstiges', 'startfrage', 'aus', true],
  ['werte', 'konten', 'konten.modus', 'strikt', true],
  ['zahl', 'hinweise', 'hinweise.namen', '7', false],
  ['text', 'quelle', 'quelle.repo', 'konto/harness', false],
  ['texte', 'freigabe', 'freigabe.zweige', 'main, release', false],
  ['liste', 'live', 'live.spalten', 'Building, QA', false],
  ['farbe', 'aussehen', 'aussehen.farben.grau', '#123456', false],
  ['zuordnung', 'freigabe', 'freigabe.woerter', '{"hochladen":["los"]}', false],
  ['daten', 'speicher', 'speicher.befehle', '[]', false],
] as const

test('je Art ein Feld: umstellen schickt „einstellung setzen“, das Feld zeigt den neuen Wert als eingestellt, und zurücksetzen holt den mitgelieferten', { timeoutMs: 60_000 }, async ($, on) => {
  const { w, ui } = await einstellungen($, on)
  for (const [art, gruppe, feld, wert, wahl] of JE_ART) {
    const alt = LOKAL.felder!.find(f => f.feld === feld)!
    expect(alt.art, feld).toBe(art)
    if (!(await gibtEs(ui, `feld-${feld}`))) await ui.press({ key: `felder-${gruppe}-klappe` })
    if (wahl) await ui.select({ key: `feld-${feld}-wahl`, value: wert })
    else await ui.input({ key: `feld-${feld}-text`, text: wert })
    await w.warte()
    expect(befehle(w.log), feld).toEqual([mit(`einstellung setzen --feld ${feld} --wert ${wert} --ebene profil`)])
    expect(await textIn(ui, `feld-${feld}`), feld).toContain(W.felder.stand(wert))
    expect(await textIn(ui, `feld-${feld}`), feld).toContain(W.felder.eingestellt(alt.mitgeliefert || W.felder.leer))
    await ui.press({ key: `feld-${feld}-zurueck` })
    await w.warte()
    expect(befehle(w.log), feld).toEqual([mit(`einstellung setzen --feld ${feld} --von-oben --ebene profil`)])
    expect(await textIn(ui, `feld-${feld}`), feld).toContain(W.felder.stand(alt.mitgeliefert || W.felder.leer))
    expect(await textIn(ui, `feld-${feld}`), feld).toContain(W.felder.mitgeliefert)
    expect(await gibtEs(ui, `feld-${feld}-zurueck`), feld).toBe(false)
  }
  await ui.unmount()
})

test('ein falscher Wert: der Satz der Prüfung steht am Feld und oben, der Wert bleibt, und nach einem richtigen ist der Satz weg', async ($, on) => {
  const satz = '„99“ geht bei „hinweise.namen“ nicht. Möglich ist eine ganze Zahl von 1 bis 20.'
  const { w, ui } = await einstellungen($, on, wert => (wert === '99' ? satz : null))
  await ui.press({ key: 'felder-hinweise-klappe' })
  const vorher = LOKAL.felder!.find(f => f.feld === 'hinweise.namen')!.wert
  await ui.input({ key: 'feld-hinweise.namen-text', text: '99' })
  await w.warte()
  expect(await textIn(ui, 'feld-hinweise.namen')).toContain(satz)
  expect(await textIn(ui, 'meldung')).toContain(satz)
  expect(await textIn(ui, 'feld-hinweise.namen')).toContain(W.felder.stand(vorher))
  expect(await textIn(ui, 'feld-hinweise.ruheMinuten')).not.toContain(satz)
  await ui.input({ key: 'feld-hinweise.namen-text', text: '4' })
  await w.warte()
  expect(await textIn(ui, 'feld-hinweise.namen')).not.toContain(satz)
  expect(await textIn(ui, 'feld-hinweise.namen')).toContain(W.felder.stand('4'))
  await ui.unmount()
})

test('schmal und breit: mit allen Gruppen offen ist nichts breiter als sein Platz, und kein Titel einer Gruppe ist gekürzt', { timeoutMs: 60_000 }, async ($, on) => {
  // Alles als eingestellt, damit auch „Zurücksetzen“ und der mitgelieferte Wert überall dastehen.
  const lokal = kopie(LOKAL)
  lokal.felder = lokal.felder!.map(f => ({ ...f, eingestellt: true }))
  const w = await starte($, on, { lokal })
  for (const surface of OBERFLAECHEN) {
    const ui = await oeffne($, w, surface)
    await zuReiter(ui, 'einstellungen')
    for (const kopf of await gruppen(ui)) if (!(await textIn(ui, kopf.replace('-klappe', ''))).includes('.')) await ui.press({ key: kopf })
    expect(await gibtEs(ui, 'feld-speicher.befehle')).toBe(true)
    for (const bodyColumns of BREITEN) {
      await ui.redraw({ ...FENSTER, bodyColumns })
      const zuBreit: string[] = []
      for (const k of [await ui.drawn()].flat() as Parameters<typeof lege>[0][]) lege(k, bodyColumns, zuBreit)
      expect(zuBreit, `${surface} bei ${bodyColumns} Zellen`).toEqual([])
      for (const kopf of await gruppen(ui)) expect(await textIn(ui, kopf.replace('-klappe', '-kopf')), `${surface} bei ${bodyColumns} Zellen`).not.toContain('…')
      expect(await textIn(ui, 'feld-hinweise.namen-zurueck-reihe'), `${surface} bei ${bodyColumns} Zellen`).toContain(W.felder.zurueck)
    }
    await ui.unmount()
  }
})

test('ein älterer Harness ohne Feldliste: der Abschnitt sagt es, statt leer zu sein', async ($, on) => {
  const lokal = kopie(LOKAL)
  delete lokal.felder
  const w = await starte($, on, { lokal })
  const ui = await oeffne($, w)
  await zuReiter(ui, 'einstellungen')
  expect(await textIn(ui, 'einst-weitere')).toContain(W.felder.alterHarness)
  expect(await gruppen(ui)).toEqual([])
  await ui.unmount()
})
