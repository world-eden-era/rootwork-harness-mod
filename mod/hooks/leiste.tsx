// Die Leiste über dem Eingabefeld. Der Name mit der Version und der Knopf, der das Seitenfenster öffnet, kommen aus dem alten Mod (Owner 08.12.2026: „Da soll einfach nur stehen Root-Work
// Harness, darunter klein in grau die Version. Und rechts daneben dieses Fenster öffnen Icon.“). Dazu kommt, was der Owner am 19.12.2026 verlangt hat („Meiner Meinung nach sollte da immer der
// Sitzungstyp stehen“) und was er sich als Empfehlung gewünscht hat („was empfiehlst du da noch“): der Arbeitsweg, der für diese Sitzung gilt, Modell und Aufwand, mit denen sie wirklich
// lief, die Karte, an der sie arbeitet, und ein Warnzeichen, solange es Hinweise gibt oder der Arbeitsspeicher knapp ist. Bis der Stand gelesen ist, stehen nur Name und Knopf da.
// Symbole statt Schrift (Owner 19.12.2026: „Viel Schrift, keine Symboliken.“): auf der Desktop-App steht vor jedem Wert das Symbol seiner Art; ob darunter das Wort steht, sagt
// `aussehen.beschriftungApp`, auf dem Terminal, das keine Bilder zeichnet, `aussehen.beschriftungTerminal`. Der Knopf zum Fenster trägt das Symbol der Seitenleiste und das Wort „Mod“
// (Owner 19.12.2026 zum Zeichen ⬈: „komplett deplatziert und erklärt überhaupt nichts“).
import type { EngineInterface, RenderInput } from 'claude-code'

import { geltend, geltendAgent } from './erbe'
import { oeffneFenster } from './fensteroeffnen'
import { ABSTAND, HINWEIS_STIL, LEISTE, SCHRIFT, setzeAussehen } from './stil'
import { setzeSymbole, symbol, symbolFuer } from './symbole'
import type { SymbolName } from './symbole-daten'
import { W, modellKurz, wegName } from './woerter'
import { leseKarten, leseLauf, leseLokal } from './zustand'

