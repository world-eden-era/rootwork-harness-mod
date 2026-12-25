// Die Leiste über dem Eingabefeld: zwei flache Zeilen, rechtsbündig (Owner 24.12.2026: „ich will oben rechts harness daneben hinweis daneben mod darunter den rest“). Oben der Name mit der
// Version klein und grau daneben, der Hinweis, solange es einen gibt, mit seinem Grund, und der Knopf „Mod“, der das Seitenfenster öffnet. Darunter der Rest: der Sitzungstyp (Owner 19.12.2026:
// „Meiner Meinung nach sollte da immer der Sitzungstyp stehen“), der Arbeitsweg, Modell und Aufwand, mit denen die Sitzung wirklich läuft, und ihre Karte als Knopf, der sie öffnet: Dort steht
// der volle Titel. Hat sie selbst keine, steht dort die, an der ihre Agenten gearbeitet haben, bei mehreren ihre Zahl; der Knopf zeigt sie im Fenster. Hat niemand an einer gearbeitet, steht
// dort nichts. Alles in einer einzigen Zeile war nicht zu lesen (Owner 25.12.2026 zu „#1 🐛 [fix…“: „man kann absolut NICHTS ABLESEN“).
// Symbole statt Schrift (Owner 19.12.2026: „Viel Schrift, keine Symboliken.“): auf der Desktop-App steht vor jedem Wert das Symbol seiner Art. Das Wort dazu steht nur davor, wenn es eingestellt
// ist (`aussehen.beschriftungApp`, auf dem Terminal, das keine Bilder zeichnet, `aussehen.beschriftungTerminal`) und die Zeile dafür Platz hat. Umgebrochen wird nie. Wird es eng, fallen oben die
// Version und dann der Name weg, unten Modell und dann Weg, ganz statt als Wortrest; erst danach kürzen sich Hinweis und Karte, und auch die nur um ganze Wörter (breite.ts, `passeEin`). „Mod“
// und der Sitzungstyp bleiben immer stehen.
// Die Knöpfe sind flach (symbole.tsx, `flach`), damit keine Zeile höher ist als ihr Text (Owner 25.12.2026: „das nimmt immer noch zuviel platz ein“). Lässt sich der Stand nicht lesen, sagt die
// Leiste es und hat dafür den Knopf „Neu laden“.
import type { EngineInterface, RenderInput } from 'claude-code'

import type { Lokal, Reiter } from '../types'
import { type Stueck, kuerzeWorte, passeEin, zellen } from './breite'
import { geltend, geltendAgent, zielDerSitzung } from './erbe'
import { oeffneFenster } from './fensteroeffnen'
import { neuLaden } from './harness'
import { kurzeHinweise } from './hinweise'
import { modellTyp, sitzungsEinsatz } from './modell'
import { LEISTE_KNOPF, oeffne } from './oeffnen'
import { ABSTAND, HINWEIS_STIL, LEISTE, SCHRIFT, setzeAussehen } from './stil'
import { knopf, knopfRand, setzeSymbole, symbol, symbolFuer, symbolRand } from './symbole'
import type { SymbolName } from './symbole-daten'
import { W, modellKurz, wegName } from './woerter'
import { leseKarten, leseLauf, leseLokal, leseStandFehler, setzeReiter } from './zustand'

type Angabe = { kennung: string; icon: SymbolName; was: string; wert: string; mindestens: number; rang: number; onPress?: () => unknown }

/** Was in seiner Zeile zuerst weicht, wenn es eng wird: die kleinste Zahl zuerst. Der Hinweis und die Karte sagen etwas, das nur hier steht; das Modell nennt auch die App selbst. */
const OBEN = { version: 0, name: 1, hinweis: 2 } as const
const UNTEN = { modell: 0, weg: 1, karte: 2, typ: 3 } as const

