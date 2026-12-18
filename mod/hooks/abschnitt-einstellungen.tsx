// Der Abschnitt „Einstellungen“: Arbeitsweg, Zugangs-Profil und je Agententyp Modell und Aufwand gelten auf drei Ebenen, Harness, Projekt und Sitzung; was auf einer Ebene leer bleibt, kommt von der
// Ebene darüber (Entscheidung 16, 19, 29; Owner 17.12.2026: „Es wird immer aus der darüber Ebene gelesen und es ist trotzdem alles variabel für mich.“). Oben der Umschalter „Gilt für:
// Harness | Projekt | Sitzung“ (Owner 18.12.2026: „Umschalter oben (Empfehlung)“), darunter jede Einstellung genau einmal für die gewählte Ebene. Auf Projekt und Sitzung gibt es ein Wahlfeld mit
// der Liste, vorbelegt mit dem Projekt und der Sitzung des offenen Fensters (Owner 18.12.2026: „A, aber mit B als Vorauswahl selbstverständlich!“). Ein leeres Feld heißt „von oben: …“ und zeigt,
// was es erbt; darunter steht klein und grau, was gilt und woher.
// Abgeleitet, noch nicht mit dem Owner geklärt (docs/klaerung.md): dass die Sperren nur auf der Ebene Harness stehen, weil kein Beschluss sie über die Ebenen staffelt; die Stufen der Sperren.
import type { EngineInterface, RenderInput } from 'claude-code'

import type { Agententyp, Aufwand, Ebene, SperrenName, Stufe, Weg } from '../types'
import { MODELLE, PROJEKTE, SITZUNGEN } from './beispieldaten'
import { type Geltend, type Ziel, eigene, geltend, geltendAgent, projektDerSitzung, setze, setzeAgent, vonOben } from './erbe'
import { zeichneRechner } from './abschnitt-rechner'
import { ABSTAND, DIENST_STIL, KARTE_BOX, MIN_BREITE, SCHRIFT } from './stil'
import { W, zugangName } from './woerter'
import { aendereWahl, aendereWerte, leseWahl, leseWerte, setzeMeldung } from './zustand'

/** Der Wert eines Auswahlfeldes, der „von oben“ heißt: das Feld ist auf dieser Ebene leer. */
const ERBT = '__erbt__'
const EBENEN: readonly Ebene[] = ['harness', 'projekt', 'sitzung']
const WEGE: readonly Weg[] = ['direkt', 'allgemein', 'software']
const AGENTEN: readonly Agententyp[] = ['orchestrator', 'planer', 'bauer', 'pruefer', 'tester']
const AUFWAENDE: readonly Aufwand[] = ['low', 'medium', 'high', 'xhigh', 'max']
const STUFEN: readonly Stufe[] = ['aus', 'hinweis', 'sperre']
const SPERREN: readonly SperrenName[] = ['loeschschutz', 'zugangsdaten', 'datenschutz', 'freigabe', 'arbeitsweg']

const modellName = (wert: string | null): string => (wert === null ? W.einstellungen.keinWert : (MODELLE.find(m => m.wert === wert)?.name ?? wert))

/** Woher ein geltender Wert kommt, als Nachsatz: „hier eingestellt“ oder „vom Harness“, „vom Projekt …“, „von der Sitzung …“. */
function herkunftText(g: Geltend<unknown>, ziel: Ziel): string {
  if (g.ebene === null) return W.einstellungen.keinWert
  if (g.ebene === ziel.ebene) return W.einstellungen.giltHier
  if (g.ebene === 'harness') return W.herkunft.harness
  return g.ebene === 'projekt' ? W.herkunft.projekt(g.name ?? '') : W.herkunft.sitzung(g.name ?? '')
}

