// Die Leiste über dem Eingabefeld. Der Name mit der Version und der Knopf, der das Seitenfenster öffnet, kommen aus dem alten Mod (hooks/leiste.tsx; Owner 08.12.2026: „Da soll einfach nur stehen
// Root-Work Harness, darunter klein in grau die Version. Und rechts daneben dieses Fenster öffnen Icon.“ und „Mehr möchte ich da nicht.“). Dazu kommt, was der Owner am 19.12.2026 verlangt hat
// („Meiner Meinung nach sollte da immer der Sitzungstyp stehen“) und was er sich als Empfehlung gewünscht hat („was empfiehlst du da noch“): der Arbeitsweg, der für diese Sitzung gilt, das
// Modell mit Aufwand des Sitzungstyps, die Karte, an der die Sitzung arbeitet, und ein Warnzeichen, solange es Hinweise gibt oder der Arbeitsspeicher knapp ist.
// Symbole statt Schrift (Owner 19.12.2026: „Viel Schrift, keine Symboliken.“; „Es gibt doch zu allen Sachen offizielle Symbole auch.“): auf der Desktop-App steht vor jedem Wert das Symbol seiner Art
// (Roboter für den Sitzungstyp, Weg für den Arbeitsweg, Prozessor für das Modell, Kanban für die Karte, Warndreieck für Hinweise); die kleine graue Zeile darunter entfällt, das Symbol sagt, was es ist.
// Auf dem Terminal, das keine Bilder zeichnet, bleibt der Wert mit der kleinen grauen Zeile darunter. Der Knopf zum Fenster trägt das Symbol der Seitenleiste und das Wort „Fenster öffnen“ (Owner
// 19.12.2026 zum Zeichen ⬈: „komplett deplatziert und erklärt überhaupt nichts, weil das nämlich auch nicht der im neuen Fenster öffnen Knopf ist“; es öffnet die Seitenleiste, nicht ein neues Fenster).
// Die Knöpfe haben kein `label`: ein `label` würde bei Kindern das Wort statt des Symbols zeigen; ihr Name ist der Text und das `alt` des Symbols. Die Werte gelten für die Sitzung des offenen Fensters
// (AKTUELL) und kommen mit der Vererbung der Einstellungen (erbe.ts). Im Prototyp Beispieldaten; Herkunft je Angabe: docs/liste-anzeigen-und-knoepfe.md.
import type { EngineInterface, RenderInput } from 'claude-code'

import { zaehleHinweise } from './abschnitt-hinweise'
import { AKTUELL, KARTEN, MODELLE, RECHNER, SITZUNGEN, VERSION } from './beispieldaten'
import { geltend, geltendAgent } from './erbe'
import { oeffneFenster } from './fensteroeffnen'
import { ABSTAND, HINWEIS_STIL, LEISTE, SCHRIFT } from './stil'
import { type SymbolName } from './symbole-daten'
import { symbol, zustandsZeile } from './symbole'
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
  /**
   * Eine Angabe: auf der Desktop-App das Symbol ihrer Art vor dem Wert, auf dem Terminal oben der Wert und darunter klein und grau, was es ist.
   * `was` ist der Name der Art; das Symbol trägt ihn als `alt`.
   */
  const angabe = (kennung: string, icon: SymbolName, wert: string, was: string, breite?: number) => {
    const zeichen = symbol($, e, icon, was, { schluessel: `${kennung}-symbol` })
    if (zeichen === null) {
      return (
        <Box key={kennung} flexDirection="column" width={breite}>
          <Text key={`${kennung}-wert`} wrap="truncate-end">
            {wert}
          </Text>
          <Text key={`${kennung}-was`} size={SCHRIFT.klein} dimColor>
            {was}
          </Text>
        </Box>
      )
    }
    return (
      <Box key={kennung} gap={ABSTAND.knoepfe} alignItems="center" width={breite}>
        {zeichen}
        <Text key={`${kennung}-wert`} wrap="truncate-end">
          {wert}
        </Text>
      </Box>
    )
  }
  const fensterZeichen = symbol($, e, 'panel-right-open', W.leiste.seitenleiste, { schluessel: 'leiste-fenster-symbol' })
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
      {typ !== null && angabe('leiste-typ', 'bot', W.agent[typ], W.leiste.typ)}
      {angabe('leiste-weg', 'route', wegName(weg), W.leiste.weg)}
      {modell !== null &&
        angabe(
          'leiste-modell',
          'cpu',
          mitAufwand && modell.aufwand.wert !== null ? `${modellKurz(modell.modell.wert)} · ${W.aufwand[modell.aufwand.wert]}` : modellKurz(modell.modell.wert),
          W.leiste.modell,
        )}
      {angabe('leiste-karte', 'square-kanban', karte === null ? W.leiste.keineKarte : `#${karte.nummer} ${karte.titel}`, W.leiste.karte, LEISTE.karteBreite)}
      {warnungen.length > 0 && (
        <Button key="leiste-warnung" onPress={() => oeffneFenster($)}>
          {zustandsZeile($, e, HINWEIS_STIL, warnungen.join(' · '), { schluessel: 'leiste-warnung-zeile' })}
        </Button>
      )}
      <Button key="leiste-fenster" onPress={() => oeffneFenster($)}>
        {fensterZeichen === null ? (
          <Text>{W.leiste.fensterOeffnen}</Text>
        ) : (
          <Box key="leiste-fenster-zeile" gap={ABSTAND.knoepfe} alignItems="center">
            {fensterZeichen}
            <Text>{W.leiste.fensterOeffnen}</Text>
          </Box>
        )}
      </Button>
    </Box>
  )
}
