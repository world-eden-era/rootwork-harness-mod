// Die Leiste über dem Eingabefeld: genau zwei Zeilen, rechtsbündig (Owner 24.12.2026: „die mod topleiste überm chat nimmt viel zu viel platz ein. ich will oben rechts harness daneben hinweis
// daneben mod darunter den rest“). Oben der Name mit der Version klein und grau daneben, der Hinweis, solange es einen gibt, und der Knopf „Mod“, der das Seitenfenster öffnet. Darunter der
// Sitzungstyp (Owner 19.12.2026: „Meiner Meinung nach sollte da immer der Sitzungstyp stehen“), der Arbeitsweg, Modell und Aufwand, mit denen die Sitzung wirklich läuft, und ihre Karte als
// Knopf, der sie öffnet: Dort steht der volle Titel. Ohne Karte steht dort nichts.
// Symbole statt Schrift (Owner 19.12.2026: „Viel Schrift, keine Symboliken.“): auf der Desktop-App steht vor jedem Wert das Symbol seiner Art. Das Wort dazu steht nur davor, wenn es eingestellt
// ist (`aussehen.beschriftungApp`, auf dem Terminal, das keine Bilder zeichnet, `aussehen.beschriftungTerminal`) und die Zeile dafür Platz hat. Wird es eng, kürzt sich zuerst die Karte, dann
// das Modell (breite.ts, `passeEin`); umgebrochen wird nie. Lässt sich der Stand nicht lesen, sagt die Leiste es und hat dafür den Knopf „Neu laden“.
import type { EngineInterface, RenderInput } from 'claude-code'

import type { Lokal, Reiter } from '../types'
import { type Stueck, passeEin, zellen } from './breite'
import { geltend, geltendAgent, zielDerSitzung } from './erbe'
import { oeffneFenster } from './fensteroeffnen'
import { neuLaden } from './harness'
import { kurzeHinweise } from './hinweise'
import { modellTyp, sitzungsEinsatz } from './modell'
import { oeffne } from './oeffnen'
import { ABSTAND, HINWEIS_STIL, LEISTE, SCHRIFT, setzeAussehen } from './stil'
import { knopf, knopfRand, setzeSymbole, symbol, symbolFuer, symbolRand } from './symbole'
import type { SymbolName } from './symbole-daten'
import { W, modellKurz, wegName } from './woerter'
import { leseKarten, leseLauf, leseLokal, leseStandFehler, setzeReiter } from './zustand'

type Angabe = { kennung: string; icon: SymbolName; was: string; wert: string; mindestens: number; rang: number; onPress?: () => unknown }

/** Der Hinweis führt dorthin, wo er im Wortlaut steht. */
async function zeigeHinweis($: EngineInterface, reiter: Reiter | undefined): Promise<void> {
  if (reiter !== undefined) await setzeReiter($, reiter)
  await oeffneFenster($)
}

/** Alle Hinweise in einem Knopf: ausgeschrieben, wenn sie passen, sonst der wichtigste und die Zahl der übrigen. */
function hinweisWort(lokal: Lokal, platz: number): string {
  const alle = kurzeHinweise(lokal).map(h => h.kurz)
  const ganz = alle.join(' · ')
  return alle.length < 2 || zellen(ganz) <= platz ? ganz : W.leiste.undMehr(alle[0] ?? '', alle.length - 1)
}

