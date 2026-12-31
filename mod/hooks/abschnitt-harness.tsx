// Der Reiter „Harness“: die Selbstprüfung, die Wahl der Aktualisierung, die Roadmap und das Importieren eines Projekts. Version und Aktualisieren stehen im Kopf des Fensters (kopfstreifen.tsx).
// Quellen: Owner 15.12.2026 („den abgedatet hält“, „diese Roadmap-Seite anzeigt“). Der Schalter „Automatisch aktualisieren: An | Aus“ bleibt (Owner 18.12.2026: „nein das bleibt auf jeden
// fall, wenn der user es auswählt <ls einstellung ist es nicht still, die regel ist quatsch“ und „Das soll man an- oder ausstellen können.“).
// Die Selbstprüfung zeigt, was `harness rechner pruefen` zuletzt gefunden hat: Fehler rot, Hinweise gelb, je mit dem nächsten Schritt. Ist er ein Befehl des Harness, steht dort ein Knopf, der
// ihn ausführt, und fehlt ihm nur eine Angabe, ihr Feld; sonst steht er als Satz da, denn alles andere tut der Mensch selbst.
// Die Roadmap steht in einem eigenen Abschnitt, nicht neben dem Importieren (Owner 19.12.2026: „warum Roadmap öffnen neben Projekte importieren ist, verstehe ich gar nicht“): Er sagt, wo
// Karten und Phasen stehen, in Rootwork oder in der Roadmap des Harness, nie in beiden (Owner 19.12.2026: „Deshalb ist das entweder oder“), und öffnet genau diese, beim Projekt der Sitzung.
// Gibt es außerdem eine geteilte Roadmap, die auch andere sehen, hat sie ihren eigenen, stilleren Knopf; nur sie braucht eine Anmeldung.
// Das Importieren hat seinen Ablauf in abschnitt-import.tsx.
import type { EngineInterface, RenderInput } from 'claude-code'

import type { Aktualisierung, Lokal, Pruefpunkt } from '../types'
import { zeichneImport } from './abschnitt-import'
import { fensterBreite, imAbschnitt } from './breite'
import { getippterText, leereFeld, tippe } from './eingaben'
import { verbindungFuer } from './erbe'
import { aendern, befehl, einstellenHarness, ladeLokal } from './harness'
import { langeListen } from './lange-listen'
import { oeffne, oeffneSeite } from './oeffnen'
import { zeichneOeffnung } from './oeffnung'
import { ABSCHNITT_BOX, ABSTAND, FEHLER_STIL, HINWEIS_STIL, OK_STIL, SCHRIFT } from './stil'
import { knopf, symbolFuer, titel, zustandsZeichen, zustandsZeile } from './symbole'
import { W } from './woerter'
import { leseOeffnung, setzeMeldung } from './zustand'

const ARTEN: readonly Aktualisierung[] = ['automatisch', 'handarbeit']
/** Die Wege, für die der Installer aufgeht, mit ihrem Symbol; „Aktualisieren“ steht im Kopf des Fensters. */
const INSTALLER_WEGE = [['reparieren', 'refresh-cw'], ['neu', 'download'], ['deinstallieren', 'trash-2']] as const

const PLATZHALTER = /^<[^<>]+>$/

/** Die Wörter des nächsten Schritts, wenn er genau ein Befehl des Harness ist: „harness …“ oder „node "…/core/cli.mjs" …“; sonst null. */
function zerlege(tun: string): string[] | null {
  const [, rest] = /^(?:harness|node\s+(?:"[^"]*[\\/]core[\\/]cli\.mjs"|\S*[\\/]core[\\/]cli\.mjs))\s+(\S.*)$/.exec(tun.trim()) ?? []
  if (rest === undefined || /[|&;]/.test(rest)) return null
  const woerter = (rest.match(/"[^"]*"|[^\s"]+/g) ?? []).map(w => w.replace(/^"|"$/g, ''))
  // `konto run` startet ein fremdes Programm; das tut kein Knopf.
  return woerter.includes('--') ? null : woerter
}

