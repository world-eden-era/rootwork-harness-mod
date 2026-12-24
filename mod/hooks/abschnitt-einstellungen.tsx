// Der Reiter „Einstellungen“: Arbeitsweg, Zugangs-Profil, Board und je Agententyp Modell und Aufwand gelten auf drei Ebenen, Harness, Projekt und Sitzung; was auf einer Ebene leer bleibt,
// kommt von der Ebene darüber (Owner 17.12.2026: „Es wird immer aus der darüber Ebene gelesen und es ist trotzdem alles variabel für mich.“). Oben der Umschalter „Gilt für: Harness | Projekt |
// Sitzung“ (Owner 18.12.2026: „Umschalter oben (Empfehlung)“), darunter jede Einstellung genau einmal für die gewählte Ebene. Auf Projekt und Sitzung gibt es ein Wahlfeld mit der Liste,
// vorbelegt mit dem Projekt und der Sitzung des offenen Fensters (Owner 18.12.2026: „A, aber mit B als Vorauswahl selbstverständlich!“). Ein leeres Feld heißt „von oben: …“ und zeigt, was es
// erbt; darunter steht klein und grau, was gilt und woher. Jede Wahl schreibt sofort `harness einstellung setzen`.
// Aufbau nach dem Raster (raster.tsx; Owner 19.12.2026: „in so einem riesen Fenster wie Sperren, so eine lange Liste, vielleicht nochmal da drinne, das in eigene grau hinterlegte Felder
// nochmal zu legen“): Abschnitte über die ganze Breite, jeder mit Titel, darin die Einstellungen als graue Felder, je nach Breite zu zweit, dritt oder viert nebeneinander. Die Sperren gelten für
// den ganzen Harness und stehen nur auf der Ebene Harness; wer eine der vier Sperren nach außen abschwächt, drückt ein zweites Mal.
import type { EngineInterface, RenderChildren, RenderInput } from 'claude-code'

import type { Agententyp, Aufwand, Ebene, Lokal, Ready, Spalte, SperrenName, Stufe, Wahl, Weg } from '../types'
import { type Geltend, type Ziel, boardProjekt, eigene, geltend, geltendAgent, profilAm, projektDerSitzung, softwareWeg, vonOben } from './erbe'
import { aendern, anmelden, einstellen, einstellenHarness, pruefeBoard } from './harness'
import { type RasterEintrag, fensterBreite, zeichneRaster } from './raster'
import { ABSCHNITT_BOX, ABSTAND, DIENST_STIL, FELD_BOX, HINWEIS_STIL, MIN_BREITE, RASTER, SCHRIFT, WARN_BOX } from './stil'
import { knopf, symbolFuer, titel, zustandsZeile } from './symbole'
import { W, zugangName } from './woerter'
import { aendereWahl, leseBoards, leseSperreWartet, leseWahl, leseZweigeSaetze, setzeMeldung, setzeSperreWartet } from './zustand'

/** Der Wert eines Auswahlfeldes, der „von oben“ heißt: das Feld ist auf dieser Ebene leer. */
const ERBT = '__erbt__'
const EBENEN: readonly Ebene[] = ['harness', 'projekt', 'sitzung']
/** Der direkte Weg braucht eine Karte, die es schon gibt; darum ist er nur für eine Sitzung wählbar, sonst steht er als Etikett an der Karte. */
const WEGE: Record<Ebene, readonly Weg[]> = { harness: ['einfach', 'erweitert', 'software'], projekt: ['einfach', 'erweitert', 'software'], sitzung: ['direkt', 'einfach', 'erweitert', 'software'] }
const READY: readonly Ready[] = ['weg', 'herkunft', 'jeder', 'person']
const SPALTEN: readonly Spalte[] = ['Backlog', 'Ready', 'Building', 'QA', 'Review', 'Blocked', 'Done']
/** Aus diesen Spalten nimmt der Schritt nach Ready nichts Laufendes und nichts Fertiges zurück. */
const SPALTEN_UEBLICH: readonly Spalte[] = ['Backlog', 'Ready', 'Blocked']
const AGENTEN: readonly Agententyp[] = ['orchestrator', 'planer', 'bauer', 'pruefer', 'tester']
const AUFWAENDE: readonly Aufwand[] = ['low', 'medium', 'high', 'xhigh', 'max']
const STUFEN: readonly Stufe[] = ['aus', 'hinweis', 'sperre']
const SPERREN: readonly SperrenName[] = ['loeschschutz', 'zugangsdaten', 'datenschutz', 'freigabe', 'arbeitsweg']
/** Die vier Sperren nach außen. */
const NACH_AUSSEN: readonly SperrenName[] = ['loeschschutz', 'zugangsdaten', 'datenschutz', 'freigabe']

