// Die kleine Welt der Tests: der Mod bekommt nur, was er in der App bekommt (Sitzungsbeginn, Befehl, Fenster, Statuszeile), an die Stelle der Befehle des Harness treten Antworten aus
// beispiel.ts, und alles, was er nie tun darf, wird festgehalten.
// Hooks eines Tests müssen vor dem ersten Aufruf von `$` angelegt sein (Stolperstein des alten Mods).
import type { On } from 'claude-code'
import { type Engine, expect, mock } from 'claude-code/testing'

import type { Karte, Lokal } from '../types'
import { textZeilen } from './baum'
import { ANSICHT, KARTEN, LOKAL, SITZUNG } from './beispiel'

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

export type Antwort = { ok: boolean; satz: string; code?: string; daten?: unknown }

export type Protokoll = {
  geoeffnet: { id: string; title?: string }[]
  geschlossen: string[]
  meldungen: string[]
  befehle: string[]
  status: string[]
  verboten: string[]
  werkzeuge: Record<string, unknown>[]
  /** Die Befehle des Harness, die etwas tun, je als eine Zeile ohne `--json`. */
  aufrufe: string[]
  /** Wie lange der Mod auf den jeweiligen Aufruf wartet, in Millisekunden. */
  zeiten: (number | undefined)[]
  /** Die Lesebefehle des Fensters (`fenster lokal`, `fenster karten`, `fenster board`, `fenster zweige`). */
  gelesen: string[]
  auftraege: string[]
  schritte: { model: string; effort?: string | number }[]
}

export type Welt = {
  /** Lässt das Fenster sich nicht öffnen: die Antwort `{ isPlaced: false, reason }`. */
  ablehnen?: string
  /** Eine App ohne Browser-Fenster: `preview_start` wird abgewiesen; `'ohneReiter'`: eine, die ihre Reiter nicht nennt; `'schliesstNicht'`: eine, die keinen Reiter schließt. */
  browserAus?: boolean | 'ohneReiter' | 'schliesstNicht'
  /** Was im Browser-Fenster der Sitzung schon offen ist; ohne Angabe eine Seite. */
  reiter?: string[]
  /** So viele Reiter hat die App sich gemerkt und noch nicht geöffnet: Sie nennt sie nicht, zählt sie aber mit. */
  gemerkteReiter?: number
  /** Was `fenster lokal` und `fenster karten` liefern; ohne Angabe die Beispieldaten. */
  lokal?: Lokal
  karten?: Karte[]
  /** Die Antwort auf andere Befehle; ohne Angabe „erledigt“. `'stumm'`: der Befehl läuft nicht. */
  antworten?: (args: string[]) => Antwort | 'stumm' | undefined | Promise<Antwort>
}

/** Eine Kopie zum Ändern in einem Test. */
export const kopie = <T>(wert: T): T => JSON.parse(JSON.stringify(wert)) as T

