// Der Kopf des Fensters: was der Owner auf einen Blick wissen will, so klein, dass der Inhalt des Reiters ohne Rollen beginnt (Fehler 94: Drei Kacheln und der Warnrahmen darunter schoben ihn
// aus dem Bild und sagten dasselbe zweimal). Je Angabe ein Symbol, ihr Wert und ihr Knopf (Owner 19.12.2026: „oben bei den 3 Sachen jeweils noch ein Action-Button“): der freie
// Arbeitsspeicher und seine Untergrenze, die Version und das Aktualisieren, das Repo mit seinem Zweig und die Art der Sitzung, sobald sie gewählt ist. Was dazu zu sagen ist, steht darunter
// bei den Hinweisen (abschnitt-hinweise.tsx). Die Angaben laufen in einer Reihe, die umbricht: So viele stehen nebeneinander, wie hineinpassen, und der Kopf bleibt so niedrig wie möglich.
import type { EngineInterface, RenderInput } from 'claude-code'

import type { Lokal, Sitzungsart } from '../types'
import { waehleReiter } from './abschnitte'
import { fensterBreite } from './breite'
import { aendern } from './harness'
import { speicherKnapp } from './hinweise'
import { ABSTAND, FEHLER_STIL, MIN_BREITE, OK_STIL, SCHRIFT } from './stil'
import { knopf, symbol, symbolFuer } from './symbole'
import type { SymbolName } from './symbole-daten'
import { W, zeitpunkt } from './woerter'
import { aendereStartArbeit, aendereWahl } from './zustand'

export const ART_SYMBOL: Readonly<Record<Sitzungsart, SymbolName>> = { neu: 'plus', bestehend: 'folder', recherche: 'search', direkt: 'zap' }

/** Die Untergrenze stellt man bei den Einstellungen auf der Ebene Profil ein; der Knopf führt dorthin. */
async function zeigeUntergrenze($: EngineInterface): Promise<void> {
  await aendereWahl($, { ebene: 'profil' })
  await waehleReiter($, 'einstellungen')
}

export function zeichneKopfstreifen($: EngineInterface, e: RenderInput<'Pane'>, lokal: Lokal) {
  const { Box, Text } = $.ui.resolve(e)
  const { werte, speicher, fassung, repo, start } = lokal
  const platz = fensterBreite(e)
  /** Eine Angabe: das Symbol (auf dem Terminal das Wort), der Text und dahinter oder, wenn es eng ist, darunter der Knopf. */
  const angabe = (key: string, zeichen: { icon: SymbolName; was: string; farbe?: string }, text: JSX.Element, taste?: JSX.Element) => (
    <Box key={key} columnGap={ABSTAND.angaben} flexWrap="wrap" alignItems="center" minWidth={Math.min(MIN_BREITE.kachel, platz)}>
      <Box key={`${key}-text`} columnGap={ABSTAND.knoepfe} alignItems="center">
        {symbol($, e, zeichen.icon, zeichen.was, { farbe: zeichen.farbe, schluessel: `${key}-symbol` }) ?? (
          <Text size={SCHRIFT.klein} dimColor>
            {zeichen.was}
          </Text>
        )}
        {text}
      </Box>
      {taste}
    </Box>
  )
  const knapp = speicherKnapp(lokal)
  const angaben: JSX.Element[] = []
  if (speicher !== null) {
    angaben.push(
      angabe(
        'kopf-speicher',
        { icon: symbolFuer('speicher'), was: W.kopf.arbeitsspeicher, farbe: (knapp ? FEHLER_STIL : OK_STIL).iconFarbe },
        <Text key="kopf-speicher-wert" color={knapp ? FEHLER_STIL.farbe : undefined} wrap="wrap">
          {W.kopf.freiVon(W.rechner.gb(speicher.freeGb), W.rechner.gb(speicher.totalGb))}
        </Text>,
        knopf($, e, 'kopf-untergrenze', 'settings', W.kopf.mindestens(W.rechner.gbGanz(werte.untergrenzeGb)), () => zeigeUntergrenze($), { platz }),
      ),
    )
  }
  const neuer = fassung?.neuer === true
  /** Der Stand der Version: Warum das letzte Aktualisieren nicht ging, sonst eine neuere, sonst „Aktuell“, aber nur, wenn wirklich nachgesehen wurde. */
  const stand: { satz: string; farbe?: 'error' | 'suggestion' } =
    fassung?.fehler != null
      ? { satz: W.kopf.fehler(fassung.fehler), farbe: 'error' }
      : neuer
        ? { satz: W.kopf.neu(fassung?.neuester ?? ''), farbe: 'suggestion' }
        : { satz: fassung?.geprueft != null ? W.kopf.aktuell(zeitpunkt(fassung.geprueft)) : W.kopf.nieNachgesehen }
  angaben.push(
    angabe(
      'kopf-version',
      { icon: symbolFuer('harness'), was: W.kopf.version },
      <Text key="kopf-version-wert" wrap="wrap">
        {fassung?.installiert ?? W.harness.unbekannt}
        <Text key="kopf-version-stand" color={stand.farbe} dimColor={stand.farbe === undefined}>
          {` · ${stand.satz}`}
        </Text>
      </Text>,
      knopf($, e, 'kopf-aktualisieren', 'refresh-cw', W.harness.aktualisieren, () => aendern($, ['aktualisierung', 'installer', 'aktualisieren'], 'langSek'), { platz, variant: neuer ? 'primary' : 'secondary' }),
    ),
  )
  if (repo !== null) {
    angaben.push(
      angabe(
        'kopf-repo',
        { icon: symbolFuer('projekt'), was: W.kopf.repoWort },
        <Text key="kopf-repo-wert" wrap="wrap">
          {W.kopf.repo(repo.name, repo.zweig)}
        </Text>,
      ),
    )
  }
  const { art } = start
  if (!start.fragen && art !== null) {
    angaben.push(
      angabe(
        'kopf-art',
        { icon: ART_SYMBOL[art], was: W.kopf.artWort },
        <Text key="kopf-art-wert" wrap="wrap">
          {[W.start.art[art], start.projekt].filter(Boolean).join(' · ')}
        </Text>,
        knopf($, e, 'kopf-art-aendern', 'pencil', W.start.aendern, () => aendereStartArbeit($, { offen: true, art, projekt: start.projekt ?? '' }), { platz }),
      ),
    )
  }
  return (
    <Box key="kopf" columnGap={ABSTAND.gruppen} flexWrap="wrap" alignItems="center">
      {angaben}
    </Box>
  )
}
