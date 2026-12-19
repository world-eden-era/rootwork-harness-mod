// Der Kopfstreifen oben im Fenster (Owner 18.12.2026: „Reiter und Kopfstreifen (Empfehlung)“): drei Kacheln, immer sichtbar, was der Owner auf einen Blick wissen will: der freie Arbeitsspeicher
// mit Zustand, die Version des Harness (und ob es eine neuere gibt) und die Hinweise (Zahl, Gründe, Repo und Zweig). Jede Kachel hat unten ihren Knopf (Owner 19.12.2026: „oben bei den 3 Sachen
// jeweils noch ein Action-Button“): die Untergrenze des Arbeitsspeichers wählen, den Harness aktualisieren, die ungesicherte Arbeit sichern. Die Knöpfe stehen unten in der Kachel auf einer Höhe,
// auch wenn die Texte darüber verschieden hoch sind. Die Kacheln stehen im Raster (raster.tsx): nebeneinander, solange ihre Mindestbreite je in die Breite des Fensters passt, sonst untereinander.
// Die Warnungen im Wortlaut stehen darunter als Karte, solange es welche gibt (abschnitt-hinweise.tsx). Im Prototyp Beispieldaten; Herkunft je Kachel: docs/liste-anzeigen-und-knoepfe.md.
import type { EngineInterface, RenderInput } from 'claude-code'

import { zaehleHinweise, zeichneHinweise } from './abschnitt-hinweise'
import { GRENZEN_GB } from './abschnitt-rechner'
import { FREMDMATERIAL, RECHNER, REPO, VERSION } from './beispieldaten'
import { type RasterEintrag, fensterBreite, zeichneRaster } from './raster'
import { ABSTAND, FEHLER_STIL, HINWEIS_STIL, KARTE_BOX, MIN_BREITE, OK_STIL, SCHRIFT } from './stil'
import { titel, zustandsZeile } from './symbole'
import { W } from './woerter'
import { aendereWerte, leseWerte, setzeMeldung } from './zustand'

export async function zeichneKopfstreifen($: EngineInterface, e: RenderInput<'Pane'>) {
  const { Box, Text, Button, Select } = $.ui.resolve(e)
  const werte = await leseWerte($)
  const genug = RECHNER.freeGb >= werte.untergrenzeGb
  const speicher = genug ? OK_STIL : FEHLER_STIL
  const neu = VERSION.neuester !== VERSION.installiert
  const hinweise = zaehleHinweise()
  const klein = { size: SCHRIFT.klein, dimColor: true } as const
  /** Der Platz zwischen Text und Knopf: er wächst, damit die Knöpfe aller Kacheln einer Zeile unten auf einer Höhe stehen. */
  const platz = (kennung: string) => <Box key={`${kennung}-platz`} flexGrow={1} />
  const kacheln: RasterEintrag[] = [
    {
      key: 'kachel-rechner',
      baue: () => (
        <Box key="kachel-rechner" {...KARTE_BOX} flexDirection="column" flexGrow={1} gap={ABSTAND.zeile}>
          <Box key="kachel-rechner-text" flexDirection="column">
            {titel($, e, 'memory-stick', W.kopf.arbeitsspeicher, { schluessel: 'kachel-rechner-titel', klein: true })}
            <Text weight={SCHRIFT.abschnitt}>{W.kopf.frei(W.rechner.gb(RECHNER.freeGb))}</Text>
            <Text {...klein}>{W.kopf.vonGesamt(W.rechner.gb(RECHNER.totalGb))}</Text>
            {zustandsZeile($, e, speicher, genug ? W.kopf.genug : W.kopf.zuWenig, { schluessel: 'kachel-rechner-zustand', klein: true })}
          </Box>
          {platz('kachel-rechner')}
          <Select
            key="kachel-untergrenze"
            label={W.kopf.untergrenze}
            options={GRENZEN_GB.map(n => ({ value: String(n), label: W.rechner.gbGanz(n) }))}
            value={String(werte.untergrenzeGb)}
            onSelect={wert => aendereWerte($, alt => ({ ...alt, untergrenzeGb: Number(wert) }))}
          />
        </Box>
      ),
    },
    {
      key: 'kachel-version',
      baue: () => (
        <Box key="kachel-version" {...KARTE_BOX} flexDirection="column" flexGrow={1} gap={ABSTAND.zeile}>
          <Box key="kachel-version-text" flexDirection="column">
            {titel($, e, 'package', W.kopf.version, { schluessel: 'kachel-version-titel', klein: true })}
            <Text weight={SCHRIFT.abschnitt}>{VERSION.installiert}</Text>
            {neu ? (
              <Text color="suggestion" size={SCHRIFT.klein}>
                {W.kopf.neu(VERSION.neuester)}
              </Text>
            ) : (
              zustandsZeile($, e, OK_STIL, W.kopf.aktuell, { schluessel: 'kachel-version-zustand', klein: true })
            )}
          </Box>
          {platz('kachel-version')}
          {neu && (
            <Box key="kachel-version-knopf" gap={ABSTAND.knoepfe}>
              <Button key="kachel-aktualisieren" label={W.harness.aktualisieren} variant="primary" onPress={() => setzeMeldung($, W.ohneWirkung(W.aktion.aktualisieren))} />
            </Box>
          )}
        </Box>
      ),
    },
    {
      key: 'kachel-hinweise',
      baue: () => (
        <Box key="kachel-hinweise" {...KARTE_BOX} flexDirection="column" flexGrow={1} gap={ABSTAND.zeile}>
          <Box key="kachel-hinweise-text" flexDirection="column">
            {titel($, e, 'triangle-alert', W.kopf.hinweise, { schluessel: 'kachel-hinweise-titel', klein: true })}
            <Text weight={SCHRIFT.abschnitt} color={hinweise > 0 ? HINWEIS_STIL.farbe : undefined}>
              {hinweise > 0 ? W.kopf.anzahl(hinweise) : W.kopf.keineHinweise}
            </Text>
            {REPO.ungesichert > 0 && (
              <Text key="kachel-grund-ungesichert" {...klein} wrap="wrap">
                {W.kopf.ungesichertKurz(REPO.ungesichert)}
              </Text>
            )}
            {FREMDMATERIAL.funde > 0 && (
              <Text key="kachel-grund-fremd" {...klein} wrap="wrap">
                {W.kopf.fremdKurz(FREMDMATERIAL.funde)}
              </Text>
            )}
            <Text {...klein}>{W.hinweise.repo(REPO.name, REPO.zweig)}</Text>
          </Box>
          {platz('kachel-hinweise')}
          {REPO.ungesichert > 0 && (
            <Box key="kachel-hinweise-knopf" gap={ABSTAND.knoepfe}>
              <Button key="kachel-sichern" label={W.kopf.sichern} variant="primary" onPress={() => setzeMeldung($, W.ohneWirkung(W.aktion.sichern))} />
            </Box>
          )}
        </Box>
      ),
    },
  ]
  return (
    <Box key="kopfstreifen" flexDirection="column" gap={ABSTAND.zeile}>
      {zeichneRaster($, e, 'kacheln', fensterBreite(e), MIN_BREITE.kachel, kacheln)}
      {zeichneHinweise($, e)}
    </Box>
  )
}