/** Der Titel einer Karte ohne das Zeichen und die Art, mit denen er auf GitHub beginnt („🐛 [fix] “): Zu lesen ist, worum es geht. */
const ohneArt = (titel: string): string => titel.replace(/^[^\p{L}\p{N}[]*\[[^\]]*\]\s*/u, '') || titel

/** Öffnet das Fenster dort, wo der Hinweis im Wortlaut steht oder die Karten der Sitzung. */
async function zeigeFenster($: EngineInterface, reiter: Reiter | undefined): Promise<void> {
  if (reiter !== undefined) await setzeReiter($, reiter)
  await oeffneFenster($)
}

/** Alle Hinweise in einem Knopf: so viele ausgeschrieben, wie in `platz` passen, die wichtigsten zuerst, und die Zahl der übrigen. Passt nicht einmal einer, kürzt er sich auf `ganzerPlatz`. */
function hinweisWort(lokal: Lokal, platz: number, ganzerPlatz: number): string {
  const alle = kurzeHinweise(lokal).map(h => h.kurz)
  const mit = (n: number, text = alle.slice(0, n).join(' · ')): string => (n < alle.length ? W.leiste.undMehr(text, alle.length - n) : text)
  for (let n = alle.length; n > 0; n--) if (zellen(mit(n)) <= platz) return mit(n)
  const erster = alle[0] ?? ''
  return erster === '' ? '' : mit(1, kuerzeWorte(erster, ganzerPlatz - zellen(mit(1, ''))))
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
  // „Mod“ bleibt immer ganz; die obere Zeile teilt sich, was daneben frei ist.
  const nebenMod = platz - zellen(W.leiste.fensterOeffnen) - knopfRand(e, true) - LEISTE.abstand
  const name: Stueck = { text: W.leisteName, rand: 0, rang: OBEN.name, mindestens: 0 }
  const version: Stueck = { text: lokal?.fassung?.installiert ?? '', rand: 0, rang: OBEN.version, mindestens: 0 }
  // Mehr als einer steht nur ausgeschrieben da, solange der Name daneben noch Platz hat.
  const hinweisPlatz = nebenMod - knopfRand(e, true)
  const hinweis = fehler !== null ? (lokal === null ? W.leiste.neuLaden : W.leiste.veraltet) : lokal === null ? '' : hinweisWort(lokal, hinweisPlatz - zellen(W.leisteName) - LEISTE.abstand, hinweisPlatz)
  const oben = [name, version, { text: hinweis, rand: knopfRand(e, true), rang: OBEN.hinweis, mindestens: LEISTE.rest }]
  const obenTexte = passeEin(oben.filter(s => s.text !== ''), nebenMod, LEISTE.abstand)
  const [nameText, versionText, hinweisText] = oben.map(s => (s.text === '' ? null : (obenTexte.shift() ?? null)))

  const angaben = lokal === null ? [] : await sammleAngaben($, lokal)
  const unten = (mitWort: boolean): Stueck[] =>
    angaben.map(a => ({ text: a.wert, rand: (a.onPress === undefined ? symbolRand(e) : knopfRand(e, true)) + (mitWort ? zellen(a.was) + ABSTAND.knoepfe : 0), rang: a.rang, mindestens: a.mindestens }))
  const beschriftet = lokal !== null && (e.surface === 'desktop' ? lokal.werte.aussehen.beschriftungApp : lokal.werte.aussehen.beschriftungTerminal)
  const mitWort = beschriftet && unten(true).reduce((n, s) => n + zellen(s.text) + s.rand + LEISTE.abstand, -LEISTE.abstand) <= platz
  const werte = passeEin(unten(mitWort), platz, LEISTE.abstand)

  return (
    <Box key="leiste" flexDirection="column">
      <Box key="leiste-oben" columnGap={LEISTE.abstand} alignItems="center" justifyContent="flex-end">
        {nameText != null && (
          <Text key="leiste-titel" bold wrap="truncate-end">
            {nameText}
          </Text>
        )}
        {nameText != null && versionText != null && (
          <Text key="leiste-version" size={SCHRIFT.klein} dimColor wrap="truncate-end">
            {versionText}
          </Text>
        )}
        {hinweisText != null &&
          (fehler !== null
            ? knopf($, e, 'leiste-neu-laden', 'refresh-cw', hinweisText, () => neuLaden($), { platz, ganz: hinweis, flach: true })
            : knopf($, e, 'leiste-hinweis', HINWEIS_STIL.icon, hinweisText, () => zeigeFenster($, lokal === null ? undefined : kurzeHinweise(lokal)[0]?.reiter), {
                platz,
                zustand: HINWEIS_STIL,
                ganz: lokal === null ? hinweis : kurzeHinweise(lokal).map(h => h.kurz).join(' · '),
                flach: true,
              }))}
        {knopf($, e, 'leiste-fenster-knopf', 'panel-right-close', W.leiste.fensterOeffnen, () => oeffneFenster($), { dahinter: true, platz, flach: true })}
      </Box>
      <Box key="leiste-unten" columnGap={LEISTE.abstand} alignItems="center" justifyContent="flex-end">
        {lokal === null && (
          <Text key="leiste-stand" color={fehler === null ? undefined : 'error'} dimColor={fehler === null} wrap="truncate-end">
            {fehler === null ? W.liest : kuerzeWorte(W.leiste.standFehlt(fehler), platz)}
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
                knopf($, e, `${a.kennung}-knopf`, a.icon, wert, a.onPress, { platz, ganz: a.wert, flach: true })
              )}
            </Box>
          )
        })}
      </Box>
    </Box>
  )
}

