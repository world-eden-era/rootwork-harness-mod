// Der Reiter „Live“: die Karten, an denen gerade gearbeitet wird, mit dem Plan als Kästchen (Owner 18.12.2026 im Auswahlfenster: „Karten in Arbeit mit Plan (Empfehlung)“).
// Je Karte nur kurz plus „öffnen“ (Owner 21.12.2026 auf den Vorschlag, statt aufzuklappen: „Ja, umbauen“): Nummer und Titel, darunter klein grau wer arbeitet und der Weg, dann die Kästchen mit
// „3 von 6“, unten der Knopf, der die Karte öffnet (in der App, oeffnen.ts), und die Zahl der Kommentare. Die Planschritte im Wortlaut und die Kommentare stehen nur in Rootwork oder in der
// Roadmap; der Mod baut die Karte nicht nach.
// Ist der Statuskommentar der Sitzung älter als eingestellt (`live.stillMinuten`), blinkt nichts mehr, und darunter steht „keine Meldung seit …“.
// Die Karten stehen nach Projekt und Spalte gruppiert, die des eigenen Projekts zuerst, je Gruppe im Raster (raster.tsx). Sind es mehr als eingestellt (`live.hoechstens`), kommt eine Suche
// dazu, die übrigen erscheinen auf Knopfdruck, und da steht, wie viele es sind (Fehler 116: Die Seite wurde beliebig lang).
// Oben steht, was der Sitzung zu ihrer Karte fehlt: Sie arbeitet ohne Karte, oder an der Karte ist etwas offen (Fehler 19).
import type { EngineInterface, RenderInput } from 'claude-code'

import type { Karte, Lokal, Schritt, Spalte } from '../types'
import { fensterBreite, imAbschnitt } from './breite'
import { verbindungFuer } from './erbe'
import { kaestchenText } from './kaestchen'
import { oeffne } from './oeffnen'
import { type RasterEintrag, zeichneRaster } from './raster'
import { ABSCHNITT_BOX, ABSTAND, HINWEIS_STIL, MIN_BREITE, SCHRIFT, SUCHE_WARTET_MS, WARN_BOX } from './stil'
import { knopf, zustandsZeichen, zustandsZeile } from './symbole'
import { W, planZahlen } from './woerter'
import { aendereLiveAnsicht, leseKarten, leseLiveAnsicht, lesePuls } from './zustand'

const SPALTEN: readonly Spalte[] = ['Backlog', 'Ready', 'Building', 'QA', 'Review', 'Blocked', 'Done']

/** Die Karten in der Reihenfolge der Gruppen: das eigene Projekt zuerst, die anderen, wie sie kommen, darin die Spalten des Boards von links nach rechts. */
function geordnet(karten: readonly Karte[], eigenes: string | null): Karte[] {
  const projekte = [...new Set([...(eigenes === null ? [] : [eigenes]), ...karten.map(k => k.projekt)])]
  const platz = (k: Karte): number => projekte.indexOf(k.projekt) * SPALTEN.length + Math.max(0, SPALTEN.indexOf(k.spalte ?? 'Backlog'))
  return [...karten].sort((a, b) => platz(a) - platz(b))
}

/** Ob die Karte zu allen gesuchten Wörtern passt: Nummer, Titel, Projekt oder Spalte. */
function passt(k: Karte, suche: string): boolean {
  const text = `#${k.nummer} ${k.titel} ${k.projekt} ${k.spalte ?? ''}`.toLowerCase()
  return suche
    .toLowerCase()
    .split(/\s+/)
    .every(wort => text.includes(wort))
}

let getippt = 0

/** Gesucht wird, sobald das Tippen kurz ruht: Jede Suche zeichnet neu, und das Feld bekäme mitten im Wort einen älteren Text zurück. */
function suche($: EngineInterface, text: string): void {
  getippt += 1
  const nummer = getippt
  $.clock.after(SUCHE_WARTET_MS, () => (nummer === getippt ? aendereLiveAnsicht($, { suche: text.trim(), mehr: 0 }) : undefined))
}

