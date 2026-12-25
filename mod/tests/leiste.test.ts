// Tests der Leiste über dem Eingabefeld: genau zwei Zeilen, rechtsbündig, in jeder Breite (Owner 24.12.2026: „die mod topleiste überm chat nimmt viel zu viel platz ein. ich will oben rechts
// harness daneben hinweis daneben mod darunter den rest“), der volle Kartentitel hinter einem Klick, und ein Satz mit Knopf, wenn sich der Stand nicht lesen lässt.
import { expect } from 'claude-code/testing'

import { FENSTER_ID } from '../hooks/kennung'
import { W } from '../hooks/woerter'
import { zeilenBreiten } from './auslegung'
import { alleKnoten, gibt, kinder, mitSchluessel, schluessel, textVon, textZeilen } from './baum'
import { LOKAL, ROOTWORK } from './beispiel'
import { OBERFLAECHEN, ansicht, befehle, browserRufe, kopie, mit, mountFenster, mountLeiste, oeffne, rufe, starte, strom, text } from './welt'
import { test } from './zeit'

const ohneHinweis = () => ({ ...kopie(LOKAL), hinweise: [], speicher: { freeGb: 12, totalGb: 32 } })

test('Leiste: oben Name mit Version, Hinweis und „Mod“, darunter Sitzungstyp, Arbeitsweg, Modell und Karte', async ($, on) => {
  const w = await starte($, on)
  expect(w.log.befehle).toEqual(['rootwork-harness'])
  // Beim Start liest der Mod den Stand ohne Netz; die Karten erst, wenn das Fenster offen ist.
  expect(w.log.gelesen).toEqual([mit('fenster lokal')])
  expect(w.log.status.at(-1)).toContain('rootwork-harness-mod · main · 3 ungesichert')
  for (const surface of OBERFLAECHEN) {
    const ui = await mountLeiste($, surface)
    const baum = await ui.drawn()
    expect(textZeilen(mitSchluessel(baum, 'leiste-oben')), surface).toEqual([W.leisteName, '0.2.0', 'Arbeitsspeicher knapp · 2 Hinweise', 'Mod'])
    expect(textZeilen(mitSchluessel(baum, 'leiste-unten')), surface).toEqual(
      surface === 'desktop'
        ? ['Bauer', 'Einfacher Weg', 'Sonnet', '#12 Frontend-Prototyp des Plugins']
        : ['Sitzungstyp', 'Bauer', 'Arbeitsweg', 'Einfacher Weg', 'Modell und Aufwand', 'Sonnet', 'Karte', '#12 Frontend-Prototyp des Plugins'],
    )
    await ui.unmount()
  }
  expect(w.log.verboten).toEqual([])
})

test('Leiste: genau zwei Zeilen, die in jeder Breite in ihren Platz passen, auch mit langem Titel und vielen Hinweisen; nichts bricht um', async ($, on) => {
  const lokal = kopie(LOKAL)
  lokal.karte = { ...lokal.karte!, titel: 'Der Import der Partner-Termine aus dem alten Kalender übernimmt auch Wiederholungen und Ausnahmen' }
  lokal.kartenHinweis = 'An der Karte #12 fehlt der Plan.'
  lokal.fassung = { ...lokal.fassung!, installiert: '1.0.0-alpha.12' }
  await starte($, on, { lokal })
  for (const surface of OBERFLAECHEN) {
    for (const breite of [24, 30, 40, 60, 80, 100, 140]) {
      const ui = await mountLeiste($, surface, breite)
      const leiste = mitSchluessel(await ui.drawn(), 'leiste')
      const wo = `${surface} bei ${breite} Zellen: ${textZeilen(leiste).join(' | ')}`
      expect(kinder(leiste).map(schluessel), wo).toEqual(['leiste-oben', 'leiste-unten'])
      expect(alleKnoten(leiste, k => k.props?.flexWrap === 'wrap' || k.props?.gap !== undefined || k.props?.rowGap !== undefined), wo).toHaveLength(0)
      for (const b of zeilenBreiten(leiste)) expect(b, wo).toBeLessThanOrEqual(breite)
      // „Mod“ und der Sitzungstyp stehen in jeder Breite da (Owner 19.12.2026: „Meiner Meinung nach sollte da immer der Sitzungstyp stehen“).
      expect(textVon(mitSchluessel(leiste, 'leiste-fenster-knopf')), wo).toContain('Mod')
      expect(textZeilen(mitSchluessel(leiste, 'leiste-typ')).at(-1), wo).toBe('Bauer')
      await ui.unmount()
    }
  }
})

