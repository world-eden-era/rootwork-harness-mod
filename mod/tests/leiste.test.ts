// Tests der Leiste über dem Eingabefeld: genau eine flache Zeile, rechtsbündig, in jeder Breite (Owner 25.12.2026 zu den zwei Zeilen davor: „das nimmt immer noch zuviel platz ein“), der volle Kartentitel hinter einem Klick, und ein Satz mit Knopf, wenn sich der Stand nicht lesen lässt.
import { expect } from 'claude-code/testing'

import { passeEin, zellen } from '../hooks/breite'
import { FENSTER_ID } from '../hooks/kennung'
import { KNOPF } from '../hooks/stil'
import { W } from '../hooks/woerter'
import { lege, reihenBreite } from './auslegung'
import { alleKnoten, gibt, mitSchluessel, schluessel, textVon, textZeilen } from './baum'
import { LOKAL, ROOTWORK } from './beispiel'
import { OBERFLAECHEN, ansicht, befehle, browserRufe, kopie, mit, mountFenster, mountLeiste, oeffne, rufe, starte, strom, text } from './welt'
import { test } from './zeit'

const ohneHinweis = () => ({ ...kopie(LOKAL), hinweise: [], speicher: { freeGb: 12, totalGb: 32 } })

test('Leiste: in einer Zeile Sitzungstyp, Arbeitsweg, Modell und Karte, rechts daneben Name mit Version, Hinweis und „Mod“', async ($, on) => {
  const w = await starte($, on)
  expect(w.log.befehle).toEqual(['rootwork-harness'])
  // Beim Start liest der Mod den Stand ohne Netz; die Karten erst, wenn das Fenster offen ist.
  expect(w.log.gelesen).toEqual([mit('fenster lokal')])
  expect(w.log.status.at(-1)).toContain('rootwork-harness-mod · main · 3 ungesichert')
  for (const surface of OBERFLAECHEN) {
    const ui = await mountLeiste($, surface)
    const baum = await ui.drawn()
    const zeilen = textZeilen(mitSchluessel(baum, 'leiste'))
    expect(zeilen.slice(0, 3), surface).toEqual(['Bauer', 'Einfacher Weg', 'Sonnet'])
    expect(zeilen[3], surface).toMatch(/^#12 Frontend/)
    expect(zeilen.slice(4).filter(z => z !== '0.2.0'), surface).toEqual([W.leisteName, 'Arbeitsspeicher knapp · 2 Hinweise', 'Mod'])
    await ui.unmount()
  }
  expect(w.log.verboten).toEqual([])
})

test('Leiste: genau eine Zeile, die in jeder Breite in ihren Platz passt, mit flachen Knöpfen, auch mit langem Titel und vielen Hinweisen; nichts bricht um', async ($, on) => {
  const lokal = kopie(LOKAL)
  lokal.karte = { ...lokal.karte!, titel: 'Der Import der Partner-Termine aus dem alten Kalender übernimmt auch Wiederholungen und Ausnahmen' }
  lokal.kartenHinweis = 'An der Karte #12 fehlt der Plan.'
  lokal.fassung = { ...lokal.fassung!, installiert: '1.0.0-alpha.12' }
  await starte($, on, { lokal })
  for (const surface of OBERFLAECHEN) {
    for (const breite of [24, 30, 40, 60, 80, 100, 140, 200]) {
      const ui = await mountLeiste($, surface, breite)
      const leiste = mitSchluessel(await ui.drawn(), 'leiste')
      const wo = `${surface} bei ${breite} Zellen: ${textZeilen(leiste).join(' | ')}`
      expect(leiste.props?.flexDirection, wo).not.toBe('column')
      expect(lege(leiste, breite, []), wo).toBe(1)
      // Auf der Desktop-App hat kein Knopf den Rahmen der App: So ist die Zeile nicht höher als ihr Text.
      for (const k of alleKnoten(leiste, x => x.type === 'Button')) expect(k.props?.plain, `${wo}: ${schluessel(k)}`).toBe(surface === 'desktop' ? true : undefined)
      expect(alleKnoten(leiste, k => k.props?.paddingY !== undefined || k.props?.borderStyle !== undefined), wo).toHaveLength(0)
      expect(alleKnoten(leiste, k => k.props?.flexWrap === 'wrap' || k.props?.gap !== undefined || k.props?.rowGap !== undefined), wo).toHaveLength(0)
      expect(reihenBreite(leiste), wo).toBeLessThanOrEqual(breite)
      // „Mod“ und der Sitzungstyp stehen in jeder Breite da (Owner 19.12.2026: „Meiner Meinung nach sollte da immer der Sitzungstyp stehen“).
      expect(textVon(mitSchluessel(leiste, 'leiste-fenster-knopf')), wo).toContain('Mod')
      expect(textZeilen(mitSchluessel(leiste, 'leiste-typ')).at(-1), wo).toBe('Bauer')
      await ui.unmount()
    }
  }
})

test('Leiste: wird es eng, fällt zuerst die Version weg, dann kürzt sich die Karte, dann fallen Modell, Weg und Name ganz weg, nie bleibt ein Wortrest; ohne Karte steht dort nichts', async ($, on) => {
  const w = await starte($, on)
  await strom($)
  const unten = async (breite: number): Promise<string[]> => {
    const ui = await mountLeiste($, 'desktop', breite)
    const zeilen = textZeilen(mitSchluessel(await ui.drawn(), 'leiste'))
    await ui.unmount()
    return zeilen
  }
  const kurz = 'Arbeitsspeicher knapp +1'
  expect(await unten(160)).toEqual(['Bauer', 'Einfacher Weg', 'Sonnet · Hoch', '#12 Frontend-Prototyp des Plugins', W.leisteName, '0.2.0', 'Arbeitsspeicher knapp · 2 Hinweise', 'Mod'])
  expect(await unten(120)).toEqual(['Bauer', 'Einfacher Weg', 'Sonnet · Hoch', expect.stringMatching(/^#12 F.*…$/), W.leisteName, 'Arbeitsspeicher knapp · 2 Hinweise', 'Mod'])
  const karte = expect.stringMatching(/^#12.*…$/)
  expect(await unten(100)).toEqual(['Bauer', 'Einfacher Weg', karte, W.leisteName, kurz, 'Mod'])
  expect(await unten(80)).toEqual(['Bauer', karte, W.leisteName, kurz, 'Mod'])
  expect(await unten(60)).toEqual(['Bauer', karte, kurz, 'Mod'])
  w.stand.lokal.karte = null
  const fenster = await oeffne($, w)
  await fenster.unmount()
  expect(await unten(100)).toEqual(['Bauer', 'Einfacher Weg', 'Sonnet · Hoch', W.leisteName, kurz, 'Mod'])
  const ui = await mountLeiste($, 'desktop')
  expect(gibt(await ui.drawn(), 'leiste-karte')).toBe(false)
  await ui.unmount()
})

test('Leiste: bei keiner Breite ist sie zu breit, und nie fehlt etwas, das noch hineinpasste', () => {
  const stuecke = [
    { text: 'Bauer', rand: 3, rang: 6, mindestens: 4 },
    { text: 'Einfacher Weg', rand: 3, rang: 3, mindestens: 0 },
    { text: 'Sonnet · Hoch', rand: 3, rang: 2, mindestens: 0 },
    { text: '#12 Frontend-Prototyp', rand: 5, rang: 1, mindestens: 4 },
    { text: 'Harness', rand: 0, rang: 4, mindestens: 0 },
    { text: '0.2.0', rand: 0, rang: 0, mindestens: 0 },
    { text: '3 Hinweise', rand: 5, rang: 5, mindestens: 4 },
  ]
  for (let platz = 8; platz <= 110; platz++) {
    const texte = passeEin(stuecke, platz, 2)
    const da = texte.flatMap((t, i) => (t === null ? [] : [zellen(t) + stuecke[i]!.rand]))
    const frei = platz - da.reduce((summe, b) => summe + b, 0) - 2 * (da.length - 1)
    expect(frei, String(platz)).toBeGreaterThanOrEqual(0)
    stuecke.forEach(({ text, rand, mindestens }, i) => {
      const jetzt = texte[i] ?? null
      if (jetzt === null) expect(frei - 2 - rand, `${platz}: ${text}`).toBeLessThan(mindestens || zellen(text))
      // Ein Leerzeichen vor dem „…“ fällt weg, darum darf eine Zelle übrig sein.
      else if (jetzt !== text) expect(frei, `${platz}: ${text}`).toBeLessThanOrEqual(1)
    })
  }
})

test('Leiste: ihre Knöpfe haben auf der Desktop-App statt des Rahmens der App einen eigenen grauen Grund, der unter dem Mauszeiger heller wird', async ($, on) => {
  await starte($, on)
  const ui = await mountLeiste($, 'desktop')
  const knopf = mitSchluessel(await ui.drawn(), 'leiste-fenster-knopf')
  await ui.unmount()
  expect(knopf?.props?.plain).toBe(true)
  // Eine ältere Fassung von Claude zeichnet im Knopf nur ein Wort; dann steht das Symbol daneben, und einen Grund gibt es nicht.
  if (!gibt(knopf, 'leiste-fenster-knopf-zeile')) return
  const { props, hover } = mitSchluessel(knopf, 'leiste-fenster-knopf-zeile') as { props?: { paddingX?: number; backgroundColor?: string }; hover?: { backgroundColor?: string } }
  expect(props?.paddingX).toBe(KNOPF.flach)
  expect(props?.backgroundColor).toBeTruthy()
  expect(hover?.backgroundColor).toBeTruthy()
  expect(hover?.backgroundColor).not.toBe(props?.backgroundColor)
})

test('Leiste: steht das Wort eines Knopfs gekürzt da, sagt sein Symbol es einem Vorleseprogramm ganz', async ($, on) => {
  const lokal = kopie(LOKAL)
  lokal.karte = { ...lokal.karte!, titel: 'Der Import der Partner-Termine aus dem alten Kalender übernimmt auch Wiederholungen' }
  const w = await starte($, on, { lokal })
  const sagt = async (breite: number, knopf: string) => {
    const ui = await mountLeiste($, 'desktop', breite)
    const baum = await ui.drawn()
    await ui.unmount()
    return [textVon(mitSchluessel(baum, knopf)), alleKnoten(mitSchluessel(baum, `${knopf}-zeile`), k => k.type === 'Svg')[0]?.props?.alt]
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
  expect(textZeilen(mitSchluessel(await ui.drawn(), 'leiste'))).toContain('Bauer')
  // Geht es später schief, bleibt der alte Stand stehen, und die Leiste sagt, dass er veraltet ist.
  kaputt = true
  await $.turn.complete({ turnId: 't', reason: 'end_turn', messages: [] } as never)
  await w.warte()
  expect(textVon(mitSchluessel(await ui.drawn(), 'leiste-neu-laden'))).toBe(W.leiste.veraltet)
  expect(textZeilen(mitSchluessel(await ui.drawn(), 'leiste'))).toContain('Bauer')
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

test('Leiste: ohne eigene Karte führt der Knopf zur Karte ihrer Agenten, bei mehreren ins Fenster; sind im Browser-Fenster alle Reiter belegt, fragt das Fenster', async ($, on) => {
  const lokal = kopie(LOKAL)
  lokal.karte = null
  const karte = (nummer: number) => ({ nummer, titel: `Aufgabe ${nummer}`, projekt: 'rootwork-harness-mod', laeuft: false })
  lokal.kartenDerSitzung = [karte(71)]
  const w = await starte($, on, { lokal, reiter: Array.from({ length: 9 }, (_, i) => `https://seite-${i}.test`) })
  const ui = await mountLeiste($, 'desktop')
  expect(textVon(mitSchluessel(await ui.drawn(), 'leiste-karte-knopf'))).toBe('#71 Aufgabe 71')
  await ui.press({ key: 'leiste-karte-knopf' })
  // Das Fenster war zu; für die Wahl geht es auf, und die Frage steht ganz oben.
  expect(w.log.geoeffnet.map(x => x.id)).toEqual([FENSTER_ID])
  const fenster = await mountFenster($, 'desktop')
  expect(textZeilen(await fenster.drawn())[0]).toBe(W.oeffnen.voll(9))
  await fenster.press({ key: 'oeffnung-tab-1' })
  expect(gibt(await fenster.drawn(), 'oeffnung')).toBe(false)
  await fenster.unmount()
  w.stand.lokal.kartenDerSitzung = [karte(71), karte(80)]
  await $.turn.complete({ turnId: 't', reason: 'end_turn', messages: [] } as never)
  await w.warte()
  expect(textVon(mitSchluessel(await ui.drawn(), 'leiste-karte-knopf'))).toBe(W.leiste.karten(2))
  const vorher = w.log.geoeffnet.length
  await ui.press({ key: 'leiste-karte-knopf' })
  expect(w.log.geoeffnet).toHaveLength(vorher + 1)
  await ui.unmount()
})