export async function zeichneEinstellungen($: EngineInterface, e: RenderInput<'Pane'>) {
  const { Box, Text, Button, Select } = $.ui.resolve(e)
  const werte = await leseWerte($)
  const wahl = await leseWahl($)
  const ziel: Ziel = wahl
  const hoch = ziel.ebene !== 'harness'
  const hier = eigene(werte, ziel)
  const klein = { size: SCHRIFT.klein, dimColor: true } as const

  const wegGilt = geltend<Weg>(werte, ziel, x => x.arbeitsweg)
  const wegOben = vonOben<Weg>(werte, ziel, x => x.arbeitsweg)
  const profilGilt = geltend<string>(werte, ziel, x => x.profil)
  const profilOben = vonOben<string>(werte, ziel, x => x.profil)
  const profil = werte.profile.find(p => p.id === profilGilt.wert)
  // Sperren und Untergrenze des Arbeitsspeichers gelten für den ganzen Harness und stehen nur auf der Ebene Harness.
  const rechnerKarte = hoch ? null : await zeichneRechner($, e)

  return (
    <Box key="einstellungen" flexDirection="column" gap={ABSTAND.block}>
      <Box key="einstellungen-ebenen" flexDirection="column" gap={ABSTAND.zeile}>
        <Box key="ebenen" gap={ABSTAND.knoepfe} alignItems="center">
          <Text dimColor>{W.einstellungen.giltFuer}</Text>
          {EBENEN.map(x => (
            <Button key={`ebene-${x}`} label={W.ebene[x]} variant={wahl.ebene === x ? 'primary' : 'secondary'} onPress={() => aendereWahl($, { ebene: x })} />
          ))}
        </Box>
        {wahl.ebene === 'projekt' && (
          <Select
            key="wahl-projekt"
            label={W.einstellungen.projekt}
            options={PROJEKTE.map(p => ({ value: p.id, label: p.name }))}
            value={wahl.projekt}
            onSelect={wert => aendereWahl($, { projekt: wert })}
          />
        )}
        {wahl.ebene === 'sitzung' && (
          <Select
            key="wahl-sitzung"
            label={W.einstellungen.sitzung}
            options={SITZUNGEN.map(s => ({ value: s.id, label: `${s.name} · ${s.projekt}` }))}
            value={wahl.sitzung}
            onSelect={wert => aendereWahl($, { sitzung: wert, projekt: projektDerSitzung(wert) ?? wahl.projekt })}
          />
        )}
      </Box>

      {/* Arbeitsweg und Profil stehen nebeneinander, solange der Platz reicht, sonst untereinander; jede Karte behält ihre Höhe. */}
      <Box key="einst-oben" flexDirection="row" flexWrap="wrap" gap={ABSTAND.block} alignItems="flex-start">
        <Box key="einst-arbeitsweg" {...KARTE_BOX} flexDirection="column" flexGrow={1} minWidth={MIN_BREITE.karte}>
          <Select
            key="einst-arbeitsweg-wahl"
            label={W.einstellungen.arbeitsweg}
            options={[
              ...(hoch ? [{ value: ERBT, label: W.einstellungen.erbtVon(wegOben.wert === null ? W.einstellungen.keinWert : W.weg[wegOben.wert]) }] : []),
              ...WEGE.map(w => ({ value: w, label: W.weg[w] })),
            ]}
            value={hier.arbeitsweg ?? (hoch ? ERBT : 'allgemein')}
            onSelect={wert => aendereWerte($, alt => setze(alt, ziel, x => ({ ...x, arbeitsweg: wert === ERBT ? null : (WEGE.find(w => w === wert) ?? null) })))}
          />
          {hoch && (
            <Text {...klein}>{W.einstellungen.gilt(wegGilt.wert === null ? W.einstellungen.keinWert : W.weg[wegGilt.wert], herkunftText(wegGilt, ziel))}</Text>
          )}
        </Box>

        <Box key="einst-profil" {...KARTE_BOX} flexDirection="column" gap={ABSTAND.zeile} flexGrow={1} minWidth={MIN_BREITE.karte}>
          <Select
            key="einst-profil-wahl"
            label={W.einstellungen.profil}
            options={[
              ...(hoch ? [{ value: ERBT, label: W.einstellungen.erbtVon(werte.profile.find(p => p.id === profilOben.wert)?.name ?? W.einstellungen.keinWert) }] : []),
              ...werte.profile.map(p => ({ value: p.id, label: p.name })),
            ]}
            value={hier.profil ?? (hoch ? ERBT : (werte.profile[0]?.id ?? ERBT))}
            onSelect={wert => aendereWerte($, alt => setze(alt, ziel, x => ({ ...x, profil: wert === ERBT ? null : wert })))}
          />
          {hoch && <Text {...klein}>{W.einstellungen.gilt(profil?.name ?? W.einstellungen.keinWert, herkunftText(profilGilt, ziel))}</Text>}
          {profil !== undefined &&
            Object.entries(profil.dienste).map(([d, z]) => {
              const s = DIENST_STIL[z.zustand]
              return (
                <Box key={`profil-dienst-${d}`} gap={ABSTAND.knoepfe} alignItems="center">
                  <Text>
                    <Text dimColor>{`${zugangName(d)} · `}</Text>
                    <Text>{`${z.konto ?? W.keinKonto} · `}</Text>
                    <Text color={s.farbe}>{`${s.symbol} ${W.dienstZustand[z.zustand]}`}</Text>
                  </Text>
                  {z.zustand !== 'angemeldet' && (
                    <Button key={`profil-anmelden-${d}`} label={W.profile.anmelden} onPress={() => setzeMeldung($, W.ohneWirkung(W.aktion.anmelden(zugangName(d))))} />
                  )}
                </Box>
              )
            })}
        </Box>
      </Box>

      <Box key="einst-agenten" flexDirection="column" gap={ABSTAND.block}>
        <Text weight={SCHRIFT.abschnitt}>{W.einstellungen.agenten}</Text>
        {/* Die fünf Agententypen stehen nebeneinander, solange der Platz reicht (Owner 19.12.2026: „wenn genug Platz ist, könnten die nebeneinander stacken“), sonst untereinander. */}
        <Box key="agenten-reihe" flexDirection="row" flexWrap="wrap" gap={ABSTAND.block} alignItems="flex-start">
        {AGENTEN.map(typ => {
          const g = geltendAgent(werte, ziel, typ)
          const obenModell = vonOben<string>(werte, ziel, x => x.agenten[typ].modell)
          const obenAufwand = vonOben<Aufwand>(werte, ziel, x => x.agenten[typ].aufwand)
          const mitAufwand = MODELLE.find(m => m.wert === g.modell.wert)?.mitAufwand ?? true
          const eigenesModell = hier.agenten[typ].modell
          const eigenerAufwand = hier.agenten[typ].aufwand
          return (
            <Box key={`agent-${typ}`} {...KARTE_BOX} flexDirection="column" gap={ABSTAND.zeile} flexGrow={1} minWidth={MIN_BREITE.karte}>
              <Text weight={SCHRIFT.name}>{W.agent[typ]}</Text>
              <Select
                key={`agent-${typ}-modell`}
                label={W.einstellungen.modell}
                options={[
                  ...(hoch ? [{ value: ERBT, label: W.einstellungen.erbtVon(modellName(obenModell.wert)) }] : []),
                  ...MODELLE.map(m => ({ value: m.wert, label: m.name })),
                ]}
                value={eigenesModell ?? (hoch ? ERBT : (MODELLE[0]?.wert ?? ERBT))}
                onSelect={wert => aendereWerte($, alt => setze(alt, ziel, x => setzeAgent(x, typ, { modell: wert === ERBT ? null : wert })))}
              />
              {hoch && <Text {...klein}>{W.einstellungen.gilt(modellName(g.modell.wert), herkunftText(g.modell, ziel))}</Text>}
              {mitAufwand ? (
                <Select
                  key={`agent-${typ}-aufwand`}
                  label={W.einstellungen.aufwand}
                  options={[
                    ...(hoch ? [{ value: ERBT, label: W.einstellungen.erbtVon(obenAufwand.wert === null ? W.einstellungen.keinWert : W.aufwand[obenAufwand.wert]) }] : []),
                    ...AUFWAENDE.map(a => ({ value: a, label: W.aufwand[a] })),
                  ]}
                  value={eigenerAufwand ?? (hoch ? ERBT : 'medium')}
                  onSelect={wert => aendereWerte($, alt => setze(alt, ziel, x => setzeAgent(x, typ, { aufwand: AUFWAENDE.find(a => a === wert) ?? null })))}
                />
              ) : (
                <Text {...klein}>{W.einstellungen.ohneAufwand}</Text>
              )}
              {hoch && mitAufwand && <Text {...klein}>{W.einstellungen.gilt(g.aufwand.wert === null ? W.einstellungen.keinWert : W.aufwand[g.aufwand.wert], herkunftText(g.aufwand, ziel))}</Text>}
            </Box>
          )
        })}
        </Box>
      </Box>

      {hoch ? (
        <Text key="einst-sperren-hinweis" {...klein} wrap="wrap">
          {W.einstellungen.nurHarness}
        </Text>
      ) : (
        <Box key="einst-harnessweit" flexDirection="column" gap={ABSTAND.block}>
          <Box key="einst-sperren" {...KARTE_BOX} flexDirection="column" gap={ABSTAND.block}>
            <Text weight={SCHRIFT.abschnitt}>{W.einstellungen.sperren}</Text>
            {SPERREN.map(s => (
              <Box key={`sperre-${s}`} flexDirection="column">
                <Select
                  key={`sperre-${s}-stufe`}
                  label={W.sperre[s].name}
                  options={STUFEN.map(st => ({ value: st, label: W.stufe[st] }))}
                  value={werte.sperren[s]}
                  onSelect={wert => aendereWerte($, alt => ({ ...alt, sperren: { ...alt.sperren, [s]: STUFEN.find(st => st === wert) ?? alt.sperren[s] } }))}
                />
                <Text {...klein} wrap="wrap">
                  {W.sperre[s].satz}
                </Text>
              </Box>
            ))}
          </Box>
          {rechnerKarte}
        </Box>
      )}
    </Box>
  )
}