export async function starte($: Engine, on: On, welt: Welt = {}) {
  const uhr = mock.clock(on, { now: ZEIT })
  const log: Protokoll = { geoeffnet: [], geschlossen: [], meldungen: [], befehle: [], status: [], verboten: [], werkzeuge: [], aufrufe: [], zeiten: [], gelesen: [], auftraege: [], schritte: [] }
  /** Der Stand des Harness; ein Test darf ihn ändern, der nächste Lesebefehl liefert ihn. */
  const stand = { lokal: kopie(welt.lokal ?? LOKAL), karten: kopie(welt.karten ?? KARTEN) }
  /** Die offenen Fenster, wie `$.ui.panes()` sie in der App listet. */
  const offen = new Set<string>()
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.complete', () => ({ text: '' }))
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  on('session.id', () => ({ value: SITZUNG }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.version', () => ({ value: { version: '2.1.355', base: '2.1.355' } as never }))
  on('turn.step', async function* (_, e) {
    log.schritte.push({ model: e.model, effort: e.effort })
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn' as const, usage: null }
  })
  on('command.register', (_, e) => {
    log.befehle.push(e.name)
    return { value: { command: e.name } }
  })
  on('ui.open', (_, e) => {
    log.geoeffnet.push({ id: e.id, title: e.title })
    if (welt.ablehnen !== undefined) return { value: { isPlaced: false as const, reason: welt.ablehnen } }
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
  on('process.run', async (_, e) => {
    const [programm, skript, ...rest] = e.argv
    if (programm !== 'node' || !String(skript).endsWith('/core/cli.mjs') || rest.at(-1) !== '--json' || e.init?.env?.ROOTWORK_HARNESS_FENSTER !== '1') log.verboten.push(`process.run ${e.argv.join(' ')}`)
    const args = rest.slice(0, -1)
    const antworte = (a: Antwort) => ({ value: { exitCode: a.ok ? 0 : 1, stdout: `${JSON.stringify(a)}\n`, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } })
    const lesen = args[0] === 'fenster' && ['lokal', 'karten', 'board', 'zweige'].includes(args[1] ?? '')
    if (lesen) log.gelesen.push(args.join(' '))
    else {
      log.aufrufe.push(args.join(' '))
      log.zeiten.push(e.init?.timeoutMs)
    }
    const eigene = await welt.antworten?.(args)
    if (eigene === 'stumm') return { deny: 'läuft nicht' }
    if (eigene !== undefined) return antworte(eigene)
    if (args[0] === 'roadmap' && args[1] === 'zeigen') return antworte({ ok: true, satz: 'Die Roadmap ist bereit.', daten: { adresse: ansicht(args), hinweis: null } })
    if (!lesen) return antworte({ ok: true, satz: `${args[0]} ${args[1]}: erledigt.` })
    if (args[1] === 'board') return antworte({ ok: true, satz: 'gelesen', daten: { hatBoard: true } })
    if (args[1] === 'zweige') return antworte({ ok: true, satz: 'Beim Hochladen startet in diesem Projekt auf GitHub nichts von selbst.' })
    if (args[1] === 'karten') return antworte({ ok: true, satz: 'gelesen', daten: { karten: stand.karten, meldungen: [], unlesbar: [] } })
    return antworte({ ok: true, satz: 'gelesen', daten: { ...stand.lokal, quellen: args.includes('--mit-import') ? stand.lokal.quellen : null } })
  })
  // Die Werkzeuge der App, die ein Knopf zum Öffnen ruft. Die Reiter ihres Browser-Fensters verhalten sich wie gemessen: Eine neue Seite kommt hinter die, die vorne ist; dieselbe noch
  // einmal lädt in ihrem Reiter neu und kommt nach vorne.
  const reiter = (welt.reiter ?? ['https://beispiel.test']).map((origin, i) => ({ tabId: `tab-${i + 1}`, origin, isActive: i === 0 }))
  on('tool.call', (_, e) => {
    const ruf = e as unknown as Record<string, unknown>
    const name = String(ruf.tool).replace('mcp__Claude_Browser__', '')
    const vorne = (tab: (typeof reiter)[number]) => reiter.forEach(t => (t.isActive = t === tab))
    if (name === 'tabs_context') {
      return welt.browserAus === 'ohneReiter' ? { deny: 'Werkzeug fehlt' } : { result: {} as never, text: `${JSON.stringify({ browserOpen: true, tabs: reiter }, null, 2)}\nThe Browser pane is currently hidden.` }
    }
    if (name === 'tabs_select') {
      vorne(reiter.find(t => t.tabId === ruf.tabId)!)
      return { result: {} as never, text: `Fronted tab ${String(ruf.tabId)}.` }
    }
    log.werkzeuge.push(ruf)
    if (name === 'tabs_close') {
      if (welt.browserAus === 'schliesstNicht') return { deny: 'Werkzeug fehlt' }
      reiter.splice(reiter.findIndex(t => t.tabId === ruf.tabId), 1)
    }
    if (name === 'preview_start') {
      if (welt.browserAus === true) return { deny: 'Werkzeug fehlt' }
      const adresse = String(ruf.url)
      const origin = adresse.startsWith('file:') ? adresse.replace(/[?#].*$/, '') : new URL(adresse).origin
      const schonOffen = reiter.find(t => t.origin === origin)
      // Der zehnte Reiter geht nicht mehr auf (gemessen am 25.12.2026 in der App 2.1.358).
      if (schonOffen === undefined && reiter.length + (welt.gemerkteReiter ?? 0) >= 9) return { result: {} as never, isError: true, text: `${adresse} was not opened: the Browser pane is at its tab cap.` }
      if (schonOffen === undefined) reiter.push({ tabId: `tab-neu-${reiter.length + 1}`, origin, isActive: false })
      else vorne(schonOffen)
    }
    return { result: {} as never, text: '' }
  })
  on('prompt.submit', (_, e) => {
    log.auftraege.push(e.text)
    return { text: e.text }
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
  on('ui.toast', (_, e) => {
    log.meldungen.push(e.text)
    return { value: undefined }
  })
  on('process.spawn', async function* (_, e) {
    log.verboten.push(`process.spawn ${e.argv.join(' ')}`)
    return { code: 0, signal: null } as never
  })
  /** Lässt laufen, was der Mod für „gleich“ vorgemerkt hat (er liest nie, während ein Knopf wartet). */
  const warte = async () => {
    await uhr.advance(0)
    await uhr.settle()
  }
  await $.session.start({ cwd: '/w', surface: 'desktop', isInteractive: true })
  await warte()
  return { uhr, log, stand, warte, vorne: () => reiter.filter(t => t.isActive).map(t => t.origin) }
}

export type Flaeche = (typeof OBERFLAECHEN)[number]

export const mountLeiste = ($: Engine, surface: Flaeche, bodyColumns: number = BAND.bodyColumns) =>
  $.ui.mount({ plugin: 'rootwork-harness', surface, component: 'AbovePrompt', props: { ...BAND, bodyColumns } })

export const mountFenster = ($: Engine, surface: Flaeche, placement: 'dock' | 'widget' = 'dock') =>
  $.ui.mount({ plugin: 'rootwork-harness', surface, component: 'Pane', requestId: 'rootwork-harness', props: { ...FENSTER, placement } })

/** Öffnet das Fenster wie die Person (Knopf in der Leiste) und zeichnet es; erst dann sind auch die Karten gelesen. */
export async function oeffne($: Engine, w: Awaited<ReturnType<typeof starte>>, surface: Flaeche = 'desktop') {
  const leiste = await mountLeiste($, surface)
  await leiste.press({ key: 'leiste-fenster-knopf' })
  await leiste.unmount()
  await w.warte()
  return mountFenster($, surface)
}

export type Fenster = Awaited<ReturnType<typeof mountFenster>>

/** Ein Befehl, wie der Mod ihn abschickt: mit der Sitzung, außer er nennt selbst eine. */
export const mit = (befehl: string): string => (befehl.includes('--sitzung') ? befehl : `${befehl} --sitzung ${SITZUNG}`)
/** Was seit dem letzten Aufruf an Befehlen und Werkzeugen gerufen wurde. */
export const befehle = (log: Protokoll): string[] => log.aufrufe.splice(0)
export const rufe = (log: Protokoll): Record<string, unknown>[] => log.werkzeuge.splice(0)

/** Die Rufe, mit denen eine Seite rechts in der App aufgeht und nach vorne kommt. */
export const browserRufe = (adresse: string) => [
  expect.objectContaining({ tool: 'mcp__Claude_Browser__preview_start', url: adresse }),
  expect.objectContaining({ tool: 'mcp__ccd_view__show_pane', pane: 'preview' }),
]

/** Die Adresse, die `roadmap zeigen` zu diesen Angaben nennt: das Projekt und die Karte stehen hinter dem #. */
export function ansicht(args: readonly string[]): string {
  const angabe = (name: string): string | undefined => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined)
  return `${ANSICHT}#${[angabe('--projekt'), angabe('--karte')].filter(Boolean).join('/')}`
}

/** Eine Anfrage der Sitzung (oder eines Unteragenten) an das Modell, wie die App sie stellt. */
export async function strom($: Engine, agentId?: string): Promise<void> {
  const s = $.turn.step({ turnId: 't', index: 0, model: 'claude-sonnet-5-5', effort: 'high', messageCount: 1, ...(agentId === undefined ? {} : { agentId }) })
  for await (const _ of s) void _
}

export const zuReiter = (ui: Fenster, kennung: string) => ui.press({ key: `reiter-${kennung}` })
export const text = async (ui: { drawn: Fenster['drawn'] }): Promise<string> => textZeilen(await ui.drawn()).join('\n')
