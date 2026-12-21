// Die kleine Welt der Tests: der Mod bekommt nur, was er in der App bekommt (Sitzungsbeginn, Befehl, Fenster, Statuszeile), und alles, was er nie tun darf, wird festgehalten.
// Hooks eines Tests müssen vor dem ersten Aufruf von `$` angelegt sein (Stolperstein des alten Mods).
import type { On } from 'claude-code'
import { type Engine, mock } from 'claude-code/testing'

export const ZEIT = Date.UTC(2026, 11, 18, 12, 0, 0)

export const BAND = {
  hasSurvey: false,
  isCollapsed: false,
  isWorking: false,
  maxRows: 10,
  bodyColumns: 120,
  scroll: { offset: 0, bodyRows: 10 },
  view: {},
} as const

export const FENSTER = {
  title: 'Rootwork Harness',
  isFocused: false,
  bodyColumns: 100,
  placement: 'dock',
  scroll: { offset: 0, bodyRows: 40 },
  view: {},
} as const

export const OBERFLAECHEN = ['desktop', 'terminal'] as const

export type Protokoll = { geoeffnet: { id: string; title?: string }[]; geschlossen: string[]; meldungen: string[]; befehle: string[]; status: string[]; verboten: string[]; werkzeuge: Record<string, unknown>[] }

/** Wie die App beantwortet die Welt auf Wunsch, ob das Fenster sich öffnen lässt: `ablehnen` setzt die Antwort `{ isPlaced: false, reason }`. */
export type Welt = { ablehnen: string | null; datenbankAus?: boolean }

export async function starte($: Engine, on: On, welt: Welt = { ablehnen: null }) {
  const uhr = mock.clock(on, { now: ZEIT })
  const log: Protokoll = { geoeffnet: [], geschlossen: [], meldungen: [], befehle: [], status: [], verboten: [], werkzeuge: [] }
  /** Die offenen Fenster, wie `$.ui.panes()` sie in der App listet. */
  const offen = new Set<string>()
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.complete', () => ({ text: '' }))
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  on('command.register', (_, e) => {
    log.befehle.push(e.name)
    return { value: { command: e.name } }
  })
  on('ui.open', (_, e) => {
    log.geoeffnet.push({ id: e.id, title: e.title })
    if (welt.ablehnen !== null) return { value: { isPlaced: false as const, reason: welt.ablehnen } }
    offen.add(e.id)
    return { value: { isPlaced: true as const } }
  })
  on('ui.close', (_, e) => {
    log.geschlossen.push(e.id)
    offen.delete(e.id)
    return { value: undefined }
  })
  on('ui.panes', () => ({ value: [...offen].map(id => ({ id, title: id, isShown: true, isFocused: false, isPlaced: true })) }))
  on('ui.status', (_, e) => {
    log.status.push(JSON.stringify(e))
    return { value: undefined }
  })
  // Die Werkzeuge der App, die ein Knopf zum Öffnen ruft. Die Datenbank der Roadmap-Seite verhält sich wie die echte: ein vorhandener Eintrag lässt sich nur mit seiner Nummer überschreiben.
  let nummer = 0
  on('tool.call', (_, e) => {
    const ruf = e as unknown as Record<string, unknown>
    log.werkzeuge.push(ruf)
    if (ruf.tool === 'ArtifactData') {
      if (welt.datenbankAus) return { deny: 'Datenbank aus' }
      if (ruf.action === 'get') return { result: {} as never, text: nummer === 0 ? 'No document' : `{"id":"projektwahl","version":${nummer}}` }
      if ((ruf.if_version ?? 0) !== nummer) return { deny: 'Nummer passt nicht' }
      nummer += 1
    }
    return { result: {} as never, text: '' }
  })
  // Alles, was der Mod nie tun darf: wird beantwortet, damit ein Fehltritt sichtbar wird, statt zu scheitern.
  on('fs.write', (_, e) => {
    log.verboten.push(`fs.write ${e.path}`)
    return { value: undefined }
  })
  on('store.set', (_, e) => {
    log.verboten.push(`store.set ${e.key}`)
    return { value: undefined }
  })
  on('prompt.fill', () => {
    log.verboten.push('prompt.fill')
    return { isFilled: false, refusal: 'no_composer' as const }
  })
  // Eine Meldung kommt nur, wenn sich etwas nicht öffnen ließ (fensteroeffnen.ts, oeffnen.ts); jede andere wäre ein Fehltritt.
  on('ui.toast', (_, e) => {
    log.meldungen.push(e.text)
    return { value: undefined }
  })
  on('process.spawn', async function* (_, e) {
    log.verboten.push(`process.spawn ${e.argv.join(' ')}`)
    return { code: 0, signal: null } as never
  })
  await $.session.start({ cwd: '/w', surface: 'desktop', isInteractive: true })
  await uhr.settle()
  return { uhr, log }
}

export const mountLeiste = ($: Engine, surface: 'desktop' | 'terminal') =>
  $.ui.mount({ plugin: 'rootwork-harness', surface, component: 'AbovePrompt', props: BAND })

export const mountFenster = ($: Engine, surface: 'desktop' | 'terminal', placement: 'dock' | 'widget' = 'dock') =>
  $.ui.mount({ plugin: 'rootwork-harness', surface, component: 'Pane', requestId: 'rootwork-harness', props: { ...FENSTER, placement } })
