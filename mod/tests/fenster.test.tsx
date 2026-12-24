// Tests der Leiste und des Seitenfensters. Sie prüfen den gezeichneten Baum auf Desktop-App und Terminal (nicht das Bild), dass jeder Knopf und jedes Feld den richtigen Befehl des Harness
// startet, dass sein Satz oben steht (auch bei Fehlern) und dass der Mod nichts tut, was er nie tun darf.
// Aufbau des Fensters (Owner 18.12.2026: „Reiter und Kopfstreifen“): oben der Kopfstreifen mit drei Kacheln, darunter vier Reiter, von denen immer einer sichtbar ist; Live ist der erste.
import { type Engine, expect } from 'claude-code/testing'
import { test } from './zeit'

import { REITER } from '../hooks/abschnitte'
import { FENSTER_ID } from '../hooks/kennung'
import { MIN_BREITE, RASTER } from '../hooks/stil'
import { W } from '../hooks/woerter'
import { alleKnoten, gibt, mitSchluessel, rasterNamen, rasterZeilen, textVon, textZeilen } from './baum'
import { AUFTRAG, KARTEN, LOKAL, ROADMAP, ROOTWORK, SITZUNG, VORSCHAU } from './beispiel'
import { FENSTER, OBERFLAECHEN, type Protokoll, ZEIT, mountFenster, mountLeiste, oeffne, starte } from './welt'