/** Woher ein geltender Wert kommt, als Nachsatz: „hier eingestellt“ oder „vom Harness“, „vom Projekt …“, „von der Sitzung …“. */
function herkunftText(g: Geltend<unknown>, ziel: Ziel): string {
  if (g.ebene === null) return W.einstellungen.keinWert
  if (g.ebene === ziel.ebene) return W.einstellungen.giltHier
  if (g.ebene === 'harness') return W.herkunft.harness
  return g.ebene === 'projekt' ? W.herkunft.projekt(g.name ?? '') : W.herkunft.sitzung(g.name ?? '')
}

/** Ein Ja-oder-Nein als „ja“/„nein“ der Befehle (`an`/`aus`). */
const jaNein = (wert: boolean): string => (wert ? 'an' : 'aus')

/** Wählt eine Sperre aus; das Abschwächen einer der vier Sperren nach außen wartet auf den zweiten Druck. */
async function waehleSperre($: EngineInterface, lokal: Lokal, name: SperrenName, stufe: Stufe): Promise<void> {
  if (NACH_AUSSEN.includes(name) && STUFEN.indexOf(stufe) < STUFEN.indexOf(lokal.werte.sperren[name])) {
    await setzeSperreWartet($, { sperre: name, stufe })
    return
  }
  await setzeSperreWartet($, null)
  await einstellenHarness($, `sperren.${name}`, stufe)
}

async function bestaetigeSperre($: EngineInterface): Promise<void> {
  const wartet = await leseSperreWartet($)
  if (wartet === null) return
  await setzeSperreWartet($, null)
  await einstellenHarness($, `sperren.${wartet.sperre}`, wartet.stufe)
}

/**
 * Wählt den Arbeitsweg. Ein Projekt, das den Software-Weg bekommt, braucht dafür Software im Projekt; der Harness richtet sie dann ein (lange Frist). Wirft nie.
 */
async function waehleWeg($: EngineInterface, ziel: Ziel, projekt: string | null, wert: string | null): Promise<void> {
  const antwort = await einstellen($, ziel, 'arbeitsweg', wert)
  if (antwort.ok && wert === 'software' && ziel.ebene !== 'harness' && projekt !== null) await aendern($, ['software', 'einrichten', '--projekt', projekt], 'softwareSek')
  // Gilt jetzt der Software-Weg, gehört zu „Zweige hochladen“ der Satz zu den Prüfläufen.
  await pruefeBoard($)
}

/** Eine andere Ebene, ein anderes Projekt oder eine andere Sitzung; ob deren Projekt ein Board hat, wird danach nachgesehen. */
async function waehleZiel($: EngineInterface, teil: Partial<Wahl>): Promise<void> {
  await aendereWahl($, teil)
  $.clock.after(0, () => pruefeBoard($))
}

async function richteBoardEin($: EngineInterface, projekt: string): Promise<void> {
  if ((await aendern($, ['karte', 'board', '--projekt', projekt], 'langSek')).ok) await pruefeBoard($)
}

