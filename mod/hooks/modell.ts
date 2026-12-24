// Modell und Aufwand der eigenen Sitzung. Der Harness setzt sie ein, wenn für genau diese Sitzung etwas eingestellt ist (Ebene „Sitzung“) oder `modellEinsetzen` auf „alle“ steht; auf „aus“ nie.
// Was für Harness und Projekt steht, gilt sonst nur für das, was der Harness startet (core/models/pre-tool.mjs). Ein lokales Modell kann die eigene Sitzung nicht benutzen.
import type { EngineInterface } from 'claude-code'

import type { Agententyp, Aufwand, Lokal, Sitzung } from '../types'
import { type Ziel, eigene, geltendAgent } from './erbe'
import { leseLauf, leseLokal, setzeLauf } from './zustand'

export type Einsatz = { model?: string; effort?: Aufwand }

/** Der Kurzname, den die App annimmt („claude-haiku“ → „haiku“), sonst null. */
const kurzname = (wert: string | null): string | null => /^claude-(opus|sonnet|haiku)$/.exec(wert ?? '')?.[1] ?? null

/** Bei welchem Typ Modell und Aufwand einer Sitzung stehen: Auf dem einfachen und dem direkten Weg hat sie keinen eigenen; dort gilt wie auf den anderen Wegen, was beim Orchestrator steht. */
export const modellTyp = (typ: Sitzung['agententyp']): Agententyp => (typ === 'sitzung' ? 'orchestrator' : typ)

/** Was in die nächste Anfrage der Sitzung eingesetzt wird; leer: nichts. */
export async function sitzungsEinsatz($: EngineInterface): Promise<Einsatz> {
  const lokal = await leseLokal($)
  if (lokal === null || lokal.sitzung === null || lokal.werte.modellEinsetzen === 'aus') return {}
  const typ = modellTyp(lokal.sitzungen.find(s => s.id === lokal.sitzung)?.agententyp ?? 'orchestrator')
  const ziel = { ebene: 'sitzung', projekt: lokal.projekt ?? '', sitzung: lokal.sitzung } as const
  const alle = lokal.werte.modellEinsetzen === 'alle'
  const geltend = geltendAgent(lokal, ziel, typ)
  const eigen = eigene(lokal, ziel).agenten[typ]
  const model = kurzname(alle ? geltend.modell.wert : eigen.modell)
  const effort = alle ? geltend.aufwand.wert : eigen.aufwand
  return { ...(model === null ? {} : { model }), ...(effort === null ? {} : { effort }) }
}

/**
 * Die andere Sitzung, in die eine Wahl von Modell oder Aufwand eingesetzt wird; null, wenn sie dort nichts ändert (wie oben: nur der eigene Typ, kein lokales Modell, nie auf „aus“).
 * Diese Sitzung liest ihren Stand am Ende jeder Antwort neu (register.tsx) und merkt die Wahl erst dann.
 */
export function andereSitzung(lokal: Lokal, ziel: Ziel, typ: Agententyp, wahl: { modell?: string | null }): Sitzung | null {
  if (ziel.ebene !== 'sitzung' || ziel.sitzung === lokal.sitzung || lokal.werte.modellEinsetzen === 'aus') return null
  if (wahl.modell != null && kurzname(wahl.modell) === null) return null
  return lokal.sitzungen.find(s => s.id === ziel.sitzung && modellTyp(s.agententyp) === typ) ?? null
}

/** Vor der ersten Antwort: das Modell, das in der App gewählt ist. Ohne diese Auskunft sagt die Leiste, dass es noch keines gibt, statt eines zu nennen, das hier nicht gilt. */
export async function merkeStartmodell($: EngineInterface): Promise<void> {
  if ((await leseLauf($)) === null) await setzeLauf($, { modell: await $.session.model(), aufwand: null })
}

/** Merkt, womit die Sitzung wirklich lief; die Leiste zeigt es. Geschrieben wird nur bei einem Wechsel. */
export async function merkeLauf($: EngineInterface, modell: string, aufwand: string | null): Promise<void> {
  const alt = await leseLauf($)
  if (alt?.modell !== modell || alt.aufwand !== aufwand) await setzeLauf($, { modell, aufwand })
}
