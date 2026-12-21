// Der Kopfstreifen oben im Fenster (Owner 18.12.2026: „Reiter und Kopfstreifen (Empfehlung)“): drei Kacheln, immer sichtbar, was der Owner auf einen Blick wissen will: der freie Arbeitsspeicher
// mit Zustand, die Version des Harness (und ob es eine neuere gibt) und die Hinweise (Zahl, Gründe, Repo und Zweig). Jede Kachel hat unten ihren Knopf (Owner 19.12.2026: „oben bei den 3 Sachen
// jeweils noch ein Action-Button“): die Untergrenze des Arbeitsspeichers wählen, den Harness aktualisieren, die ungesicherte Arbeit sichern und den Ordner der Funde zeigen. Die Knöpfe stehen
// unten in der Kachel auf einer Höhe, auch wenn die Texte darüber verschieden hoch sind. Die Kacheln stehen im Raster (raster.tsx): nebeneinander, solange ihre Mindestbreite je in die Breite
// des Fensters passt, sonst untereinander. Die Warnungen im Wortlaut stehen darunter, solange es welche gibt (abschnitt-hinweise.tsx).
import type { EngineInterface, RenderInput } from 'claude-code'

import type { Lokal } from '../types'
import { zeichneHinweise } from './abschnitt-hinweise'
import { aendern, einstellenHarness, sichern, zeigeOrdner } from './harness'
import { type RasterEintrag, fensterBreite, zeichneRaster } from './raster'
import { ABSCHNITT_BOX, ABSTAND, FEHLER_STIL, HINWEIS_STIL, MIN_BREITE, OK_STIL, SCHRIFT } from './stil'
import { knopf, symbolFuer, titel, zustandsZeile } from './symbole'
import { W } from './woerter'

/** Die Untergrenzen, die die Kachel zur Wahl stellt (Owner: 2 bis 4 GB); ein anderer eingestellter Wert steht zusätzlich da. */
const GRENZEN_GB: readonly number[] = [2, 3, 4]

