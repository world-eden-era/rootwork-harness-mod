// Mod „rootwork-harness“: das Fenster des Rootwork Harness in der Claude-App. Eine schlanke Leiste über dem Eingabefeld (der Name „Harness“, Version, die Angaben der Sitzung, ein Knopf, der
// das Fenster öffnet) und ein Seitenfenster (öffnet nur auf Wunsch) mit Kopfstreifen und den Reitern Live, Einstellungen, Profile und Harness. Alles, was er zeigt und ändert, geht über die
// Befehle des Harness (core/cli.mjs, harness.ts); er selbst hält keine zweite Wahrheit.
// Hooks: session.start (Befehl, Stand lesen), turn.step (Modell und Aufwand der Sitzung), turn.complete (Stand neu lesen), session.end (Takte anhalten), command.run für /rootwork-harness,
// ui.render für Leiste und Fenster. Gebaut und geprüft für die Desktop-App und das Terminal. Zeichnet eine ältere Fassung von Claude etwas nicht, steht dort ein Satz statt nichts (Fehler 93).
import type { EngineInterface, Register, RenderInput } from 'claude-code'

import { baueFenster } from './fenster'
import { oeffneFenster } from './fensteroeffnen'
import { ladeBeimStart, taktPruefen, taktStopp } from './harness'
import { zeichneLeiste } from './leiste'
import { merkeLauf, merkeStartmodell, sitzungsEinsatz } from './modell'
import { pulsPruefen, pulsStopp } from './puls'
import { weckerPruefen, weckerStopp } from './wecker'
import { W } from './woerter'

/** Was statt einer Fläche dasteht, die sich nicht zeichnen ließ: der Grund und was zu tun ist. */
async function zeichneGrund($: EngineInterface, e: RenderInput<'AbovePrompt'> | RenderInput<'Pane'>, fehler: unknown) {
  const { Text } = $.ui.resolve(e)
  let fassung: string | null = null
  try {
    fassung = (await $.session.version()).version
  } catch {
    // Dann ohne die Fassung.
  }
  return (
    <Text key="nicht-gezeichnet" color="warning" wrap="wrap">
      {W.nichtGezeichnet(fehler instanceof Error ? fehler.message : String(fehler), fassung)}
    </Text>
  )
}

export const register: Register = (on, options) => {
  // Ausgeschaltet: keine Leiste, kein Fenster.
  if (options.aktiv === false) return

  on('session.start', async ($, e, next) => {
    try {
      await $.command.register({ name: 'rootwork-harness', description: W.befehlBeschreibung })
    } catch {
      // Der Befehl fehlt dann; Leiste und Fenster laufen trotzdem.
    }
    ladeBeimStart($)
    try {
      await merkeStartmodell($)
    } catch {
      // Ohne Auskunft sagt die Leiste nach der ersten Antwort, womit die Sitzung läuft.
    }
    await pulsPruefen($)
    weckerPruefen($)
    return next(e)
  })

  on('turn.step', async function* ($, e, next) {
    let anfrage = e
    try {
      // Nur die eigene Sitzung: Unteragenten bekommen Modell und Aufwand beim Start.
      if (e.agentId === undefined) {
        anfrage = { ...e, ...(await sitzungsEinsatz($)) }
        await merkeLauf($, anfrage.model, anfrage.effort === undefined ? null : String(anfrage.effort))
      }
    } catch {
      // Der Mod stört die Sitzung nie: dann bleibt die Anfrage, wie sie ist.
    }
    return yield* next(anfrage)
  })

  // Nach /clear gibt es kein neues session.start: das Zugende liest neu und sichert die Takte.
  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      ladeBeimStart($)
      await pulsPruefen($)
      await taktPruefen($)
      weckerPruefen($)
    }
    return next(e)
  })

  // Ende der Sitzung (nicht /clear, nicht Fortsetzen): die Takte anhalten.
  on('session.end', async (_$, e, next) => {
    if (e.reason !== 'clear' && e.reason !== 'resume') {
      pulsStopp()
      taktStopp()
      weckerStopp()
    }
    return next(e)
  })

  on('command.run', { command: 'rootwork-harness' }, async $ => {
    const istOffen = await oeffneFenster($)
    return istOffen ? {} : { text: W.fensterZu, isTextDisplayOnly: true as const }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    try {
      return await zeichneLeiste($, e)
    } catch (fehler) {
      return zeichneGrund($, e, fehler).catch(() => next(e))
    }
  })

  // Die Kennung steht hier wörtlich, damit Prüfung und Leser sie sehen; kennung.ts trägt dieselbe (Test).
  on('ui.render', { component: 'Pane', requestId: 'rootwork-harness' }, async ($, e, next) => {
    try {
      return await baueFenster($, e)
    } catch (fehler) {
      return zeichneGrund($, e, fehler).catch(() => next(e))
    }
  })
}
