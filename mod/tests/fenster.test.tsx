// Tests der Leiste und des Seitenfensters des Prototyps. Sie prüfen den gezeichneten Baum auf Desktop-App und Terminal (nicht das Bild), die Knöpfe und die Auswahlfelder, die Vererbung
// der Einstellungen über Harness, Projekt und Sitzung, die Verwaltung der Zugangs-Profile und dass der Mod nichts tut, was er nie tun darf.
// Aufbau des Fensters (Owner 18.12.2026: „Reiter und Kopfstreifen“): oben der Kopfstreifen mit drei Kacheln, darunter vier Reiter, von denen immer einer sichtbar ist; Live ist der erste.
import { expect } from 'claude-code/testing'
import { test } from './zeit'

import { REITER } from '../hooks/abschnitte'
import { IMPORT_QUELLEN, KARTEN, PROJEKTE, RECHNER, ROADMAP_ADRESSE, SITZUNGEN, ZUGAENGE } from '../hooks/beispieldaten'
import { roadmapKennung } from '../hooks/oeffnen'
import { FELD_GRUND, KAESTCHEN_ZEICHEN, KARTE_GRUND, MIN_BREITE, RASTER, SYMBOL } from '../hooks/stil'
import { W } from '../hooks/woerter'
import { alleKnoten, gibt, kinder, mitSchluessel, rasterBloecke, rasterNamen, rasterZeilen, textVon, textZeilen } from './baum'
import { FENSTER, OBERFLAECHEN, type Protokoll, ZEIT, mountFenster, mountLeiste, starte } from './welt'

/** Was seit dem letzten Aufruf an Werkzeugen der App gerufen wurde. */
const rufe = (log: Protokoll) => log.werkzeuge.splice(0)
/** Die Rufe, mit denen die Roadmap bei einem Projekt öffnet; `nummer` ist die des vorhandenen Eintrags (0: noch keiner). */
const roadmapRufe = (projekt: string, nummer: number) => [
  expect.objectContaining({ tool: 'ArtifactData', action: 'get', url: ROADMAP_ADRESSE, collection: 'data/users/me', doc_id: 'projektwahl' }),
  expect.objectContaining({ tool: 'ArtifactData', action: 'set', data: { projekt, am: ZEIT }, ...(nummer === 0 ? {} : { if_version: nummer }) }),
  expect.objectContaining({ tool: 'Artifact', action: 'open', url: ROADMAP_ADRESSE }),
  expect.objectContaining({ tool: 'mcp__ccd_view__show_pane', pane: 'artifact' }),
]
const rootworkRufe = (adresse: string) => [expect.objectContaining({ tool: 'mcp__Claude_Browser__preview_start', url: adresse }), expect.objectContaining({ tool: 'mcp__ccd_view__show_pane', pane: 'preview' })]