/** Ein Befehl des Harness, der so läuft, wie er dasteht: ohne etwas, das noch einzusetzen ist. */
export function harnessBefehl(tun: string): string[] | null {
  const woerter = zerlege(tun)
  return woerter === null || woerter.some(w => /[<>]/.test(w)) ? null : woerter
}

/** Ein „rechner anschliessen“, dem nur Angaben fehlen, die das Fenster erfragen kann: die Wörter mit ihren Platzhaltern; sonst null. */
export function angabenBefehl(tun: string): string[] | null {
  const woerter = zerlege(tun)
  if (woerter === null || woerter[0] !== 'rechner' || woerter[1] !== 'anschliessen') return null
  const offen = woerter.flatMap((w, i) => (PLATZHALTER.test(w) ? [W.harness.angabe[woerter[i - 1] ?? '']] : []))
  return offen.length > 0 && !offen.includes(undefined) ? woerter : null
}

async function pruefe($: EngineInterface): Promise<void> {
  await aendern($, ['rechner', 'pruefen'], 'langSek')
}

/** Führt den nächsten Schritt aus und prüft danach neu; stehen bleibt der Satz des Schritts. Gibt zurück, ob er geklappt hat. */
async function behebe($: EngineInterface, woerter: readonly string[]): Promise<boolean> {
  await setzeMeldung($, W.laeuft)
  const { ok, satz } = await befehl($, woerter, 'langSek')
  await befehl($, ['rechner', 'pruefen'], 'langSek')
  await ladeLokal($)
  await setzeMeldung($, satz)
  return ok
}

/** Das Feld zu einer fehlenden Angabe; es heißt nach dem Punkt, denn dessen Platz in der Liste wechselt. */
const angabeFeld = (p: Pruefpunkt, schalter: string): string => `angabe-${p.id}-${schalter.replace(/^--/, '')}`

/** „Eintragen“: setzt das Getippte in den Befehl ein und führt ihn aus. */
async function trageEin($: EngineInterface, p: Pruefpunkt, vorlage: readonly string[]): Promise<void> {
  const felder: string[] = []
  const woerter: string[] = []
  for (const [i, wort] of vorlage.entries()) {
    const schalter = vorlage[i - 1] ?? ''
    if (!PLATZHALTER.test(wort)) {
      woerter.push(wort)
      continue
    }
    const getippt = getippterText(angabeFeld(p, schalter)).trim()
    if (getippt === '') {
      await setzeMeldung($, W.harness.angabeFehlt(W.harness.angabe[schalter] ?? schalter))
      return
    }
    felder.push(angabeFeld(p, schalter))
    woerter.push(getippt)
  }
  if (await behebe($, woerter)) felder.forEach(leereFeld)
}

