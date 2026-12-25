// Tests der Leiste über dem Eingabefeld: zwei flache Zeilen, rechtsbündig, in jeder Breite (Owner 24.12.2026: „oben rechts harness daneben hinweis daneben mod darunter den rest“), nur lesbare Wörter (Owner 25.12.2026: „man kann absolut NICHTS ABLESEN“), der volle Kartentitel hinter einem Klick, und ein Satz mit Knopf, wenn sich der Stand nicht lesen lässt.
import { expect } from 'claude-code/testing'

import { kuerzeWorte, passeEin, zellen } from '../hooks/breite'
import { FENSTER_ID } from '../hooks/kennung'
import { KNOPF } from '../hooks/stil'
import { W } from '../hooks/woerter'
import { lege, reihenBreite } from './auslegung'
import { alleKnoten, gibt, mitSchluessel, schluessel, textVon, textZeilen } from './baum'
import { LOKAL, ROOTWORK } from './beispiel'
import { OBERFLAECHEN, ansicht, befehle, browserRufe, kopie, mit, mountFenster, mountLeiste, oeffne, rufe, starte, strom, text } from './welt'
import { test } from './zeit'

const ALLE_HINWEISE = 'Arbeitsspeicher knapp · 3 Dateien nicht gesichert · 2 Funde im Benutzerordner'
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
    expect(textZeilen(mitSchluessel(baum, 'leiste-oben')), surface).toEqual([W.leisteName, '0.2.0', ALLE_HINWEISE, 'Mod'])
    const werte = ['Bauer', 'Einfacher Weg', 'Sonnet', '#12 Frontend-Prototyp des Plugins']
    // Auf dem Terminal gibt es keine Symbole; dort steht vor jedem Wert, was es ist.
    const woerter = [W.leiste.typ, W.leiste.weg, W.leiste.modell, W.leiste.karte]
    expect(textZeilen(mitSchluessel(baum, 'leiste-unten')), surface).toEqual(surface === 'desktop' ? werte : werte.flatMap((wert, i) => [woerter[i]!, wert]))
    await ui.unmount()
  }
  expect(w.log.verboten).toEqual([])
})

test('Leiste: genau zwei Zeilen, die in jeder Breite in ihren Platz passen, mit flachen Knöpfen, auch mit langem Titel und vielen Hinweisen; nichts bricht um', async ($, on) => {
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
      expect(lege(leiste, breite, []), wo).toBe(2)
      // Auf der Desktop-App hat kein Knopf den Rahmen der App: So ist keine Zeile höher als ihr Text.
      for (const k of alleKnoten(leiste, x => x.type === 'Button')) expect(k.props?.plain, `${wo}: ${schluessel(k)}`).toBe(surface === 'desktop' ? true : undefined)
      expect(alleKnoten(leiste, k => k.props?.paddingY !== undefined || k.props?.borderStyle !== undefined), wo).toHaveLength(0)
      expect(alleKnoten(leiste, k => k.props?.flexWrap === 'wrap' || k.props?.gap !== undefined || k.props?.rowGap !== undefined), wo).toHaveLength(0)
      for (const zeile of ['leiste-oben', 'leiste-unten']) expect(reihenBreite(mitSchluessel(leiste, zeile)), `${wo}: ${zeile}`).toBeLessThanOrEqual(breite)
      // „Mod“ und der Sitzungstyp stehen in jeder Breite da (Owner 19.12.2026: „Meiner Meinung nach sollte da immer der Sitzungstyp stehen“).
      expect(textVon(mitSchluessel(leiste, 'leiste-fenster-knopf')), wo).toContain('Mod')
      expect(textZeilen(mitSchluessel(leiste, 'leiste-typ')).at(-1), wo).toBe('Bauer')
      await ui.unmount()
    }
  }
})

