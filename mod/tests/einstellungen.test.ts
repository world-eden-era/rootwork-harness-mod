// Tests des Reiters „Einstellungen“: jede Wahl schreibt die richtige Ebene, nichts steht leer da, wenn etwas fehlt, und Zahlen und Spalten sagen, was geht.
import { expect } from 'claude-code/testing'

import { W, zeitpunkt } from '../hooks/woerter'
import { gibt, mitSchluessel, textVon, textZeilen } from './baum'
import { LOKAL, SITZUNG, leereEbene } from './beispiel'
import { befehle, kopie, mit, oeffne, starte, text, zuReiter } from './welt'
import { test } from './zeit'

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
      'einstellung setzen --feld arbeitsweg --wert einfach --ebene profil --profil privat',
      'einstellung setzen --feld profil --wert firma --ebene profil',
      'einstellung setzen --feld hinweise.dateien --wert 5 --ebene profil',
      'einstellung setzen --feld hinweise.minuten --wert 90 --ebene profil',
      'einstellung setzen --feld anmeldungWarnTage --wert 14 --ebene profil',
      'einstellung setzen --feld agenten.bauer.modell --wert claude-opus --ebene profil --profil privat',
      'einstellung setzen --feld agenten.bauer.aufwand --wert max --ebene profil --profil privat',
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
  const lokal = kopie(LOKAL)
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

test('Einstellungen: auch der erweiterte Weg arbeitet mit super-board, darum wird es dort genauso eingerichtet', async ($, on) => {
  const lokal = kopie(LOKAL)
  lokal.werte.projekte['rootwork-harness-mod'] = { ...lokal.werte.projekte['rootwork-harness-mod']!, arbeitsweg: 'einfach' }
  const w = await starte($, on, { lokal })
  const ui = await oeffne($, w)
  await zuReiter(ui, 'einstellungen')
  await ui.press({ key: 'ebene-projekt' })
  await ui.select({ key: 'einst-arbeitsweg-wahl', value: 'erweitert' })
  expect(befehle(w.log)).toEqual(['einstellung setzen --feld arbeitsweg --wert erweitert --ebene projekt --projekt rootwork-harness-mod', 'software einrichten --projekt rootwork-harness-mod'].map(mit))
  await ui.unmount()
})

test('Einstellungen: kommt der Weg von oben und braucht super-board, wird es genauso eingerichtet; auf der Ebene Profil steht im Fenster, wo es fehlt', async ($, on) => {
  const fehlt = 'Gespeichert für das Profil Privat: arbeitsweg ist jetzt software. Dieser Weg braucht super-board, und es fehlt noch in 2 Projekten: beta, gamma.'
  const antworten = (args: string[]) => (args[0] !== 'einstellung' ? undefined : args.includes('profil') ? { ok: true, satz: fehlt, daten: { wert: 'software' } } : { ok: true, satz: 'Gespeichert.', daten: { wert: 'erweitert' } })
  const w = await starte($, on, { antworten })
  const ui = await oeffne($, w)
  await zuReiter(ui, 'einstellungen')
  await ui.select({ key: 'einst-arbeitsweg-wahl', value: 'software' })
  expect(befehle(w.log)).toEqual([mit('einstellung setzen --feld arbeitsweg --wert software --ebene profil --profil privat')])
  expect(textVon(await ui.drawn())).toContain(fehlt)
  await ui.press({ key: 'ebene-projekt' })
  await ui.select({ key: 'einst-arbeitsweg-wahl', value: '__erbt__' })
  expect(befehle(w.log)).toEqual(['einstellung setzen --feld arbeitsweg --von-oben --ebene projekt --projekt rootwork-harness-mod', 'software einrichten --projekt rootwork-harness-mod'].map(mit))
  await ui.unmount()
})

test('Einstellungen: ein Modell, das für den Typ nicht geht, ändert nichts und sagt warum', async ($, on) => {
  const w = await starte($, on)
  const ui = await oeffne($, w)
  await zuReiter(ui, 'einstellungen')
  await ui.select({ key: 'agent-bauer-modell', value: 'ollama' })
  expect(befehle(w.log)).toEqual([])
  expect(textVon(await ui.drawn())).toContain('Lade in Ollama ein Modell herunter')
  await ui.unmount()
})

