// Der Reiter „Harness“: die Selbstprüfung, die Wahl der Aktualisierung, die Roadmap und das Importieren eines Projekts. Version und Aktualisieren stehen im Kopf des Fensters (kopfstreifen.tsx).
// Quellen: Owner 15.12.2026 („den abgedatet hält“, „diese Roadmap-Seite anzeigt“). Der Schalter „Automatisch aktualisieren: An | Aus“ bleibt (Owner 18.12.2026: „nein das bleibt auf jeden
// fall, wenn der user es auswählt <ls einstellung ist es nicht still, die regel ist quatsch“ und „Das soll man an- oder ausstellen können.“).
// Die Selbstprüfung zeigt, was `harness rechner pruefen` zuletzt gefunden hat: Fehler rot, Hinweise gelb, je mit dem nächsten Schritt. Ist er ein Befehl des Harness, steht dort ein Knopf, der
// ihn ausführt; sonst steht er als Satz da, denn alles andere tut der Mensch selbst.
// Die Roadmap steht in einem eigenen Abschnitt, nicht neben dem Importieren (Owner 19.12.2026: „warum Roadmap öffnen neben Projekte importieren ist, verstehe ich gar nicht“): Er sagt, wo
// Karten und Phasen stehen, in Rootwork oder in der Roadmap des Harness, nie in beiden (Owner 19.12.2026: „Deshalb ist das entweder oder“), und öffnet genau diese, beim Projekt der Sitzung.
// Gibt es außerdem eine geteilte Roadmap, die auch andere sehen, hat sie ihren eigenen, stilleren Knopf; nur sie braucht eine Anmeldung.
// Das Importieren hat seinen Ablauf in abschnitt-import.tsx.
import type { EngineInterface, RenderInput } from 'claude-code'

import type { Aktualisierung, Lokal, Pruefpunkt } from '../types'
import { zeichneImport } from './abschnitt-import'
import { fensterBreite, imAbschnitt } from './breite'
import { verbindungFuer } from './erbe'
import { aendern, befehl, einstellenHarness, ladeLokal } from './harness'
import { oeffne, oeffneSeite } from './oeffnen'
import { ABSCHNITT_BOX, ABSTAND, FEHLER_STIL, HINWEIS_STIL, OK_STIL, SCHRIFT } from './stil'
import { knopf, symbolFuer, titel, zustandsZeichen, zustandsZeile } from './symbole'
import { W } from './woerter'
import { setzeMeldung } from './zustand'

const ARTEN: readonly Aktualisierung[] = ['automatisch', 'handarbeit']

/** Die Wörter des nächsten Schritts, wenn er genau ein Befehl des Harness ist: „harness …“ oder „node "…/core/cli.mjs" …“, ohne etwas, das noch einzusetzen ist; sonst null. */
export function harnessBefehl(tun: string): string[] | null {
  const [, rest] = /^(?:harness|node\s+(?:"[^"]*[\\/]core[\\/]cli\.mjs"|\S*[\\/]core[\\/]cli\.mjs))\s+(\S.*)$/.exec(tun.trim()) ?? []
  if (rest === undefined || /[<>|&;]/.test(rest)) return null
  const woerter = (rest.match(/"[^"]*"|[^\s"]+/g) ?? []).map(w => w.replace(/^"|"$/g, ''))
  // `konto run` startet ein fremdes Programm; das tut kein Knopf.
  return woerter.includes('--') ? null : woerter
}

async function pruefe($: EngineInterface): Promise<void> {
  await aendern($, ['rechner', 'pruefen'], 'langSek')
}

/** Führt den nächsten Schritt aus und prüft danach neu; stehen bleibt der Satz des Schritts. */
async function behebe($: EngineInterface, woerter: readonly string[]): Promise<void> {
  await setzeMeldung($, W.laeuft)
  const { satz } = await befehl($, woerter, 'langSek')
  await befehl($, ['rechner', 'pruefen'], 'langSek')
  await ladeLokal($)
  await setzeMeldung($, satz)
}