export async function zeichneEinstellungen($: EngineInterface, e: RenderInput<'Pane'>, lokal: Lokal) {
  const { Box, Text, Button, Select, Input } = $.ui.resolve(e)
  const { werte } = lokal
  const wahl = await leseWahl($)
  const ziel: Ziel = { ebene: wahl.ebene, projekt: wahl.projekt || (lokal.projekt ?? lokal.projekte[0]?.id ?? ''), sitzung: wahl.sitzung || (lokal.sitzung ?? lokal.sitzungen[0]?.id ?? '') }
  const hoch = ziel.ebene !== 'harness'
  const hier = eigene(lokal, ziel)
  const klein = { size: SCHRIFT.klein, dimColor: true } as const
  const breite = fensterBreite(e)
  /** Die Breite im Inneren eines Abschnitts: ohne Rand. */
  const innen = breite - RASTER.abschnittInnen

  const wegGilt = geltend<Weg>(lokal, ziel, x => x.arbeitsweg)
  const wegOben = vonOben<Weg>(lokal, ziel, x => x.arbeitsweg)
  const profilGilt = geltend<string>(lokal, ziel, x => x.profil)
  const profilOben = vonOben<string>(lokal, ziel, x => x.profil)
  const profil = profilAm(lokal, ziel)
  const profilName = (id: string | null): string => lokal.profile.find(p => p.id === id)?.name ?? W.einstellungen.keinProfil
  const zielProjekt = ziel.ebene === 'projekt' ? ziel.projekt : ziel.ebene === 'sitzung' ? projektDerSitzung(lokal, ziel.sitzung) : null
  const modellName = (wert: string | null): string => (wert === null ? W.einstellungen.keinWert : (lokal.modelle.find(m => m.wert === wert)?.name ?? wert))

  /** Ein graues Feld des Rasters. */
  const feld = (key: string, inhalt: () => RenderChildren): RasterEintrag => ({
    key,
    baue: () => (
      <Box key={key} {...FELD_BOX} flexDirection="column" flexGrow={1} gap={ABSTAND.zeile}>
        {inhalt()}
      </Box>
    ),
  })
  /** Ein Feld, das auf allen Ebenen wählbar ist: die Wahl, die Zeile „gilt … / woher“ darunter. */
  const zeileGilt = (wert: string, g: Geltend<unknown>) =>
    hoch && (
      <Text {...klein} wrap="wrap">
        {W.einstellungen.gilt(wert, herkunftText(g, ziel))}
      </Text>
    )
  const zahlFeld = (key: string, label: string, feldName: string, wert: number) =>
    feld(key, () => <Input key={`${key}-zahl`} label={label} value={String(wert)} submitLabel={W.profile.speichern} onSubmit={neu => einstellenHarness($, feldName, neu.trim())} />)

  // Der Umschalter der Ebene und das Wahlfeld daneben (Projekt oder Sitzung): zwei schmale Blöcke, die nebeneinander stehen, wenn das Fenster breit genug ist.
  const ebenenLeiste: RasterEintrag[] = [
    {
      key: 'ebenen',
      baue: () => (
        <Box key="ebenen" gap={ABSTAND.knoepfe} alignItems="center">
          <Text dimColor>{W.einstellungen.giltFuer}</Text>
          {EBENEN.map(x => (
            <Button key={`ebene-${x}`} label={W.ebene[x]} variant={wahl.ebene === x ? 'primary' : 'secondary'} onPress={() => waehleZiel($, { ebene: x })} />
          ))}
        </Box>
      ),
    },
  ]
  if (ziel.ebene === 'projekt') {
    ebenenLeiste.push({
      key: 'wahl-projekt-block',
      baue: () => <Select key="wahl-projekt" label={W.einstellungen.projekt} options={lokal.projekte.map(p => ({ value: p.id, label: p.name }))} value={ziel.projekt} onSelect={wert => waehleZiel($, { projekt: wert })} />,
    })
  }
  if (ziel.ebene === 'sitzung') {
    ebenenLeiste.push({
      key: 'wahl-sitzung-block',
      baue: () => (
        <Select
          key="wahl-sitzung"
          label={W.einstellungen.sitzung}
          options={lokal.sitzungen.map(s => ({ value: s.id, label: s.projekt === null ? s.name : `${s.name} · ${s.projekt}` }))}
          value={ziel.sitzung}
          onSelect={wert => waehleZiel($, { sitzung: wert })}
        />
      ),
    })
  }

  // „Allgemein“: Arbeitsweg und Zugangs-Profil auf jeder Ebene, die Schwellen der Erinnerungen nur auf dem Harness.
  const allgemein: RasterEintrag[] = [
    feld('einst-arbeitsweg', () => [
      <Select
        key="einst-arbeitsweg-wahl"
        label={W.einstellungen.arbeitsweg}
        options={[
          ...(hoch ? [{ value: ERBT, label: W.einstellungen.erbtVon(wegOben.wert === null ? W.einstellungen.keinWert : W.weg[wegOben.wert]) }] : []),
          ...WEGE[ziel.ebene].map(w => ({ value: w, label: W.weg[w] })),
        ]}
        value={hier.arbeitsweg ?? (hoch ? ERBT : 'erweitert')}
        onSelect={wert => waehleWeg($, ziel, zielProjekt, wert === ERBT ? null : wert)}
      />,
      zeileGilt(wegGilt.wert === null ? W.einstellungen.keinWert : W.weg[wegGilt.wert], wegGilt),
    ]),
    feld('einst-profil', () => [
      <Select
        key="einst-profil-wahl"
        label={W.einstellungen.profil}
        options={[
          ...(hoch ? [{ value: ERBT, label: W.einstellungen.erbtVon(profilName(profilOben.wert)) }] : [{ value: ERBT, label: W.einstellungen.keinProfil }]),
          ...lokal.profile.map(p => ({ value: p.id, label: p.name })),
        ]}
        value={hier.profil ?? ERBT}
        onSelect={wert => einstellen($, ziel, 'profil', wert === ERBT ? null : wert)}
      />,
      zeileGilt(profilName(profilGilt.wert), profilGilt),
      <Text {...klein} wrap="wrap">
        {W.einstellungen.profilAbWann}
      </Text>,
    ]),
    ...(hoch
      ? []
      : [
          zahlFeld('einst-dateien', W.einstellungen.erinnernDateien, 'hinweise.dateien', werte.hinweise.dateien),
          zahlFeld('einst-minuten', W.einstellungen.erinnernMinuten, 'hinweise.minuten', werte.hinweise.minuten),
          zahlFeld('einst-warntage', W.einstellungen.warnTage, 'anmeldungWarnTage', werte.anmeldungWarnTage),
        ]),
  ]

  // „Zugänge“: die Zugänge des geltenden Profils, je Zugang ein Feld (Name, Konto, Zustand, bei Bedarf der Anmelden-Knopf).
  const zugaenge: RasterEintrag[] = Object.entries(profil?.dienste ?? {}).map(([d, z]) =>
    feld(`profil-dienst-${d}`, () => [
      <Text weight={SCHRIFT.name}>{zugangName(d, lokal.zugaenge)}</Text>,
      <Text wrap="wrap">{z.konto ?? W.keinKonto}</Text>,
      zustandsZeile($, e, DIENST_STIL[z.zustand], W.dienstZustand[z.zustand], { schluessel: `profil-dienst-${d}-zustand`, klein: true }),
      z.anmelden === 'claude' && <Text {...klein}>{W.profile.verwaltetClaude}</Text>,
      z.zustand !== 'angemeldet' && (z.anmelden === 'harness' || z.anmelden === 'anleitung') && profil !== null && (
        <Box key={`profil-anmelden-zeile-${d}`} gap={ABSTAND.knoepfe}>
          {knopf($, e, `profil-anmelden-${d}`, 'log-in', W.profile.anmelden, () => anmelden($, d, { konto: z.konto, profil: profil.id }))}
        </Box>
      ),
    ]),
  )

  // „Board“: wer nach Ready zieht, aus welchen Spalten, das Ja zum Hochladen von Zweigen und, für den ganzen Harness, die Zahlen des Boards.
  const readyGilt = geltend<Ready>(lokal, ziel, x => x.ready)
  const readyOben = vonOben<Ready>(lokal, ziel, x => x.ready)
  const spaltenGilt = geltend<Spalte[]>(lokal, ziel, x => x.readyAus)
  const zweigeGilt = geltend<boolean>(lokal, ziel, x => x.zweigeHochladen)
  const zweigeOben = vonOben<boolean>(lokal, ziel, x => x.zweigeHochladen)
  const ungewoehnlich = (spaltenGilt.wert ?? []).filter(s => !SPALTEN_UEBLICH.includes(s))
  const waehleSpalte = (spalte: Spalte): Promise<unknown> => {
    const bisher = hier.readyAus ?? spaltenGilt.wert ?? []
    const neu = bisher.includes(spalte) ? bisher.filter(s => s !== spalte) : SPALTEN.filter(s => s === spalte || bisher.includes(s))
    return einstellen($, ziel, 'readyAus', neu.join(','))
  }
  // „Board einrichten“ steht nur da, solange nachgesehen ist, dass das Projekt keines hat.
  const projektImBoard = boardProjekt(lokal, ziel)
  const ohneBoard = projektImBoard !== null && (await leseBoards($))[projektImBoard] === false
  const zweigeSatz = projektImBoard !== null && softwareWeg(lokal, projektImBoard) ? (await leseZweigeSaetze($))[projektImBoard] : undefined
  const board: RasterEintrag[] = [
    ...(ohneBoard
      ? [
          feld('board-neu', () => [
            <Text wrap="wrap">{W.board.keins(projektImBoard)}</Text>,
            <Box key="board-einrichten-zeile" gap={ABSTAND.knoepfe}>
              {knopf($, e, 'board-einrichten', 'plus', W.board.einrichten, () => richteBoardEin($, projektImBoard), { variant: 'primary' })}
            </Box>,
          ]),
        ]
      : []),
    feld('board-ready', () => [
      <Select
        key="board-ready-wahl"
        label={W.board.ready}
        options={[
          ...(hoch ? [{ value: ERBT, label: W.einstellungen.erbtVon(readyOben.wert === null ? W.einstellungen.keinWert : W.board.stufe[readyOben.wert]) }] : []),
          ...READY.map(r => ({ value: r, label: W.board.stufe[r] })),
        ]}
        value={hier.ready ?? (hoch ? ERBT : 'herkunft')}
        onSelect={wert => einstellen($, ziel, 'ready', wert === ERBT ? null : wert)}
      />,
      readyGilt.wert !== null && (
        <Text {...klein} wrap="wrap">
          {W.board.satz[readyGilt.wert]}
        </Text>
      ),
      zeileGilt(readyGilt.wert === null ? W.einstellungen.keinWert : W.board.stufe[readyGilt.wert], readyGilt),
    ]),
    feld('board-spalten', () => [
      <Text weight={SCHRIFT.name}>{W.board.spalten}</Text>,
      <Box key="board-spalten-knoepfe" gap={ABSTAND.knoepfe} flexWrap="wrap">
        {SPALTEN.map(s => (
          <Button key={`board-spalte-${s}`} label={s} variant={(spaltenGilt.wert ?? []).includes(s) ? 'primary' : 'secondary'} onPress={() => waehleSpalte(s)} />
        ))}
        {hoch && hier.readyAus !== null && <Button key="board-spalten-oben" label={W.board.wieOben} onPress={() => einstellen($, ziel, 'readyAus', null)} />}
      </Box>,
      ungewoehnlich.length > 0 && zustandsZeile($, e, HINWEIS_STIL, W.board.spaltenWarnung(ungewoehnlich.join(', ')), { schluessel: 'board-spalten-warnung', klein: true, umbrechen: true }),
      zeileGilt((spaltenGilt.wert ?? []).join(', '), spaltenGilt),
    ]),
    feld('board-zweige', () => [
      <Select
        key="board-zweige-wahl"
        label={W.board.zweige}
        options={[
          ...(hoch ? [{ value: ERBT, label: W.einstellungen.erbtVon(zweigeOben.wert === true ? W.board.an : W.board.aus) }] : []),
          { value: 'an', label: W.board.an },
          { value: 'aus', label: W.board.aus },
        ]}
        value={hier.zweigeHochladen === null ? (hoch ? ERBT : 'aus') : jaNein(hier.zweigeHochladen)}
        onSelect={wert => einstellen($, ziel, 'zweigeHochladen', wert === ERBT ? null : wert)}
      />,
      <Text {...klein} wrap="wrap">
        {W.board.zweigeSatz}
      </Text>,
      zweigeSatz !== undefined && projektImBoard !== null && (
        <Text key="board-prueflaeufe" size={SCHRIFT.klein} wrap="wrap">
          {W.board.prueflaeufe(projektImBoard, zweigeSatz)}
        </Text>
      ),
      zeileGilt(zweigeGilt.wert === true ? W.board.an : W.board.aus, zweigeGilt),
    ]),
    ...(hoch
      ? []
      : [
          feld('board-zustaendige', () => (
            <Input
              key="board-zustaendige-namen"
              label={W.board.zustaendige}
              placeholder={W.board.zustaendigeLeer}
              value={werte.board.zustaendige.join(', ')}
              submitLabel={W.profile.speichern}
              onSubmit={neu => einstellenHarness($, 'board.zustaendige', neu.trim())}
            />
          )),
          zahlFeld('board-gleichzeitig', W.board.gleichzeitig, 'board.gleichzeitig', werte.board.gleichzeitig),
          zahlFeld('board-runden', W.board.runden, 'board.runden', werte.board.runden),
        ]),
  ]

  // „Agententypen“: je Typ ein Feld mit Modell und Aufwand.
  const agenten: RasterEintrag[] = AGENTEN.map(typ => {
    const g = geltendAgent(lokal, ziel, typ)
    const obenModell = vonOben<string>(lokal, ziel, x => x.agenten[typ].modell)
    const obenAufwand = vonOben<Aufwand>(lokal, ziel, x => x.agenten[typ].aufwand)
    const mitAufwand = lokal.modelle.find(m => m.wert === g.modell.wert)?.mitAufwand ?? true
    const eigenesModell = hier.agenten[typ].modell
    const eigenerAufwand = hier.agenten[typ].aufwand
    /** Eine Wahl, die für diesen Typ nicht geht, ändert nichts und sagt, warum. */
    const waehleModell = (wert: string): Promise<unknown> => {
      const modell = lokal.modelle.find(m => m.wert === wert)
      const grund = modell?.grund ?? (modell !== undefined && !modell.typen.includes(typ) ? lokal.gesperrt[typ] : undefined)
      return grund === undefined ? einstellen($, ziel, `agenten.${typ}.modell`, wert === ERBT ? null : wert) : setzeMeldung($, grund)
    }
    return feld(`agent-${typ}`, () => [
      <Text weight={SCHRIFT.name}>{W.agent[typ]}</Text>,
      <Select
        key={`agent-${typ}-modell`}
        label={W.einstellungen.modell}
        options={[
          ...(hoch ? [{ value: ERBT, label: W.einstellungen.erbtVon(modellName(obenModell.wert)) }] : []),
          ...lokal.modelle.map(m => ({ value: m.wert, label: m.name })),
        ]}
        value={eigenesModell ?? (hoch ? ERBT : (lokal.modelle[0]?.wert ?? ERBT))}
        onSelect={waehleModell}
      />,
      zeileGilt(modellName(g.modell.wert), g.modell),
      mitAufwand ? (
        <Select
          key={`agent-${typ}-aufwand`}
          label={W.einstellungen.aufwand}
          options={[
            ...(hoch ? [{ value: ERBT, label: W.einstellungen.erbtVon(obenAufwand.wert === null ? W.einstellungen.keinWert : W.aufwand[obenAufwand.wert]) }] : []),
            ...AUFWAENDE.map(a => ({ value: a, label: W.aufwand[a] })),
          ]}
          value={eigenerAufwand ?? (hoch ? ERBT : 'medium')}
          onSelect={wert => einstellen($, ziel, `agenten.${typ}.aufwand`, wert === ERBT ? null : wert)}
        />
      ) : (
        <Text {...klein}>{W.einstellungen.ohneAufwand}</Text>
      ),
      mitAufwand && zeileGilt(g.aufwand.wert === null ? W.einstellungen.keinWert : W.aufwand[g.aufwand.wert], g.aufwand),
      typ === 'orchestrator' && ziel.ebene !== 'sitzung' && (
        <Text {...klein} wrap="wrap">
          {W.einstellungen.orchestratorEigene}
        </Text>
      ),
    ])
  })

  // „Sperren“ (nur Ebene Harness): je Sperre ein Feld mit der Stufe und dem Satz, was sie hält; darunter die Nachfrage beim Abschwächen.
  const wartet = await leseSperreWartet($)
  const sperren: RasterEintrag[] = SPERREN.map(s =>
    feld(`sperre-${s}`, () => [
      <Select key={`sperre-${s}-stufe`} label={W.sperre[s].name} options={STUFEN.map(st => ({ value: st, label: W.stufe[st] }))} value={werte.sperren[s]} onSelect={wert => waehleSperre($, lokal, s, wert as Stufe)} />,
      <Text {...klein} wrap="wrap">
        {W.sperre[s].satz}
      </Text>,
      wartet?.sperre === s && (
        <Box key={`sperre-${s}-nachfrage`} {...WARN_BOX} flexDirection="column" gap={ABSTAND.zeile}>
          <Text wrap="wrap">{`${W.abschwaechen.hinweis} ${W.abschwaechen.aus}`}</Text>
          <Box key={`sperre-${s}-knoepfe`} gap={ABSTAND.knoepfe} flexWrap="wrap">
            {knopf($, e, `sperre-${s}-ja`, 'check', W.abschwaechen.ja, () => bestaetigeSperre($), { variant: 'primary' })}
            {knopf($, e, `sperre-${s}-nein`, 'x', W.abschwaechen.nein, () => setzeSperreWartet($, null))}
          </Box>
        </Box>
      ),
    ]),
  )

  const abschnitt = (key: string, angabe: Parameters<typeof symbolFuer>[0], name: string, raster: string, felder: RasterEintrag[]) => (
    <Box key={key} {...ABSCHNITT_BOX} flexDirection="column" gap={ABSTAND.zeile}>
      {titel($, e, symbolFuer(angabe), name, { schluessel: `${key}-titel`, weight: SCHRIFT.abschnitt })}
      {felder.length === 0 ? <Text dimColor>{W.profile.keinZugang}</Text> : zeichneRaster($, e, raster, innen, MIN_BREITE.feld, felder)}
    </Box>
  )

  return (
    <Box key="einstellungen" flexDirection="column" gap={ABSTAND.block}>
      {zeichneRaster($, e, 'einst-ebene', breite, MIN_BREITE.leiste, ebenenLeiste)}
      {abschnitt('einst-allgemein', 'einstellungen', W.einstellungen.allgemein, 'allgemein-raster', allgemein)}
      {abschnitt('einst-zugaenge', 'profile', W.einstellungen.zugaenge(profil?.name ?? W.einstellungen.keinProfil), 'zugaenge-raster', zugaenge)}
      {abschnitt('einst-board', 'board', W.board.titel, 'board-raster', board)}
      {abschnitt('einst-agenten', 'agenten', W.einstellungen.agenten, 'agenten-raster', agenten)}
      {hoch ? (
        <Text key="einst-sperren-hinweis" {...klein} wrap="wrap">
          {W.einstellungen.nurHarness}
        </Text>
      ) : (
        abschnitt('einst-sperren', 'sperren', W.einstellungen.sperren, 'sperren-raster', sperren)
      )}
    </Box>
  )
}
