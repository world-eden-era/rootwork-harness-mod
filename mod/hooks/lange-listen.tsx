// Was mit der Zahl der Projekte, Karten, Profile und Sitzungen wächst, bleibt im Fenster kurz (Owner 25.12.2026: „wenn wir 1 tsück haben geht das sonst nicht überprüfe die mod auf solche
// skalierungs fehler“). Gemessen mit hundert Einträgen: Ein Wahlfeld mit mehr als 64 Möglichkeiten lehnt die App ab, und das ganze Fenster bleibt leer; Listen wurden mehrere hundert Zeilen lang.
// Darum zeigt jede solche Liste zuerst nur ihren Anfang und den Rest auf Knopfdruck, ein Block klappt auf und zu, und ein langes Wahlfeld bekommt ein Suchfeld. Was der Mensch dabei wählt,
// steht in `$.state` und bleibt, bis die Sitzung endet.
import type { EngineInterface, RenderInput } from 'claude-code'

import { ABSTAND, KLAPPE, LISTE, SCHRIFT, SUCHE_WARTET_MS } from './stil'
import { knopf } from './symbole'
import { W } from './woerter'
import { aendereListen, leseListen } from './zustand'

type Option = { value: string; label: string }
export type Wahlfeld = { label: string; optionen: readonly Option[]; wert: string; onSelect: (wert: string) => unknown }

/** Dieses Zeichen hinter einem Schlüssel: Auf- und Zugeklapptes und „weitere zeigen“ gelten nur, solange gesucht wird; die nächste Suche zeigt ihre Treffer wieder. */
export const NUR_SUCHE = '|'

/** Ob ein Text zu allen gesuchten Wörtern passt. */
export const passtZu = (text: string, suche: string): boolean => {
  const klein = text.toLowerCase()
  return suche
    .toLowerCase()
    .split(/\s+/)
    .every(wort => klein.includes(wort))
}

const ohneSuche = <T,>(werte: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(werte).filter(([k]) => !k.endsWith(NUR_SUCHE)))

let getippt = 0

/** Gesucht wird, sobald das Tippen kurz ruht: Jede Suche zeichnet neu, und das Feld bekäme mitten im Wort einen älteren Text zurück. */
function suche($: EngineInterface, feld: string, text: string): void {
  getippt += 1
  const nummer = getippt
  $.clock.after(SUCHE_WARTET_MS, () =>
    nummer === getippt ? aendereListen($, alt => ({ suche: { ...alt.suche, [feld]: text.trim() }, mehr: ohneSuche(alt.mehr), klapp: ohneSuche(alt.klapp) })) : undefined,
  )
}

/** Die Werkzeuge für lange Listen mit dem, was der Mensch in ihnen gewählt hat; ein Abschnitt liest sie einmal je Zeichnen. */
export async function langeListen($: EngineInterface, e: RenderInput<'Pane'>) {
  const { Box, Text, Select, Input } = $.ui.resolve(e)
  const ansicht = await leseListen($)
  const gesucht = (feld: string): string => ansicht.suche[feld] ?? ''
  const suchfeld = (feld: string, label: string, platzhalter: string) => (
    <Input key={feld} label={label} placeholder={platzhalter} value={gesucht(feld)} submitLabel={W.listen.suche} onInput={text => suche($, feld, text)} onSubmit={text => suche($, feld, text)} />
  )

  return {
    gesucht,
    suchfeld,

    /** Ob ein Block offen ist, und der Knopf an seinem Kopf. `wort` darf davon abhängen, ob er offen ist. `merke`: unter welchem Schlüssel die Wahl steht, wenn nicht unter seinem eigenen. */
    klappe: (schluessel: string, wort: string | ((offen: boolean) => string), vorgabe: boolean, platz: number, merke = schluessel) => {
      const offen = ansicht.klapp[merke] ?? vorgabe
      const sagt = typeof wort === 'string' ? wort : wort(offen)
      return {
        offen,
        kopf: knopf(
          $,
          e,
          `${schluessel}-klappe`,
          offen ? 'chevron-down' : 'chevron-right',
          e.surface === 'desktop' ? sagt : `${offen ? KLAPPE.offen : KLAPPE.zu} ${sagt}`,
          () => aendereListen($, alt => ({ klapp: { ...alt.klapp, [merke]: !offen } })),
          { platz, dazu: W.listen.klapp(offen) },
        ),
      }
    },

    /** Der Anfang einer Liste und, wenn mehr da ist, die Zeile mit ihrer Zahl und „weitere zeigen“. `von` nennt, wie viele von wie vielen dastehen. */
    anfang: <T,>(schluessel: string, alle: readonly T[], platz: number, { schritt = LISTE.schritt, von = W.listen.gezeigt, merke = schluessel }: { schritt?: number; von?: (n: number, alle: number) => string; merke?: string } = {}) => {
      const gezeigte = alle.slice(0, schritt + (ansicht.mehr[merke] ?? 0))
      const uebrige = alle.length - gezeigte.length
      return {
        gezeigte,
        mehr: uebrige > 0 && (
          <Box key={`${schluessel}-mehr`} columnGap={ABSTAND.angaben} flexWrap="wrap" alignItems="center">
            <Text dimColor>{von(gezeigte.length, alle.length)}</Text>
            {knopf(
              $,
              e,
              `${schluessel}-mehr-knopf`,
              'chevron-down',
              W.listen.weitere(Math.min(uebrige, schritt)),
              () => aendereListen($, alt => ({ mehr: { ...alt.mehr, [merke]: (alt.mehr[merke] ?? 0) + schritt } })),
              { platz },
            )}
          </Box>
        ),
      }
    },

    /** Ein Wahlfeld mit beliebig vielen Möglichkeiten: Sind es zu viele für die App, steht ein Suchfeld darüber, und zur Wahl stehen die ersten Treffer und immer das Gewählte. */
    wahl: (schluessel: string, { label, optionen, wert, onSelect }: Wahlfeld) => {
      const feld = (options: Option[]) => <Select key={schluessel} label={label} options={options} value={wert} onSelect={onSelect} />
      if (optionen.length <= LISTE.wahl) return feld([...optionen])
      const treffer = optionen.filter(o => passtZu(o.label, gesucht(`${schluessel}-suche`)))
      const gezeigte = treffer.slice(0, LISTE.wahl)
      const gewaehlt = optionen.filter(o => o.value === wert && !gezeigte.includes(o))
      return (
        <Box key={`${schluessel}-lang`} flexDirection="column" gap={ABSTAND.zeile}>
          {suchfeld(`${schluessel}-suche`, W.listen.sucheIn(label), W.listen.sucheFeld)}
          {feld([...gewaehlt, ...gezeigte])}
          <Text key={`${schluessel}-zahl`} size={SCHRIFT.klein} dimColor wrap="wrap">
            {treffer.length === 0 ? W.listen.nichts(gesucht(`${schluessel}-suche`)) : W.listen.zurWahl(gezeigte.length, optionen.length)}
          </Text>
        </Box>
      )
    },
  }
}