test('Einstellungen: die vier Freigaben stehen auf jeder Ebene; wer eine anschaltet, drückt ein zweites Mal, und die anderen bleiben', async ($, on) => {
  const w = await starte($, on)
  const ui = await oeffne($, w)
  await zuReiter(ui, 'einstellungen')
  for (const name of ['nachMain', 'liveStellen', 'datenbankNetz', 'geldZugaenge'] as const) {
    expect(await text(ui)).toContain(W.freigaben.schalter[name].satz)
    await ui.select({ key: `freigabe-${name}-wahl`, value: 'an' })
    expect(befehle(w.log)).toEqual([])
    expect(gibt(await ui.drawn(), `freigabe-${name}-ja`)).toBe(true)
    for (const andere of ['nachMain', 'liveStellen', 'datenbankNetz', 'geldZugaenge']) if (andere !== name) expect(gibt(await ui.drawn(), `freigabe-${andere}-ja`)).toBe(false)
    await ui.press({ key: `freigabe-${name}-nein` })
    expect(gibt(await ui.drawn(), `freigabe-${name}-ja`)).toBe(false)
  }
  await ui.select({ key: 'freigabe-liveStellen-wahl', value: 'an' })
  await ui.press({ key: 'freigabe-liveStellen-ja' })
  // Ausschalten braucht nie einen zweiten Druck.
  await ui.select({ key: 'freigabe-datenbankNetz-wahl', value: 'aus' })
  await ui.press({ key: 'ebene-projekt' })
  await ui.select({ key: 'freigabe-nachMain-wahl', value: 'an' })
  await ui.press({ key: 'freigabe-nachMain-ja' })
  await ui.press({ key: 'ebene-sitzung' })
  await ui.select({ key: 'freigabe-geldZugaenge-wahl', value: 'an' })
  await ui.press({ key: 'freigabe-geldZugaenge-ja' })
  expect(befehle(w.log)).toEqual(
    [
      'einstellung setzen --feld liveStellen --wert an --ebene profil --profil privat',
      'einstellung setzen --feld datenbankNetz --wert aus --ebene profil --profil privat',
      'einstellung setzen --feld nachMain --wert an --ebene projekt --projekt rootwork-harness-mod',
      `einstellung setzen --feld geldZugaenge --wert an --ebene sitzung --sitzung ${SITZUNG}`,
    ].map(mit),
  )
  await ui.unmount()
})

test('Einstellungen: der Model Router steht beim Bauer, auf jeder Ebene; ohne Wahl zeigt er den mitgelieferten Wert des Weges', async ($, on) => {
  const w = await starte($, on)
  const ui = await oeffne($, w)
  await zuReiter(ui, 'einstellungen')
  expect(await text(ui)).toContain(W.einstellungen.routerSatz)
  expect(await text(ui)).toContain(W.einstellungen.routerMitgeliefert(W.board.an, W.weg.erweitert))
  await ui.select({ key: 'bauer-router-wahl', value: 'aus' })
  await ui.press({ key: 'ebene-projekt' })
  // Das Projekt steht auf dem einfachen Weg.
  expect(await text(ui)).toContain(W.einstellungen.routerMitgeliefert(W.board.aus, W.weg.einfach))
  await ui.select({ key: 'bauer-router-wahl', value: 'an' })
  await ui.press({ key: 'ebene-sitzung' })
  await ui.select({ key: 'bauer-router-wahl', value: 'an' })
  await ui.select({ key: 'bauer-router-wahl', value: '__erbt__' })
  expect(befehle(w.log)).toEqual(
    [
      'einstellung setzen --feld modelRouter --wert aus --ebene profil --profil privat',
      'einstellung setzen --feld modelRouter --wert an --ebene projekt --projekt rootwork-harness-mod',
      `einstellung setzen --feld modelRouter --wert an --ebene sitzung --sitzung ${SITZUNG}`,
      `einstellung setzen --feld modelRouter --von-oben --ebene sitzung --sitzung ${SITZUNG}`,
    ].map(mit),
  )
  await ui.unmount()
})