/** Die Leiste als Element. Immer sichtbar; zeichnet nur. */
export async function zeichneLeiste($: EngineInterface, e: RenderInput<'AbovePrompt'>) {
  const { Box, Text, Button } = $.ui.resolve(e)
  const lokal = await leseLokal($)
  if (lokal !== null) {
    setzeAussehen(lokal.werte.aussehen)
    setzeSymbole(lokal.werte.aussehen.symbole)
  }
  const beschriftet = e.surface === 'desktop' ? (lokal?.werte.aussehen.beschriftungApp ?? false) : (lokal?.werte.aussehen.beschriftungTerminal ?? true)

  /** Eine Angabe: auf der Desktop-App das Symbol ihrer Art vor dem Wert; mit Beschriftung steht klein und grau darunter, was es ist. */
  const angabe = (kennung: string, icon: SymbolName, wert: string, was: string, breite?: number) => {
    const zeichen = symbol($, e, icon, was, { schluessel: `${kennung}-symbol` })
    return (
      <Box key={kennung} flexDirection="column" width={breite}>
        <Box key={`${kennung}-zeile`} gap={ABSTAND.knoepfe} alignItems="center">
          {zeichen}
          <Text key={`${kennung}-wert`} wrap="truncate-end">
            {wert}
          </Text>
        </Box>
        {beschriftet && (
          <Text key={`${kennung}-was`} size={SCHRIFT.klein} dimColor>
            {was}
          </Text>
        )}
      </Box>
    )
  }

  const angaben = []
  const warnungen: string[] = []
  if (lokal !== null) {
    const ziel = { ebene: 'sitzung', projekt: lokal.projekt ?? '', sitzung: lokal.sitzung ?? '' } as const
    const typ = lokal.sitzungen.find(s => s.id === lokal.sitzung)?.agententyp ?? 'orchestrator'
    // Was die Sitzung wirklich benutzt hat; vor der ersten Antwort, was für ihren Typ eingestellt ist.
    const lauf = await leseLauf($)
    const eingestellt = typ === 'sitzung' ? null : geltendAgent(lokal, ziel, typ)
    const modell = lauf?.modell ?? eingestellt?.modell.wert ?? null
    const aufwand = lauf === null ? (eingestellt?.aufwand.wert ?? null) : lauf.aufwand
    const mitAufwand = lokal.modelle.find(m => modellKurz(m.wert) === modellKurz(modell ?? ''))?.mitAufwand ?? true
    const aufwandWort = aufwand === null || !mitAufwand ? null : (W.aufwand as Record<string, string>)[aufwand]
    const nummer = typeof lokal.karte === 'number' ? lokal.karte : (lokal.karte?.nummer ?? null)
    const titel = typeof lokal.karte === 'object' && lokal.karte?.titel !== undefined ? lokal.karte.titel : (await leseKarten($))?.liste.find(k => k.nummer === nummer)?.titel
    angaben.push(angabe('leiste-typ', symbolFuer('typ'), W.agent[typ], W.leiste.typ))
    angaben.push(angabe('leiste-weg', symbolFuer('weg'), wegName(geltend(lokal, ziel, w => w.arbeitsweg).wert), W.leiste.weg))
    angaben.push(angabe('leiste-modell', symbolFuer('modell'), modell === null ? W.leiste.modellUnbekannt : [modellKurz(modell), aufwandWort].filter(Boolean).join(' · '), W.leiste.modell))
    angaben.push(angabe('leiste-karte', symbolFuer('karte'), nummer === null ? W.leiste.keineKarte : `#${nummer}${titel === undefined ? '' : ` ${titel}`}`, W.leiste.karte, LEISTE.karteBreite))
    if (lokal.hinweise.length > 0) warnungen.push(W.kopf.anzahl(lokal.hinweise.length))
    if (lokal.speicher !== null && lokal.speicher.freeGb < lokal.werte.untergrenzeGb) warnungen.push(W.leiste.speicherKnapp)
  }

  const fensterZeichen = symbol($, e, 'panel-right-close', W.leiste.seitenleiste, { schluessel: 'leiste-fenster-symbol' })
  const warnText = warnungen.join(' · ')
  const warnZeichen = symbol($, e, HINWEIS_STIL.icon, warnText, { farbe: HINWEIS_STIL.iconFarbe, schluessel: 'leiste-warnung-symbol' })
  const version = lokal?.fassung?.installiert ?? null
  return (
    <Box key="leiste" gap={LEISTE.abstand} alignItems="center" flexWrap="wrap">
      <Box key="leiste-name" flexDirection="column">
        <Text key="leiste-titel" bold>
          {W.leisteName}
        </Text>
        {version !== null && (
          <Text key="leiste-version" size={SCHRIFT.klein} dimColor>
            {version}
          </Text>
        )}
      </Box>
      {angaben}
      {warnungen.length > 0 && (
        <Box key="leiste-warnung" gap={ABSTAND.knoepfe} alignItems="center">
          {warnZeichen}
          {warnZeichen === null ? (
            <Button key="leiste-warnung-knopf" onPress={() => oeffneFenster($)}>
              <Text color={HINWEIS_STIL.farbe}>{`${HINWEIS_STIL.symbol} ${warnText}`}</Text>
            </Button>
          ) : (
            <Button key="leiste-warnung-knopf" label={warnText} onPress={() => oeffneFenster($)} />
          )}
        </Box>
      )}
      <Box key="leiste-platz" flexGrow={1} />
      <Box key="leiste-fenster" alignItems="center">
        {fensterZeichen === null ? (
          <Button key="leiste-fenster-knopf" label={W.leiste.fensterOeffnen} onPress={() => oeffneFenster($)} />
        ) : (
          <Button key="leiste-fenster-knopf" onPress={() => oeffneFenster($)}>
            <Box key="leiste-fenster-zeile" gap={ABSTAND.knoepfe} alignItems="center">
              <Text>{W.leiste.fensterOeffnen}</Text>
              {fensterZeichen}
            </Box>
          </Button>
        )}
      </Box>
    </Box>
  )
}
