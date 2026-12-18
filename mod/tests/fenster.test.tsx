// Tests der Leiste und des Seitenfensters des Prototyps. Sie prüfen den gezeichneten Baum auf Desktop-App und Terminal (nicht das Bild), die Knöpfe und die Auswahlfelder, die Vererbung
// der Einstellungen über Harness, Projekt und Sitzung, die Verwaltung der Zugangs-Profile und dass der Mod nichts tut, was er nie tun darf.
// Aufbau des Fensters (Owner 18.12.2026: „Reiter und Kopfstreifen“): oben der Kopfstreifen mit drei Kacheln, darunter vier Reiter, von denen immer einer sichtbar ist; Live ist der erste.
import { expect } from 'claude-code/testing'
import { test } from './zeit'

import { REITER } from '../hooks/abschnitte'
import { KARTEN, PROJEKTE, SITZUNGEN } from '../hooks/beispieldaten'
import { KAESTCHEN_ZEICHEN, KNOPF_SYMBOL } from '../hooks/stil'
import { W } from '../hooks/woerter'
import { alleKnoten, gibt, kinder, mitSchluessel, textVon, textZeilen } from './baum'
import { OBERFLAECHEN, mountFenster, mountLeiste, starte } from './welt'

/** Wörter, die nicht in der Oberfläche stehen dürfen: interne Begriffe der alten Wege und des Codes (Regel „Beschriftung in Nutzersprache“, O20 der Werkbank). */
const VERBOTEN = /Unlazy|Arbeitspaket|Leaf|Gate|Issue|Token|Kaskade|Weiche|Scope|Stub|undefined|\[object|null|NaN/

type Fenster = Awaited<ReturnType<typeof mountFenster>>
const zuReiter = (ui: Fenster, kennung: string) => ui.press({ key: `reiter-${kennung}` })

test('Leiste: genau der Name, darunter klein grau die Version, rechts ein Symbolknopf, sonst nichts', async ($, on) => {
  await starte($, on)
  for (const surface of OBERFLAECHEN) {
    const ui = await mountLeiste($, surface)
    const baum = await ui.drawn()
    expect(kinder(mitSchluessel(baum, 'leiste')).map(k => String(k.props?.key)), surface).toEqual(['leiste-name', 'leiste-fenster'])
    expect(textZeilen(baum), surface).toEqual([W.leisteName, '0.2.0-beispiel', KNOPF_SYMBOL.fensterOeffnen])
    const knopf = mitSchluessel(baum, 'leiste-fenster')
    expect(knopf.type, surface).toBe('Button')
    expect(alleKnoten(baum, k => k.type === 'Button'), surface).toHaveLength(1)
    await ui.unmount()
  }
})

test('Leiste: der Knopf öffnet das Seitenfenster mit der Kennung des Mods; der Befehl meldet sich an; die Statuszeile steht', async ($, on) => {
  const w = await starte($, on)
  expect(w.log.befehle).toEqual(['rootwork-harness'])
  expect(w.log.status).toHaveLength(1)
  expect(w.log.status[0]).toContain('rootwork-harness-mod · main · 3 ungesichert')
  const ui = await mountLeiste($, 'desktop')
  await ui.press({ key: 'leiste-fenster' })
  expect(w.log.geoeffnet).toEqual([{ id: 'rootwork-harness-mod', title: W.fensterTitel }])
  await ui.unmount()
  expect(w.log.verboten).toEqual([])
})

test('Fenster: ein Kopfstreifen mit drei Kacheln und vier Reiter; der erste, Live, ist gewählt', async ($, on) => {
  await starte($, on)
  expect(REITER.map(r => r.name)).toEqual(['Live', 'Einstellungen', 'Profile', 'Harness'])
  for (const surface of OBERFLAECHEN) {
    const ui = await mountFenster($, surface)
    const baum = await ui.drawn()
    for (const kachel of ['kachel-rechner', 'kachel-version', 'kachel-hinweise']) expect(gibt(baum, kachel), `${surface} ${kachel}`).toBe(true)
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
    expect(t, surface).toContain('✘ zu wenig frei')
    expect(t, surface).toContain('0.2.0-beispiel')
    expect(t, surface).toContain('Neu: 0.2.1-beispiel')
    expect(t, surface).toContain('2 Hinweise')
    expect(t, surface).toContain('rootwork-harness-mod · main')
    expect(t, surface).toContain('Ungesicherte Arbeit: 3 Dateien dieser Arbeitskopie sind noch nicht gesichert.')
    expect(t, surface).toContain('Im Benutzerordner liegt Fremdmaterial: 2 Funde, sie gehören nicht zum Harness.')
    await ui.unmount()
  }
})

test('Live: die Karten in Arbeit mit Weg, Agententyp, Kästchen und „3 von 6“; eine Karte klappt auf und zeigt Plan, Kommentare und den Link', async ($, on) => {
  await starte($, on)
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
    // Zu: kein Plan mit Wortlaut, keine Kommentare.
    expect(text, surface).not.toContain('Import schreiben')
    // Jede Karte ist ein Rahmen.
    expect(mitSchluessel(baum, 'karte-66').props?.borderStyle, surface).toBe('round')
    await ui.press({ key: 'karte-66-kopf' })
    const auf = await ui.drawn()
    const aufText = textZeilen(auf).join('\n')
    expect(aufText, surface).toContain('Import schreiben')
    expect(aufText, surface).toContain(W.live.kommentare)
    expect(aufText, surface).toContain('Die Quelle liefert Termine ohne Uhrzeit')
    expect(alleKnoten(auf, k => k.type === 'Link' && String(k.props?.href).endsWith('/issues/66')), surface).toHaveLength(1)
    // Offen oder zu gehört zur Sitzung und bleibt bis zum nächsten Durchlauf: wieder zuklappen.
    await ui.press({ key: 'karte-66-kopf' })
    await ui.unmount()
  }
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
  expect(textZeilen(b).join('\n')).toContain('✓ genug frei')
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
    expect(mitSchluessel(b, `agent-${typ}`).props?.borderStyle, typ).toBe('round')
  }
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
  // Ansehen: Konto und Zustand je Dienst, nie ein Schlüssel; jedes Profil ist eine Karte mit Rahmen.
  const t = textZeilen(b).join('\n')
  expect(t).toContain('coastcoder439 · ')
  expect(t).toContain('✓ angemeldet')
  expect(t).toContain('✘ fehlt')
  expect(t).toContain('⧖ läuft bald ab')
  expect(mitSchluessel(b, 'profil-privat').props?.borderStyle).toBe('round')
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
  // Neues Profil: erscheint mit allen Diensten „fehlt“, das Feld zum Benennen ist offen.
  await ui.press({ key: 'profil-neu' })
  b = await ui.drawn()
  const neu = alleKnoten(b, k => /^profil-profil-.*-name-feld$/.test(String(k.props?.key)))
  expect(neu).toHaveLength(1)
  const feldKey = String(neu[0]?.props?.key)
  await ui.input({ key: feldKey, text: 'Testkonto' })
  expect(textVon(await ui.drawn())).toContain('Testkonto')
  // Ändern: je Dienst ein Wahlfeld für das Konto; eine Wahl macht aus „fehlt“ ein angemeldetes Konto.
  const id = feldKey.replace(/^profil-/, '').replace(/-name-feld$/, '')
  await ui.press({ key: `profil-${id}-aendern` })
  await ui.select({ key: `profil-${id}-github-konto`, value: 'coastcoder439' })
  b = await ui.drawn()
  expect(textZeilen(b).join('\n')).toContain('coastcoder439 · ')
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
  await ui.press({ key: 'meldung-zu' })
  expect(gibt(await ui.drawn(), 'meldung')).toBe(false)
  await ui.unmount()
  expect(w.log.verboten).toEqual([])
})