export async function zeichneKopfstreifen($: EngineInterface, e: RenderInput<'Pane'>, lokal: Lokal) {
  const { Box, Text, Select } = $.ui.resolve(e)
  const { werte, speicher, fassung, hinweise, repo } = lokal
  const genug = speicher !== null && speicher.freeGb >= werte.untergrenzeGb
  const neu = fassung?.neuer === true
  const fremd = hinweise.some(x => x.art === 'fremdmaterial')
  const grenzen = [...new Set([...GRENZEN_GB, werte.untergrenzeGb])].sort((a, b) => a - b)
  const klein = { size: SCHRIFT.klein, dimColor: true } as const
  /** Der Platz zwischen Text und Knopf: er wächst, damit die Knöpfe aller Kacheln einer Zeile unten auf einer Höhe stehen. */
  const platz = (kennung: string) => <Box key={`${kennung}-platz`} flexGrow={1} />
  const kacheln: RasterEintrag[] = [
    {
      key: 'kachel-rechner',
      baue: () => (
        <Box key="kachel-rechner" {...ABSCHNITT_BOX} flexDirection="column" flexGrow={1} gap={ABSTAND.zeile}>
          <Box key="kachel-rechner-text" flexDirection="column">
            {titel($, e, symbolFuer('speicher'), W.kopf.arbeitsspeicher, { schluessel: 'kachel-rechner-titel', klein: true })}
            {speicher !== null && <Text weight={SCHRIFT.abschnitt}>{W.kopf.frei(W.rechner.gb(speicher.freeGb))}</Text>}
            {speicher !== null && <Text {...klein}>{W.kopf.vonGesamt(W.rechner.gb(speicher.totalGb))}</Text>}
            {speicher !== null && zustandsZeile($, e, genug ? OK_STIL : FEHLER_STIL, genug ? W.rechner.genug : W.rechner.zuWenig, { schluessel: 'kachel-rechner-zustand', klein: true, umbrechen: true })}
          </Box>
          {platz('kachel-rechner')}
          <Select
            key="kachel-untergrenze"
            label={W.kopf.untergrenze}
            options={grenzen.map(n => ({ value: String(n), label: W.rechner.gbGanz(n) }))}
            value={String(werte.untergrenzeGb)}
            onSelect={wert => einstellenHarness($, 'untergrenzeGb', wert)}
          />
        </Box>
      ),
    },
    {
      key: 'kachel-version',
      baue: () => (
        <Box key="kachel-version" {...ABSCHNITT_BOX} flexDirection="column" flexGrow={1} gap={ABSTAND.zeile}>
          <Box key="kachel-version-text" flexDirection="column">
            {titel($, e, symbolFuer('harness'), W.kopf.version, { schluessel: 'kachel-version-titel', klein: true })}
            <Text weight={SCHRIFT.abschnitt}>{fassung?.installiert ?? W.harness.unbekannt}</Text>
            {neu && (
              <Text color="suggestion" size={SCHRIFT.klein}>
                {W.kopf.neu(fassung?.neuester ?? '')}
              </Text>
            )}
            {!neu && fassung?.installiert != null && zustandsZeile($, e, OK_STIL, W.kopf.aktuell, { schluessel: 'kachel-version-zustand', klein: true })}
            {fassung?.fehler != null && (
              <Text key="kachel-version-fehler" color="error" size={SCHRIFT.klein} wrap="wrap">
                {W.kopf.fehler(fassung.fehler)}
              </Text>
            )}
          </Box>
          {platz('kachel-version')}
          {neu && (
            <Box key="kachel-version-knopf" gap={ABSTAND.knoepfe}>
              {knopf($, e, 'kachel-aktualisieren', 'refresh-cw', W.harness.aktualisieren, () => aendern($, ['aktualisierung', 'jetzt'], 'langSek'), { variant: 'primary' })}
            </Box>
          )}
        </Box>
      ),
    },
    {
      key: 'kachel-hinweise',
      baue: () => (
        <Box key="kachel-hinweise" {...ABSCHNITT_BOX} flexDirection="column" flexGrow={1} gap={ABSTAND.zeile}>
          <Box key="kachel-hinweise-text" flexDirection="column">
            {titel($, e, symbolFuer('hinweise'), W.kopf.hinweise, { schluessel: 'kachel-hinweise-titel', klein: true })}
            <Text weight={SCHRIFT.abschnitt} color={hinweise.length > 0 ? HINWEIS_STIL.farbe : undefined}>
              {hinweise.length > 0 ? W.kopf.anzahl(hinweise.length) : W.kopf.keineHinweise}
            </Text>
            {hinweise.map(x => (
              <Text key={`kachel-grund-${x.art}`} {...klein} wrap="wrap">
                {x.grund}
              </Text>
            ))}
            {repo !== null && <Text {...klein}>{W.hinweise.repo(repo.name, repo.zweig)}</Text>}
          </Box>
          {platz('kachel-hinweise')}
          {((repo?.ungesichert ?? 0) > 0 || fremd) && (
            <Box key="kachel-hinweise-knopf" gap={ABSTAND.knoepfe} flexWrap="wrap">
              {(repo?.ungesichert ?? 0) > 0 && knopf($, e, 'kachel-sichern', 'save', W.kopf.sichern, () => sichern($), { variant: 'primary' })}
              {fremd && knopf($, e, 'kachel-ordner', 'folder-open', W.kopf.ordner, () => zeigeOrdner($))}
            </Box>
          )}
        </Box>
      ),
    },
  ]
  return (
    <Box key="kopfstreifen" flexDirection="column" gap={ABSTAND.zeile}>
      {zeichneRaster($, e, 'kacheln', fensterBreite(e), MIN_BREITE.kachel, kacheln)}
      {zeichneHinweise($, e, hinweise)}
    </Box>
  )
}