test('Einstellungen: eine wartende Freigabe steht nur beim Profil, für das sie gewählt wurde', async ($, on) => {
  const w = await starte($, on)
  const ui = await oeffne($, w)
  await zuReiter(ui, 'einstellungen')
  await ui.select({ key: 'freigabe-nachMain-wahl', value: 'an' })
  expect(gibt(await ui.drawn(), 'freigabe-nachMain-ja')).toBe(true)
  await ui.select({ key: 'wahl-profil', value: 'firma' })
  expect(gibt(await ui.drawn(), 'freigabe-nachMain-ja')).toBe(false)
  await ui.select({ key: 'wahl-profil', value: 'privat' })
  await ui.press({ key: 'freigabe-nachMain-ja' })
  expect(befehle(w.log)).toEqual([mit('einstellung setzen --feld nachMain --wert an --ebene profil --profil privat')])
  await ui.unmount()
})

test('Einstellungen: „von oben“ fragt nach, wenn eine Freigabe damit angeht', async ($, on) => {
  const w = await starte($, on)
  w.stand.lokal.werte.profile[0]!.werte.nachMain = true
  w.stand.lokal.werte.projekte['rootwork-harness-mod'] = { ...w.stand.lokal.werte.projekte['rootwork-harness-mod']!, nachMain: false }
  const ui = await oeffne($, w)
  await zuReiter(ui, 'einstellungen')
  await ui.press({ key: 'ebene-projekt' })
  await ui.select({ key: 'freigabe-nachMain-wahl', value: '__erbt__' })
  expect(befehle(w.log)).toEqual([])
  await ui.press({ key: 'freigabe-nachMain-ja' })
  expect(befehle(w.log)).toEqual([mit('einstellung setzen --feld nachMain --von-oben --ebene projekt --projekt rootwork-harness-mod')])
  await ui.unmount()
})

test('Einstellungen: Sperren nur auf der Ebene Profil; wer eine der drei nach außen abschwächt, drückt ein zweites Mal', async ($, on) => {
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
  // Die Arbeitsweg-Sperre ist keine der drei; verschärfen braucht nie einen zweiten Druck.
  await ui.select({ key: 'sperre-arbeitsweg-stufe', value: 'aus' })
  expect(befehle(w.log)).toEqual(['einstellung setzen --feld sperren.loeschschutz --wert hinweis --ebene profil', 'einstellung setzen --feld sperren.arbeitsweg --wert aus --ebene profil'].map(mit))
  await ui.press({ key: 'ebene-projekt' })
  expect(gibt(await ui.drawn(), 'sperre-loeschschutz-stufe')).toBe(false)
  await ui.unmount()
})