test('Leiste: wird es eng, kürzt sich zuerst die Karte, dann das Modell; ohne Karte steht dort nichts', async ($, on) => {
  const w = await starte($, on)
  await strom($)
  const unten = async (breite: number): Promise<string[]> => {
    const ui = await mountLeiste($, 'desktop', breite)
    const zeilen = textZeilen(mitSchluessel(await ui.drawn(), 'leiste-unten'))
    await ui.unmount()
    return zeilen
  }
  expect(await unten(70)).toEqual(['Bauer', 'Einfacher Weg', 'Sonnet · Hoch', '#12 Frontend-Pro…'])
  expect(await unten(56)).toEqual(['Bauer', 'Einfacher Weg', 'Sonnet · Ho…', '#12…'])
  expect(await unten(48)).toEqual(['Bauer', 'Einfacher…', 'Sonne…', '#12…'])
  w.stand.lokal.karte = null
  const fenster = await oeffne($, w)
  await fenster.unmount()
  expect(await unten(70)).toEqual(['Bauer', 'Einfacher Weg', 'Sonnet · Hoch'])
  const ui = await mountLeiste($, 'desktop')
  expect(gibt(await ui.drawn(), 'leiste-karte')).toBe(false)
  await ui.unmount()
})

test('Leiste: steht das Wort eines Knopfs gekürzt da, sagt sein Symbol es einem Vorleseprogramm ganz', async ($, on) => {
  const lokal = kopie(LOKAL)
  lokal.karte = { ...lokal.karte!, titel: 'Der Import der Partner-Termine aus dem alten Kalender übernimmt auch Wiederholungen' }
  const w = await starte($, on, { lokal })
  const sagt = async (breite: number, knopf: string) => {
    const ui = await mountLeiste($, 'desktop', breite)
    const gezeichnet = mitSchluessel(await ui.drawn(), knopf)
    await ui.unmount()
    return [textVon(gezeichnet), alleKnoten(gezeichnet, k => k.type === 'Svg')[0]?.props?.alt]
  }
  const [karte, karteGanz] = await sagt(100, 'leiste-karte-knopf')
  expect(karte).toContain('…')
  expect(karteGanz).toBe(`#12 ${lokal.karte.titel}`)
  const [hinweis, hinweisGanz] = await sagt(40, 'leiste-hinweis')
  expect(hinweis).toContain('…')
  expect(hinweisGanz).toContain('Arbeitsspeicher knapp')
  // Ausgeschrieben sagt es nur das Wort.
  expect((await sagt(140, 'leiste-hinweis'))[1]).toBe(' ')
  expect(w.log.verboten).toEqual([])
})

test('Leiste: ein Klick auf die Karte öffnet sie mit ihrem vollen Titel, in der Roadmap oder in Rootwork', async ($, on) => {
  const w = await starte($, on)
  const ui = await mountLeiste($, 'desktop', 60)
  await ui.press({ key: 'leiste-karte-knopf' })
  expect(befehle(w.log)).toEqual([mit('roadmap zeigen --projekt rootwork-harness-mod --karte 12')])
  expect(rufe(w.log)).toEqual(browserRufe(ansicht(['--projekt', 'rootwork-harness-mod', '--karte', '12'])))
  // Solange die Seite gebaut wird, steht das da: ohne offenes Fenster als kurze Meldung.
  expect(w.log.meldungen).toEqual([W.oeffnen.laedt])
  // Das Profil „Firma“ hat Rootwork, und das Board ist dort angebunden; dort hat die Karte ihren eigenen Link.
  w.stand.lokal.werte.projekte['rootwork-harness-mod'] = { ...w.stand.lokal.werte.projekte['rootwork-harness-mod']!, profil: 'firma', kartenInRootwork: true }
  await (await oeffne($, w)).unmount()
  await ui.press({ key: 'leiste-karte-knopf' })
  expect(rufe(w.log)).toEqual(browserRufe(`${ROOTWORK}#/projects?karte=karte-12`))
  expect(befehle(w.log)).toEqual([])
  await ui.unmount()
})

test('Leiste: der Knopf öffnet das Fenster, ein schon offenes wird erst geschlossen, nie stehen zwei da', async ($, on) => {
  const w = await starte($, on)
  const ui = await mountLeiste($, 'desktop')
  await ui.press({ key: 'leiste-fenster-knopf' })
  expect(w.log.geoeffnet).toEqual([{ id: FENSTER_ID, title: W.fensterTitel }])
  await ui.press({ key: 'leiste-hinweis' })
  expect(w.log.geschlossen).toEqual([FENSTER_ID])
  await w.warte()
  expect(w.log.gelesen).toContain(mit('fenster karten'))
  await ui.unmount()
})