/** Die Angaben zur Sitzung. */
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
  const liste = (await leseKarten($))?.liste ?? []
  const titel = (eine: { nummer: number; projekt?: string | null; titel?: string | null }): string | null | undefined => liste.find(k => k.nummer === eine.nummer && k.projekt === eine.projekt)?.titel ?? eine.titel
  const angaben: Angabe[] = [
    { kennung: 'leiste-typ', icon: symbolFuer('typ'), was: W.leiste.typ, wert: W.agent[typ], mindestens: LEISTE.rest, rang: UNTEN.typ },
    // Ein Etikett an der Karte geht jeder Einstellung vor; die Karte kennt ihren Weg schon.
    { kennung: 'leiste-weg', icon: symbolFuer('weg'), was: W.leiste.weg, wert: wegName(karte?.weg ?? geltend(lokal, ziel, w => w.arbeitsweg).wert), mindestens: 0, rang: UNTEN.weg },
    {
      kennung: 'leiste-modell',
      icon: symbolFuer('modell'),
      was: W.leiste.modell,
      wert: modell === null ? W.leiste.modellUnbekannt : [modellKurz(modell), aufwandWort].filter(Boolean).join(' · '),
      mindestens: 0,
      rang: UNTEN.modell,
    },
  ]
  const karten = lokal.kartenDerSitzung ?? []
  const eine = karte ?? (karten.length === 1 ? karten[0] : undefined)
  const knopfKarte = { kennung: 'leiste-karte', icon: symbolFuer('karte'), was: W.leiste.karte, rang: UNTEN.karte }
  if (eine === undefined) {
    const wort = W.leiste.karten(karten.length)
    return karten.length === 0 ? angaben : [...angaben, { ...knopfKarte, wert: wort, mindestens: zellen(wort), onPress: () => zeigeFenster($, 'live') }]
  }
  const nummer = `#${eine.nummer}`
  return [
    ...angaben,
    {
      ...knopfKarte,
      wert: [nummer, ohneArt(titel(eine) ?? '')].filter(Boolean).join(' '),
      mindestens: zellen(`${nummer}…`),
      onPress: () => oeffne($, lokal, { nummer: eine.nummer, projekt: eine.projekt ?? (eine.adresse?.rootwork ? null : lokal.projekt), adresse: eine.adresse?.rootwork }, LEISTE_KNOPF),
    },
  ]
}