test('Einstellungen: „Minuten ohne Fortschritt“ und „Anstöße“ lassen sich auf Profil, Projekt und Sitzung stellen', async ($, on) => {
  const w = await starte($, on)
  const ui = await oeffne($, w)
  await zuReiter(ui, 'einstellungen')
  expect(await text(ui)).toContain(W.einstellungen.stillSatz)
  const stellen = async (minuten: string, male: string, ziel: string): Promise<void> => {
    await ui.input({ key: 'einst-stillMinuten-zahl', text: minuten })
    await ui.input({ key: 'einst-anstoesse-zahl', text: male })
    expect(befehle(w.log)).toEqual([`einstellung setzen --feld stillMinuten --wert ${minuten} --ebene ${ziel}`, `einstellung setzen --feld anstoesse --wert ${male} --ebene ${ziel}`].map(mit))
  }
  await stellen('45', '2', 'profil --profil privat')
  await ui.press({ key: 'ebene-projekt' })
  befehle(w.log)
  expect(await text(ui)).toContain('gilt: 30 · ')
  await stellen('20', '5', 'projekt --projekt rootwork-harness-mod')
  await ui.press({ key: 'ebene-sitzung' })
  befehle(w.log)
  await stellen('10', '1', `sitzung --sitzung ${SITZUNG}`)
  await ui.input({ key: 'einst-anstoesse-zahl', text: '21' })
  expect(befehle(w.log)).toEqual([])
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
  await ui.select({ key: 'board-rootwork-wahl', value: 'an' })
  await ui.input({ key: 'board-zustaendige-namen', text: 'beispiel-person' })
  await ui.input({ key: 'board-gleichzeitig-zahl', text: '2' })
  await ui.input({ key: 'board-runden-zahl', text: '4' })
  expect(befehle(w.log)).toEqual(
    [
      'einstellung setzen --feld ready --wert person --ebene profil --profil privat',
      'einstellung setzen --feld readyAus --wert Backlog,Ready --ebene profil --profil privat',
      'einstellung setzen --feld readyAus --wert Backlog,Ready,Review,Blocked --ebene profil --profil privat',
      'einstellung setzen --feld zweigeHochladen --wert an --ebene profil --profil privat',
      'einstellung setzen --feld kartenInRootwork --wert an --ebene profil --profil privat',
      'einstellung setzen --feld board.zustaendige --wert beispiel-person --ebene profil',
      'einstellung setzen --feld board.gleichzeitig --wert 2 --ebene profil',
      'einstellung setzen --feld board.runden --wert 4 --ebene profil',
    ].map(mit),
  )
  w.stand.lokal.werte.profile[0]!.werte.readyAus = ['Backlog', 'Done']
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
  await ui.press({ key: 'ebene-profil' })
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

test('Einstellungen: gilt der Software-Weg nur für eine Sitzung, steht der Satz zu den Prüfläufen bei ihr und nicht beim Projekt', async ($, on) => {
  const satz = 'Beim Hochladen starten in diesem Projekt von selbst Prüfläufe auf GitHub (ci.yml).'
  const lokal = kopie(LOKAL)
  lokal.werte.projekte.rootwork = { ...lokal.werte.projekte.rootwork!, arbeitsweg: 'einfach' }
  lokal.werte.sitzungen.bankabgleich = { ...lokal.werte.sitzungen.bankabgleich!, arbeitsweg: 'software' }
  const w = await starte($, on, { lokal, antworten: args => (args[1] === 'zweige' ? { ok: true, satz } : undefined) })
  const ui = await oeffne($, w)
  await zuReiter(ui, 'einstellungen')
  await ui.press({ key: 'ebene-sitzung' })
  await ui.select({ key: 'wahl-sitzung', value: 'bankabgleich' })
  await w.warte()
  expect(await text(ui)).toContain(W.board.prueflaeufe('rootwork', satz))
  await ui.press({ key: 'ebene-projekt' })
  await ui.select({ key: 'wahl-projekt', value: 'rootwork' })
  await w.warte()
  expect(await text(ui)).not.toContain(satz)
  await ui.unmount()
})

test('Einstellungen: ohne Projekt zeigt das Fenster keines Projekts Werte, sondern was fehlt; eine Sitzung ohne Projekt erbt vom Profil', async ($, on) => {
  const lokal = { ...kopie(LOKAL), projekt: null }
  lokal.sitzungen[0]!.projekt = null
  lokal.werte.profile[0]!.werte.arbeitsweg = 'erweitert'
  const w = await starte($, on, { lokal })
  const ui = await oeffne($, w)
  await zuReiter(ui, 'einstellungen')
  await ui.press({ key: 'ebene-sitzung' })
  expect(await text(ui)).toContain('gilt: Erweiterter Weg · vom Profil Privat')
  await ui.press({ key: 'ebene-projekt' })
  let b = await ui.drawn()
  expect(textZeilen(b)).toContain(W.einstellungen.projektFehlt)
  expect(gibt(b, 'einst-arbeitsweg-wahl')).toBe(false)
  expect((mitSchluessel(b, 'wahl-projekt').props?.options as { label: string }[]).map(o => o.label)).toEqual([W.einstellungen.projektWaehlen, 'rootwork-harness-mod', 'rootwork'])
  await ui.select({ key: 'wahl-projekt', value: 'rootwork' })
  expect(await text(ui)).toContain('gilt: Software-Weg · hier eingestellt')
  await ui.unmount()
  // Kennt der Harness noch kein Projekt, steht das da, mit dem Weg, eines einzutragen; leer ist das Fenster nie.
  w.stand.lokal.projekte = []
  w.stand.lokal.werte.projekte = {}
  const leer = await oeffne($, w)
  b = await leer.drawn()
  expect(textZeilen(b)).toContain(W.einstellungen.ohneProjekt)
  expect(gibt(b, 'eintragen-knopf')).toBe(true)
  await leer.unmount()
})

test('Einstellungen: ein Projekt eintragen, aus der Liste oder mit einem getippten Pfad; danach stehen seine Einstellungen da', async ($, on) => {
  const w = await starte($, on)
  const ui = await oeffne($, w)
  await zuReiter(ui, 'einstellungen')
  expect(gibt(await ui.drawn(), 'eintragen')).toBe(false)
  await ui.press({ key: 'ebene-projekt' })
  await ui.press({ key: 'eintragen-knopf' })
  expect(befehle(w.log)).toEqual([])
  expect(await text(ui)).toContain(W.projekt.fehlt)
  await ui.select({ key: 'eintrag-ordner', value: 'wee-business-plan' })
  w.stand.lokal.projekte.push({ id: 'wee-business-plan', name: 'wee-business-plan' }, { id: 'Vereinsheft', name: 'Vereinsheft' })
  w.stand.lokal.werte.projekte['wee-business-plan'] = { ...w.stand.lokal.werte.projekte.rootwork!, arbeitsweg: 'einfach' }
  await ui.press({ key: 'eintragen-knopf' })
  expect(befehle(w.log)).toEqual([mit('projekt eintragen --projekt wee-business-plan')])
  expect(mitSchluessel(await ui.drawn(), 'wahl-projekt').props?.value).toBe('wee-business-plan')
  // Ein Projekt heißt wie sein Ordner; der getippte Pfad gilt ohne die Eingabetaste, auch mit den Anführungszeichen aus dem Dateimanager.
  await ui.input({ key: 'eintrag-pfad', text: '"D:\\Arbeit\\Vereinsheft\\"', kind: 'change' })
  await ui.press({ key: 'eintragen-knopf' })
  expect(befehle(w.log)).toEqual([mit('projekt eintragen --projekt Vereinsheft --ordner D:\\Arbeit\\Vereinsheft\\')])
  expect(mitSchluessel(await ui.drawn(), 'wahl-projekt').props?.value).toBe('Vereinsheft')
  await ui.unmount()
})

test('Einstellungen: fehlt die Liste der Modelle, bleibt der Reiter benutzbar, zeigt, was eingestellt ist, und sagt, was fehlt', async ($, on) => {
  const lokal = { ...kopie(LOKAL), modelle: [], meldungen: ['Modelle ließ sich nicht lesen: kaputt'] }
  const w = await starte($, on, { lokal })
  const ui = await oeffne($, w)
  await zuReiter(ui, 'einstellungen')
  const b = await ui.drawn()
  const wahl = mitSchluessel(b, 'agent-bauer-modell').props
  expect(wahl?.value).toBe('claude-sonnet')
  expect(wahl?.options).toEqual([{ value: 'claude-sonnet', label: 'claude-sonnet' }])
  expect(textZeilen(mitSchluessel(b, 'agenten-ohne-modelle'))).toContain(W.einstellungen.ohneModelle)
  w.stand.lokal.modelle = kopie(LOKAL.modelle)
  await ui.press({ key: 'agenten-neu-laden' })
  expect(gibt(await ui.drawn(), 'agenten-ohne-modelle')).toBe(false)
  await ui.unmount()
})

test('Einstellungen: ohne eine Liste der Sitzungen bleibt die Ebene „Sitzung“ benutzbar; gehört das Fenster zu keiner, steht das da', async ($, on) => {
  const w = await starte($, on, { lokal: { ...kopie(LOKAL), sitzungen: [] } })
  const ui = await oeffne($, w)
  await zuReiter(ui, 'einstellungen')
  await ui.press({ key: 'ebene-sitzung' })
  await ui.select({ key: 'einst-arbeitsweg-wahl', value: 'direkt' })
  expect(befehle(w.log)).toEqual([`einstellung setzen --feld arbeitsweg --wert direkt --ebene sitzung --sitzung ${SITZUNG}`])
  w.stand.lokal.sitzung = null
  await ui.select({ key: 'einst-arbeitsweg-wahl', value: 'einfach' })
  expect(textZeilen(await ui.drawn())).toContain(W.einstellungen.sitzungFehlt)
  await ui.press({ key: 'ebene-profil' })
  expect(gibt(await ui.drawn(), 'einst-arbeitsweg-wahl')).toBe(true)
  await ui.unmount()
})

test('Einstellungen: Zahlenfelder nehmen nur ganze Zahlen im erlaubten Bereich, nennen ihn und ändern sonst nichts', async ($, on) => {
  const w = await starte($, on)
  const ui = await oeffne($, w)
  await zuReiter(ui, 'einstellungen')
  expect(textZeilen(mitSchluessel(await ui.drawn(), 'einst-dateien'))).toContain('Ganze Zahl von 1 bis 1000')
  for (const eingabe of ['2.5', '2,5', '0', '1001', '-3', '', 'viele', '1e2']) {
    await ui.input({ key: 'einst-dateien-zahl', text: eingabe })
    expect(befehle(w.log), eingabe).toEqual([])
    expect(await text(ui), eingabe).toContain(W.einstellungen.keineGanzeZahl(eingabe, W.einstellungen.erinnernDateien, 1, 1000))
  }
  await ui.input({ key: 'einst-dateien-zahl', text: ' 1000 ' })
  expect(befehle(w.log)).toEqual([mit('einstellung setzen --feld hinweise.dateien --wert 1000 --ebene profil')])
  await ui.unmount()
})

test('Einstellungen: die letzte Spalte bleibt gewählt, und ein Satz sagt warum und was stattdessen geht', async ($, on) => {
  const lokal = kopie(LOKAL)
  lokal.werte.profile[0]!.werte.readyAus = ['Ready']
  const w = await starte($, on, { lokal })
  const ui = await oeffne($, w)
  await zuReiter(ui, 'einstellungen')
  await ui.press({ key: 'board-spalte-Ready' })
  expect(befehle(w.log)).toEqual([])
  expect(await text(ui)).toContain(W.board.letzteSpalte)
  expect(mitSchluessel(await ui.drawn(), 'board-spalte-Ready').props?.variant).toBe('primary')
  await ui.unmount()
})

test('Einstellungen: wo die Modelle gelten, steht dabei und lässt sich für den ganzen Harness wählen; der Bauer hat Modelle für leichte und schwere Karten', async ($, on) => {
  const w = await starte($, on)
  const ui = await oeffne($, w)
  await zuReiter(ui, 'einstellungen')
  expect(textZeilen(mitSchluessel(await ui.drawn(), 'agenten-einsatz'))).toContain(W.einstellungen.einsatzSatz.gestartete)
  await ui.select({ key: 'agenten-einsatz-wahl', value: 'alle' })
  await ui.select({ key: 'agent-bauer-leicht', value: 'claude-sonnet' })
  expect(mitSchluessel(await ui.drawn(), 'agent-bauer-schwer').props?.value).toBe('claude-opus')
  await ui.press({ key: 'ebene-projekt' })
  // Auf den anderen Ebenen steht nur da, was gilt; das Feld erbt wie alle anderen.
  expect(gibt(await ui.drawn(), 'agenten-einsatz-wahl')).toBe(false)
  expect(mitSchluessel(await ui.drawn(), 'agent-bauer-schwer').props?.value).toBe('__erbt__')
  expect(textZeilen(mitSchluessel(await ui.drawn(), 'agent-bauer'))).toContain('gilt: Claude · Opus (Neueste) · vom Profil Privat')
  await ui.select({ key: 'agent-bauer-schwer', value: 'claude-sonnet' })
  expect(befehle(w.log)).toEqual(
    [
      'einstellung setzen --feld modellEinsetzen --wert alle --ebene profil',
      'einstellung setzen --feld agenten.bauer.leicht --wert claude-sonnet --ebene profil --profil privat',
      'einstellung setzen --feld agenten.bauer.schwer --wert claude-sonnet --ebene projekt --projekt rootwork-harness-mod',
    ].map(mit),
  )
  await ui.unmount()
})

test('Einstellungen: eine Sitzung ohne eigene Wahl läuft mit dem, was in Claude gewählt ist; das steht dort und nicht der Wert von oben', async ($, on) => {
  const w = await starte($, on)
  const ui = await oeffne($, w)
  await zuReiter(ui, 'einstellungen')
  expect(textZeilen(mitSchluessel(await ui.drawn(), 'agenten-einsatz'))).toContain(W.einstellungen.eigeneModelle)
  await ui.press({ key: 'ebene-sitzung' })
  // Die Sitzung des Fensters ist ein Bauer; für die Typen, die sie nur startet, gilt weiter, was der Harness einsetzt.
  const zeilen = async (typ: string) => textZeilen(mitSchluessel(await ui.drawn(), `agent-${typ}`))
  expect((await zeilen('bauer')).filter(z => z === W.einstellungen.giltClaude).length).toBe(2)
  expect(await zeilen('pruefer')).not.toContain(W.einstellungen.giltClaude)
  await ui.unmount()
})

test('Einstellungen: eine eigene Wahl für diese Sitzung gilt; beim Modell steht dann sie da, beim Aufwand weiter Claude', async ($, on) => {
  const lokal = kopie(LOKAL)
  const eigen = leereEbene()
  eigen.agenten.bauer.modell = 'claude-opus'
  lokal.werte.sitzungen[SITZUNG] = { ...eigen, projekt: 'rootwork-harness-mod' }
  const w = await starte($, on, { lokal })
  const ui = await oeffne($, w)
  await zuReiter(ui, 'einstellungen')
  await ui.press({ key: 'ebene-sitzung' })
  expect(textZeilen(mitSchluessel(await ui.drawn(), 'agent-bauer')).filter(z => z === W.einstellungen.giltClaude).length).toBe(1)
  await ui.unmount()
})

test('Einstellungen: eine andere Sitzung erkennt man an Titel, Karte, Projekt, Typ und Beginn', async ($, on) => {
  const seit = Date.UTC(2026, 11, 18, 7, 5)
  const lokal = kopie(LOKAL)
  lokal.sitzungen.push({ id: 'b', name: '#70 Plakat drucken', projekt: 'rootwork', agententyp: 'sitzung', karte: 70, seit })
  const w = await starte($, on, { lokal })
  const ui = await oeffne($, w)
  await zuReiter(ui, 'einstellungen')
  await ui.press({ key: 'ebene-sitzung' })
  const namen = (mitSchluessel(await ui.drawn(), 'wahl-sitzung').props?.options as { label: string }[]).map(o => o.label)
  expect(namen).toEqual([
    'Diese Sitzung · rootwork-harness-mod · Bauer',
    `Bankabgleich · #66 · rootwork · Orchestrator · seit ${zeitpunkt(seit)}`,
    `#70 Plakat drucken · rootwork · Sitzung · seit ${zeitpunkt(seit)}`,
  ])
  await ui.unmount()
})

test('Einstellungen: im Profil steht beim Zugang, warum die letzte Anmeldung nicht geklappt hat', async ($, on) => {
  const lokal = kopie(LOKAL)
  lokal.profile[0]!.dienste.vercel = { ...lokal.profile[0]!.dienste.vercel!, grund: 'Im Browser hat niemand zugestimmt.' }
  const w = await starte($, on, { lokal })
  const ui = await oeffne($, w)
  for (const [reiter, feld] of [['einstellungen', 'profil-dienst-vercel'], ['profile', 'profil-privat-vercel']] as const) {
    await zuReiter(ui, reiter)
    expect(textZeilen(mitSchluessel(await ui.drawn(), feld)), reiter).toContain(W.profile.grund('Im Browser hat niemand zugestimmt.'))
  }
  await ui.unmount()
})