test('Leiste: lässt das Fenster sich nicht öffnen, ist der Knopf nie stumm', async ($, on) => {
  const w = await starte($, on, { ablehnen: 'no-surface' })
  const ui = await mountLeiste($, 'desktop')
  await ui.press({ key: 'leiste-fenster-knopf' })
  expect(w.log.meldungen).toEqual(['Das Fenster ließ sich nicht öffnen (no-surface).'])
  await ui.unmount()
})

test('Leiste: arbeitet die Sitzung ohne Karte oder ist die Startfrage offen, steht genau das als Hinweis da und führt dorthin; ohne Hinweis steht keiner da', async ($, on) => {
  const lokal = ohneHinweis()
  const w = await starte($, on, { lokal })
  const ui = await mountLeiste($, 'desktop')
  expect(gibt(await ui.drawn(), 'leiste-hinweis')).toBe(false)
  const neuerStand = async (aendere: (l: typeof lokal) => void) => {
    aendere(w.stand.lokal as typeof lokal)
    await $.turn.complete({ turnId: 't', reason: 'end_turn', messages: [] } as never)
    await w.warte()
    return textVon(mitSchluessel(await ui.drawn(), 'leiste-hinweis'))
  }
  const ohneKarte = await neuerStand(l => {
    l.karte = null
    l.kartenHinweis = 'Diese Sitzung arbeitet ohne Karte.'
  })
  expect(ohneKarte).toBe(W.leiste.ohneKarte)
  const frage = await neuerStand(l => {
    l.start = { ...l.start, fragen: true, art: null }
  })
  expect(frage).toBe(`${W.start.frage} · ${W.leiste.ohneKarte}`)
  // Wird es eng, bleibt der wichtigste und die Zahl der übrigen.
  const schmal = await mountLeiste($, 'desktop', 70)
  expect(textVon(mitSchluessel(await schmal.drawn(), 'leiste-hinweis'))).toBe(W.leiste.undMehr(W.start.frage, 1))
  await schmal.unmount()
  await ui.press({ key: 'leiste-hinweis' })
  expect(w.log.geoeffnet).toHaveLength(1)
  await ui.unmount()
})

test('Leiste: lässt sich der Stand beim ersten Lesen nicht lesen, sagt sie es und lädt auf Knopfdruck neu', async ($, on) => {
  let kaputt = true
  const w = await starte($, on, { antworten: args => (kaputt && args[1] === 'lokal' ? { ok: false, satz: 'Die Einstellungen sind kein gültiges JSON.' } : undefined) })
  const ui = await mountLeiste($, 'desktop')
  expect(await text(ui)).toContain(W.leiste.standFehlt('Die Einstellungen sind kein gültiges JSON.'))
  expect(textVon(mitSchluessel(await ui.drawn(), 'leiste-neu-laden'))).toBe(W.leiste.neuLaden)
  kaputt = false
  await ui.press({ key: 'leiste-neu-laden' })
  expect(textZeilen(mitSchluessel(await ui.drawn(), 'leiste-unten'))).toContain('Bauer')
  // Geht es später schief, bleibt der alte Stand stehen, und die Leiste sagt, dass er veraltet ist.
  kaputt = true
  await $.turn.complete({ turnId: 't', reason: 'end_turn', messages: [] } as never)
  await w.warte()
  expect(textVon(mitSchluessel(await ui.drawn(), 'leiste-neu-laden'))).toBe(W.leiste.veraltet)
  expect(textZeilen(mitSchluessel(await ui.drawn(), 'leiste-unten'))).toContain('Bauer')
  await ui.unmount()
})

test('Leiste und Fenster: lässt sich etwas nicht zeichnen, steht dort warum und dass Claude zu aktualisieren ist, nie nichts', async ($, on) => {
  const lokal = kopie(LOKAL)
  lokal.werte.aussehen = undefined as never
  await starte($, on, { lokal })
  const leiste = await mountLeiste($, 'desktop')
  expect(await text(leiste)).toMatch(/^Der Harness kann hier nichts anzeigen, weil Claude 2\.1\.355 es nicht zeichnet \(.+\)\. Aktualisiere Claude und öffne die Sitzung neu\.$/)
  await leiste.unmount()
  const fenster = await mountFenster($, 'desktop')
  expect(await text(fenster)).toContain('Der Harness kann hier nichts anzeigen')
  await fenster.unmount()
})