test('Harness: Version, Aktualisieren, der Schalter „Automatisch aktualisieren“ mit An und Aus, Roadmap als Link, Projekt importieren', async ($, on) => {
  const w = await starte($, on)
  const ui = await mountFenster($, 'desktop')
  await zuReiter(ui, 'harness')
  let b = await ui.drawn()
  expect(textVon(b)).toContain('Version 0.2.0-beispiel')
  expect(textVon(b)).toContain('Neueste: 0.2.1-beispiel')
  expect(mitSchluessel(b, 'harness-aktualisieren').props?.variant).toBe('primary')
  expect(alleKnoten(b, k => k.type === 'Link' && String(k.props?.href) === 'https://claude.ai/artifact/XFYUAwoGwpv5QW2odLEiXw')).toHaveLength(1)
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
  await ui.press({ key: 'harness-importieren' })
  expect(textVon(await ui.drawn())).toContain('hier würde ein Projekt mit Roadmap, Karten und Plänen eingelesen und einsortiert.')
  await ui.unmount()
  expect(w.log.verboten).toEqual([])
})

test('Fenster: die kleine Form nennt die Zahl der Karten in Arbeit; auf einer anderen Fläche steht ein Satz, nie eine leere Fläche', async ($, on) => {
  await starte($, on)
  const klein = await mountFenster($, 'desktop', 'widget')
  expect(textVon(await klein.drawn())).toBe('4 Karten in Arbeit')
  await klein.unmount()
  const handy = await $.ui.mount({
    plugin: 'rootwork-harness-mod',
    surface: 'mobile',
    component: 'Pane',
    requestId: 'rootwork-harness-mod',
    props: { title: 'x', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} },
  })
  expect(textVon(await handy.drawn())).toBe(W.prototyp)
  await handy.unmount()
})