export async function zeichneLive($: EngineInterface, e: RenderInput<'Pane'>, lokal: Lokal) {
  const { Box, Text, Input } = $.ui.resolve(e)
  const stand = await leseKarten($)
  const phaseAn = await lesePuls($)
  const jetzt = await $.clock.now()
  const ansicht = await leseLiveAnsicht($)
  const breite = fensterBreite(e)
  const innen = imAbschnitt(breite)

  const block = (k: Karte): RasterEintrag => {
    const z = planZahlen(k.plan)
    const wer = k.agententyp === null ? W.live.sitzungArbeitet : W.live.arbeitet(W.agent[k.agententyp])
    const stilleMinuten = k.zuletzt === undefined || !k.plan.some(s => s.stand === 'laeuft') ? 0 : Math.floor((jetzt - k.zuletzt) / 60_000)
    const still = stilleMinuten > lokal.werte.live.stillMinuten
    const plan: readonly Schritt[] = still ? k.plan.map(s => (s.stand === 'laeuft' ? { ...s, stand: 'offen' as const } : s)) : k.plan
    const schluessel = `karte-${k.projekt}-${k.nummer}`
    return {
      key: schluessel,
      baue: b => (
        <Box key={schluessel} {...ABSCHNITT_BOX} flexDirection="column" flexGrow={1} gap={ABSTAND.zeile}>
          <Text weight={SCHRIFT.name} wrap="wrap">{`#${k.nummer} ${k.titel}`}</Text>
          <Text size={SCHRIFT.klein} dimColor wrap="wrap">
            {`${wer} · ${W.weg[k.weg]}`}
          </Text>
          <Box key={`${schluessel}-plan`} columnGap={ABSTAND.knoepfe} flexWrap="wrap">
            {kaestchenText(Text, plan, phaseAn)}
            <Text dimColor>{W.live.von(z.erledigt, z.gesamt)}</Text>
          </Box>
          {still && zustandsZeile($, e, HINWEIS_STIL, W.live.still(W.live.minuten(stilleMinuten)), { schluessel: `${schluessel}-still`, klein: true, umbrechen: true })}
          <Box key={`${schluessel}-aktionen`} columnGap={ABSTAND.angaben} flexWrap="wrap" alignItems="center">
            {knopf($, e, `${schluessel}-oeffnen`, 'external-link', W.oeffnen.wo(verbindungFuer(lokal, k.projekt).verbunden), () => oeffne($, lokal, { projekt: k.projekt, nummer: k.nummer, adresse: k.adresse.rootwork }), {
              platz: imAbschnitt(b),
            })}
            <Text size={SCHRIFT.klein} dimColor>
              {W.live.kommentare(k.kommentare.length)}
            </Text>
          </Box>
        </Box>
      ),
    }
  }

  const { karte, kartenHinweis } = lokal
  const eigene = kartenHinweis != null && kartenHinweis !== '' && (
    <Box key="live-eigene" {...WARN_BOX} columnGap={ABSTAND.angaben} flexWrap="wrap" alignItems="center">
      <Box key="live-eigene-satz" columnGap={ABSTAND.knoepfe}>
        {zustandsZeichen($, e, HINWEIS_STIL, W.hinweise.titel)}
        <Text wrap="wrap">{kartenHinweis}</Text>
      </Box>
      {karte !== null &&
        knopf($, e, 'live-eigene-oeffnen', 'external-link', W.live.eigeneOeffnen, () => oeffne($, lokal, { projekt: karte.projekt ?? lokal.projekt, nummer: karte.nummer, adresse: karte.adresse?.rootwork }), { platz: innen })}
    </Box>
  )
  if (stand === null) {
    return (
      <Box key="live" flexDirection="column" gap={ABSTAND.block}>
        {eigene}
        <Text dimColor>{W.liest}</Text>
      </Box>
    )
  }

  const saetze = [...(stand.fehler === null ? [] : [stand.fehler]), ...stand.meldungen]
  const { hoechstens } = lokal.werte.live
  const passende = geordnet(stand.liste, lokal.projekt).filter(k => passt(k, ansicht.suche))
  const gezeigte = passende.slice(0, hoechstens + ansicht.mehr)
  const uebrige = passende.length - gezeigte.length
  const gruppen = new Map<string, Karte[]>()
  for (const k of gezeigte) {
    const name = W.live.gruppe(k.projekt, k.spalte ?? null)
    gruppen.set(name, [...(gruppen.get(name) ?? []), k])
  }
  return (
    <Box key="live" flexDirection="column" gap={ABSTAND.block}>
      {eigene}
      {saetze.length > 0 && (
        <Text key="live-saetze" size={SCHRIFT.klein} dimColor wrap="wrap">
          {saetze.join(' ')}
        </Text>
      )}
      {(stand.liste.length > hoechstens || ansicht.suche !== '') && (
        <Input key="live-suche" label={W.live.suche} placeholder={W.live.sucheFeld} value={ansicht.suche} submitLabel={W.live.suche} onInput={text => suche($, text)} onSubmit={text => suche($, text)} />
      )}
      {stand.liste.length === 0 && stand.fehler === null && <Text>{W.live.keine}</Text>}
      {stand.liste.length > 0 && passende.length === 0 && <Text wrap="wrap">{W.live.nichtsGefunden(ansicht.suche)}</Text>}
      {[...gruppen].map(([name, karten], i) => (
        <Box key={`live-gruppe-${i}`} flexDirection="column" gap={ABSTAND.zeile}>
          <Text key={`live-gruppe-${i}-name`} weight={SCHRIFT.abschnitt} wrap="wrap">
            {name}
          </Text>
          {zeichneRaster($, e, `live-raster-${i}`, breite, MIN_BREITE.karte, karten.map(block))}
        </Box>
      ))}
      {uebrige > 0 && (
        <Box key="live-mehr" columnGap={ABSTAND.angaben} flexWrap="wrap" alignItems="center">
          <Text dimColor>{W.live.gezeigt(gezeigte.length, passende.length)}</Text>
          {knopf($, e, 'live-mehr-knopf', 'chevron-down', W.live.weitere(Math.min(uebrige, hoechstens)), () => aendereLiveAnsicht($, { mehr: ansicht.mehr + hoechstens }), { platz: breite })}
        </Box>
      )}
    </Box>
  )
}
