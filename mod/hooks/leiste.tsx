// Die Leiste über dem Eingabefeld, unverändert aus dem alten Mod (hooks/leiste.tsx). Owner 08.12.2026: „Da soll einfach nur stehen Root-Work Harness, darunter klein in grau die Version.
// Und rechts daneben dieses Fenster öffnen Icon.“ und „Mehr möchte ich da nicht.“ Links ein Block aus dem Namen (fett) und darunter der Version (klein und grau), daneben ein Symbolknopf,
// der das Seitenfenster öffnet. Der Knopf hat kein `label`: die Desktop-App zeigt bei `label` und Kind das Wort statt des Zeichens (gemessen im alten Mod); sein einziges Kind ist ein `Text`.
// Gelesen wird nie hier; im Prototyp steht die Version der Beispieldaten.
import type { EngineInterface, RenderInput } from 'claude-code'

import { VERSION } from './beispieldaten'
import { oeffneFenster } from './fensteroeffnen'
import { ABSTAND, KNOPF_SYMBOL, SCHRIFT } from './stil'
import { W } from './woerter'

/** Die Leiste als Element. Immer sichtbar; zeichnet nur. */
export function zeichneLeiste($: EngineInterface, e: RenderInput<'AbovePrompt'>) {
  const { Box, Text, Button } = $.ui.resolve(e)
  return (
    <Box key="leiste" gap={ABSTAND.knoepfe} alignItems="center">
      <Box key="leiste-name" flexDirection="column">
        <Text key="leiste-titel" bold>
          {W.leisteName}
        </Text>
        <Text key="leiste-version" size={SCHRIFT.klein} dimColor>
          {VERSION.installiert}
        </Text>
      </Box>
      <Button key="leiste-fenster" onPress={() => oeffneFenster($)}>
        <Text>{KNOPF_SYMBOL.fensterOeffnen}</Text>
      </Button>
    </Box>
  )
}