/** Wörter, die nicht in der Oberfläche stehen dürfen: interne Begriffe der alten Wege und des Codes (Regel „Beschriftung in Nutzersprache“, O20 der Werkbank). */
const VERBOTEN = /Unlazy|Arbeitspaket|Leaf|Gate|Issue|Token|Kaskade|Weiche|Scope|Stub|undefined|\[object|null|NaN/

type Fenster = Awaited<ReturnType<typeof mountFenster>>
const zuReiter = (ui: Fenster, kennung: string) => ui.press({ key: `reiter-${kennung}` })

test('Leiste: Name mit Version, Sitzungstyp, Arbeitsweg, Modell mit Aufwand, Karte, Warnzeichen und der Knopf zum Fenster; jede Angabe zeigt ihren Wert und darunter klein, was es ist', async ($, on) => {
  await starte($, on)
  for (const surface of OBERFLAECHEN) {
    const ui = await mountLeiste($, surface)
    const baum = await ui.drawn()
    expect(kinder(mitSchluessel(baum, 'leiste')).map(k => String(k.props?.key)), surface).toEqual([
      'leiste-name',
      'leiste-typ',
      'leiste-weg',
      'leiste-modell',
      'leiste-karte',
      'leiste-warnung',
      'leiste-platz',
      'leiste-fenster',
    ])
    // Der Sitzungstyp steht immer da (Owner 19.12.2026: „Meiner Meinung nach sollte da immer der Sitzungstyp stehen.“). Die Desktop-App zeichnet vor jeden Wert das Symbol seiner Art und lässt die kleine
    // graue Zeile weg („Viel Schrift, keine Symboliken.“); das Terminal zeichnet keine Bilder und behält den Wert mit der Zeile darunter und das Zeichen vor dem Hinweis.
    expect(textZeilen(baum), surface).toEqual(
      surface === 'desktop'
        ? [W.leisteName, '0.2.0-beispiel', 'Bauer', 'Direkter Weg', 'Sonnet · Hoch', '#12 Frontend-Prototyp des Plugins', 'Mod']
        : [
            W.leisteName,
            '0.2.0-beispiel',
            'Bauer',
            'Sitzungstyp',
            'Direkter Weg',
            'Arbeitsweg',
            'Sonnet · Hoch',
            'Modell und Aufwand',
            '#12 Frontend-Prototyp des Plugins',
            'Karte',
            '! 2 Hinweise · Arbeitsspeicher knapp',
          ],
    )
    // Der Knopf zum Fenster trägt das Wort; das Zeichen ⬈ „erklärt überhaupt nichts“ (Owner 19.12.2026) und steht nirgends mehr.
    expect(textVon(baum), surface).not.toContain('⬈')
    // Die Karte wird nach der Breite abgeschnitten, nicht umgebrochen; zwei Knöpfe: das Warnzeichen und der Knopf zum Fenster. Jeder Knopf ist ein Knopf, der nur sein Wort trägt (kein Symbol in ihm):
    // das Symbol steht neben ihm, im Block mit dem Schlüssel der Angabe.
    expect(mitSchluessel(baum, 'leiste-karte').props?.width, surface).toBe(30)
    expect(mitSchluessel(baum, 'leiste-fenster').type, surface).toBe('Box')
    expect(mitSchluessel(baum, 'leiste-warnung').type, surface).toBe('Box')
    const fensterKnopf = mitSchluessel(baum, 'leiste-fenster-knopf')
    expect(fensterKnopf.type, surface).toBe('Button')
    // Der Knopf „Mod“ trägt das Wort und auf der Desktop-App das Symbol in sich (Owner 19.12.2026: „Kann das Symbol bitte in den Mod-Button mit rein?“); auf dem Terminal nur das Wort.
    if (surface === 'desktop') {
      expect(textVon(fensterKnopf)).toBe('Mod')
      expect(alleKnoten(fensterKnopf, k => k.type === 'Svg').map(k => k.props?.alt)).toEqual(['Seitenleiste'])
    } else expect(fensterKnopf.props?.label, surface).toBe('Mod')
    expect(mitSchluessel(baum, 'leiste-warnung-knopf').type, surface).toBe('Button')
    expect(alleKnoten(baum, k => k.type === 'Button'), surface).toHaveLength(2)
    // Kein Knopf der Leiste trägt ein Symbol in sich: ein Symbol im Knopf war die Art, die in der App nicht drückte.
    for (const knopf of alleKnoten(baum, k => k.type === 'Button' && k.props?.key !== 'leiste-fenster-knopf')) {
      expect(alleKnoten(knopf, k => k.type === 'Svg' || k.type === 'Box'), `${surface} ${String(knopf.props?.key)}`).toHaveLength(0)
    }
    await ui.unmount()
  }
})

test('Leiste: der Knopf öffnet das Seitenfenster mit der Kennung des Mods, ein schon offenes Fenster wird erst geschlossen und frisch geöffnet; der Befehl meldet sich an; die Statuszeile steht', async ($, on) => {
  const w = await starte($, on)
  expect(w.log.befehle).toEqual(['rootwork-harness'])
  expect(w.log.status).toHaveLength(1)
  expect(w.log.status[0]).toContain('rootwork-harness-mod · main · 3 ungesichert')
  const ui = await mountLeiste($, 'desktop')
  await ui.press({ key: 'leiste-fenster-knopf' })
  expect(w.log.geoeffnet).toEqual([{ id: 'rootwork-harness', title: W.fensterTitel }])
  // Das erste Öffnen hat nichts zu schließen.
  expect(w.log.geschlossen).toEqual([])
  // Das Warnzeichen öffnet dasselbe Fenster, dort stehen die Hinweise im Kopfstreifen. Es ist schon offen: ein zweites Öffnen einer offenen Kennung ändert in der App nur den Titel, der Knopf
  // schien tot (Owner 19.12.2026: „funktioniert der Fenster-Öffnen-Knopf da jetzt nicht mehr“). Darum schließt der Mod es erst und öffnet es neu: es sitzt wie beim ersten Mal und zeichnet sich neu.
  await ui.press({ key: 'leiste-warnung-knopf' })
  expect(w.log.geschlossen).toEqual(['rootwork-harness'])
  expect(w.log.geoeffnet).toEqual([
    { id: 'rootwork-harness', title: W.fensterTitel },
    { id: 'rootwork-harness', title: W.fensterTitel },
  ])
  expect(w.log.meldungen).toEqual([])
  await ui.unmount()
  expect(w.log.verboten).toEqual([])
})

test('Leiste: lässt das Fenster sich nicht öffnen, steht eine kurze Meldung mit dem Grund da; der Knopf ist nie stumm', async ($, on) => {
  const w = await starte($, on, { ablehnen: 'no-surface' })
  const ui = await mountLeiste($, 'desktop')
  await ui.press({ key: 'leiste-fenster-knopf' })
  expect(w.log.meldungen).toEqual(['Das Fenster ließ sich nicht öffnen (no-surface).'])
  await ui.unmount()
  expect(w.log.verboten).toEqual([])
})

test('Kopfstreifen: jede Kachel hat unten ihren Knopf: die Untergrenze wählen, den Harness aktualisieren, die ungesicherte Arbeit sichern; die Hinweise nennen ihre Gründe', async ($, on) => {
  const w = await starte($, on)
  const ui = await mountFenster($, 'desktop')
  let b = await ui.drawn()
  // Hinweise: nicht nur die Zahl, sondern je Grund eine Zeile (Owner 19.12.2026: „Da steht zwar Hinweise, aber ja, super, was soll ich damit anfangen?“).
  expect(textZeilen(mitSchluessel(b, 'kachel-hinweise'))).toEqual(['Hinweise', '2 Hinweise', '3 Dateien nicht gesichert', '2 Funde im Benutzerordner', 'rootwork-harness-mod · main'])
  expect(textZeilen(mitSchluessel(b, 'kachel-version'))).toEqual(['Harness', '0.2.0-beispiel', 'Neu: 0.2.1-beispiel'])
  expect(mitSchluessel(b, 'kachel-sichern').props?.label).toBe('Jetzt sichern')
  expect(mitSchluessel(b, 'kachel-aktualisieren').props?.label).toBe('Aktualisieren')
  // Die Untergrenze direkt in der Kachel (Owner 19.12.2026: „beim Arbeitsspeicher oben sollte man direkt die Grenze belegen können“): bei 4 GB zu wenig frei (3,6 GB), bei 3 GB genug.
  const grenze = mitSchluessel(b, 'kachel-untergrenze')
  expect((grenze.props?.options as { label: string }[]).map(o => o.label)).toEqual(['2 GB', '3 GB', '4 GB'])
  expect(grenze.props?.value).toBe('4')
  expect(textZeilen(mitSchluessel(b, 'kachel-rechner'))).toContain('zu wenig frei')
  await ui.select({ key: 'kachel-untergrenze', value: '3' })
  b = await ui.drawn()
  expect(textZeilen(mitSchluessel(b, 'kachel-rechner'))).toContain('genug frei')
  expect(mitSchluessel(b, 'kachel-untergrenze').props?.value).toBe('3')
  // Dasselbe Wert steht auch im Feld der Einstellungen: ein Wert, zwei Stellen.
  await zuReiter(ui, 'einstellungen')
  expect(mitSchluessel(await ui.drawn(), 'rechner-untergrenze').props?.value).toBe('3')
  await ui.select({ key: 'rechner-untergrenze', value: '4' })
  await zuReiter(ui, 'live')
  expect(mitSchluessel(await ui.drawn(), 'kachel-untergrenze').props?.value).toBe('4')
  // Aktualisieren und Sichern: im Prototyp eine Rückmeldung, die sagt, was später geschieht.
  await ui.press({ key: 'kachel-aktualisieren' })
  expect(textVon(await ui.drawn())).toContain('Im Prototyp ohne Wirkung: hier würde der Harness auf die neueste Version gebracht.')
  await ui.press({ key: 'meldung-zu-knopf' })
  await ui.press({ key: 'kachel-sichern' })
  expect(textVon(await ui.drawn())).toContain('Im Prototyp ohne Wirkung: hier würde der Stand dieser Arbeitskopie gesichert (ein Commit, nie ein Push).')
  await ui.press({ key: 'meldung-zu-knopf' })
  // Der Kopfstreifen steht in jedem Reiter, also auch seine Knöpfe.
  for (const r of REITER) {
    await zuReiter(ui, r.kennung)
    for (const knopf of ['kachel-untergrenze', 'kachel-aktualisieren', 'kachel-sichern']) expect(gibt(await ui.drawn(), knopf), `${r.kennung} ${knopf}`).toBe(true)
  }
  await zuReiter(ui, 'live')
  await ui.unmount()
  expect(w.log.verboten).toEqual([])
})

test('Fenster: ein Kopfstreifen mit drei Kacheln und vier Reiter; der erste, Live, ist gewählt', async ($, on) => {
  await starte($, on)
  expect(REITER.map(r => r.name)).toEqual(['Live', 'Einstellungen', 'Profile', 'Harness'])
  for (const surface of OBERFLAECHEN) {
    const ui = await mountFenster($, surface)
    const baum = await ui.drawn()
    for (const kachel of ['kachel-rechner', 'kachel-version', 'kachel-hinweise']) {
      expect(gibt(baum, kachel), `${surface} ${kachel}`).toBe(true)
      expect(mitSchluessel(baum, kachel).props?.backgroundColor, `${surface} ${kachel}`).toBe(KARTE_GRUND)
    }
    // Die drei Kacheln stehen bei 100 Zellen Breite in einer Zeile, jede 32 Zellen breit (98 ohne Rand, zwei Lücken); das Fenster rechnet es aus seiner Breite, nicht die Fläche.
    expect(rasterBloecke(baum, 'kacheln'), surface).toEqual([['kachel-rechner', 'kachel-version', 'kachel-hinweise']])
    expect(rasterZeilen(baum, 'kacheln'), surface).toEqual([[32, 32, 32]])
    for (const r of REITER) {
      const knopf = mitSchluessel(baum, `reiter-${r.kennung}`)
      expect(knopf.props?.label, `${surface} ${r.kennung}`).toBe(r.name)
      expect(knopf.props?.variant, `${surface} ${r.kennung}`).toBe(r.kennung === 'live' ? 'primary' : 'secondary')
    }
    expect(textVon(baum), surface).toContain(W.prototyp)
    await ui.unmount()
  }
})

test('Fenster: immer nur ein Reiter ist sichtbar, der Kopfstreifen bleibt, und der Text hat keine verbotenen Wörter', async ($, on) => {
  await starte($, on)
  const ui = await mountFenster($, 'desktop')
  const kennzeichen: Record<string, string> = { live: 'karte-66', einstellungen: 'einst-arbeitsweg', profile: 'profil-neu', harness: 'harness-aktualisieren' }
  for (const r of REITER) {
    await zuReiter(ui, r.kennung)
    const baum = await ui.drawn()
    expect(mitSchluessel(baum, `reiter-${r.kennung}`).props?.variant, r.kennung).toBe('primary')
    expect(gibt(baum, 'kopfstreifen'), r.kennung).toBe(true)
    for (const [andere, schluessel] of Object.entries(kennzeichen)) expect(gibt(baum, schluessel), `${r.kennung} zeigt ${andere}`).toBe(andere === r.kennung)
    expect(textVon(baum), r.kennung).not.toMatch(VERBOTEN)
  }
  await ui.unmount()
})

test('Kopfstreifen: Arbeitsspeicher mit Zustand, Version mit Hinweis auf eine neuere, Hinweise mit Zahl und Repo; die Warnungen stehen darunter im Wortlaut', async ($, on) => {
  await starte($, on)
  for (const surface of OBERFLAECHEN) {
    const ui = await mountFenster($, surface)
    const baum = await ui.drawn()
    const t = textZeilen(baum).join('\n')
    expect(t, surface).toContain('3,6 GB frei')
    expect(t, surface).toContain('von 31,7 GB')
    expect(t, surface).toContain(surface === 'desktop' ? 'zu wenig frei' : '✘ zu wenig frei')
    expect(t, surface).toContain('0.2.0-beispiel')
    expect(t, surface).toContain('Neu: 0.2.1-beispiel')
    expect(t, surface).toContain('2 Hinweise')
    expect(t, surface).toContain('rootwork-harness-mod · main')
    expect(t, surface).toContain('Ungesicherte Arbeit: 3 Dateien dieser Arbeitskopie sind noch nicht gesichert.')
    expect(t, surface).toContain('Im Benutzerordner liegt Fremdmaterial: 2 Funde, sie gehören nicht zum Harness.')
    await ui.unmount()
  }
})

test('Live: die Karten in Arbeit kurz plus öffnen: Titel, Weg, Agententyp, Kästchen, „3 von 6“, Knopf und Zahl der Kommentare; nichts zum Aufklappen, kein Link nach außen, nie GitHub', async ($, on) => {
  const w = await starte($, on)
  for (const surface of OBERFLAECHEN) {
    const ui = await mountFenster($, surface)
    const baum = await ui.drawn()
    for (const k of KARTEN) expect(gibt(baum, `karte-${k.nummer}`), `${surface} ${k.nummer}`).toBe(true)
    const text = textZeilen(baum).join('\n')
    expect(text, surface).toContain('#66 Import: Partner-Termine')
    expect(text, surface).toContain('Bauer arbeitet · Allgemeiner Weg · rootwork')
    expect(text, surface).toContain('Die Sitzung arbeitet selbst · Direkter Weg · rootwork-harness-mod')
    expect(text, surface).toContain('3 von 6')
    expect(text, surface).toContain(KAESTCHEN_ZEICHEN)
    expect(text, surface).toContain('2 Kommentare')
    expect(text, surface).toContain('1 Kommentar')
    expect(text, surface).toContain('Keine Kommentare')
    // Kurz: kein Planschritt im Wortlaut, kein Kommentartext, nichts zum Aufklappen (Owner 21.12.2026: „Ja, umbauen“).
    expect(text, surface).not.toContain('Import schreiben')
    expect(text, surface).not.toContain('Die Quelle liefert Termine ohne Uhrzeit')
    for (const k of KARTEN) expect(gibt(baum, `karte-${k.nummer}-mehr`), `${surface} ${k.nummer}`).toBe(false)
    expect(mitSchluessel(baum, 'karte-66').props?.backgroundColor, surface).toBe(KARTE_GRUND)
    expect(text, surface).not.toMatch(/[▸▾▶▼►]/)
    // Kein Link: der öffnete im Browser außerhalb der App (Owner 21.12.2026: „lieber intern“). Je Karte ein Knopf.
    expect(alleKnoten(baum, k => k.type === 'Link'), surface).toHaveLength(0)
    for (const k of KARTEN) expect(gibt(baum, `karte-${k.nummer}-oeffnen`), `${surface} ${k.nummer}`).toBe(true)
    // Karte 66 gehört zum Projekt rootwork, das das Profil „Firma“ mit dem Zugang Rootwork nimmt; Karte 12 zum Projekt rootwork-harness-mod, das vom Harness „Privat“ erbt, ohne Rootwork.
    expect(mitSchluessel(baum, 'karte-66-oeffnen').props?.label, surface).toBe('Karte in Rootwork öffnen')
    expect(mitSchluessel(baum, 'karte-12-oeffnen').props?.label, surface).toBe('Karte in der Roadmap öffnen')
    expect(JSON.stringify(baum), surface).not.toContain('github.com')
    await ui.unmount()
  }
  expect(rufe(w.log)).toEqual([])
  const ui = await mountFenster($, 'desktop')
  // Mit Rootwork: genau diese Karte, im Browser-Fenster der App.
  await ui.press({ key: 'karte-66-oeffnen' })
  expect(rufe(w.log)).toEqual(rootworkRufe('https://rootwork.example/#/projects?karte=karte-66'))
  // Das Mod-Fenster macht Platz, sonst läge die Ansicht dahinter.
  expect(w.log.geschlossen).toEqual(['rootwork-harness'])
  // Ohne Rootwork: die Roadmap in der Artefakt-Ansicht, vorher der Wunsch nach dem Projekt; in der Roadmap heißt das Projekt „rootwork-harness“.
  await ui.press({ key: 'karte-12-oeffnen' })
  expect(rufe(w.log)).toEqual(roadmapRufe('rootwork-harness', 0))
  // Beim zweiten Mal gibt es den Eintrag schon: er wird mit seiner Nummer überschrieben.
  await ui.press({ key: 'karte-12-oeffnen' })
  expect(rufe(w.log)).toEqual(roadmapRufe('rootwork-harness', 1))
  expect(w.log.meldungen).toEqual([])
  await ui.unmount()
})

test('Live: lässt sich das Projekt nicht vorwählen, öffnet die Roadmap trotzdem und es steht eine kurze Meldung da', async ($, on) => {
  const w = await starte($, on, { ablehnen: null, datenbankAus: true })
  const ui = await mountFenster($, 'desktop')
  await ui.press({ key: 'karte-12-oeffnen' })
  expect(rufe(w.log).slice(-2)).toEqual(roadmapRufe('', 0).slice(2))
  expect(w.log.meldungen).toEqual([W.oeffnen.ohneProjekt])
  await ui.unmount()
})

test('Live: der Knopf der Karte folgt der Verbindung: nimmt das Profil des Harness den Zugang Rootwork mit einem Konto, öffnen alle Karten in Rootwork; fehlt er, in der Roadmap', async ($, on) => {
  const w = await starte($, on)
  const ui = await mountFenster($, 'desktop')
  const knopf = async () => mitSchluessel(await ui.drawn(), 'karte-12-oeffnen')
  expect((await knopf()).props?.label).toBe('Karte in der Roadmap öffnen')
  // Das Profil „Privat“ nimmt den Zugang Rootwork dazu; solange ihm das Konto fehlt, ist Rootwork nicht verbunden.
  await zuReiter(ui, 'profile')
  await ui.press({ key: 'profil-privat-aendern' })
  await ui.select({ key: 'profil-privat-zugang-neu', value: 'rootwork' })
  await zuReiter(ui, 'live')
  expect((await knopf()).props?.label).toBe('Karte in der Roadmap öffnen')
  // Mit einem Konto ist Rootwork verbunden: dieselbe Karte öffnet jetzt in Rootwork.
  await zuReiter(ui, 'profile')
  await ui.select({ key: 'profil-privat-rootwork-konto', value: 'privat-rootwork' })
  await zuReiter(ui, 'live')
  expect((await knopf()).props?.label).toBe('Karte in Rootwork öffnen')
  await ui.press({ key: 'karte-12-oeffnen' })
  expect(rufe(w.log)).toEqual(rootworkRufe('https://rootwork.example/#/projects?karte=karte-12'))
  await ui.unmount()
})

test('Live: das Blinken wechselt zwischen Blau und Grau, solange ein Schritt läuft', async ($, on) => {
  const w = await starte($, on)
  const ui = await mountFenster($, 'desktop')
  const blau = () => ui.drawn().then(b => JSON.stringify(b).includes('"color":"suggestion"'))
  const grau = async () => JSON.stringify(await ui.drawn()).match(/"color":"inactive"/g)?.length ?? 0
  const grauVorher = await grau()
  expect(await blau()).toBe(true)
  await w.uhr.advance(1000)
  await w.uhr.settle()
  // Nach einem Schlag ist das laufende Kästchen grau statt blau: mindestens ein graues mehr.
  expect(await grau()).toBeGreaterThan(grauVorher)
  await ui.unmount()
})

test('Einstellungen: die Untergrenze des Arbeitsspeichers (2 bis 4 GB) steht auf der Ebene Harness; bei 3,6 GB frei heißt 4 GB zu wenig, 3 GB genug, auch in der Kachel oben', async ($, on) => {
  await starte($, on)
  const ui = await mountFenster($, 'desktop')
  await zuReiter(ui, 'einstellungen')
  let b = await ui.drawn()
  expect(textVon(b)).toContain(W.rechner.zuWenig)
  const wahl = mitSchluessel(b, 'rechner-untergrenze')
  expect((wahl.props?.options as { value: string }[]).map(o => o.value)).toEqual(['2', '3', '4'])
  await ui.select({ key: 'rechner-untergrenze', value: '3' })
  b = await ui.drawn()
  expect(textVon(b)).toContain(W.rechner.genug)
  expect(textVon(b)).not.toContain(W.rechner.zuWenig)
  expect(textZeilen(b).join('\n')).toContain('genug frei')
  // Auf Projekt und Sitzung steht sie nicht.
  await ui.press({ key: 'ebene-projekt' })
  expect(gibt(await ui.drawn(), 'rechner-untergrenze')).toBe(false)
  await ui.unmount()
})

test('Einstellungen: der Umschalter „Gilt für“ wechselt die Ebene; Projekt und Sitzung haben ein Wahlfeld, vorbelegt mit dem Projekt und der Sitzung des offenen Fensters', async ($, on) => {
  await starte($, on)
  const ui = await mountFenster($, 'desktop')
  await zuReiter(ui, 'einstellungen')
  let b = await ui.drawn()
  // Harness: kein Wahlfeld; die Sperren stehen da.
  expect(gibt(b, 'wahl-projekt')).toBe(false)
  expect(gibt(b, 'wahl-sitzung')).toBe(false)
  expect(gibt(b, 'sperre-loeschschutz-stufe')).toBe(true)
  expect(mitSchluessel(b, 'ebene-harness').props?.variant).toBe('primary')
  await ui.press({ key: 'ebene-projekt' })
  b = await ui.drawn()
  const projekt = mitSchluessel(b, 'wahl-projekt')
  expect(projekt.props?.value).toBe('rootwork-harness-mod')
  expect((projekt.props?.options as { value: string }[]).map(o => o.value)).toEqual(PROJEKTE.map(p => p.id))
  expect(gibt(b, 'wahl-sitzung')).toBe(false)
  // Auf Projekt und Sitzung stehen die Sperren nicht; ein Satz sagt warum.
  expect(gibt(b, 'sperre-loeschschutz-stufe')).toBe(false)
  expect(textVon(b)).toContain(W.einstellungen.nurHarness)
  await ui.press({ key: 'ebene-sitzung' })
  b = await ui.drawn()
  const sitzung = mitSchluessel(b, 'wahl-sitzung')
  expect(sitzung.props?.value).toBe('frontend-sitzung')
  expect((sitzung.props?.options as { value: string }[]).map(o => o.value)).toEqual(SITZUNGEN.map(s => s.id))
  await ui.unmount()
})

test('Einstellungen: ein leeres Feld erbt von oben und zeigt, was gilt und woher; ein gesetztes Feld gilt hier', async ($, on) => {
  await starte($, on)
  const ui = await mountFenster($, 'desktop')
  await zuReiter(ui, 'einstellungen')
  // Harness: Arbeitsweg Allgemeiner Weg, ohne „von oben“.
  let b = await ui.drawn()
  let weg = mitSchluessel(b, 'einst-arbeitsweg-wahl')
  expect(weg.props?.value).toBe('allgemein')
  expect((weg.props?.options as { label: string }[]).map(o => o.label)).toEqual(['Direkter Weg', 'Allgemeiner Weg', 'Software-Weg'])
  // Projekt rootwork-harness-mod hat einen eigenen Weg (Direkter Weg).
  await ui.press({ key: 'ebene-projekt' })
  b = await ui.drawn()
  weg = mitSchluessel(b, 'einst-arbeitsweg-wahl')
  expect(weg.props?.value).toBe('direkt')
  expect(textVon(b)).toContain('gilt: Direkter Weg · hier eingestellt')
  // Projekt wl-bikerental hat keinen eigenen Weg: von oben, vom Harness.
  await ui.select({ key: 'wahl-projekt', value: 'wl-bikerental' })
  b = await ui.drawn()
  weg = mitSchluessel(b, 'einst-arbeitsweg-wahl')
  expect(weg.props?.value).toBe('__erbt__')
  expect((weg.props?.options as { label: string }[])[0]?.label).toBe('von oben: Allgemeiner Weg')
  expect(textVon(b)).toContain('gilt: Allgemeiner Weg · vom Harness')
  // Der Harness ändert seinen Weg: das Projekt erbt den neuen.
  await ui.press({ key: 'ebene-harness' })
  await ui.select({ key: 'einst-arbeitsweg-wahl', value: 'software' })
  await ui.press({ key: 'ebene-projekt' })
  expect(textVon(await ui.drawn())).toContain('gilt: Software-Weg · vom Harness')
  // Eine Sitzung des Projekts erbt vom Projekt, wenn das Projekt etwas gesetzt hat: Sitzung Bankabgleich gehört zu rootwork (Software-Weg).
  await ui.press({ key: 'ebene-sitzung' })
  await ui.select({ key: 'wahl-sitzung', value: 'bankabgleich' })
  b = await ui.drawn()
  expect(textVon(b)).toContain('gilt: Software-Weg · vom Projekt rootwork')
  // Setzt die Sitzung einen eigenen Weg, gilt er hier.
  await ui.select({ key: 'einst-arbeitsweg-wahl', value: 'direkt' })
  expect(textVon(await ui.drawn())).toContain('gilt: Direkter Weg · hier eingestellt')
  // Zurück auf „von oben“: wieder vom Projekt.
  await ui.select({ key: 'einst-arbeitsweg-wahl', value: '__erbt__' })
  expect(textVon(await ui.drawn())).toContain('gilt: Software-Weg · vom Projekt rootwork')
  await ui.unmount()
})

test('Einstellungen: fünf Agententypen mit Modell und Aufwand, je Feld geerbt; ein Modell ohne Aufwand (Ollama) hat kein Aufwandsfeld', async ($, on) => {
  await starte($, on)
  const ui = await mountFenster($, 'desktop')
  await zuReiter(ui, 'einstellungen')
  let b = await ui.drawn()
  for (const typ of ['orchestrator', 'planer', 'bauer', 'pruefer', 'tester']) {
    expect(gibt(b, `agent-${typ}-modell`), typ).toBe(true)
    expect(gibt(b, `agent-${typ}-aufwand`), typ).toBe(true)
    // Jeder Agententyp ist ein graues Feld in der Karte „Agententypen“, kein eigener Rahmen (Owner 19.12.2026: „eigene grau hinterlegte Felder“).
    expect(mitSchluessel(b, `agent-${typ}`).props?.backgroundColor, typ).toBe(FELD_GRUND)
    expect(mitSchluessel(b, `agent-${typ}`).props?.borderStyle, typ).toBeUndefined()
    // Die Schrift klebt nicht am Rand des Grau: zwei Zellen seitlich, eine oben und unten (Owner 19.12.2026: „oben und unten auf jeden Fall“).
    expect(mitSchluessel(b, `agent-${typ}`).props?.paddingX, typ).toBe(2)
    expect(mitSchluessel(b, `agent-${typ}`).props?.paddingY, typ).toBe(1)
  }
  expect(mitSchluessel(b, 'einst-agenten').props?.backgroundColor).toBe(KARTE_GRUND)
  // Bei 100 Zellen stehen die fünf Typen als drei und zwei nebeneinander (Owner 19.12.2026: „wenn genug Platz ist, könnten die nebeneinander stacken“), die zweite Zeile füllt ihre Breite.
  expect(rasterBloecke(b, 'agenten-raster')).toEqual([['agent-orchestrator', 'agent-planer', 'agent-bauer'], ['agent-pruefer', 'agent-tester']])
  expect(rasterZeilen(b, 'agenten-raster')).toEqual([[30, 30, 30], [46, 46]])
  expect(mitSchluessel(b, 'agent-bauer-modell').props?.value).toBe('claude-sonnet')
  expect(mitSchluessel(b, 'agent-bauer-aufwand').props?.value).toBe('xhigh')
  expect(mitSchluessel(b, 'agent-tester-modell').props?.value).toBe('claude-haiku')
  // Projekt rootwork-harness-mod: der Bauer hat dort nur einen eigenen Aufwand (Hoch), das Modell kommt vom Harness.
  await ui.press({ key: 'ebene-projekt' })
  b = await ui.drawn()
  expect(mitSchluessel(b, 'agent-bauer-modell').props?.value).toBe('__erbt__')
  expect(mitSchluessel(b, 'agent-bauer-aufwand').props?.value).toBe('high')
  const t = textZeilen(b).join('\n')
  expect(t).toContain('gilt: Claude · Sonnet (Neueste) · vom Harness')
  expect(t).toContain('gilt: Hoch · hier eingestellt')
  // Ollama als Modell: kein Aufwandsfeld, dafür der Satz „ohne Aufwand“.
  await ui.select({ key: 'agent-bauer-modell', value: 'ollama-lokal' })
  b = await ui.drawn()
  expect(gibt(b, 'agent-bauer-aufwand')).toBe(false)
  expect(textZeilen(b)).toContain(W.einstellungen.ohneAufwand)
  await ui.unmount()
})

test('Einstellungen: die Sperren stehen nur auf der Ebene Harness, mit den Stufen Aus, Hinweis und Sperre', async ($, on) => {
  await starte($, on)
  const ui = await mountFenster($, 'desktop')
  await zuReiter(ui, 'einstellungen')
  let b = await ui.drawn()
  for (const s of ['loeschschutz', 'zugangsdaten', 'datenschutz', 'freigabe', 'arbeitsweg']) expect(gibt(b, `sperre-${s}-stufe`), s).toBe(true)
  const stufen = mitSchluessel(b, 'sperre-arbeitsweg-stufe')
  expect((stufen.props?.options as { label: string }[]).map(o => o.label)).toEqual(['Aus', 'Hinweis', 'Sperre'])
  // Vorgabe der Arbeitsweg-Sperre: Hinweis (Entscheidung 28).
  expect(stufen.props?.value).toBe('hinweis')
  // Die lange Liste liegt in einer Karte, und jede Sperre ist darin ein graues Feld; bei 100 Zellen drei und zwei nebeneinander (Owner 19.12.2026: „eigene grau hinterlegte Felder“).
  expect(mitSchluessel(b, 'einst-sperren').props?.backgroundColor).toBe(KARTE_GRUND)
  for (const s of ['loeschschutz', 'zugangsdaten', 'datenschutz', 'freigabe', 'arbeitsweg']) expect(mitSchluessel(b, `sperre-${s}`).props?.backgroundColor, s).toBe(FELD_GRUND)
  expect(rasterBloecke(b, 'sperren-raster')).toEqual([['sperre-loeschschutz', 'sperre-zugangsdaten', 'sperre-datenschutz'], ['sperre-freigabe', 'sperre-arbeitsweg']])
  expect(rasterZeilen(b, 'sperren-raster')).toEqual([[30, 30, 30], [46, 46]])
  await ui.select({ key: 'sperre-arbeitsweg-stufe', value: 'sperre' })
  b = await ui.drawn()
  expect(mitSchluessel(b, 'sperre-arbeitsweg-stufe').props?.value).toBe('sperre')
  await ui.unmount()
})

test('Zugangs-Profile: ansehen ohne Wert, anlegen, umbenennen, ändern, löschen; ein Profil, das noch gewählt ist, lässt sich nicht löschen', async ($, on) => {
  await starte($, on)
  const ui = await mountFenster($, 'desktop')
  await zuReiter(ui, 'profile')
  let b = await ui.drawn()
  // Ansehen: je Zugang ein graues Feld mit Name, Konto und Zustand, nie ein Schlüssel; jedes Profil ist eine Karte mit Rahmen über die ganze Breite.
  expect(textZeilen(mitSchluessel(b, 'profil-privat-github'))).toEqual(['GitHub', 'coastcoder439', 'angemeldet'])
  expect(textZeilen(mitSchluessel(b, 'profil-privat-apis'))).toEqual(['APIs', 'Schlüssel privat', 'fehlt'])
  expect(textZeilen(mitSchluessel(b, 'profil-firma-claude'))).toEqual(['Claude', 'Jahres-Zugang Firma', 'läuft bald ab'])
  expect(mitSchluessel(b, 'profil-privat-github').props?.backgroundColor).toBe(FELD_GRUND)
  expect(mitSchluessel(b, 'profil-privat').props?.backgroundColor).toBe(KARTE_GRUND)
  // Das Profil „Privat“ hat sechs Zugänge: bei 100 Zellen in zwei Zeilen zu je drei, nicht als lange Liste untereinander.
  expect(rasterZeilen(b, 'profil-privat-raster')).toEqual([[30, 30, 30], [30, 30, 30]])
  // „Privat“ gilt für den Harness: löschen wird verweigert und nennt, wo es gilt.
  await ui.press({ key: 'profil-privat-loeschen' })
  b = await ui.drawn()
  expect(textVon(b)).toContain('Das Profil „Privat“ gilt noch für den Harness. Wähle dort zuerst ein anderes.')
  expect(gibt(b, 'profil-privat-ja')).toBe(false)
  await ui.press({ key: 'profil-privat-nein' })
  // „Agent (nur lesen)“ gilt nirgends: löschen geht nach Rückfrage.
  await ui.press({ key: 'profil-agent-loeschen' })
  b = await ui.drawn()
  expect(textVon(b)).toContain('Das Profil „Agent (nur lesen)“ wirklich löschen?')
  await ui.press({ key: 'profil-agent-ja' })
  expect(gibt(await ui.drawn(), 'profil-agent-loeschen')).toBe(false)
  // Neues Profil: erscheint ohne Zugänge, das Feld zum Benennen ist offen.
  await ui.press({ key: 'profil-neu' })
  b = await ui.drawn()
  const neu = alleKnoten(b, k => /^profil-profil-.*-name-feld$/.test(String(k.props?.key)))
  expect(neu).toHaveLength(1)
  const feldKey = String(neu[0]?.props?.key)
  await ui.input({ key: feldKey, text: 'Testkonto' })
  expect(textVon(await ui.drawn())).toContain('Testkonto')
  expect(textVon(await ui.drawn())).toContain(W.profile.keinZugang)
  // Ändern: ein Zugang aus dem Katalog dazunehmen, dann ein Wahlfeld für das Konto; eine Wahl macht aus „fehlt“ ein angemeldetes Konto.
  const id = feldKey.replace(/^profil-/, '').replace(/-name-feld$/, '')
  await ui.press({ key: `profil-${id}-aendern` })
  await ui.select({ key: `profil-${id}-zugang-neu`, value: 'github' })
  expect(textZeilen(mitSchluessel(await ui.drawn(), `profil-${id}-github`))).toEqual(['GitHub', 'kein Konto', 'fehlt'])
  await ui.select({ key: `profil-${id}-github-konto`, value: 'coastcoder439' })
  b = await ui.drawn()
  expect(textZeilen(mitSchluessel(b, `profil-${id}-github`))).toEqual(['GitHub', 'coastcoder439', 'angemeldet'])
  await ui.unmount()
})

test('Zugangs-Profile: Zugänge sind ein offener Katalog; ein Profil nimmt Canva, Vercel oder Rootwork dazu und entfernt sie wieder', async ($, on) => {
  await starte($, on)
  const ui = await mountFenster($, 'desktop')
  await zuReiter(ui, 'profile')
  // Das Profil „Agent (nur lesen)“ hat GitHub, Supabase, Claude und APIs; die Auswahl bietet alle anderen aus dem Katalog an, GitHub nicht noch einmal.
  await ui.press({ key: 'profil-agent-aendern' })
  let b = await ui.drawn()
  const angebot = (mitSchluessel(b, 'profil-agent-zugang-neu').props?.options as { value: string }[]).map(o => o.value)
  expect(angebot[0]).toBe('__neuer-zugang__')
  expect(angebot.slice(1)).toEqual(ZUGAENGE.map(z => z.id).filter(id => !['github', 'supabase', 'claude', 'apis'].includes(id)))
  for (const id of ['canva', 'vercel', 'rootwork']) expect(angebot, id).toContain(id)
  expect(angebot).not.toContain('github')
  // Canva dazunehmen: die Zeile steht da, ohne Konto fehlt die Anmeldung, die Auswahl der Konten kennt nur Canva-Konten.
  await ui.select({ key: 'profil-agent-zugang-neu', value: 'canva' })
  b = await ui.drawn()
  expect(textZeilen(mitSchluessel(b, 'profil-agent-canva'))).toEqual(['Canva', 'kein Konto', 'fehlt'])
  const konten = (mitSchluessel(b, 'profil-agent-canva-konto').props?.options as { value: string }[]).map(o => o.value)
  expect(konten).toEqual(['__kein-konto__', 'Konto privat'])
  expect(((mitSchluessel(b, 'profil-agent-zugang-neu').props?.options as { value: string }[]).map(o => o.value))).not.toContain('canva')
  await ui.select({ key: 'profil-agent-canva-konto', value: 'Konto privat' })
  expect(textZeilen(mitSchluessel(await ui.drawn(), 'profil-agent-canva'))).toEqual(['Canva', 'Konto privat', 'angemeldet'])
  // Entfernen nimmt den Zugang aus dem Profil; im Katalog bleibt er, die Auswahl bietet ihn wieder an.
  await ui.press({ key: 'profil-agent-canva-entfernen' })
  b = await ui.drawn()
  expect(gibt(b, 'profil-agent-canva')).toBe(false)
  expect((mitSchluessel(b, 'profil-agent-zugang-neu').props?.options as { value: string }[]).map(o => o.value)).toContain('canva')
  // Der Text hat nie einen Wert und keine verbotenen Wörter.
  expect(textVon(b)).not.toMatch(VERBOTEN)
  await ui.unmount()
})

test('Zugangs-Profile: das gewählte Profil einer Ebene steht in den Einstellungen mit seinen Diensten; Anmelden tut im Prototyp nichts außer einem Satz', async ($, on) => {
  const w = await starte($, on)
  const ui = await mountFenster($, 'desktop')
  await zuReiter(ui, 'einstellungen')
  // Harness-Profil „Privat“: APIs fehlen, also gibt es einen Anmelden-Knopf in den Einstellungen.
  expect(gibt(await ui.drawn(), 'profil-anmelden-apis')).toBe(true)
  await ui.press({ key: 'profil-anmelden-apis' })
  const b = await ui.drawn()
  expect(textVon(b)).toContain('Im Prototyp ohne Wirkung: hier öffnet sich der Browser zur Anmeldung bei APIs; zustimmen tust du dort.')
  await ui.press({ key: 'meldung-zu-knopf' })
  expect(gibt(await ui.drawn(), 'meldung')).toBe(false)
  await ui.unmount()
  expect(w.log.verboten).toEqual([])
})

test('Harness: Version, Aktualisieren, der Schalter „Automatisch aktualisieren“ mit An und Aus', async ($, on) => {
  const w = await starte($, on)
  const ui = await mountFenster($, 'desktop')
  await zuReiter(ui, 'harness')
  let b = await ui.drawn()
  expect(textVon(b)).toContain('Version 0.2.0-beispiel')
  expect(textVon(b)).toContain('Neueste: 0.2.1-beispiel')
  expect(mitSchluessel(b, 'harness-aktualisieren').props?.variant).toBe('primary')
  // Der Schalter: Vorgabe Aus, wählbar An und wieder Aus (Owner 18.12.2026: „Das soll man an- oder ausstellen können.“).
  const schalter = mitSchluessel(b, 'harness-aktualisierung')
  expect(schalter.props?.label).toBe('Automatisch aktualisieren')
  expect((schalter.props?.options as { label: string }[]).map(o => o.label)).toEqual(['An', 'Aus'])
  expect(schalter.props?.value).toBe('handarbeit')
  await ui.select({ key: 'harness-aktualisierung', value: 'automatisch' })
  expect(mitSchluessel(await ui.drawn(), 'harness-aktualisierung').props?.value).toBe('automatisch')
  await ui.select({ key: 'harness-aktualisierung', value: 'handarbeit' })
  expect(mitSchluessel(await ui.drawn(), 'harness-aktualisierung').props?.value).toBe('handarbeit')
  await ui.press({ key: 'harness-aktualisieren' })
  b = await ui.drawn()
  expect(textVon(b)).toContain('Im Prototyp ohne Wirkung: hier würde der Harness auf die neueste Version gebracht.')
  await ui.unmount()
  expect(w.log.verboten).toEqual([])
})

test('Harness: die Roadmap steht in einer eigenen Karte, nicht neben dem Importieren, und öffnet in der App entweder Rootwork oder die Roadmap, beim Projekt der Sitzung', async ($, on) => {
  const w = await starte($, on)
  const ui = await mountFenster($, 'desktop')
  await zuReiter(ui, 'harness')
  let b = await ui.drawn()
  // Das Profil des Harness („Privat“) hat den Zugang Rootwork nicht: nicht verbunden, also die Roadmap des Harness.
  const karte = mitSchluessel(b, 'harness-roadmap')
  expect(karte.props?.backgroundColor).toBe(KARTE_GRUND)
  expect(textVon(karte)).toContain(W.harness.roadmapOhne)
  expect(mitSchluessel(karte, 'harness-roadmap-oeffnen').props?.label).toBe('Roadmap öffnen')
  expect(alleKnoten(b, k => k.type === 'Link')).toHaveLength(0)
  await ui.press({ key: 'harness-roadmap-oeffnen' })
  expect(rufe(w.log)).toEqual(roadmapRufe(roadmapKennung('rootwork-harness-mod'), 0))
  // Mit dem Zugang Rootwork im Profil „Privat“ (mit Konto) wird derselbe Platz zu „In Rootwork öffnen“; nie beides.
  await zuReiter(ui, 'profile')
  await ui.press({ key: 'profil-privat-aendern' })
  await ui.select({ key: 'profil-privat-zugang-neu', value: 'rootwork' })
  await ui.select({ key: 'profil-privat-rootwork-konto', value: 'privat-rootwork' })
  await zuReiter(ui, 'harness')
  b = await ui.drawn()
  expect(textVon(mitSchluessel(b, 'harness-roadmap'))).toContain('Karten und Phasen stehen in Rootwork (privat-rootwork).')
  expect(mitSchluessel(b, 'harness-roadmap-oeffnen').props?.label).toBe('In Rootwork öffnen')
  await ui.press({ key: 'harness-roadmap-oeffnen' })
  expect(rufe(w.log)).toEqual(rootworkRufe('https://rootwork.example/#/projects?projekt=rootwork-harness-mod'))
  expect(textVon(b)).not.toMatch(VERBOTEN)
  await ui.unmount()
})

test('Harness: Projekt importieren in drei Schritten: Projekt wählen, Vorschau mit Zahlen und Fehlern ansehen, bestätigen und das Ergebnis lesen; im Prototyp wird nichts angelegt', async ($, on) => {
  const w = await starte($, on)
  const ui = await mountFenster($, 'desktop')
  await zuReiter(ui, 'harness')
  let b = await ui.drawn()
  // Schritt 1: ein Wahlfeld mit den Projekten, die der Harness noch nicht kennt, und der Knopf für die Vorschau; noch keine Karte genannt.
  expect((mitSchluessel(b, 'import-quelle').props?.options as { value: string }[]).map(o => o.value)).toEqual(IMPORT_QUELLEN.map(q => q.id))
  expect(mitSchluessel(b, 'import-vorschau').props?.label).toBe(W.import.vorschau)
  expect(textVon(b)).not.toContain('Spendenziele festlegen')
  // Schritt 2: die Vorschau nennt das Ziel, die Phasen, je Karte Phase, Planpunkte und Zustand, am Ende die Zusammenfassung; der Fehler steht mit Grund.
  await ui.press({ key: 'import-vorschau' })
  b = await ui.drawn()
  let t = textZeilen(b).join('\n')
  expect(t).toContain('Ziel: Roadmap des Harness')
  expect(t).toContain('Projektphasen: Grundlagen, Finanzplan, Veröffentlichung')
  expect(t).toContain('Zielgruppen beschreiben')
  // Jede Karte der Vorschau ist ein graues Feld mit Titel, Phase und Planpunkten und dem Zustand; bei 100 Zellen stehen sie zu dritt und zu zweit nebeneinander.
  expect(textZeilen(mitSchluessel(b, 'import-karte-0'))).toEqual(['Zielgruppen beschreiben', 'Grundlagen · 4 Planpunkte', 'neu'])
  expect(t).toContain('ohne Phase, kommt unter „Finanzplan“ · 3 Planpunkte')
  expect(t).toContain('Veröffentlichung · 2 Planpunkte')
  expect(t).toContain('schon vorhanden')
  expect(t).toContain('Fehler: Kein Auftrag in der Quelle gefunden')
  expect(rasterZeilen(b, 'import-raster')).toEqual([[30, 30, 30], [46, 46]])
  expect(t).toContain('5 Karten: 3 neu, 1 schon vorhanden, 1 mit Fehler.')
  expect(mitSchluessel(b, 'import-ja').props?.variant).toBe('primary')
  // Abbrechen führt zurück zur Wahl, ohne etwas zu tun.
  await ui.press({ key: 'import-abbrechen' })
  expect(gibt(await ui.drawn(), 'import-quelle')).toBe(true)
  // Ein anderes Projekt hat andere Zahlen.
  await ui.select({ key: 'import-quelle', value: 'bible-story-map' })
  await ui.press({ key: 'import-vorschau' })
  expect(textZeilen(await ui.drawn()).join('\n')).toContain('3 Karten: 2 neu, 1 schon vorhanden, 0 mit Fehler.')
  await ui.press({ key: 'import-abbrechen' })
  // Schritt 3: bestätigen zeigt das Ergebnis mit dem Ziel, den einsortierten und den übersprungenen Karten; es steht dabei, dass im Prototyp nichts angelegt ist.
  await ui.select({ key: 'import-quelle', value: 'wee-business-plan' })
  await ui.press({ key: 'import-vorschau' })
  await ui.press({ key: 'import-ja' })
  b = await ui.drawn()
  t = textZeilen(b).join('\n')
  expect(t).toContain('Ergebnis: wee-business-plan')
  expect(t).toContain('3 Karten angelegt (Roadmap des Harness).')
  expect(t).toContain('1 Karte ohne Phase einer Phase zugeordnet.')
  expect(t).toContain('Nicht angelegt: 1 schon vorhanden, 1 mit Fehler.')
  expect(t).toContain(W.import.nichtAngelegt)
  expect(textVon(b)).not.toMatch(VERBOTEN)
  // Das Ergebnis öffnet beim importierten Projekt.
  await ui.press({ key: 'import-oeffnen' })
  expect(rufe(w.log)).toEqual(roadmapRufe('wee-business-plan', 0))
  // Noch ein Projekt: zurück zur Wahl.
  await ui.press({ key: 'import-nochmal' })
  expect(gibt(await ui.drawn(), 'import-quelle')).toBe(true)
  await ui.unmount()
  expect(w.log.verboten).toEqual([])
})

/** Wie breit das Fenster ist, in Zellen: schmal, so wie es in der Desktop-App angedockt steht, und breit. */
const BREITEN = [60, 100, 140] as const

/** Die Mindestbreite eines Rasters und ob es in einer Karte steht (dann hat es Linie und Rand abgezogen). */
function rasterArt(name: string): { min: number; innen: boolean } {
  if (name === 'kacheln') return { min: MIN_BREITE.kachel, innen: false }
  if (name === 'live-raster') return { min: MIN_BREITE.karte, innen: false }
  if (name === 'einst-ebene') return { min: MIN_BREITE.leiste, innen: false }
  return { min: MIN_BREITE.feld, innen: true }
}

/** Prüft jedes Raster im Baum: nichts läuft über den Rand, jede Zeile füllt ihre Breite, kein Block ist schmaler als seine Mindestbreite, wenn die Breite dafür reicht, und es stehen nie mehr Blöcke in einer Zeile, als hineinpassen. */
function pruefeRaster(baum: unknown, bodyColumns: number, wo: string): number {
  const namen = rasterNamen(baum)
  for (const name of namen) {
    const art = rasterArt(name)
    const breite = bodyColumns - RASTER.rand - (art.innen ? RASTER.karteInnen : 0)
    const maximal = Math.max(1, Math.floor((breite + RASTER.luecke) / (art.min + RASTER.luecke)))
    for (const [i, zeile] of rasterZeilen(baum, name).entries()) {
      const belegt = zeile.reduce((summe, b) => summe + b, 0) + (zeile.length - 1) * RASTER.luecke
      const was = `${wo} · ${name} · Zeile ${i} bei ${bodyColumns} Zellen: ${zeile.join(' + ')}`
      expect(belegt, `${was} läuft über den Rand`).toBeLessThanOrEqual(breite)
      expect(breite - belegt, `${was} füllt die Zeile nicht`).toBeLessThan(zeile.length)
      expect(zeile.length, `${was} hat mehr Blöcke, als hineinpassen`).toBeLessThanOrEqual(maximal)
      if (breite >= art.min) for (const b of zeile) expect(b, `${was} ist schmaler als die Mindestbreite ${art.min}`).toBeGreaterThanOrEqual(art.min)
    }
  }
  return namen.length
}

test('Raster: bei schmalem, mittlerem und breitem Fenster läuft nichts über den Rand, jede Zeile füllt ihre Breite, und kein Block steht schmaler als seine Mindestbreite', async ($, on) => {
  await starte($, on)
  const ui = await mountFenster($, 'desktop')
  let geprueft = 0
  for (const breite of BREITEN) {
    await ui.redraw({ ...FENSTER, bodyColumns: breite })
    for (const r of REITER) {
      await zuReiter(ui, r.kennung)
      if (r.kennung === 'einstellungen') {
        // Alle drei Ebenen: auf Projekt und Sitzung gibt es das Wahlfeld daneben und keine Sperren.
        for (const ebene of ['harness', 'projekt', 'sitzung']) {
          await ui.press({ key: `ebene-${ebene}` })
          geprueft += pruefeRaster(await ui.drawn(), breite, `Einstellungen ${ebene}`)
        }
        await ui.press({ key: 'ebene-harness' })
      } else if (r.kennung === 'profile') {
        geprueft += pruefeRaster(await ui.drawn(), breite, 'Profile')
        await ui.press({ key: 'profil-privat-aendern' })
        geprueft += pruefeRaster(await ui.drawn(), breite, 'Profile beim Ändern')
        await ui.press({ key: 'profil-privat-fertig' })
      } else if (r.kennung === 'harness') {
        geprueft += pruefeRaster(await ui.drawn(), breite, 'Harness')
        await ui.press({ key: 'import-vorschau' })
        geprueft += pruefeRaster(await ui.drawn(), breite, 'Harness, Vorschau des Imports')
        await ui.press({ key: 'import-abbrechen' })
      } else {
        geprueft += pruefeRaster(await ui.drawn(), breite, 'Live')
      }
    }
  }
  // Es wurden wirklich Raster geprüft (nicht nur leere Bäume).
  expect(geprueft).toBeGreaterThan(40)
  await ui.unmount()
})

test('Raster: dieselben Blöcke stehen bei schmalem Fenster untereinander, bei mittlerem zu dritt und zu zweit und bei breitem zu vier und zu zweit (Owner 19.12.2026: „wenn genug Platz ist, könnten die nebeneinander stacken“)', async ($, on) => {
  await starte($, on)
  const ui = await mountFenster($, 'desktop')
  await zuReiter(ui, 'einstellungen')
  // Schmal (60 Zellen): jede Sperre allein in ihrer Zeile, 54 Zellen breit; kein Block steht schmal links.
  await ui.redraw({ ...FENSTER, bodyColumns: 60 })
  expect(rasterZeilen(await ui.drawn(), 'sperren-raster')).toEqual([[54], [54], [54], [54], [54]])
  expect(rasterZeilen(await ui.drawn(), 'allgemein-raster')).toEqual([[54], [54], [54]])
  // Die drei Kacheln des Kopfstreifens passen bei 58 Zellen zu zweit, die dritte füllt ihre Zeile allein.
  expect(rasterZeilen(await ui.drawn(), 'kacheln')).toEqual([[28, 28], [58]])
  // Mittel (100): drei und zwei; Arbeitsweg, Zugangs-Profil und Untergrenze stehen zu dritt in einer Zeile.
  await ui.redraw({ ...FENSTER, bodyColumns: 100 })
  expect(rasterZeilen(await ui.drawn(), 'sperren-raster')).toEqual([[30, 30, 30], [46, 46]])
  expect(rasterZeilen(await ui.drawn(), 'allgemein-raster')).toEqual([[30, 30, 30]])
  expect(rasterBloecke(await ui.drawn(), 'allgemein-raster')).toEqual([['einst-arbeitsweg', 'einst-profil', 'rechner']])
  // Breit (140): die Zeilen füllen 134 Zellen; fünf Typen als drei und zwei, nie als vier und einer.
  await ui.redraw({ ...FENSTER, bodyColumns: 140 })
  expect(rasterZeilen(await ui.drawn(), 'agenten-raster')).toEqual([[44, 44, 44], [66, 66]])
  expect(rasterZeilen(await ui.drawn(), 'allgemein-raster')).toEqual([[44, 44, 44]])
  // Auf der Ebene Projekt hat „Allgemein“ nur zwei Felder; sie stehen zu zweit und füllen die Zeile, statt links allein zu stehen.
  await ui.press({ key: 'ebene-projekt' })
  expect(rasterZeilen(await ui.drawn(), 'allgemein-raster')).toEqual([[66, 66]])
  // Live: vier Karten zu zweit.
  await zuReiter(ui, 'live')
  await ui.redraw({ ...FENSTER, bodyColumns: 100 })
  expect(rasterBloecke(await ui.drawn(), 'live-raster')).toEqual([['karte-12', 'karte-66'], ['karte-71', 'karte-58']])
  expect(rasterZeilen(await ui.drawn(), 'live-raster')).toEqual([[48, 48], [48, 48]])
  await ui.unmount()
})

test('Fenster: die kleine Form trägt dieselben Symbole wie das große (Karten in Arbeit, freier Arbeitsspeicher, Hinweise); auf dem Terminal bleibt es die eine Zeile; auf einer anderen Fläche steht ein Satz, nie eine leere Fläche', async ($, on) => {
  await starte($, on)
  // Die Desktop-App kann das Fenster als kleine Form seitlich zeigen (Typen der App: `placement: 'widget'`); dort stand vorher nur ein Satz ohne Symbol (Owner 19.12.2026: „diese coole Symbolik fehlt rechts in der Mod“).
  const klein = await mountFenster($, 'desktop', 'widget')
  const kleinBaum = await klein.drawn()
  expect(textZeilen(kleinBaum)).toEqual(['4 Karten in Arbeit', W.kopf.frei(W.rechner.gb(RECHNER.freeGb)), '2 Hinweise'])
  expect(alleKnoten(kleinBaum, k => k.type === 'Svg').map(k => k.props?.alt)).toEqual(['4 Karten in Arbeit', 'Arbeitsspeicher', '2 Hinweise'])
  expect(alleKnoten(kleinBaum, k => k.type === 'Button')).toHaveLength(0)
  await klein.unmount()
  const kleinTerminal = await mountFenster($, 'terminal', 'widget')
  expect(textVon(await kleinTerminal.drawn())).toBe('4 Karten in Arbeit')
  expect(alleKnoten(await kleinTerminal.drawn(), k => k.type === 'Svg')).toHaveLength(0)
  await kleinTerminal.unmount()
  const handy = await $.ui.mount({
    plugin: 'rootwork-harness',
    surface: 'mobile',
    component: 'Pane',
    requestId: 'rootwork-harness',
    props: { title: 'x', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} },
  })
  expect(textVon(await handy.drawn())).toBe(W.prototyp)
  await handy.unmount()
})

