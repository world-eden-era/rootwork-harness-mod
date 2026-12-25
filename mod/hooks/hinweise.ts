// Was der Mensch wissen soll, in der Reihenfolge, in der es zählt, für den einen Hinweis in der Leiste. Im Wortlaut steht jeder Hinweis genau einmal im Fenster; `reiter` sagt, wo.
import type { Lokal, Reiter } from '../types'
import { W } from './woerter'

/** `kurz`: das Wort für die Leiste; `reiter`: der Reiter, in dem es im Wortlaut steht (fehlt: oben, über den Reitern). */
export type KurzHinweis = { kurz: string; reiter?: Reiter }

export const speicherKnapp = (lokal: Lokal): boolean => lokal.speicher !== null && lokal.speicher.freeGb < lokal.werte.untergrenzeGb

/** Wie viele Fehler die Selbstprüfung zuletzt gefunden hat. */
export const fehlerZahl = (lokal: Lokal): number => (lokal.selbstpruefung ?? []).filter(p => p.stufe === 'fehler').length

export function kurzeHinweise(lokal: Lokal): KurzHinweis[] {
  const fehler = fehlerZahl(lokal)
  return [
    ...(lokal.start.fragen ? [{ kurz: W.start.frage }] : []),
    ...(lokal.kartenHinweis ? [{ kurz: lokal.karte === null ? W.leiste.ohneKarte : W.leiste.karteUnfertig, reiter: 'live' as const }] : []),
    ...(fehler > 0 ? [{ kurz: W.hinweise.fehlerZahl(fehler), reiter: 'harness' as const }] : []),
    ...(speicherKnapp(lokal) ? [{ kurz: W.leiste.speicherKnapp }] : []),
    ...(lokal.alterHarness ? [{ kurz: W.leiste.alterHarness }] : []),
    // Der Grund, nicht nur die Zahl: „1 Hinweis“ sagt nichts.
    ...lokal.hinweise.map(h => ({ kurz: h.grund })),
  ]
}
