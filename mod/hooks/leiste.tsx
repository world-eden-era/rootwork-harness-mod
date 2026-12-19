// Die Leiste über dem Eingabefeld. Der Name mit der Version und der Knopf, der das Seitenfenster öffnet, kommen aus dem alten Mod (hooks/leiste.tsx; Owner 08.12.2026: „Da soll einfach nur stehen
// Root-Work Harness, darunter klein in grau die Version. Und rechts daneben dieses Fenster öffnen Icon.“ und „Mehr möchte ich da nicht.“). Dazu kommt, was der Owner am 19.12.2026 verlangt hat
// („Meiner Meinung nach sollte da immer der Sitzungstyp stehen“) und was er sich als Empfehlung gewünscht hat („was empfiehlst du da noch“): der Arbeitsweg, der für diese Sitzung gilt, das
// Modell mit Aufwand des Sitzungstyps, die Karte, an der die Sitzung arbeitet, und ein Warnzeichen, solange es Hinweise gibt oder der Arbeitsspeicher knapp ist. Jede Angabe ist ein Wert mit
// einer kleinen grauen Zeile darunter, was es ist (wie der Name mit der Version). Der Knopf hat kein `label`: die Desktop-App zeigt bei `label` und Kind das Wort statt des Zeichens
// (gemessen im alten Mod); sein einziges Kind ist ein `Text`. Die Werte gelten für die Sitzung des offenen Fensters (AKTUELL) und kommen mit der Vererbung der Einstellungen (erbe.ts).
// Im Prototyp Beispieldaten; Herkunft je Angabe: docs/liste-anzeigen-und-knoepfe.md.
import type { EngineInterface, RenderInput } from 'claude-code'

import { zaehleHinweise } from './abschnitt-hinweise'
import { AKTUELL, KARTEN, MODELLE, RECHNER, SITZUNGEN, VERSION } from './beispieldaten'
import { geltend, geltendAgent } from './erbe'
import { oeffneFenster } from './fensteroeffnen'
import { HINWEIS_STIL, KNOPF_SYMBOL, LEISTE, SCHRIFT } from './stil'
import { W, modellKurz, wegName } from './woerter'
import { leseWerte } from './zustand'

/** Die Leiste als Element. Immer sichtbar; zeichnet nur. */
export async function zeichneLeiste($: EngineInterface, e: RenderInput<'AbovePrompt'>) {
  const { Box, Text, Button } = $.ui.resolve(e)
  const werte = await leseWerte($)
  const ziel = { ebene: 'sitzung', projekt: AKTUELL.projekt, sitzung: AKTUELL.sitzung } as const
  const typ = SITZUNGEN.find(s => s.id === AKTUELL.sitzung)?.agententyp ?? null
  const weg = geltend(werte, ziel, w => w.arbeitsweg).wert
  const modell = typ === null ? null : geltendAgent(werte, ziel, typ)
  /** Das lokale Modell hat keinen Aufwand; dann steht nur sein Name da. */
  const mitAufwand = MODELLE.find(m => m.wert === modell?.modell.wert)?.mitAufwand ?? false
  const karte = KARTEN.find(k => k.projekt === AKTUELL.projekt) ?? null
  const warnungen = [
    ...(zaehleHinweise() > 0 ? [W.kopf.anzahl(zaehleHinweise())] : []),
    ...(RECHNER.freeGb < werte.untergrenzeGb ? [W.leiste.speicherKnapp] : []),
  ]
  /** Eine Angabe: oben der Wert, darunter klein und grau, was es ist. */
  const angabe = (kennung: string, wert: string, was: string, breite?: number) => (
    <Box key={kennung} flexDirection="column" width={breite}>
      <Text key={`${kennung}-wert`} wrap="truncate-end">
        {wert}
      </Text>
      <Text key={`${kennung}-was`} size={SCHRIFT.klein} dimColor>
        {was}
      </Text>
    </Box>
  )
  return (
    <Box key="leiste" gap={LEISTE.abstand} alignItems="center" flexWrap="wrap">
      <Box key="leiste-name" flexDirection="column">
        <Text key="leiste-titel" bold>
          {W.leisteName}
        </Text>
        <Text key="leiste-version" size={SCHRIFT.klein} dimColor>
          {VERSION.installiert}
        </Text>
      </Box>
      {typ !== null && angabe('leiste-typ', W.agent[typ], W.leiste.typ)}
      {angabe('leiste-weg', wegName(weg), W.leiste.weg)}
      {modell !== null &&
        angabe(
          'leiste-modell',
          mitAufwand && modell.aufwand.wert !== null ? `${modellKurz(modell.modell.wert)} · ${W.aufwand[modell.aufwand.wert]}` : modellKurz(modell.modell.wert),
          W.leiste.modell,
        )}
      {angabe('leiste-karte', karte === null ? W.leiste.keineKarte : `#${karte.nummer} ${karte.titel}`, W.leiste.karte, LEISTE.karteBreite)}
      {warnungen.length > 0 && (
        <Button key="leiste-warnung" onPress={() => oeffneFenster($)}>
          <Text color={HINWEIS_STIL.farbe}>{`${HINWEIS_STIL.symbol} ${warnungen.join(' · ')}`}</Text>
        </Button>
      )}
      <Button key="leiste-fenster" onPress={() => oeffneFenster($)}>
        <Text>{KNOPF_SYMBOL.fensterOeffnen}</Text>
      </Button>
    </Box>
  )
}