/** Wörter, die nicht in der Oberfläche stehen dürfen: interne Begriffe der alten Wege und des Codes. „Karte“ heißt nur, was auf einem Board liegt. */
const VERBOTEN = /Unlazy|Arbeitspaket|Leaf|Gate|Issue|Token|Kaskade|Weiche|Scope|Stub|undefined|\[object|null|NaN/

/** Ein Befehl, wie der Mod ihn abschickt: mit der Sitzung, außer er nennt selbst eine. */
const mit = (befehl: string) => (befehl.includes('--sitzung') ? befehl : `${befehl} --sitzung ${SITZUNG}`)
/** Was seit dem letzten Aufruf an Befehlen und Werkzeugen gerufen wurde. */
const befehle = (log: Protokoll) => log.aufrufe.splice(0)
const rufe = (log: Protokoll) => log.werkzeuge.splice(0)
/** Die Rufe, mit denen die Roadmap bei einem Projekt öffnet; `nummer` ist die des vorhandenen Eintrags (0: noch keiner). */
const roadmapRufe = (wunsch: Record<string, unknown>, nummer: number) => [
  expect.objectContaining({ tool: 'ArtifactData', action: 'get', url: ROADMAP, collection: 'data/users/me', doc_id: 'projektwahl' }),
  expect.objectContaining({ tool: 'ArtifactData', action: 'set', data: { ...wunsch, am: ZEIT }, ...(nummer === 0 ? {} : { if_version: nummer }) }),
  expect.objectContaining({ tool: 'Artifact', action: 'open', url: ROADMAP }),
  expect.objectContaining({ tool: 'mcp__ccd_view__show_pane', pane: 'artifact' }),
]
const rootworkRufe = (adresse: string) => [expect.objectContaining({ tool: 'mcp__Claude_Browser__preview_start', url: adresse }), expect.objectContaining({ tool: 'mcp__ccd_view__show_pane', pane: 'preview' })]

type Fenster = Awaited<ReturnType<typeof mountFenster>>
const zuReiter = (ui: Fenster, kennung: string) => ui.press({ key: `reiter-${kennung}` })
const text = async (ui: Fenster) => textZeilen(await ui.drawn()).join('\n')

test('Leiste: Name mit Version, Sitzungstyp, Arbeitsweg, Modell mit Aufwand, Karte, Warnzeichen und Knopf; auf dem Terminal darunter, was es ist', async ($, on) => {
  const w = await starte($, on)
  expect(w.log.befehle).toEqual(['rootwork-harness'])
  // Beim Start liest der Mod den Stand ohne Netz; die Karten erst, wenn das Fenster offen ist.
  expect(w.log.gelesen).toEqual([mit('fenster lokal')])
  expect(w.log.status.at(-1)).toContain('rootwork-harness-mod · main · 3 ungesichert')
  for (const surface of OBERFLAECHEN) {
    const ui = await mountLeiste($, surface)
    const baum = await ui.drawn()
    expect(textZeilen(baum), surface).toEqual(
      surface === 'desktop'
        ? [W.leisteName, '0.2.0', 'Bauer', 'Einfacher Weg', 'Sonnet · Hoch', '#12', 'Mod']
        : [W.leisteName, '0.2.0', 'Bauer', 'Sitzungstyp', 'Einfacher Weg', 'Arbeitsweg', 'Sonnet · Hoch', 'Modell und Aufwand', '#12', 'Karte', '! 2 Hinweise · Arbeitsspeicher knapp'],
    )
    expect(mitSchluessel(baum, 'leiste-fenster-knopf').type, surface).toBe('Button')
    await ui.unmount()
  }
  // Sind die Karten gelesen, steht neben der Nummer der Titel.
  const fenster = await oeffne($, w)
  await fenster.unmount()
  const leiste = await mountLeiste($, 'desktop')
  expect(textZeilen(await leiste.drawn())).toContain('#12 Frontend-Prototyp des Plugins')
  await leiste.unmount()
  expect(w.log.verboten).toEqual([])
})

test('Leiste: der Knopf öffnet das Fenster, ein schon offenes wird erst geschlossen; lässt es sich nicht öffnen, sagt eine Meldung warum', async ($, on) => {
  const w = await starte($, on)
  const ui = await mountLeiste($, 'desktop')
  await ui.press({ key: 'leiste-fenster-knopf' })
  expect(w.log.geoeffnet).toEqual([{ id: FENSTER_ID, title: W.fensterTitel }])
  await ui.press({ key: 'leiste-warnung-knopf' })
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

test('Kopfstreifen: drei Kacheln mit ihren Knöpfen; jede Wahl startet ihren Befehl, „Jetzt sichern“ gibt der Sitzung den Auftrag', async ($, on) => {
  const w = await starte($, on, { antworten: args => (args[0] === 'repo' ? { ok: true, satz: 'Sichern.', daten: { auftrag: AUFTRAG } } : undefined) })
  const ui = await oeffne($, w)
  const b = await ui.drawn()
  expect(textZeilen(mitSchluessel(b, 'kachel-rechner'))).toEqual(['Arbeitsspeicher', '3,6 GB frei', 'von 31,7 GB', W.rechner.zuWenig])
  expect(textZeilen(mitSchluessel(b, 'kachel-version'))).toEqual(['Harness', '0.2.0', 'Neu: 0.2.1', 'Aktualisieren'])
  expect(textZeilen(mitSchluessel(b, 'kachel-hinweise'))).toEqual(['Hinweise', '2 Hinweise', '3 Dateien nicht gesichert', '2 Funde im Benutzerordner', 'rootwork-harness-mod · main', 'Jetzt sichern', 'Ordner zeigen'])
  expect(await text(ui)).toContain('Ungesicherte Arbeit: a.ts, b.ts, c.ts sind noch nicht gesichert.')
  const grenze = mitSchluessel(b, 'kachel-untergrenze')
  expect((grenze.props?.options as { label: string }[]).map(o => o.label)).toEqual(['2 GB', '3 GB', '4 GB'])
  await ui.select({ key: 'kachel-untergrenze', value: '3' })
  expect(befehle(w.log)).toEqual([mit('einstellung setzen --feld untergrenzeGb --wert 3 --ebene harness')])
  expect(textVon(await ui.drawn())).toContain('einstellung setzen: erledigt.')
  await ui.press({ key: 'meldung-zu-knopf' })
  await ui.press({ key: 'kachel-aktualisieren' })
  expect(befehle(w.log)).toEqual([mit('aktualisierung jetzt')])
  await ui.press({ key: 'kachel-ordner' })
  expect(befehle(w.log)).toEqual([mit('fenster ordner')])
  await ui.press({ key: 'kachel-sichern' })
  await w.warte()
  expect(befehle(w.log)).toEqual([mit('repo sichern')])
  expect(w.log.auftraege).toEqual([AUFTRAG])
  expect(textVon(await ui.drawn())).toContain(W.auftragGegeben)
  await ui.unmount()
  expect(w.log.verboten).toEqual([])
})

test('Fenster: ein Befehl, der scheitert, schreibt seinen Satz oben; einer, der nicht läuft, bekommt den Satz vom Fenster', async ($, on) => {
  const w = await starte($, on, { antworten: args => (args[0] === 'aktualisierung' ? { ok: false, satz: 'Die Aktualisierung geht nur mit Netz.' } : args[0] === 'einstellung' ? 'stumm' : undefined) })
  const ui = await oeffne($, w)
  await ui.press({ key: 'kachel-aktualisieren' })
  expect(textVon(await ui.drawn())).toContain('Die Aktualisierung geht nur mit Netz.')
  await ui.select({ key: 'kachel-untergrenze', value: '2' })
  expect(textVon(await ui.drawn())).toContain('Der Befehl „harness einstellung setzen“ hat nicht geantwortet (Frist 60 Sekunden). Versuche es noch einmal.')
  await ui.unmount()
})

test('Fenster: vier Reiter, immer nur einer sichtbar; die Projekte zum Importieren liest erst der Reiter „Harness“; keine verbotenen Wörter', async ($, on) => {
  const w = await starte($, on)
  expect(REITER.map(r => r.name)).toEqual(['Live', 'Einstellungen', 'Profile', 'Harness'])
  const ui = await oeffne($, w)
  expect(w.log.gelesen.join('\n')).not.toContain('--mit-import')
  const kennzeichen: Record<string, string> = { live: 'karte-rootwork-66', einstellungen: 'einst-arbeitsweg', profile: 'profil-neu', harness: 'harness-aktualisieren' }
  for (const r of REITER) {
    await zuReiter(ui, r.kennung)
    await w.warte()
    const baum = await ui.drawn()
    expect(mitSchluessel(baum, `reiter-${r.kennung}`).props?.variant, r.kennung).toBe('primary')
    for (const [andere, schluessel] of Object.entries(kennzeichen)) expect(gibt(baum, schluessel), `${r.kennung} zeigt ${andere}`).toBe(andere === r.kennung)
    expect(textVon(baum), r.kennung).not.toMatch(VERBOTEN)
  }
  expect(w.log.gelesen).toContain(mit('fenster lokal --mit-import'))
  await ui.unmount()
})

test('Fenster: läuft noch der alte Harness oder fehlt ein Teil, steht das da', async ($, on) => {
  const w = await starte($, on, { lokal: { ...LOKAL, alterHarness: true, meldungen: ['Sitzungen ließ sich nicht lesen: kaputt'] } })
  const ui = await oeffne($, w)
  expect(await text(ui)).toContain(LOKAL.umstellen)
  expect(await text(ui)).toContain('Sitzungen ließ sich nicht lesen: kaputt')
  await ui.unmount()
})

test('Live: die Karten in Arbeit kurz plus öffnen; mit Rootwork genau die Karte, ohne die Roadmap beim Projekt und bei der Karte', async ($, on) => {
  const w = await starte($, on)
  const ui = await oeffne($, w)
  const t = await text(ui)
  expect(t).toContain('#66 Import: Partner-Termine')
  expect(t).toContain('Bauer arbeitet · Erweiterter Weg · rootwork')
  expect(t).toContain('Die Sitzung arbeitet selbst · Einfacher Weg · rootwork-harness-mod')
  expect(t).toContain('1 von 3')
  expect(t).toContain('2 Kommentare')
  expect(t).not.toContain('Import schreiben')
  expect(t).not.toContain('Profile folgen')
  const b = await ui.drawn()
  expect(mitSchluessel(b, 'karte-rootwork-66-oeffnen').type).toBe('Button')
  expect(textVon(mitSchluessel(b, 'karte-rootwork-66-oeffnen'))).toBe(W.live.oeffnenRootwork)
  expect(textVon(mitSchluessel(b, 'karte-rootwork-harness-mod-12-oeffnen'))).toBe(W.live.oeffnenRoadmap)
  rufe(w.log)
  await ui.press({ key: 'karte-rootwork-66-oeffnen' })
  expect(rufe(w.log)).toEqual(rootworkRufe(`${ROOTWORK}#/projects?karte=karte-66`))
  expect(w.log.geschlossen).toEqual([FENSTER_ID])
  await ui.press({ key: 'karte-rootwork-harness-mod-12-oeffnen' })
  expect(rufe(w.log)).toEqual(roadmapRufe({ projekt: 'rootwork-harness-mod', karte: 12 }, 0))
  await ui.press({ key: 'karte-rootwork-harness-mod-12-oeffnen' })
  expect(rufe(w.log)).toEqual(roadmapRufe({ projekt: 'rootwork-harness-mod', karte: 12 }, 1))
  await ui.unmount()
})

test('Live: lässt sich das Projekt nicht vorwählen, öffnet die Roadmap trotzdem und eine Meldung sagt es', async ($, on) => {
  const w = await starte($, on, { datenbankAus: true })
  const ui = await oeffne($, w)
  await ui.press({ key: 'karte-rootwork-harness-mod-12-oeffnen' })
  expect(rufe(w.log).slice(-2)).toEqual(roadmapRufe({}, 0).slice(2))
  expect(w.log.meldungen).toEqual([W.oeffnen.ohneProjekt])
  await ui.unmount()
})

test('Live: hat die App die Artefakt-Ansicht nicht, öffnet die Roadmap im Browser-Fenster beim Projekt und bei der Karte', async ($, on) => {
  const w = await starte($, on, { artefaktAus: true })
  const ui = await oeffne($, w)
  rufe(w.log)
  await ui.press({ key: 'karte-rootwork-harness-mod-12-oeffnen' })
  expect(rufe(w.log).slice(-2)).toEqual(rootworkRufe(`${ROADMAP}#rootwork-harness-mod/12`))
  expect(w.log.meldungen).toEqual([])
  await ui.unmount()
})

test('Live: schweigt die Sitzung einer Karte länger als eingestellt, steht „keine Meldung seit“; lassen sich die Karten nicht lesen, steht der Satz', async ($, on) => {
  const alt = KARTEN.map(k => (k.nummer === 66 ? { ...k, zuletzt: ZEIT - 45 * 60_000 } : k))
  let kaputt = false
  const w = await starte($, on, { karten: alt, antworten: args => (kaputt && args[1] === 'karten' ? { ok: false, satz: 'GitHub antwortet nicht.' } : undefined) })
  const ui = await oeffne($, w)
  expect(await text(ui)).toContain('keine Meldung seit 45 Minuten')
  kaputt = true
  await w.uhr.advance(60_000)
  await w.warte()
  const t = await text(ui)
  expect(t).toContain('GitHub antwortet nicht.')
  // Die alten Karten bleiben stehen.
  expect(t).toContain('#66 Import: Partner-Termine')
  await ui.unmount()
})

test('Live: das Blinken wechselt zwischen Blau und Grau, solange ein Schritt läuft', async ($, on) => {
  const w = await starte($, on)
  const ui = await oeffne($, w)
  const grau = async () => JSON.stringify(await ui.drawn()).match(/"color":"inactive"/g)?.length ?? 0
  const vorher = await grau()
  expect(JSON.stringify(await ui.drawn())).toContain('"color":"suggestion"')
  await w.uhr.advance(1000)
  await w.uhr.settle()
  expect(await grau()).toBeGreaterThan(vorher)
  await ui.unmount()
})

test('Einstellungen: jede Wahl schreibt die gewählte Ebene und ihr Ziel; die Vorauswahl ist das Projekt und die Sitzung des Fensters', async ($, on) => {
  const w = await starte($, on)
  const ui = await oeffne($, w)
  await zuReiter(ui, 'einstellungen')
  await ui.select({ key: 'einst-arbeitsweg-wahl', value: 'einfach' })
  await ui.select({ key: 'einst-profil-wahl', value: 'firma' })
  await ui.input({ key: 'einst-dateien-zahl', text: '5' })
  await ui.input({ key: 'einst-minuten-zahl', text: '90' })
  await ui.input({ key: 'einst-warntage-zahl', text: '14' })
  await ui.select({ key: 'agent-bauer-modell', value: 'claude-opus' })
  await ui.select({ key: 'agent-bauer-aufwand', value: 'max' })
  expect(befehle(w.log)).toEqual(
    [
      'einstellung setzen --feld arbeitsweg --wert einfach --ebene harness',
      'einstellung setzen --feld profil --wert firma --ebene harness',
      'einstellung setzen --feld hinweise.dateien --wert 5 --ebene harness',
      'einstellung setzen --feld hinweise.minuten --wert 90 --ebene harness',
      'einstellung setzen --feld anmeldungWarnTage --wert 14 --ebene harness',
      'einstellung setzen --feld agenten.bauer.modell --wert claude-opus --ebene harness',
      'einstellung setzen --feld agenten.bauer.aufwand --wert max --ebene harness',
    ].map(mit),
  )
  await ui.press({ key: 'ebene-projekt' })
  expect(mitSchluessel(await ui.drawn(), 'wahl-projekt').props?.value).toBe('rootwork-harness-mod')
  expect(await text(ui)).toContain('gilt: Einfacher Weg · hier eingestellt')
  await ui.select({ key: 'einst-arbeitsweg-wahl', value: '__erbt__' })
  expect(befehle(w.log)).toEqual([mit('einstellung setzen --feld arbeitsweg --von-oben --ebene projekt --projekt rootwork-harness-mod')])
  await ui.press({ key: 'ebene-sitzung' })
  expect(mitSchluessel(await ui.drawn(), 'wahl-sitzung').props?.value).toBe(SITZUNG)
  await ui.select({ key: 'wahl-sitzung', value: 'bankabgleich' })
  expect(await text(ui)).toContain('gilt: Software-Weg · vom Projekt rootwork')
  await ui.select({ key: 'agent-orchestrator-aufwand', value: 'high' })
  expect(befehle(w.log)).toEqual(['einstellung setzen --feld agenten.orchestrator.aufwand --wert high --ebene sitzung --sitzung bankabgleich'])
  await ui.unmount()
})

test('Einstellungen: ein Projekt, das den Software-Weg bekommt, richtet der Harness dafür ein', async ($, on) => {
  const lokal = JSON.parse(JSON.stringify(LOKAL)) as typeof LOKAL
  lokal.werte.fristen.softwareSek = 300
  const w = await starte($, on, { lokal, antworten: args => (args[0] === 'software' ? { ok: false, satz: 'Zum Einrichten fehlt auf diesem Rechner: npx.' } : undefined) })
  const ui = await oeffne($, w)
  await zuReiter(ui, 'einstellungen')
  await ui.press({ key: 'ebene-projekt' })
  await ui.select({ key: 'einst-arbeitsweg-wahl', value: 'software' })
  expect(befehle(w.log)).toEqual(['einstellung setzen --feld arbeitsweg --wert software --ebene projekt --projekt rootwork-harness-mod', 'software einrichten --projekt rootwork-harness-mod'].map(mit))
  // Das Einrichten hat seine eigene Frist (fristen.softwareSek), sein Fehlersatz steht oben.
  expect(w.log.zeiten.slice(-1)).toEqual([300_000])
  expect(textVon(await ui.drawn())).toContain('Zum Einrichten fehlt auf diesem Rechner: npx.')
  await ui.unmount()
})

test('Einstellungen: ein Modell, das für den Typ nicht geht, ändert nichts und sagt warum', async ($, on) => {
  const w = await starte($, on)
  const ui = await oeffne($, w)
  await zuReiter(ui, 'einstellungen')
  await ui.select({ key: 'agent-bauer-modell', value: 'ollama' })
  expect(befehle(w.log)).toEqual([])
  expect(textVon(await ui.drawn())).toContain('Lade in Ollama ein Modell herunter')
  expect(await text(ui)).toContain(W.einstellungen.orchestratorEigene)
  await ui.unmount()
})

test('Einstellungen: Sperren nur auf dem Harness; wer eine der vier abschwächt, drückt ein zweites Mal', async ($, on) => {
  const w = await starte($, on)
  const ui = await oeffne($, w)
  await zuReiter(ui, 'einstellungen')
  await ui.select({ key: 'sperre-loeschschutz-stufe', value: 'aus' })
  expect(befehle(w.log)).toEqual([])
  expect(await text(ui)).toContain(`${W.abschwaechen.hinweis} ${W.abschwaechen.aus}`)
  await ui.press({ key: 'sperre-loeschschutz-nein' })
  expect(gibt(await ui.drawn(), 'sperre-loeschschutz-ja')).toBe(false)
  await ui.select({ key: 'sperre-loeschschutz-stufe', value: 'hinweis' })
  await ui.press({ key: 'sperre-loeschschutz-ja' })
  // Die Arbeitsweg-Sperre ist keine der vier; verschärfen braucht nie einen zweiten Druck.
  await ui.select({ key: 'sperre-arbeitsweg-stufe', value: 'aus' })
  expect(befehle(w.log)).toEqual(['einstellung setzen --feld sperren.loeschschutz --wert hinweis --ebene harness', 'einstellung setzen --feld sperren.arbeitsweg --wert aus --ebene harness'].map(mit))
  await ui.press({ key: 'ebene-projekt' })
  expect(gibt(await ui.drawn(), 'sperre-loeschschutz-stufe')).toBe(false)
  await ui.unmount()
})

test('Einstellungen: der Abschnitt „Board“ mit Ready, Spalten, Zweigen und den Zahlen des Boards', async ($, on) => {
  const w = await starte($, on)
  const ui = await oeffne($, w)
  await zuReiter(ui, 'einstellungen')
  expect(await text(ui)).toContain(W.board.satz.herkunft)
  await ui.select({ key: 'board-ready-wahl', value: 'person' })
  await ui.press({ key: 'board-spalte-Blocked' })
  await ui.press({ key: 'board-spalte-Review' })
  await ui.select({ key: 'board-zweige-wahl', value: 'an' })
  await ui.input({ key: 'board-zustaendige-namen', text: 'beispiel-person' })
  await ui.input({ key: 'board-gleichzeitig-zahl', text: '2' })
  await ui.input({ key: 'board-runden-zahl', text: '4' })
  expect(befehle(w.log)).toEqual(
    [
      'einstellung setzen --feld ready --wert person --ebene harness',
      'einstellung setzen --feld readyAus --wert Backlog,Ready --ebene harness',
      'einstellung setzen --feld readyAus --wert Backlog,Ready,Review,Blocked --ebene harness',
      'einstellung setzen --feld zweigeHochladen --wert an --ebene harness',
      'einstellung setzen --feld board.zustaendige --wert beispiel-person --ebene harness',
      'einstellung setzen --feld board.gleichzeitig --wert 2 --ebene harness',
      'einstellung setzen --feld board.runden --wert 4 --ebene harness',
    ].map(mit),
  )
  w.stand.lokal.werte.harness.readyAus = ['Backlog', 'Done']
  await ui.press({ key: 'board-spalte-Done' })
  expect(await text(ui)).toContain(W.board.spaltenWarnung('Done'))
  await ui.unmount()
})

test('Einstellungen: „Board einrichten“ steht nur, solange das Projekt kein Board hat; nachgesehen wird erst, wenn der Abschnitt zu sehen ist', async ($, on) => {
  let eingerichtet = false
  const w = await starte($, on, {
    antworten: args => {
      if (args[1] === 'board' && args[0] === 'fenster') return { ok: true, satz: 'gelesen', daten: { hatBoard: eingerichtet || args.includes('rootwork') } }
      if (args[0] === 'karte') {
        eingerichtet = true
        return { ok: true, satz: 'Das Board ist angelegt und mit dem Projekt verbunden.' }
      }
      return undefined
    },
  })
  const ui = await oeffne($, w)
  const nachgesehen = () => w.log.gelesen.filter(g => g.startsWith('fenster board'))
  expect(nachgesehen()).toEqual([])
  await zuReiter(ui, 'einstellungen')
  await w.warte()
  expect(nachgesehen()).toEqual([mit('fenster board --projekt rootwork-harness-mod')])
  expect(await text(ui)).toContain(W.board.keins('rootwork-harness-mod'))
  await ui.press({ key: 'ebene-projekt' })
  await ui.select({ key: 'wahl-projekt', value: 'rootwork' })
  await w.warte()
  expect(gibt(await ui.drawn(), 'board-einrichten')).toBe(false)
  await ui.press({ key: 'ebene-harness' })
  await w.warte()
  befehle(w.log)
  await ui.press({ key: 'board-einrichten' })
  expect(befehle(w.log)).toEqual([mit('karte board --projekt rootwork-harness-mod')])
  expect(textVon(await ui.drawn())).toContain('Das Board ist angelegt')
  expect(gibt(await ui.drawn(), 'board-einrichten')).toBe(false)
  await ui.unmount()
})

test('Einstellungen: bei „Zweige hochladen“ steht auf dem Software-Weg, ob Prüfläufe starten; gelesen wird erst, wenn der Abschnitt zu sehen ist', async ($, on) => {
  const satz = 'Beim Hochladen starten in diesem Projekt von selbst Prüfläufe auf GitHub (ci.yml).'
  const w = await starte($, on, { antworten: args => (args[1] === 'zweige' ? { ok: true, satz } : undefined) })
  const ui = await oeffne($, w)
  const gelesen = () => w.log.gelesen.filter(g => g.startsWith('fenster zweige'))
  await zuReiter(ui, 'einstellungen')
  await w.warte()
  // Das Projekt des Fensters ist auf dem einfachen Weg: kein Lesen, kein Satz.
  expect(gelesen()).toEqual([])
  expect(await text(ui)).not.toContain(satz)
  await ui.press({ key: 'ebene-projekt' })
  await w.warte()
  await ui.select({ key: 'wahl-projekt', value: 'rootwork' })
  await w.warte()
  expect(gelesen()).toEqual([mit('fenster zweige --projekt rootwork')])
  expect(await text(ui)).toContain(W.board.prueflaeufe('rootwork', satz))
  await ui.unmount()
})

test('Einstellungen: wer für ein Projekt den Software-Weg wählt, liest danach den Satz zu den Prüfläufen', async ($, on) => {
  const w = await starte($, on)
  const ui = await oeffne($, w)
  await zuReiter(ui, 'einstellungen')
  await ui.press({ key: 'ebene-projekt' })
  await w.warte()
  w.stand.lokal.werte.projekte['rootwork-harness-mod'] = { ...w.stand.lokal.werte.projekte['rootwork-harness-mod']!, arbeitsweg: 'software' }
  await ui.select({ key: 'einst-arbeitsweg-wahl', value: 'software' })
  expect(w.log.gelesen).toContain(mit('fenster zweige --projekt rootwork-harness-mod'))
  expect(await text(ui)).toContain('nichts von selbst')
  await ui.unmount()
})

test('Einstellungen: lässt sich nicht nachsehen, ob es ein Board gibt, steht der Satz da und kein Knopf', async ($, on) => {
  const w = await starte($, on, { antworten: args => (args[1] === 'board' ? { ok: false, satz: 'GitHub ist gerade nicht erreichbar.' } : undefined) })
  const ui = await oeffne($, w)
  await zuReiter(ui, 'einstellungen')
  await w.warte()
  expect(textVon(await ui.drawn())).toContain('GitHub ist gerade nicht erreichbar.')
  expect(gibt(await ui.drawn(), 'board-einrichten')).toBe(false)
  await ui.unmount()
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

test('Profile: anlegen, umbenennen, ändern und löschen starten ihre Befehle; „Anmelden“ nennt, was zu tun ist', async ($, on) => {
  const w = await starte($, on, {
    antworten: args => {
      if (args[1] === 'anlegen') return { ok: true, satz: 'Angelegt.', daten: { id: 'agent' } }
      if (args[0] === 'konto') return { ok: true, satz: 'So meldest du dich an:', daten: { zeilen: ['vercel login im Terminal'] } }
      return undefined
    },
  })
  const ui = await oeffne($, w)
  await zuReiter(ui, 'profile')
  expect(textZeilen(mitSchluessel(await ui.drawn(), 'profil-privat-github'))).toEqual(['GitHub', 'person', 'angemeldet'])
  await ui.press({ key: 'profil-privat-vercel-anmelden' })
  expect(befehle(w.log)).toEqual([mit('konto login vercel --konto person')])
  expect(textVon(await ui.drawn())).toContain('vercel login im Terminal')
  await ui.press({ key: 'profil-neu' })
  expect(befehle(w.log)).toEqual([mit('profil anlegen Neues Profil 4')])
  await ui.input({ key: 'profil-agent-name-feld', text: 'Testkonto' })
  expect(befehle(w.log)).toEqual([mit('profil umbenennen agent Testkonto')])
  await ui.press({ key: 'profil-privat-aendern' })
  expect(await text(ui)).toContain('Nicht zur Wahl: Shopify.')
  await ui.select({ key: 'profil-privat-zugang-neu', value: 'rootwork' })
  await ui.select({ key: 'profil-privat-github-konto', value: 'firma' })
  await ui.press({ key: 'profil-privat-vercel-entfernen' })
  expect(befehle(w.log)).toEqual(['profil dienst privat rootwork', 'profil dienst privat github --konto firma', 'profil dienst privat vercel --entfernen'].map(mit))
  await ui.press({ key: 'profil-privat-fertig' })
  await ui.press({ key: 'profil-privat-loeschen' })
  expect(await text(ui)).toContain(W.profile.inBenutzung('Privat', 'den Harness'))
  await ui.press({ key: 'profil-privat-nein' })
  await ui.press({ key: 'profil-agent-loeschen' })
  await ui.press({ key: 'profil-agent-ja' })
  expect(befehle(w.log)).toEqual([mit('profil loeschen agent')])
  await ui.unmount()
})

test('Profile: bei Rootwork zählt die Adresse, bei Claude verwaltet Claude die Anmeldung', async ($, on) => {
  const w = await starte($, on)
  const ui = await oeffne($, w)
  await zuReiter(ui, 'profile')
  expect(textZeilen(mitSchluessel(await ui.drawn(), 'profil-privat-claude'))).toContain(W.profile.verwaltetClaude)
  await ui.press({ key: 'profil-firma-aendern' })
  await ui.input({ key: 'profil-firma-rootwork-adresse', text: 'https://neu.example' })
  expect(befehle(w.log)).toEqual([mit('profil dienst firma rootwork --adresse https://neu.example')])
  await ui.unmount()
})

test('Harness: Version, Aktualisieren, der Schalter und die Roadmap beim Projekt der Sitzung', async ($, on) => {
  const w = await starte($, on)
  const ui = await oeffne($, w)
  await zuReiter(ui, 'harness')
  await w.warte()
  expect(await text(ui)).toContain('Version 0.2.0')
  expect(await text(ui)).toContain('Neueste: 0.2.1')
  await ui.select({ key: 'harness-aktualisierung', value: 'automatisch' })
  await ui.press({ key: 'harness-aktualisieren' })
  expect(befehle(w.log)).toEqual(['einstellung setzen --feld aktualisierung --wert automatisch --ebene harness', 'aktualisierung jetzt'].map(mit))
  rufe(w.log)
  await ui.press({ key: 'harness-roadmap-oeffnen' })
  expect(rufe(w.log)).toEqual(roadmapRufe({ projekt: 'rootwork-harness-mod' }, 0))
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
  expect(rufe(w.log)).toEqual(roadmapRufe({ projekt: 'wee-business-plan' }, 0))
  await ui.press({ key: 'import-nochmal' })
  await ui.input({ key: 'import-pfad', text: 'C:/Projekte/liste.md' })
  await ui.press({ key: 'import-vorschau' })
  expect(befehle(w.log)).toEqual([mit('import vorschau --projekt wee-business-plan --pfad C:/Projekte/liste.md')])
  await ui.unmount()
})

/** Eine Anfrage der Sitzung (oder eines Unteragenten) an das Modell, wie die App sie stellt. */
const strom = async ($: Engine, agentId?: string) => {
  const s = $.turn.step({ turnId: 't', index: 0, model: 'claude-sonnet-5-5', effort: 'high', messageCount: 1, ...(agentId === undefined ? {} : { agentId }) })
  for await (const _ of s) void _
}

test('Modell: nur was für diese Sitzung eingestellt ist, wird eingesetzt; die Leiste zeigt, womit sie lief', async ($, on) => {
  const lokal = JSON.parse(JSON.stringify(LOKAL)) as typeof LOKAL
  lokal.werte.sitzungen[SITZUNG] = { ...lokal.werte.harness, profil: null, arbeitsweg: null, ready: null, readyAus: null, zweigeHochladen: null, agenten: { ...lokal.werte.harness.agenten, bauer: { modell: 'claude-haiku', aufwand: null } } }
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
  const lokal = JSON.parse(JSON.stringify(LOKAL)) as typeof LOKAL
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

const BREITEN = [60, 100, 140] as const

/** Die Mindestbreite eines Rasters und ob es in einem Abschnitt steht (dann ist sein Rand abgezogen). */
function rasterArt(name: string): { min: number; innen: boolean } {
  if (name === 'kacheln') return { min: MIN_BREITE.kachel, innen: false }
  if (name === 'live-raster') return { min: MIN_BREITE.karte, innen: false }
  if (name === 'einst-ebene') return { min: MIN_BREITE.leiste, innen: false }
  return { min: MIN_BREITE.feld, innen: true }
}

/** Prüft jedes Raster im Baum: nichts läuft über den Rand, jede Zeile füllt ihre Breite, kein Block ist schmaler als seine Mindestbreite, wenn die Breite dafür reicht. */
function pruefeRaster(baum: unknown, bodyColumns: number, wo: string): number {
  const namen = rasterNamen(baum)
  for (const name of namen) {
    const art = rasterArt(name)
    const breite = bodyColumns - RASTER.rand - (art.innen ? RASTER.abschnittInnen : 0)
    for (const [i, zeile] of rasterZeilen(baum, name).entries()) {
      const belegt = zeile.reduce((summe, b) => summe + b, 0) + (zeile.length - 1) * RASTER.luecke
      const was = `${wo} · ${name} · Zeile ${i} bei ${bodyColumns} Zellen: ${zeile.join(' + ')}`
      expect(belegt, `${was} läuft über den Rand`).toBeLessThanOrEqual(breite)
      expect(breite - belegt, `${was} füllt die Zeile nicht`).toBeLessThan(zeile.length)
      if (breite >= art.min) for (const b of zeile) expect(b, `${was} ist schmaler als ${art.min}`).toBeGreaterThanOrEqual(art.min)
    }
  }
  return namen.length
}

test('Raster: bei schmalem, mittlerem und breitem Fenster läuft nichts über den Rand (Owner 19.12.2026: „wenn genug Platz ist, könnten die nebeneinander stacken“)', async ($, on) => {
  const w = await starte($, on)
  const ui = await oeffne($, w)
  let geprueft = 0
  for (const breite of BREITEN) {
    await ui.redraw({ ...FENSTER, bodyColumns: breite })
    for (const r of REITER) {
      await zuReiter(ui, r.kennung)
      await w.warte()
      if (r.kennung === 'einstellungen') {
        for (const ebene of ['harness', 'projekt', 'sitzung']) {
          await ui.press({ key: `ebene-${ebene}` })
          geprueft += pruefeRaster(await ui.drawn(), breite, `Einstellungen ${ebene}`)
        }
        await ui.press({ key: 'ebene-harness' })
      } else geprueft += pruefeRaster(await ui.drawn(), breite, r.kennung)
    }
  }
  expect(geprueft).toBeGreaterThan(30)
  await ui.unmount()
})

test('Fenster: die kleine Form zeigt Karten in Arbeit, freien Arbeitsspeicher und Hinweise mit dem ersten Grund, ohne Knopf', async ($, on) => {
  const w = await starte($, on)
  await (await oeffne($, w)).unmount()
  const klein = await mountFenster($, 'desktop', 'widget')
  const baum = await klein.drawn()
  expect(textZeilen(baum)).toEqual(['2 Karten in Arbeit', W.kopf.frei(W.rechner.gb(3.6)), '2 Hinweise: 3 Dateien nicht gesichert'])
  expect(alleKnoten(baum, k => k.type === 'Button')).toHaveLength(0)
  await klein.unmount()
  const terminal = await mountFenster($, 'terminal', 'widget')
  expect(textVon(await terminal.drawn())).toBe('2 Karten in Arbeit')
  await terminal.unmount()
})

test('Symbole: auf der Desktop-App trägt jeder Knopf Symbol und Wort, das Terminal zeichnet keine; die Zuordnung aus den Einstellungen gilt', async ($, on) => {
  const lokal = JSON.parse(JSON.stringify(LOKAL)) as typeof LOKAL
  lokal.werte.aussehen.symbole = { speicher: 'save' }
  const w = await starte($, on, { lokal })
  const ui = await oeffne($, w)
  for (const r of REITER) {
    await zuReiter(ui, r.kennung)
    await w.warte()
    const b = await ui.drawn()
    for (const s of alleKnoten(b, k => k.type === 'Svg')) expect(String(s.props?.alt), r.kennung).not.toBe('')
    for (const knopf of alleKnoten(b, k => k.type === 'Button' && !/^(ebene|board-spalte)/.test(String(k.props?.key)))) {
      expect(alleKnoten(knopf, k => k.type === 'Svg'), `${r.kennung} ${String(knopf.props?.key)} hat ein Symbol`).toHaveLength(1)
      expect(textVon(knopf), `${r.kennung} ${String(knopf.props?.key)} hat ein Wort`).not.toBe('')
    }
  }
  await zuReiter(ui, 'live')
  const speicher = alleKnoten(mitSchluessel(await ui.drawn(), 'kachel-rechner'), k => k.type === 'Svg')[0]
  expect(String(speicher?.props?.source)).toContain('M15.2 3a2 2')
  await ui.unmount()
  const terminal = await oeffne($, w, 'terminal')
  expect(alleKnoten(await terminal.drawn(), k => k.type === 'Svg')).toHaveLength(0)
  await terminal.unmount()
  expect(w.log.verboten).toEqual([])
})