test('Symbole: die Desktop-App zeichnet Linien-Symbole aus Lucide als Bild, jedes mit Namen; das Terminal zeichnet keine; kein Zeichen aus dem Zeichensatz steht mehr in der Desktop-Oberfläche', async ($, on) => {
  await starte($, on)
  // Leiste: sechs Symbole, je eines vor Sitzungstyp, Arbeitsweg, Modell, Karte, Hinweisen und dem Knopf zum Fenster (Owner 19.12.2026: „Viel Schrift, keine Symboliken.“).
  for (const surface of OBERFLAECHEN) {
    const leiste = await mountLeiste($, surface)
    const svgs = alleKnoten(await leiste.drawn(), k => k.type === 'Svg')
    if (surface === 'desktop') {
      expect(svgs.map(k => k.props?.alt)).toEqual(['Sitzungstyp', 'Arbeitsweg', 'Modell und Aufwand', 'Karte', '2 Hinweise · Arbeitsspeicher knapp', 'Seitenleiste'])
    } else {
      expect(svgs, surface).toHaveLength(0)
    }
    await leiste.unmount()
  }
  // Fenster: auf der Desktop-App Symbole mit fester Größe und Strichfarbe, auf dem Terminal keine, dort bleibt das Zeichen als Text.
  const terminal = await mountFenster($, 'terminal')
  expect(alleKnoten(await terminal.drawn(), k => k.type === 'Svg')).toHaveLength(0)
  expect(textZeilen(await terminal.drawn()).join('\n')).toContain('✘ zu wenig frei')
  await terminal.unmount()
  const ui = await mountFenster($, 'desktop')
  const alteZeichen = ['✓', '✘', '⧖', '⬈', '✕', '▸', '▾', '▶', '▼']
  for (const r of REITER) {
    await zuReiter(ui, r.kennung)
    const b = await ui.drawn()
    const svgs = alleKnoten(b, k => k.type === 'Svg')
    expect(svgs.length, r.kennung).toBeGreaterThanOrEqual(4)
    for (const s of svgs) {
      const quelle = String(s.props?.source)
      expect(quelle.startsWith('<svg'), `${r.kennung} ${String(s.props?.alt)}`).toBe(true)
      expect(quelle, r.kennung).toContain(`stroke-width="${SYMBOL.strich}"`)
      expect(String(s.props?.alt), r.kennung).not.toBe('')
      expect([s.props?.width, s.props?.height], r.kennung).toEqual([SYMBOL.groesse, SYMBOL.groesse])
    }
    for (const z of alteZeichen) expect(textVon(b), `${r.kennung} ${z}`).not.toContain(z)
  }
  // Der Zustand „zu wenig frei“ trägt das rote Kreuz im Kreis, „genug“ nach der Wahl von 3 GB den grünen Haken.
  await zuReiter(ui, 'live')
  const rot = alleKnoten(await ui.drawn(), k => k.type === 'Svg' && k.props?.alt === 'zu wenig frei')
  expect(rot).toHaveLength(1)
  expect(String(rot[0]?.props?.source)).toContain(`stroke="${SYMBOL.rot}"`)
  // Die Rückmeldung hat einen Knopf „Schließen“ mit dem Symbol „x“ neben sich, kein ✕; der Knopf trägt nur sein Wort.
  await ui.press({ key: 'kachel-sichern' })
  const meldung = mitSchluessel(await ui.drawn(), 'meldung')
  const zu = mitSchluessel(meldung, 'meldung-zu-knopf')
  expect(zu.type).toBe('Button')
  expect(zu.props?.label).toBe('Schließen')
  expect(alleKnoten(zu, k => k.type === 'Svg')).toHaveLength(0)
  expect(alleKnoten(meldung, k => k.type === 'Svg').map(k => k.props?.alt)).toEqual(['Schließen'])
  await ui.press({ key: 'meldung-zu-knopf' })
  await ui.unmount()
})