/** Die Leiste als Element. Immer sichtbar; zeichnet nur. */
export async function zeichneLeiste($: EngineInterface, e: RenderInput<'AbovePrompt'>) {
  const { Box, Text } = $.ui.resolve(e)
  const lokal = await leseLokal($)
  const fehler = await leseStandFehler($)
  if (lokal !== null) {
    setzeAussehen(lokal.werte.aussehen)
    setzeSymbole(lokal.werte.aussehen.symbole)
  }
  const platz = e.props.bodyColumns

  // Oben: „Mod“ bleibt immer ganz; wird es eng, fällt zuerst die Version weg, dann kürzt sich der Name, zuletzt der Hinweis, denn er sagt etwas, das man noch nicht weiß.
  const nebenMod = platz - zellen(W.leiste.fensterOeffnen) - knopfRand(e) - LEISTE.abstand
  const version = lokal?.fassung?.installiert ?? ''
  const hinweis =
    fehler !== null ? (lokal === null ? W.leiste.neuLaden : W.leiste.veraltet) : lokal === null ? '' : hinweisWort(lokal, nebenMod - zellen(W.leisteName) - knopfRand(e) - LEISTE.abstand)
  const oben = passeEin(
    [
      { text: W.leisteName, rand: 0, rang: 1, mindestens: LEISTE.rest },
      { text: version, rand: 0, rang: 0, mindestens: 0 },
      { text: hinweis, rand: knopfRand(e), rang: 2, mindestens: LEISTE.rest },
    ].filter(s => s.text !== ''),
    nebenMod,
    LEISTE.abstand,
  )
  const name = oben.shift() ?? null
  const versionText = version === '' ? null : (oben.shift() ?? null)
  const hinweisText = oben.shift() ?? null

  // Unten: der Rest in einer Zeile, je Angabe das Symbol und der Wert.
  const angaben = lokal === null ? [] : await sammleAngaben($, lokal)
  const stuecke = (mitWort: boolean): Stueck[] =>
    angaben.map(a => ({ text: a.wert, rand: (a.onPress === undefined ? symbolRand(e) : knopfRand(e)) + (mitWort ? zellen(a.was) + ABSTAND.knoepfe : 0), rang: a.rang, mindestens: a.mindestens }))
  const breite = (alle: readonly Stueck[]): number => alle.reduce((summe, s) => summe + zellen(s.text) + s.rand, LEISTE.abstand * (alle.length - 1))
  const beschriftet = lokal !== null && (e.surface === 'desktop' ? lokal.werte.aussehen.beschriftungApp : lokal.werte.aussehen.beschriftungTerminal)
  const mitWort = beschriftet && breite(stuecke(true)) <= platz
  const werte = passeEin(stuecke(mitWort), platz, LEISTE.abstand)

  return (
    <Box key="leiste" flexDirection="column">
      <Box key="leiste-oben" columnGap={LEISTE.abstand} alignItems="center" justifyContent="flex-end">
        {name !== null && (
          <Text key="leiste-titel" bold wrap="truncate-end">
            {name}
          </Text>
        )}
        {versionText !== null && (
          <Text key="leiste-version" size={SCHRIFT.klein} dimColor wrap="truncate-end">
            {versionText}
          </Text>
        )}
        {hinweisText !== null &&
          (fehler !== null
            ? knopf($, e, 'leiste-neu-laden', 'refresh-cw', hinweisText, () => neuLaden($), { platz })
            : knopf($, e, 'leiste-hinweis', HINWEIS_STIL.icon, hinweisText, () => zeigeHinweis($, lokal === null ? undefined : kurzeHinweise(lokal)[0]?.reiter), { platz, zustand: HINWEIS_STIL, ganz: hinweis }))}
        {knopf($, e, 'leiste-fenster-knopf', 'panel-right-close', W.leiste.fensterOeffnen, () => oeffneFenster($), { dahinter: true, platz })}
      </Box>
      <Box key="leiste-unten" columnGap={LEISTE.abstand} alignItems="center" justifyContent="flex-end">
        {lokal === null && (
          <Text key="leiste-stand" color={fehler === null ? undefined : 'error'} dimColor={fehler === null} wrap="truncate-end">
            {fehler === null ? W.liest : W.leiste.standFehlt(fehler)}
          </Text>
        )}
        {angaben.map((a, i) => {
          const wert = werte[i] ?? null
          if (wert === null) return null
          return (
            <Box key={a.kennung} columnGap={ABSTAND.knoepfe} alignItems="center">
              {mitWort && (
                <Text key={`${a.kennung}-was`} size={SCHRIFT.klein} dimColor>
                  {a.was}
                </Text>
              )}
              {a.onPress === undefined && symbol($, e, a.icon, a.was, { schluessel: `${a.kennung}-symbol` })}
              {a.onPress === undefined ? (
                <Text key={`${a.kennung}-wert`} wrap="truncate-end">
                  {wert}
                </Text>
              ) : (
                knopf($, e, `${a.kennung}-knopf`, a.icon, wert, a.onPress, { platz, ganz: a.wert })
              )}
            </Box>
          )
        })}
      </Box>
    </Box>
  )
}

/** Die Angaben der unteren Zeile. Der Rang sagt, was sich zuerst kürzt: Karte, Modell, Arbeitsweg, zuletzt der Sitzungstyp. */
async function sammleAngaben($: EngineInterface, lokal: Lokal): Promise<Angabe[]> {
  const ziel = zielDerSitzung(lokal)
  const { karte } = lokal
  const typ = lokal.sitzungen.find(s => s.id === lokal.sitzung)?.agententyp ?? 'orchestrator'
  // Womit die Sitzung läuft. Solange das niemand weiß, nur, was der Harness wirklich einsetzt; sonst wählt Claude das Modell, und die Einstellung dafür gälte hier nicht.
  const lauf = await leseLauf($)
  const einsatz = await sitzungsEinsatz($)
  const modell = lauf?.modell ?? (einsatz.model === undefined ? null : geltendAgent(lokal, ziel, modellTyp(typ)).modell.wert)
  const aufwand = lauf?.aufwand ?? einsatz.effort ?? null
  const mitAufwand = lokal.modelle.find(m => modellKurz(m.wert) === modellKurz(modell ?? ''))?.mitAufwand ?? true
  const aufwandWort = aufwand === null || !mitAufwand ? null : (W.aufwand as Record<string, string>)[aufwand]
  // Die Liste der Karten ist jünger als der Stand der Sitzung, sobald das Fenster offen war.
  const titel = (await leseKarten($))?.liste.find(k => k.nummer === karte?.nummer && k.projekt === karte.projekt)?.titel ?? karte?.titel
  const angaben: Angabe[] = [
    { kennung: 'leiste-typ', icon: symbolFuer('typ'), was: W.leiste.typ, wert: W.agent[typ], mindestens: LEISTE.rest, rang: 3 },
    // Ein Etikett an der Karte geht jeder Einstellung vor; die Karte kennt ihren Weg schon.
    { kennung: 'leiste-weg', icon: symbolFuer('weg'), was: W.leiste.weg, wert: wegName(karte?.weg ?? geltend(lokal, ziel, w => w.arbeitsweg).wert), mindestens: LEISTE.rest, rang: 2 },
    {
      kennung: 'leiste-modell',
      icon: symbolFuer('modell'),
      was: W.leiste.modell,
      wert: modell === null ? W.leiste.modellUnbekannt : [modellKurz(modell), aufwandWort].filter(Boolean).join(' · '),
      mindestens: LEISTE.rest,
      rang: 1,
    },
  ]
  if (karte === null) return angaben
  const nummer = `#${karte.nummer}`
  return [
    ...angaben,
    {
      kennung: 'leiste-karte',
      icon: symbolFuer('karte'),
      was: W.leiste.karte,
      wert: [nummer, titel].filter(Boolean).join(' '),
      mindestens: zellen(`${nummer}…`),
      rang: 0,
      onPress: () => oeffne($, lokal, { nummer: karte.nummer, projekt: karte.projekt ?? lokal.projekt, adresse: karte.adresse?.rootwork }),
    },
  ]
}