export async function zeichneHarness($: EngineInterface, e: RenderInput<'Pane'>, lokal: Lokal) {
  const { Box, Text, Select } = $.ui.resolve(e)
  const { projekt, selbstpruefung } = lokal
  const platz = imAbschnitt(fensterBreite(e))
  const verbindung = verbindungFuer(lokal, projekt)

  const punkt = (p: Pruefpunkt, i: number) => {
    const woerter = p.tun === null ? null : harnessBefehl(p.tun)
    const schluessel = `pruefpunkt-${i}`
    return (
      <Box key={schluessel} flexDirection="column">
        <Box key={`${schluessel}-satz`} columnGap={ABSTAND.knoepfe}>
          {zustandsZeichen($, e, p.stufe === 'fehler' ? FEHLER_STIL : HINWEIS_STIL, W.harness.stufe[p.stufe], `${schluessel}-zeichen`)}
          <Text wrap="wrap">{p.satz}</Text>
        </Box>
        {woerter !== null && (
          <Box key={`${schluessel}-knopf`} columnGap={ABSTAND.knoepfe}>
            {knopf($, e, `${schluessel}-beheben`, 'play', W.harness.beheben, () => behebe($, woerter), { platz })}
          </Box>
        )}
        {woerter === null && p.tun !== null && (
          <Text key={`${schluessel}-schritt`} size={SCHRIFT.klein} dimColor wrap="wrap">
            {W.harness.schritt(p.tun)}
          </Text>
        )}
      </Box>
    )
  }

  // Fehler zuerst, dann die Hinweise.
  const punkte = [...(selbstpruefung ?? [])].sort((a, b) => Number(a.stufe === 'hinweis') - Number(b.stufe === 'hinweis'))
  const importAbschnitt = await zeichneImport($, e, lokal)
  return (
    <Box key="harness" flexDirection="column" gap={ABSTAND.block}>
      <Box key="harness-pruefung" {...ABSCHNITT_BOX} flexDirection="column" gap={ABSTAND.zeile}>
        {titel($, e, symbolFuer('pruefung'), W.harness.pruefung, { schluessel: 'harness-pruefung-titel', weight: SCHRIFT.abschnitt })}
        {selbstpruefung == null && <Text dimColor>{W.harness.pruefungNie}</Text>}
        {selbstpruefung != null && punkte.length === 0 && zustandsZeile($, e, OK_STIL, W.harness.pruefungOk, { schluessel: 'harness-pruefung-ok' })}
        {punkte.map(punkt)}
        <Box key="harness-pruefen-reihe" columnGap={ABSTAND.knoepfe}>
          {knopf($, e, 'harness-pruefen', 'refresh-cw', W.harness.pruefen, () => pruefe($), { platz })}
        </Box>
      </Box>
      <Box key="harness-aktualisierung-abschnitt" {...ABSCHNITT_BOX} flexDirection="column" gap={ABSTAND.zeile}>
        {titel($, e, symbolFuer('aktualisierung'), W.harness.aktualisierungTitel, { schluessel: 'harness-aktualisierung-titel', weight: SCHRIFT.abschnitt })}
        <Select
          key="harness-aktualisierung"
          label={W.harness.aktualisierung}
          options={ARTEN.map(a => ({ value: a, label: W.harness[a] }))}
          value={lokal.werte.aktualisierung}
          onSelect={wert => einstellenHarness($, 'aktualisierung', wert)}
        />
      </Box>
      <Box key="harness-roadmap" {...ABSCHNITT_BOX} flexDirection="column" gap={ABSTAND.zeile}>
        {titel($, e, symbolFuer('roadmap'), W.harness.roadmapTitel, { schluessel: 'harness-roadmap-titel', weight: SCHRIFT.abschnitt })}
        <Text wrap="wrap">{verbindung.adresse !== null ? W.harness.roadmapRootwork(verbindung.adresse) : W.harness.roadmapOhne}</Text>
        <Text size={SCHRIFT.klein} dimColor wrap="wrap">
          {W.harness.roadmapWie}
        </Text>
        <Box key="harness-roadmap-knopf" columnGap={ABSTAND.knoepfe}>
          {knopf($, e, 'harness-roadmap-oeffnen', 'external-link', W.oeffnen.wo(verbindung.verbunden), () => oeffne($, lokal, { projekt }), { platz, variant: 'primary' })}
        </Box>
        {lokal.roadmap !== '' && (
          <Box key="harness-roadmap-geteilt" columnGap={ABSTAND.angaben} flexWrap="wrap" alignItems="center">
            {knopf($, e, 'harness-roadmap-geteilt-oeffnen', 'external-link', W.harness.geteilt, () => oeffneSeite($, lokal.roadmap), { platz })}
            <Text size={SCHRIFT.klein} dimColor wrap="wrap">
              {W.harness.geteiltSatz}
            </Text>
          </Box>
        )}
      </Box>
      {importAbschnitt}
    </Box>
  )
}