export async function zeichneHarness($: EngineInterface, e: RenderInput<'Pane'>, lokal: Lokal) {
  const { Box, Text, Select, Input } = $.ui.resolve(e)
  const { projekt, selbstpruefung } = lokal
  const platz = imAbschnitt(fensterBreite(e))
  const verbindung = verbindungFuer(lokal, projekt)

  const punkt = (p: Pruefpunkt, i: number) => {
    const woerter = p.tun === null ? null : harnessBefehl(p.tun)
    const vorlage = p.tun === null ? null : angabenBefehl(p.tun)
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
        {vorlage !== null && (
          <Box key={`${schluessel}-angaben`} flexDirection="column" gap={ABSTAND.zeile}>
            {vorlage.map((wort, n) => {
              if (!PLATZHALTER.test(wort)) return null
              const schalter = vorlage[n - 1] ?? ''
              const feld = angabeFeld(p, schalter)
              return (
                <Input
                  key={feld}
                  label={W.harness.angabe[schalter]}
                  value={getippterText(feld)}
                  submitLabel={W.harness.eintragen}
                  onInput={text => tippe(feld, text)}
                  onSubmit={text => {
                    tippe(feld, text)
                    return trageEin($, p, vorlage)
                  }}
                />
              )
            })}
            <Box key={`${schluessel}-angaben-reihe`} columnGap={ABSTAND.knoepfe}>
              {knopf($, e, `${schluessel}-eintragen`, 'check', W.harness.eintragen, () => trageEin($, p, vorlage), { platz })}
            </Box>
          </Box>
        )}
        {woerter === null && vorlage === null && p.tun !== null && (
          <Text key={`${schluessel}-schritt`} size={SCHRIFT.klein} dimColor wrap="wrap">
            {W.harness.schritt(p.tun)}
          </Text>
        )}
      </Box>
    )
  }

  // Fehler zuerst, dann die Hinweise.
  const sortiert = [...(selbstpruefung ?? [])].sort((a, b) => Number(a.stufe === 'hinweis') - Number(b.stufe === 'hinweis'))
  const punkte = (await langeListen($, e)).anfang('pruefpunkte', sortiert, platz)
  const oeffnung = await leseOeffnung($)
  const importAbschnitt = await zeichneImport($, e, lokal)
  return (
    <Box key="harness" flexDirection="column" gap={ABSTAND.block}>
      <Box key="harness-pruefung" {...ABSCHNITT_BOX} flexDirection="column" gap={ABSTAND.zeile}>
        {titel($, e, symbolFuer('pruefung'), W.harness.pruefung, { schluessel: 'harness-pruefung-titel', weight: SCHRIFT.abschnitt })}
        {selbstpruefung == null && <Text dimColor>{W.harness.pruefungNie}</Text>}
        {selbstpruefung != null && sortiert.length === 0 && zustandsZeile($, e, OK_STIL, W.harness.pruefungOk, { schluessel: 'harness-pruefung-ok' })}
        {punkte.gezeigte.map(punkt)}
        {punkte.mehr}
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
        <Text key="harness-installer-satz" size={SCHRIFT.klein} dimColor wrap="wrap">
          {W.harness.installerSatz}
        </Text>
        <Box key="harness-installer-reihe" columnGap={ABSTAND.knoepfe} flexWrap="wrap">
          {INSTALLER_WEGE.map(([weg, symbol]) => knopf($, e, `harness-installer-${weg}`, symbol, W.harness.installerWege[weg], () => aendern($, ['aktualisierung', 'installer', weg], 'langSek'), { platz }))}
        </Box>
      </Box>
      <Box key="harness-roadmap" {...ABSCHNITT_BOX} flexDirection="column" gap={ABSTAND.zeile}>
        {titel($, e, symbolFuer('roadmap'), W.harness.roadmapTitel, { schluessel: 'harness-roadmap-titel', weight: SCHRIFT.abschnitt })}
        <Text wrap="wrap">{verbindung.adresse !== null ? W.harness.roadmapRootwork(verbindung.adresse) : W.harness.roadmapOhne}</Text>
        <Text size={SCHRIFT.klein} dimColor wrap="wrap">
          {W.harness.roadmapWie}
        </Text>
        <Box key="harness-roadmap-knopf" columnGap={ABSTAND.knoepfe}>
          {knopf($, e, 'harness-roadmap-oeffnen', 'external-link', W.oeffnen.wo(verbindung.verbunden), () => oeffne($, lokal, { projekt }, 'harness-roadmap-oeffnen'), { platz, variant: 'primary' })}
        </Box>
        {zeichneOeffnung($, e, oeffnung, 'harness-roadmap-oeffnen', platz)}
        {lokal.roadmap !== '' && (
          <Box key="harness-roadmap-geteilt" columnGap={ABSTAND.angaben} flexWrap="wrap" alignItems="center">
            {knopf($, e, 'harness-roadmap-geteilt-oeffnen', 'external-link', W.harness.geteilt, () => oeffneSeite($, lokal.roadmap, 'harness-roadmap-geteilt-oeffnen'), { platz })}
            <Text size={SCHRIFT.klein} dimColor wrap="wrap">
              {W.harness.geteiltSatz}
            </Text>
          </Box>
        )}
        {zeichneOeffnung($, e, oeffnung, 'harness-roadmap-geteilt-oeffnen', platz)}
      </Box>
      {importAbschnitt}
    </Box>
  )
}
