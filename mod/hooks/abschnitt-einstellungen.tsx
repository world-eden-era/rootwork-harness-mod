// Der Abschnitt „Einstellungen“: Arbeitsweg, Zugangs-Profil und je Agententyp Modell und Aufwand gelten auf drei Ebenen, Harness, Projekt und Sitzung; was auf einer Ebene leer bleibt, kommt von der
// Ebene darüber (Entscheidung 16, 19, 29; Owner 17.12.2026: „Es wird immer aus der darüber Ebene gelesen und es ist trotzdem alles variabel für mich.“). Oben der Umschalter „Gilt für:
// Harness | Projekt | Sitzung“ (Owner 18.12.2026: „Umschalter oben (Empfehlung)“), darunter jede Einstellung genau einmal für die gewählte Ebene. Auf Projekt und Sitzung gibt es ein Wahlfeld mit
// der Liste, vorbelegt mit dem Projekt und der Sitzung des offenen Fensters (Owner 18.12.2026: „A, aber mit B als Vorauswahl selbstverständlich!“). Ein leeres Feld heißt „von oben: …“ und zeigt,
// was es erbt; darunter steht klein und grau, was gilt und woher.
// Aufbau nach dem Raster (raster.tsx; Owner 19.12.2026: „bei so schmalen Sachen, das alleine zu stellen nach links, das ist totaler Schwachsinn. … in so einem riesen Fenster wie Sperren, so eine
// lange Liste, vielleicht nochmal da drinne, das in eigene grau hinterlegte Felder nochmal zu legen“): vier Karten über die ganze Breite, jede mit Titel, und darin die Einstellungen als graue
// Felder, die je nach Breite des Fensters zu zweit, dritt oder viert nebeneinander stehen. „Allgemein“ trägt die schmalen Einzelwerte (Arbeitsweg, Zugangs-Profil, Untergrenze des Arbeitsspeichers),
// „Zugänge“ die Zugänge des geltenden Profils, „Agententypen“ je Typ ein Feld, „Sperren“ je Sperre ein Feld.
// Abgeleitet, noch nicht mit dem Owner geklärt (docs/klaerung.md): dass die Sperren nur auf der Ebene Harness stehen, weil kein Beschluss sie über die Ebenen staffelt; die Stufen der Sperren;
// der Titel „Allgemein“; dass die Zugänge des Profils eine eigene Karte sind.
import type { EngineInterface, RenderInput } from 'claude-code'