test('Leiste: wird es eng, fallen oben Version und Name weg, unten Modell und Weg, dann kürzt sich die Karte um ganze Wörter, nie bleibt ein Wortrest; ohne Karte steht dort nichts', async ($, on) => {
  const w = await starte($, on)
  await strom($)
  const zeile = async (welche: 'oben' | 'unten', breite: number): Promise<string[]> => {
    const ui = await mountLeiste($, 'desktop', breite)
    const zeilen = textZeilen(mitSchluessel(await ui.drawn(), `leiste-${welche}`))
    await ui.unmount()
    return zeilen
  }
  const kurz = 'Arbeitsspeicher knapp +2'
  expect(await zeile('oben', 160)).toEqual([W.leisteName, '0.2.0', ALLE_HINWEISE, 'Mod'])
  expect(await zeile('oben', 63)).toEqual([W.leisteName, '0.2.0', kurz, 'Mod'])
  expect(await zeile('oben', 52)).toEqual([W.leisteName, kurz, 'Mod'])
  expect(await zeile('oben', 40)).toEqual([kurz, 'Mod'])
  expect(await zeile('oben', 36)).toEqual(['Arbeitsspeicher… +2', 'Mod'])
  // Es stehen so viele ausgeschrieben da, wie passen.
  expect(await zeile('oben', 80)).toEqual([W.leisteName, 'Arbeitsspeicher knapp · 3 Dateien nicht gesichert +1', 'Mod'])
  const titel = '#12 Frontend-Prototyp des Plugins'
  expect(await zeile('unten', 100)).toEqual(['Bauer', 'Einfacher Weg', 'Sonnet · Hoch', titel])
  expect(await zeile('unten', 75)).toEqual(['Bauer', 'Einfacher Weg', titel])
  expect(await zeile('unten', 50)).toEqual(['Bauer', titel])
  expect(await zeile('unten', 44)).toEqual(['Bauer', '#12 Frontend-Prototyp des…'])
  // Nur die Nummer sagt nichts: Dann steht das erste Wort angefangen da.
  expect(await zeile('unten', 30)).toEqual(['Bauer', expect.stringMatching(/^#12 Fron.*…$/)])
  expect([kuerzeWorte('#1234 Lüftungsanlagenberechnung', 20), kuerzeWorte('3 Dateien nicht gesichert', 8), kuerzeWorte('An der Karte fehlt etwas', 20)]).toEqual(['#1234 Lüftungsanlag…', '3 Datei…', 'An der Karte fehlt…'])
  w.stand.lokal.karte = null
  const fenster = await oeffne($, w)
  await fenster.unmount()
  expect(await zeile('unten', 100)).toEqual(['Bauer', 'Einfacher Weg', 'Sonnet · Hoch'])
  const ui = await mountLeiste($, 'desktop')
  expect(gibt(await ui.drawn(), 'leiste-karte')).toBe(false)
  await ui.unmount()
})

test('Leiste: bei der Breite, bei der „#1 🐛 [fix…“ dastand, ist jetzt alles zu lesen: der Name der Karte ohne Art und Zeichen, der Hinweis mit seinem Grund', async ($, on) => {
  const lokal = ohneHinweis()
  lokal.karte = { ...lokal.karte!, nummer: 1, titel: '🐛 [fix] Harness reparieren und hier einrichten' }
  lokal.fassung = { ...lokal.fassung!, installiert: '1.0.0-alpha.8' }
  lokal.hinweise = [{ art: 'ungesichert', grund: '3 Dateien nicht gesichert', satz: 'Nicht gesichert: a, b, c.' }] as never
  await starte($, on, { lokal })
  const ui = await mountLeiste($, 'desktop', 63)
  const baum = await ui.drawn()
  expect(textZeilen(mitSchluessel(baum, 'leiste-oben'))).toEqual([W.leisteName, '3 Dateien nicht gesichert', 'Mod'])
  expect(textZeilen(mitSchluessel(baum, 'leiste-unten'))).toEqual(['Bauer', '#1 Harness reparieren und hier einrichten'])
  await ui.unmount()
})

test('Leiste: eine Version ohne den Namen davor steht nie da', async ($, on) => {
  const lokal = kopie(LOKAL)
  lokal.fassung = { ...lokal.fassung!, installiert: '1.0.0' }
  await starte($, on, { lokal })
  for (let breite = 24; breite <= 90; breite += 3) {
    const ui = await mountLeiste($, 'desktop', breite)
    const oben = textZeilen(mitSchluessel(await ui.drawn(), 'leiste-oben'))
    if (oben.includes('1.0.0')) expect(oben[0], String(breite)).toBe(W.leisteName)
    await ui.unmount()
  }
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
      // Gekürzt wird um ganze Wörter: Das nächste passte nicht mehr hinein.
      else if (jetzt !== text) {
        const stamm = jetzt.slice(0, -1)
        const naechstes = text.slice(stamm.length).match(/^ ?\S+/u)?.[0] ?? ''
        if (/\p{L}.* /u.test(stamm)) expect(naechstes.startsWith(' '), `${platz}: ${jetzt}`).toBe(true)
        expect(frei, `${platz}: ${text}`).toBeLessThan(Math.max(2, zellen(naechstes)))
      }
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
  const [karte, karteGanz] = await sagt(60, 'leiste-karte-knopf')
  expect(karte).toContain('…')
  expect(karteGanz).toBe(`#12 ${lokal.karte.titel}`)
  const [hinweis, hinweisGanz] = await sagt(32, 'leiste-hinweis')
  expect(hinweis).toContain('…')
  expect(hinweisGanz).toBe(ALLE_HINWEISE)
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
  const schmal = await mountLeiste($, 'desktop', 50)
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
  const schmal = await mountLeiste($, 'desktop', 50)
  expect(textZeilen(mitSchluessel(await schmal.drawn(), 'leiste-unten'))).toEqual(['Der Stand ließ sich nicht lesen: Die…'])
  await schmal.unmount()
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
