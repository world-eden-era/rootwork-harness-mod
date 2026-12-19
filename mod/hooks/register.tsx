// Mod „rootwork-harness-mod“ 0.1.0: Prototyp des Rootwork Harness als Plugin. Eine schlanke Leiste über dem Eingabefeld (Name „Rootwork Harness“, die Version, ein Knopf, der das Fenster öffnet) und ein
// Seitenfenster (öffnet nur auf Wunsch) mit den Abschnitten Live, Rechner, Hinweise, Einstellungen, Zugangs-Profile und Harness. Alle Daten sind Beispieldaten (beispieldaten.ts); der Mod schreibt nichts
// außer in den Speicher der Sitzung ($.state), liest keine Datei und startet keinen Prozess. Was später das Backend an jeder Anzeige und jedem Knopf tun muss, steht in docs/liste-anzeigen-und-knoepfe.md.
// Hooks: session.start (Befehl und Statuszeile), session.end (Takt anhalten), turn.complete (Takt sichern), command.run für /rootwork-harness, ui.render für Leiste und Fenster.
// Gebaut und geprüft für die Desktop-App und das Terminal; Aufbau nach den Beispielen band.tsx und pane.tsx der Skill-Anleitung „plugin-authoring“ und dem alten Mod (world-eden-era/rootwork-mod).
import type { Register } from 'claude-code'

import { REPO } from './beispieldaten'
import { baueFenster } from './fenster'
import { oeffneFenster } from './fensteroeffnen'
import { zeichneLeiste } from './leiste'
import { pulsPruefen, pulsStopp } from './puls'
import { W, statuszeile } from './woerter'

export const register: Register = (on, options) => {
  // Ausgeschaltet: keine Leiste, kein Fenster.
  if (options.aktiv === false) return

  on('session.start', async ($, e, next) => {
    try {
      await $.command.register({ name: 'rootwork-harness', description: W.befehlBeschreibung })
    } catch {
      // Der Befehl fehlt dann; Leiste und Fenster laufen trotzdem.
    }
    try {
      $.ui.status(statuszeile(REPO.name, REPO.zweig, REPO.ungesichert))
    } catch {
      // Die Statuszeile fehlt dann; der Mod stört die Sitzung nie.
    }
    await pulsPruefen($)
    return next(e)
  })

  // Nach /clear gibt es kein neues session.start: das Zugende sichert den Takt des Blinkens.
  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) await pulsPruefen($)
    return next(e)
  })

  // Ende der Sitzung (nicht /clear, nicht Fortsetzen): den Takt anhalten.
  on('session.end', async (_$, e, next) => {
    if (e.reason !== 'clear' && e.reason !== 'resume') pulsStopp()
    return next(e)
  })

  on('command.run', { command: 'rootwork-harness' }, async $ => {
    const istOffen = await oeffneFenster($)
    return istOffen ? {} : { text: W.prototyp, isTextDisplayOnly: true as const }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    try {
      return await zeichneLeiste($, e)
    } catch {
      // Der Mod stört die Sitzung nie: dann zeichnet die Leiste nichts.
    }
    return next(e)
  })

  // Die Kennung steht hier wörtlich, damit Prüfung und Leser sie sehen; fensteroeffnen.ts trägt dieselbe (Test).
  on('ui.render', { component: 'Pane', requestId: 'rootwork-harness-mod' }, async ($, e, next) => {
    try {
      return await baueFenster($, e)
    } catch {
      // Der Mod stört die Sitzung nie.
    }
    return next(e)
  })
}