import type { Agententyp, Aufwand, Ebene, SperrenName, Stufe, Weg } from '../types'
import { MODELLE, PROJEKTE, SITZUNGEN } from './beispieldaten'
import { type Geltend, type Ziel, eigene, geltend, geltendAgent, projektDerSitzung, setze, setzeAgent, vonOben } from './erbe'
import { zeichneRechner } from './abschnitt-rechner'
import { type RasterEintrag, fensterBreite, zeichneRaster } from './raster'
import { ABSTAND, DIENST_STIL, FELD_BOX, KARTE_BOX, MIN_BREITE, RASTER, SCHRIFT } from './stil'
import { titel, zustandsZeile } from './symbole'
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
  const breite = fensterBreite(e)
  /** Die Breite im Inneren einer Karte: ohne Linie und Rand. */
  const innen = breite - RASTER.karteInnen

  const wegGilt = geltend<Weg>(werte, ziel, x => x.arbeitsweg)
  const wegOben = vonOben<Weg>(werte, ziel, x => x.arbeitsweg)
  const profilGilt = geltend<string>(werte, ziel, x => x.profil)
  const profilOben = vonOben<string>(werte, ziel, x => x.profil)
  const profil = werte.profile.find(p => p.id === profilGilt.wert)
  // Sperren und Untergrenze des Arbeitsspeichers gelten für den ganzen Harness und stehen nur auf der Ebene Harness.
  const rechnerFeld = hoch ? null : await zeichneRechner($, e)

  // Der Umschalter der Ebene und das Wahlfeld daneben (Projekt oder Sitzung): zwei schmale Blöcke, die nebeneinander stehen, wenn das Fenster breit genug ist.
  const ebenenLeiste: RasterEintrag[] = [
    {
      key: 'ebenen',
      baue: () => (
        <Box key="ebenen" gap={ABSTAND.knoepfe} alignItems="center">
          <Text dimColor>{W.einstellungen.giltFuer}</Text>
          {EBENEN.map(x => (
            <Button key={`ebene-${x}`} label={W.ebene[x]} variant={wahl.ebene === x ? 'primary' : 'secondary'} onPress={() => aendereWahl($, { ebene: x })} />
          ))}
        </Box>
      ),
    },
  ]
  if (wahl.ebene === 'projekt') {
    ebenenLeiste.push({
      key: 'wahl-projekt-block',
      baue: () => (
        <Select
          key="wahl-projekt"
          label={W.einstellungen.projekt}
          options={PROJEKTE.map(p => ({ value: p.id, label: p.name }))}
          value={wahl.projekt}
          onSelect={wert => aendereWahl($, { projekt: wert })}
        />
      ),
    })
  }
  if (wahl.ebene === 'sitzung') {
    ebenenLeiste.push({
      key: 'wahl-sitzung-block',
      baue: () => (
        <Select
          key="wahl-sitzung"
          label={W.einstellungen.sitzung}
          options={SITZUNGEN.map(s => ({ value: s.id, label: `${s.name} · ${s.projekt}` }))}
          value={wahl.sitzung}
          onSelect={wert => aendereWahl($, { sitzung: wert, projekt: projektDerSitzung(wert) ?? wahl.projekt })}
        />
      ),
    })
  }

  // Karte „Allgemein“: die schmalen Einzelwerte als Felder nebeneinander.
  const allgemein: RasterEintrag[] = [
    {
      key: 'einst-arbeitsweg',
      baue: () => (
        <Box key="einst-arbeitsweg" {...FELD_BOX} flexDirection="column" flexGrow={1} gap={ABSTAND.zeile}>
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
            <Text {...klein} wrap="wrap">
              {W.einstellungen.gilt(wegGilt.wert === null ? W.einstellungen.keinWert : W.weg[wegGilt.wert], herkunftText(wegGilt, ziel))}
            </Text>
          )}
        </Box>
      ),
    },
    {
      key: 'einst-profil',
      baue: () => (
        <Box key="einst-profil" {...FELD_BOX} flexDirection="column" flexGrow={1} gap={ABSTAND.zeile}>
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
          {hoch && (
            <Text {...klein} wrap="wrap">
              {W.einstellungen.gilt(profil?.name ?? W.einstellungen.keinWert, herkunftText(profilGilt, ziel))}
            </Text>
          )}
        </Box>
      ),
    },
    ...(rechnerFeld === null ? [] : [{ key: 'rechner', baue: () => rechnerFeld }]),
  ]

  // Karte „Zugänge“: die Zugänge des geltenden Profils, je Zugang ein Feld (Name, Konto, Zustand, bei Bedarf der Anmelden-Knopf).
  const zugaenge: RasterEintrag[] = Object.entries(profil?.dienste ?? {}).map(([d, z]) => {
    const s = DIENST_STIL[z.zustand]
    return {
      key: `profil-dienst-${d}`,
      baue: () => (
        <Box key={`profil-dienst-${d}`} {...FELD_BOX} flexDirection="column" flexGrow={1} gap={ABSTAND.zeile}>
          <Text weight={SCHRIFT.name}>{zugangName(d)}</Text>
          <Text wrap="wrap">{z.konto ?? W.keinKonto}</Text>
          {zustandsZeile($, e, s, W.dienstZustand[z.zustand], { schluessel: `profil-dienst-${d}-zustand`, klein: true })}
          {z.zustand !== 'angemeldet' && (
            <Button key={`profil-anmelden-${d}`} label={W.profile.anmelden} onPress={() => setzeMeldung($, W.ohneWirkung(W.aktion.anmelden(zugangName(d))))} />
          )}
        </Box>
      ),
    }
  })

  // Karte „Agententypen“: je Typ ein Feld mit Modell und Aufwand.
  const agenten: RasterEintrag[] = AGENTEN.map(typ => {
    const g = geltendAgent(werte, ziel, typ)
    const obenModell = vonOben<string>(werte, ziel, x => x.agenten[typ].modell)
    const obenAufwand = vonOben<Aufwand>(werte, ziel, x => x.agenten[typ].aufwand)
    const mitAufwand = MODELLE.find(m => m.wert === g.modell.wert)?.mitAufwand ?? true
    const eigenesModell = hier.agenten[typ].modell
    const eigenerAufwand = hier.agenten[typ].aufwand
    return {
      key: `agent-${typ}`,
      baue: () => (
        <Box key={`agent-${typ}`} {...FELD_BOX} flexDirection="column" flexGrow={1} gap={ABSTAND.zeile}>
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
          {hoch && (
            <Text {...klein} wrap="wrap">
              {W.einstellungen.gilt(modellName(g.modell.wert), herkunftText(g.modell, ziel))}
            </Text>
          )}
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
          {hoch && mitAufwand && (
            <Text {...klein} wrap="wrap">
              {W.einstellungen.gilt(g.aufwand.wert === null ? W.einstellungen.keinWert : W.aufwand[g.aufwand.wert], herkunftText(g.aufwand, ziel))}
            </Text>
          )}
        </Box>
      ),
    }
  })

  // Karte „Sperren“ (nur Ebene Harness): je Sperre ein Feld mit der Stufe und dem Satz, was sie hält.
  const sperren: RasterEintrag[] = SPERREN.map(s => ({
    key: `sperre-${s}`,
    baue: () => (
      <Box key={`sperre-${s}`} {...FELD_BOX} flexDirection="column" flexGrow={1} gap={ABSTAND.zeile}>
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
    ),
  }))

  return (
    <Box key="einstellungen" flexDirection="column" gap={ABSTAND.block}>
      {zeichneRaster($, e, 'einst-ebene', breite, MIN_BREITE.leiste, ebenenLeiste)}

      <Box key="einst-allgemein" {...KARTE_BOX} flexDirection="column" gap={ABSTAND.zeile}>
        {titel($, e, 'settings', W.einstellungen.allgemein, { schluessel: 'einstellungen-allgemein-titel', weight: SCHRIFT.abschnitt })}
        {zeichneRaster($, e, 'allgemein-raster', innen, MIN_BREITE.feld, allgemein)}
      </Box>

      <Box key="einst-zugaenge" {...KARTE_BOX} flexDirection="column" gap={ABSTAND.zeile}>
        {titel($, e, 'key-round', W.einstellungen.zugaenge(profil?.name ?? W.einstellungen.keinWert), { schluessel: 'einstellungen-zugaenge-titel', weight: SCHRIFT.abschnitt })}
        {zugaenge.length === 0 ? <Text dimColor>{W.profile.keinZugang}</Text> : zeichneRaster($, e, 'zugaenge-raster', innen, MIN_BREITE.feld, zugaenge)}
      </Box>

      <Box key="einst-agenten" {...KARTE_BOX} flexDirection="column" gap={ABSTAND.zeile}>
        {titel($, e, 'bot', W.einstellungen.agenten, { schluessel: 'einstellungen-agenten-titel', weight: SCHRIFT.abschnitt })}
        {zeichneRaster($, e, 'agenten-raster', innen, MIN_BREITE.feld, agenten)}
      </Box>

      {hoch ? (
        <Text key="einst-sperren-hinweis" {...klein} wrap="wrap">
          {W.einstellungen.nurHarness}
        </Text>
      ) : (
        <Box key="einst-sperren" {...KARTE_BOX} flexDirection="column" gap={ABSTAND.zeile}>
          {titel($, e, 'shield', W.einstellungen.sperren, { schluessel: 'einstellungen-sperren-titel', weight: SCHRIFT.abschnitt })}
          {zeichneRaster($, e, 'sperren-raster', innen, MIN_BREITE.feld, sperren)}
        </Box>
      )}
    </Box>
  )
}
