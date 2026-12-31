// Der Reiter „Einstellungen“: Arbeitsweg, Zugangs-Profil, Board und je Agententyp Modell und Aufwand gelten auf drei Ebenen, Profil, Projekt und Sitzung; was auf einer Ebene leer bleibt,
// kommt von der Ebene darüber (Owner 17.12.2026: „Es wird immer aus der darüber Ebene gelesen und es ist trotzdem alles variabel für mich.“). Oben der Umschalter „Gilt für: Profil | Projekt |
// Sitzung“ (Owner 18.12.2026: „Umschalter oben (Empfehlung)“), darunter jede Einstellung genau einmal für die gewählte Ebene. Auf jeder Ebene gibt es ein Wahlfeld mit der Liste,
// vorbelegt mit dem Profil, dem Projekt und der Sitzung des offenen Fensters (Owner 18.12.2026: „A, aber mit B als Vorauswahl selbstverständlich!“). Gibt es dort keines, sagt der Reiter das und zeigt keine
// Werte eines anderen. Ein leeres Feld heißt „von oben: …“ und zeigt, was es erbt; darunter steht klein und grau, was gilt und woher. Jede Wahl schreibt sofort `harness einstellung setzen`.
// Aufbau nach dem Raster (raster.tsx; Owner 19.12.2026: „in so einem riesen Fenster wie Sperren, so eine lange Liste, vielleicht nochmal da drinne, das in eigene grau hinterlegte Felder
// nochmal zu legen“): Abschnitte über die ganze Breite, jeder mit Titel, darin die Einstellungen als graue Felder, je nach Breite zu zweit, dritt oder viert nebeneinander. Die Sperren gelten für
// alle Profile und stehen nur auf der Ebene Profil; wer eine der drei Sperren nach außen abschwächt, drückt ein zweites Mal. Die Freigaben (Hauptzweig, live stellen, Datenbank im
// Netz, Kaufen) sind je ein Schalter auf allen drei Ebenen; wer einen anschaltet, drückt ebenfalls ein zweites Mal.
import type { EngineInterface, RenderChildren, RenderInput } from 'claude-code'

import type { Agententyp, Aufwand, Ebene, FreigabeName, Lokal, ModellEinsetzen, Ready, Schwere, Sitzung, Spalte, SperrenName, Stufe, Wahl, Weg } from '../types'
import { zeichneFelder } from './abschnitt-felder'
import { zeichneEintragen } from './abschnitt-projekt'
import { fensterBreite, imAbschnitt, imFeld } from './breite'
import { type Geltend, type Ziel, boardProjekt, eigene, FOLGT_AUTO, geltend, geltendAgent, mitAuto, profilAm, projektDerSitzung, routerMitgeliefert, ZAHL_BEREICH, softwareWeg, vonOben, zielDerWahl } from './erbe'
import { aendern, anmelden, einstellen, einstellenHarness, neuLaden, pruefeBoard } from './harness'
import { andereSitzung, modellTyp } from './modell'
import { langeListen } from './lange-listen'
import { type RasterEintrag, zeichneRaster } from './raster'
import { ABSCHNITT_BOX, ABSTAND, FELD_BOX, HINWEIS_STIL, MIN_BREITE, SCHRIFT, WARN_BOX, dienstStil } from './stil'
import { knopf, symbolFuer, titel, zustandsZeile } from './symbole'
import { W, zeitpunkt, zugangName, zustandsWort } from './woerter'
import { aendereWahl, leseBoards, leseSperreWartet, leseWahl, leseZweigeSaetze, setzeMeldung, setzeSperreWartet } from './zustand'

/** Der Wert eines Auswahlfeldes, der „von oben“ heißt: das Feld ist auf dieser Ebene leer. */
const ERBT = '__erbt__'
/** Der Wert eines Wahlfeldes für Projekt oder Sitzung, solange keines gewählt ist. */
const KEINES = '__keines__'
const EBENEN: readonly Ebene[] = ['profil', 'projekt', 'sitzung']
/** Der direkte Weg braucht eine Karte, die es schon gibt; darum ist er nur für eine Sitzung wählbar, sonst steht er als Etikett an der Karte. */
const WEGE: Record<Ebene, readonly Weg[]> = { profil: ['einfach', 'erweitert', 'software'], projekt: ['einfach', 'erweitert', 'software'], sitzung: ['direkt', 'einfach', 'erweitert', 'software'] }
const READY: readonly Ready[] = ['weg', 'herkunft', 'jeder', 'person']
const SPALTEN: readonly Spalte[] = ['Backlog', 'Ready', 'Building', 'QA', 'Review', 'Blocked', 'Done']
/** Aus diesen Spalten nimmt der Schritt nach Ready nichts Laufendes und nichts Fertiges zurück. */
const SPALTEN_UEBLICH: readonly Spalte[] = ['Backlog', 'Ready', 'Blocked']
const AGENTEN: readonly Agententyp[] = ['orchestrator', 'planer', 'bauer', 'pruefer', 'tester']
const AUFWAENDE: readonly Aufwand[] = ['low', 'medium', 'high', 'xhigh', 'max']
const SCHWEREN: readonly Schwere[] = ['leicht', 'schwer']
const EINSETZEN: readonly ModellEinsetzen[] = ['gestartete', 'alle', 'aus']
const STUFEN: readonly Stufe[] = ['aus', 'hinweis', 'sperre']
const SPERREN: readonly SperrenName[] = ['loeschschutz', 'zugangsdaten', 'datenschutz', 'arbeitsweg']
/** Die drei Sperren nach außen. */
const NACH_AUSSEN: readonly SperrenName[] = ['loeschschutz', 'zugangsdaten', 'datenschutz']
const FREIGABEN: readonly FreigabeName[] = ['nachMain', 'liveStellen', 'datenbankNetz', 'geldZugaenge']

/** Woher ein geltender Wert kommt, als Nachsatz: „hier eingestellt“ oder „vom Profil …“, „vom Projekt …“, „von der Sitzung …“. */
function herkunftText(g: Geltend<unknown>, ziel: Ziel): string {
  if (g.ebene === null) return W.einstellungen.keinWert
  if (g.ebene === ziel.ebene) return W.einstellungen.giltHier
  if (g.ebene === 'profil') return W.herkunft.profil(g.name ?? '')
  return g.ebene === 'projekt' ? W.herkunft.projekt(g.name ?? '') : W.herkunft.sitzung(g.name ?? '')
}

/** Ein Ja-oder-Nein als „ja“/„nein“ der Befehle (`an`/`aus`). */
const jaNein = (wert: boolean): string => (wert ? 'an' : 'aus')

/** Woran man eine andere Sitzung erkennt: ihr Titel, ihre Karte, wenn der Titel sie nicht schon nennt, ihr Projekt, ihr Typ und seit wann es sie gibt. */
export function sitzungsName(s: Sitzung): string {
  const karte = s.karte == null || s.name.includes(`#${s.karte}`) ? null : `#${s.karte}`
  return [s.name, karte, s.projekt, W.agent[s.agententyp], s.seit == null ? null : W.einstellungen.seit(zeitpunkt(s.seit))].filter(Boolean).join(' · ')
}

/** Speichert eine Zahl, die für alle Profile gilt, aber nur eine ganze im erlaubten Bereich; sonst sagt das Fenster, was geht, und nichts ändert sich. */
async function setzeZahl($: EngineInterface, feld: string, name: string, eingabe: string, grenze: { von: number; bis: number } | undefined): Promise<void> {
  const text = eingabe.trim()
  if (grenze !== undefined && (!/^\d+$/.test(text) || Number(text) < grenze.von || Number(text) > grenze.bis)) await setzeMeldung($, W.einstellungen.keineGanzeZahl(text, name, grenze.von, grenze.bis))
  else await einstellenHarness($, feld, text)
}

/** Speichert eine Zahl für super-board auf der Ebene des Ziels; ein leeres Feld nimmt die eigene Wahl zurück. */
async function setzeEbenenZahl($: EngineInterface, ziel: Ziel, feld: keyof typeof ZAHL_BEREICH, name: string, eingabe: string): Promise<void> {
  const text = eingabe.trim()
  const { von, bis } = ZAHL_BEREICH[feld]
  if (text !== '' && (!/^\d+$/.test(text) || Number(text) < von || Number(text) > bis)) await setzeMeldung($, W.einstellungen.keineGanzeZahl(text, name, von, bis))
  else await einstellen($, ziel, feld, text === '' ? null : text)
}

/** Wählt eine Sperre aus; das Abschwächen einer der drei Sperren nach außen wartet auf den zweiten Druck. */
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
  if ('schalter' in wartet) await einstellen($, wartet, wartet.schalter, wartet.wert)
  else await einstellenHarness($, `sperren.${wartet.sperre}`, wartet.stufe)
}

/** Wählt einen Freigabe-Schalter. Geht er damit am Ziel an, auch durch „von oben“, wartet das auf den zweiten Druck. */
async function waehleFreigabe($: EngineInterface, lokal: Lokal, ziel: Ziel, schalter: FreigabeName, wert: string | null): Promise<void> {
  const danach = wert === null ? vonOben<boolean>(lokal, ziel, x => x[schalter]).wert === true : wert === 'an'
  if (danach && geltend<boolean>(lokal, ziel, x => x[schalter]).wert !== true) {
    await setzeSperreWartet($, { schalter, wert, ...ziel })
    return
  }
  await setzeSperreWartet($, null)
  await einstellen($, ziel, schalter, wert)
}

/**
 * Wählt den Arbeitsweg. Ein Projekt, in dem Agenten ein Board abarbeiten, braucht dafür super-board; der Harness richtet es dann ein (lange Frist). Wirft nie.
 */
async function waehleWeg($: EngineInterface, ziel: Ziel, projekt: string | null, wert: string | null): Promise<void> {
  const antwort = await einstellen($, ziel, 'arbeitsweg', wert)
  // Bei „von oben“ nennt der Befehl den Weg, der danach gilt. Auf der Ebene Profil steht in seinem Satz, in welchen Projekten super-board fehlt.
  const gilt = wert ?? (antwort.daten as { wert?: string } | undefined)?.wert
  if (antwort.ok && (gilt === 'erweitert' || gilt === 'software') && ziel.ebene !== 'profil' && projekt !== null) await aendern($, ['software', 'einrichten', '--projekt', projekt], 'softwareSek')
  // Gilt jetzt der Software-Weg, gehört zu „Zweige hochladen“ der Satz zu den Prüfläufen.
  await pruefeBoard($)
}

/** Speichert Modell oder Aufwand eines Agententyps; gilt die Wahl für eine andere Sitzung, sagt der Satz auch, ab wann sie dort gilt. */
async function waehleAgent($: EngineInterface, lokal: Lokal, ziel: Ziel, typ: Agententyp, feld: 'modell' | 'aufwand', wert: string | null): Promise<void> {
  const antwort = await einstellen($, ziel, `agenten.${typ}.${feld}`, wert)
  const dort = andereSitzung(lokal, ziel, typ, feld === 'modell' ? { modell: wert } : {})
  if (antwort.ok && dort !== null) await setzeMeldung($, `${antwort.satz} ${W.einstellungen.abWannDort(dort.name)}`)
}

/** Eine andere Ebene, ein anderes Profil, Projekt oder eine andere Sitzung; ob deren Projekt ein Board hat, wird danach nachgesehen. */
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
  const ziel = zielDerWahl(lokal, wahl)
  const hoch = ziel.ebene !== 'profil'
  const hier = eigene(lokal, ziel)
  const klein = { size: SCHRIFT.klein, dimColor: true } as const
  const breite = fensterBreite(e)
  const innen = imAbschnitt(breite)
  const listen = await langeListen($, e)
  /**
   * Ein Wahlfeld, das immer zeigt, was eingestellt ist: Steht der Wert nicht zur Wahl (die Liste der Modelle fehlt, ein Profil gibt es nicht mehr), bekommt er seine eigene Zeile. Ohne das
   * bliebe das Feld leer oder ließe sich gar nicht zeichnen (Fehler 67 und 92).
   */
  const auswahl = (key: string, label: string, zurWahl: { value: string; label: string }[], wert: string, onSelect: (wert: string) => unknown, name: (wert: string) => string = x => x) =>
    listen.wahl(key, {
      label,
      optionen: zurWahl.some(o => o.value === wert) ? zurWahl : [{ value: wert, label: wert === ERBT ? W.einstellungen.keinWert : name(wert) }, ...zurWahl],
      wert,
      onSelect,
    })

  const wegGilt = geltend<Weg>(lokal, ziel, x => x.arbeitsweg)
  const wegOben = vonOben<Weg>(lokal, ziel, x => x.arbeitsweg)
  const profilGilt = geltend<string>(lokal, ziel, x => x.profil)
  const profilOben = vonOben<string>(lokal, ziel, x => x.profil)
  const profil = profilAm(lokal, ziel)
  const profilName = (id: string | null): string => lokal.profile.find(p => p.id === id)?.name ?? W.einstellungen.keinProfil
  const zielProjekt = ziel.ebene === 'projekt' ? ziel.projekt : ziel.ebene === 'sitzung' ? projektDerSitzung(lokal, ziel.sitzung) : null
  const modellName = (wert: string | null): string => (wert === null ? W.einstellungen.keinWert : (lokal.modelle.find(m => m.wert === wert)?.name ?? wert))

  /** Ein graues Feld des Rasters; `inhalt` bekommt die Zellen in seinem Inneren. */
  const feld = (key: string, inhalt: (platz: number) => RenderChildren): RasterEintrag => ({
    key,
    baue: b => (
      <Box key={key} {...FELD_BOX} flexDirection="column" flexGrow={1} gap={ABSTAND.zeile}>
        {inhalt(imFeld(b))}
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
  const zeileFolgt = (wert: string, g: Geltend<unknown> & { folgt: boolean }) =>
    g.folgt ? (
      <Text {...klein} wrap="wrap">
        {W.einstellungen.folgtAuto(wert, g.ebene === null ? W.einstellungen.autoIstAus : herkunftText(g, ziel))}
      </Text>
    ) : (
      zeileGilt(wert, g)
    )
  /** Was hier oder im Reiter „Harness“ von Hand steht; es kommt unter „Weitere Einstellungen“ nicht noch einmal. */
  const vonHand = new Set(['aktualisierung', 'board.zustaendige', 'modellEinsetzen', ...SPERREN.map(s => `sperren.${s}`)])
  /** Ein Feld für eine Zahl; darunter steht, was hineindarf. */
  const zahlFeld = (key: string, label: string, feldName: string, wert: number, satz?: string) => {
    vonHand.add(feldName)
    const grenze = lokal.grenzen[feldName]
    return feld(key, () => [
      <Input key={`${key}-zahl`} label={label} value={String(wert)} submitLabel={W.profile.speichern} onSubmit={neu => setzeZahl($, feldName, label, neu, grenze)} />,
      satz !== undefined && (
        <Text key={`${key}-satz`} {...klein} wrap="wrap">
          {satz}
        </Text>
      ),
      grenze !== undefined && (
        <Text key={`${key}-bereich`} {...klein} wrap="wrap">
          {W.einstellungen.bereich(grenze.von, grenze.bis)}
        </Text>
      ),
    ])
  }

  // Der Umschalter der Ebene und das Wahlfeld daneben (Profil, Projekt oder Sitzung): zwei schmale Blöcke, die nebeneinander stehen, wenn das Fenster breit genug ist.
  const ebenenLeiste: RasterEintrag[] = [
    {
      key: 'ebenen',
      baue: () => (
        <Box key="ebenen" columnGap={ABSTAND.knoepfe} flexWrap="wrap" alignItems="center">
          <Text dimColor>{W.einstellungen.giltFuer}</Text>
          {EBENEN.map(x => (
            <Button key={`ebene-${x}`} label={W.ebene[x]} variant={wahl.ebene === x ? 'primary' : 'secondary'} onPress={() => waehleZiel($, { ebene: x })} />
          ))}
        </Box>
      ),
    },
  ]
  /** Das Wahlfeld für Profil, Projekt oder Sitzung; es steht nur da, wenn es etwas zu wählen gibt. */
  const zielWahl = (art: 'profil' | 'projekt' | 'sitzung', wert: string, leer: string, zurWahl: { value: string; label: string }[]): void => {
    if (zurWahl.length === 0) return
    ebenenLeiste.push({
      key: `wahl-${art}-block`,
      baue: () =>
        auswahl(`wahl-${art}`, W.ebene[art], [...(wert === '' ? [{ value: KEINES, label: leer }] : []), ...zurWahl], wert === '' ? KEINES : wert, neu =>
          neu === KEINES ? undefined : waehleZiel($, { [art]: neu }),
        ),
    })
  }
  if (ziel.ebene === 'profil') zielWahl('profil', ziel.profil ?? '', W.einstellungen.profilWaehlen, lokal.profile.map(p => ({ value: p.id, label: p.name })))
  if (ziel.ebene === 'projekt') zielWahl('projekt', ziel.projekt, W.einstellungen.projektWaehlen, lokal.projekte.map(p => ({ value: p.id, label: p.name })))
  if (ziel.ebene === 'sitzung') zielWahl('sitzung', ziel.sitzung, W.einstellungen.sitzungWaehlen, lokal.sitzungen.map(s => ({ value: s.id, label: sitzungsName(s) })))
  const umschalter = zeichneRaster($, e, 'einst-ebene', breite, MIN_BREITE.leiste, ebenenLeiste)
  const eintragen = ziel.ebene === 'projekt' && (await zeichneEintragen($, e, lokal))

  // Ohne Projekt oder Sitzung gibt es auf dieser Ebene nichts einzustellen; dann steht da, was fehlt, statt der Werte von irgendetwas anderem.
  const fehlt =
    ziel.ebene === 'projekt' && ziel.projekt === ''
      ? lokal.projekte.length === 0
        ? W.einstellungen.ohneProjekt
        : W.einstellungen.projektFehlt
      : ziel.ebene === 'sitzung' && ziel.sitzung === ''
        ? W.einstellungen.sitzungFehlt
        : null
  if (fehlt !== null) {
    return (
      <Box key="einstellungen" flexDirection="column" gap={ABSTAND.block}>
        {umschalter}
        <Text key="einst-fehlt" wrap="wrap">
          {fehlt}
        </Text>
        {eintragen}
      </Box>
    )
  }

  // „Allgemein“: Arbeitsweg, Zugangs-Profil und Antwortform auf jeder Ebene, die Schwellen der Erinnerungen nur auf der Ebene Profil.
  const formGilt = geltend<boolean>(lokal, ziel, x => x.antwortform)
  const formOben = vonOben<boolean>(lokal, ziel, x => x.antwortform)
  const meldungGilt = geltend<boolean>(lokal, ziel, x => x.rueckmeldung)
  const meldungOben = vonOben<boolean>(lokal, ziel, x => x.rueckmeldung)
  const karteGilt = geltend<boolean>(lokal, ziel, x => x.karteLesen)
  const karteOben = vonOben<boolean>(lokal, ziel, x => x.karteLesen)
  const agentenGilt = geltend<boolean>(lokal, ziel, x => x.subagenten)
  const agentenOben = vonOben<boolean>(lokal, ziel, x => x.subagenten)
  const uhrGilt = geltend<number>(lokal, ziel, x => x.uhrMinuten)
  const uhrOben = vonOben<number>(lokal, ziel, x => x.uhrMinuten)
  const uhrWort = (wert: number | null): string => (wert === null ? W.einstellungen.keinWert : String(wert))
  /** Eine Zahl je Ebene: Feld, Erklärsatz und was hier gilt. */
  const ebenenZahlFeld = (name: 'stillMinuten' | 'anstoesse', wort: string, satz: string) => {
    const gilt = geltend<number>(lokal, ziel, x => x[name])
    const oben = vonOben<number>(lokal, ziel, x => x[name])
    return feld(`einst-${name}`, () => [
      <Input
        key={`einst-${name}-zahl`}
        label={wort}
        placeholder={hoch ? W.einstellungen.erbtVon(uhrWort(oben.wert)) : ''}
        value={hier[name] == null ? '' : String(hier[name])}
        submitLabel={W.profile.speichern}
        onSubmit={neu => setzeEbenenZahl($, ziel, name, wort, neu)}
      />,
      <Text {...klein} wrap="wrap">
        {satz}
      </Text>,
      zeileGilt(uhrWort(gilt.wert), gilt),
    ])
  }
  const autoGilt = geltend<boolean>(lokal, ziel, x => x.autoModus)
  const autoOben = vonOben<boolean>(lokal, ziel, x => x.autoModus)
  const schalterWort = (wert: boolean): string => (wert ? W.board.an : W.board.aus)
  const nachReady = mitAuto<Ready>(lokal, ziel, x => x.ready, FOLGT_AUTO.ready)
  /** Ein Ja-oder-Nein, das ohne eigene Wahl dem Auto-Modus folgt. */
  const autoFolger = (name: 'fragenSelbst' | 'archivierenSelbst') => {
    const gilt = mitAuto<boolean>(lokal, ziel, x => x[name], FOLGT_AUTO[name])
    const oben = vonOben<boolean>(lokal, ziel, x => x[name])
    const eigen = hier[name] ?? null
    return feld(`einst-${name}`, () => [
      auswahl(
        `einst-${name}-wahl`,
        W.einstellungen[name],
        [
          { value: ERBT, label: oben.wert === null ? W.einstellungen.wieAuto(schalterWort(FOLGT_AUTO[name][autoGilt.wert === true ? 0 : 1])) : W.einstellungen.erbtVon(schalterWort(oben.wert)) },
          { value: 'an', label: W.board.an },
          { value: 'aus', label: W.board.aus },
        ],
        eigen === null ? ERBT : jaNein(eigen),
        wert => einstellen($, ziel, name, wert === ERBT ? null : wert),
      ),
      <Text {...klein} wrap="wrap">
        {W.einstellungen[`${name}Satz`]}
      </Text>,
      zeileFolgt(schalterWort(gilt.wert), gilt),
    ])
  }
  const allgemein: RasterEintrag[] = [
    feld('einst-arbeitsweg', () => [
      auswahl(
        'einst-arbeitsweg-wahl',
        W.einstellungen.arbeitsweg,
        [
          ...(hoch ? [{ value: ERBT, label: W.einstellungen.erbtVon(wegOben.wert === null ? W.einstellungen.keinWert : W.weg[wegOben.wert]) }] : []),
          ...WEGE[ziel.ebene].map(w => ({ value: w, label: W.weg[w] })),
        ],
        hier.arbeitsweg ?? ERBT,
        wert => waehleWeg($, ziel, zielProjekt, wert === ERBT ? null : wert),
      ),
      zeileGilt(wegGilt.wert === null ? W.einstellungen.keinWert : W.weg[wegGilt.wert], wegGilt),
    ]),
    feld('einst-profil', () => [
      auswahl(
        'einst-profil-wahl',
        hoch ? W.einstellungen.profil : W.einstellungen.standardProfil,
        [
          { value: ERBT, label: hoch ? W.einstellungen.erbtVon(profilName(profilOben.wert)) : W.einstellungen.keinProfil },
          ...lokal.profile.map(p => ({ value: p.id, label: p.name })),
        ],
        hier.profil ?? ERBT,
        wert => einstellen($, ziel, 'profil', wert === ERBT ? null : wert),
      ),
      zeileGilt(profilName(profilGilt.wert), profilGilt),
      <Text {...klein} wrap="wrap">
        {W.einstellungen.profilAbWann}
      </Text>,
    ]),
    feld('einst-autoModus', () => [
      auswahl(
        'einst-autoModus-wahl',
        W.einstellungen.autoModus,
        [
          ...(hoch ? [{ value: ERBT, label: W.einstellungen.erbtVon(schalterWort(autoOben.wert === true)) }] : []),
          { value: 'an', label: W.board.an },
          { value: 'aus', label: W.board.aus },
        ],
        hier.autoModus == null ? ERBT : jaNein(hier.autoModus),
        wert => einstellen($, ziel, 'autoModus', wert === ERBT ? null : wert),
      ),
      <Text {...klein} wrap="wrap">
        {W.einstellungen.autoModusSatz}
      </Text>,
      zeileGilt(schalterWort(autoGilt.wert === true), autoGilt),
      <Text {...klein} wrap="wrap">
        {W.einstellungen.nachReady(nachReady.folgt ? W.einstellungen.folgtAuto(W.board.stufe[nachReady.wert], nachReady.ebene === null ? W.einstellungen.autoIstAus : herkunftText(nachReady, ziel)) : W.einstellungen.gilt(W.board.stufe[nachReady.wert], herkunftText(nachReady, ziel)))}
      </Text>,
    ]),
    autoFolger('fragenSelbst'),
    autoFolger('archivierenSelbst'),
    feld('einst-antwortform', () => [
      auswahl(
        'einst-antwortform-wahl',
        W.einstellungen.antwortform,
        [
          ...(hoch ? [{ value: ERBT, label: W.einstellungen.erbtVon(formOben.wert === true ? W.board.an : W.board.aus) }] : []),
          { value: 'an', label: W.board.an },
          { value: 'aus', label: W.board.aus },
        ],
        hier.antwortform === null ? ERBT : jaNein(hier.antwortform),
        wert => einstellen($, ziel, 'antwortform', wert === ERBT ? null : wert),
      ),
      <Text {...klein} wrap="wrap">
        {W.einstellungen.antwortformSatz}
      </Text>,
      zeileGilt(formGilt.wert === true ? W.board.an : W.board.aus, formGilt),
    ]),
    feld('einst-karteLesen', () => [
      auswahl(
        'einst-karteLesen-wahl',
        W.einstellungen.karteLesen,
        [
          ...(hoch ? [{ value: ERBT, label: W.einstellungen.erbtVon(karteOben.wert === true ? W.board.an : W.board.aus) }] : []),
          { value: 'an', label: W.board.an },
          { value: 'aus', label: W.board.aus },
        ],
        (hier.karteLesen ?? null) === null ? ERBT : jaNein(hier.karteLesen),
        wert => einstellen($, ziel, 'karteLesen', wert === ERBT ? null : wert),
      ),
      <Text {...klein} wrap="wrap">
        {W.einstellungen.karteLesenSatz}
      </Text>,
      zeileGilt(karteGilt.wert === true ? W.board.an : W.board.aus, karteGilt),
    ]),
    feld('einst-subagenten', () => [
      auswahl(
        'einst-subagenten-wahl',
        W.einstellungen.subagenten,
        [
          ...(hoch ? [{ value: ERBT, label: W.einstellungen.erbtVon(agentenOben.wert === true ? W.board.an : W.board.aus) }] : []),
          { value: 'an', label: W.board.an },
          { value: 'aus', label: W.board.aus },
        ],
        hier.subagenten === null ? ERBT : jaNein(hier.subagenten),
        wert => einstellen($, ziel, 'subagenten', wert === ERBT ? null : wert),
      ),
      <Text {...klein} wrap="wrap">
        {W.einstellungen.subagentenSatz}
      </Text>,
      zeileGilt(agentenGilt.wert === true ? W.board.an : W.board.aus, agentenGilt),
    ]),
    feld('einst-uhr', () => [
      <Input
        key="einst-uhr-zahl"
        label={W.einstellungen.uhr}
        placeholder={hoch ? W.einstellungen.erbtVon(uhrWort(uhrOben.wert)) : ''}
        value={hier.uhrMinuten == null ? '' : String(hier.uhrMinuten)}
        submitLabel={W.profile.speichern}
        onSubmit={neu => setzeEbenenZahl($, ziel, 'uhrMinuten', W.einstellungen.uhr, neu)}
      />,
      <Text {...klein} wrap="wrap">
        {W.einstellungen.uhrSatz}
      </Text>,
      zeileGilt(uhrWort(uhrGilt.wert), uhrGilt),
    ]),
    ebenenZahlFeld('stillMinuten', W.einstellungen.still, W.einstellungen.stillSatz),
    ebenenZahlFeld('anstoesse', W.einstellungen.anstoesse, W.einstellungen.anstoesseSatz),
    feld('einst-rueckmeldung', () => [
      auswahl(
        'einst-rueckmeldung-wahl',
        W.einstellungen.rueckmeldung,
        [
          ...(hoch ? [{ value: ERBT, label: W.einstellungen.erbtVon(meldungOben.wert === true ? W.board.an : W.board.aus) }] : []),
          { value: 'an', label: W.board.an },
          { value: 'aus', label: W.board.aus },
        ],
        hier.rueckmeldung === null ? ERBT : jaNein(hier.rueckmeldung),
        wert => einstellen($, ziel, 'rueckmeldung', wert === ERBT ? null : wert),
      ),
      <Text {...klein} wrap="wrap">
        {W.einstellungen.rueckmeldungSatz}
      </Text>,
      zeileGilt(meldungGilt.wert === true ? W.board.an : W.board.aus, meldungGilt),
    ]),
    ...(hoch
      ? []
      : [
          zahlFeld('einst-dateien', W.einstellungen.erinnernDateien, 'hinweise.dateien', werte.hinweise.dateien),
          zahlFeld('einst-minuten', W.einstellungen.erinnernMinuten, 'hinweise.minuten', werte.hinweise.minuten),
          zahlFeld('einst-warntage', W.einstellungen.warnTage, 'anmeldungWarnTage', werte.anmeldungWarnTage),
          zahlFeld('einst-untergrenze', W.einstellungen.untergrenze, 'untergrenzeGb', werte.untergrenzeGb),
        ]),
  ]

  // „Zugänge“: die Zugänge des geltenden Profils, je Zugang ein Feld (Name, Konto, Zustand, bei Bedarf der Anmelden-Knopf).
  const zugaenge = listen.anfang('einst-zugaenge', Object.entries(profil?.dienste ?? {}), innen)
  const zugangsFelder: RasterEintrag[] = zugaenge.gezeigte.map(([d, z]) =>
    feld(`profil-dienst-${d}`, platz => [
      <Text weight={SCHRIFT.name}>{zugangName(d, lokal.zugaenge)}</Text>,
      <Text wrap="wrap">{z.konto ?? W.keinKonto}</Text>,
      zustandsZeile($, e, dienstStil(z), zustandsWort(z), { schluessel: `profil-dienst-${d}-zustand`, klein: true }),
      z.grund != null && z.grund !== '' && (
        <Text key={`profil-dienst-${d}-grund`} {...klein} wrap="wrap">
          {W.profile.grund(z.grund)}
        </Text>
      ),
      z.anmelden === 'claude' && (
        <Text {...klein} wrap="wrap">
          {W.profile.verwaltetClaude}
        </Text>
      ),
      z.zustand !== 'angemeldet' && (z.anmelden === 'harness' || z.anmelden === 'anleitung') && profil !== null && (
        <Box key={`profil-anmelden-zeile-${d}`} columnGap={ABSTAND.knoepfe}>
          {knopf($, e, `profil-anmelden-${d}`, 'log-in', W.profile.anmelden, () => anmelden($, d, { konto: z.konto, profil: profil.id }), { platz })}
        </Box>
      ),
    ]),
  )

  // „Board“: wer nach Ready zieht, aus welchen Spalten, das Ja zum Hochladen von Zweigen und, für alle Profile, die Zahlen des Boards.
  const readyGilt = mitAuto<Ready>(lokal, ziel, x => x.ready, FOLGT_AUTO.ready)
  const readyOben = vonOben<Ready>(lokal, ziel, x => x.ready)
  const spaltenGilt = geltend<Spalte[]>(lokal, ziel, x => x.readyAus)
  const zweigeGilt = geltend<boolean>(lokal, ziel, x => x.zweigeHochladen)
  const zweigeOben = vonOben<boolean>(lokal, ziel, x => x.zweigeHochladen)
  const rootworkGilt = geltend<boolean>(lokal, ziel, x => x.kartenInRootwork)
  const rootworkOben = vonOben<boolean>(lokal, ziel, x => x.kartenInRootwork)
  const ungewoehnlich = (spaltenGilt.wert ?? []).filter(s => !SPALTEN_UEBLICH.includes(s))
  const waehleSpalte = (spalte: Spalte): Promise<unknown> => {
    const bisher = hier.readyAus ?? spaltenGilt.wert ?? []
    const neu = bisher.includes(spalte) ? bisher.filter(s => s !== spalte) : SPALTEN.filter(s => s === spalte || bisher.includes(s))
    return neu.length === 0 ? setzeMeldung($, W.board.letzteSpalte) : einstellen($, ziel, 'readyAus', neu.join(','))
  }
  // „Board einrichten“ steht nur da, solange nachgesehen ist, dass das Projekt keines hat.
  const projektImBoard = boardProjekt(lokal, ziel)
  const ohneBoard = projektImBoard !== null && (await leseBoards($))[projektImBoard] === false
  const zweigeSatz = projektImBoard !== null && softwareWeg(lokal, ziel) ? (await leseZweigeSaetze($))[projektImBoard] : undefined
  /** Eine Auswahl für super-board, wie die Freigaben: auf Projekt und Sitzung auch „von oben“. */
  const superBoardWahl = (name: 'laufart' | 'gegenpruefung'): RasterEintrag => {
    const worte = W.board.wahl[name]
    const werte: Record<string, string> = worte.werte
    const gilt = geltend<string>(lokal, ziel, x => x[name])
    const oben = vonOben<string>(lokal, ziel, x => x[name])
    const wort = (wert: string | null): string => (wert === null ? W.einstellungen.keinWert : werte[wert]!)
    return feld(`board-${name}`, () => [
      auswahl(
        `board-${name}-wahl`,
        worte.name,
        [...(hoch ? [{ value: ERBT, label: W.einstellungen.erbtVon(wort(oben.wert)) }] : []), ...Object.entries(werte).map(([value, label]) => ({ value, label }))],
        hier[name] ?? ERBT,
        wert => einstellen($, ziel, name, wert === ERBT ? null : wert),
      ),
      <Text {...klein} wrap="wrap">
        {worte.satz}
      </Text>,
      zeileGilt(wort(gilt.wert), gilt),
    ])
  }
  /** Eine Zahl für super-board; ein leeres Feld heißt von oben. */
  const superBoardZahl = (name: 'volumenGrenze' | 'pruefSchwelle'): RasterEintrag => {
    const worte = W.board.zahl[name]
    const gilt = geltend<number>(lokal, ziel, x => x[name])
    const oben = vonOben<number>(lokal, ziel, x => x[name])
    const wort = (wert: number | null): string => (wert === null ? W.einstellungen.keinWert : String(wert))
    const eigene = hier[name] ?? null
    return feld(`board-${name}`, () => [
      <Input
        key={`board-${name}-zahl`}
        label={worte.name}
        placeholder={hoch ? W.einstellungen.erbtVon(wort(oben.wert)) : ''}
        value={eigene === null ? '' : String(eigene)}
        submitLabel={W.profile.speichern}
        onSubmit={neu => setzeEbenenZahl($, ziel, name, worte.name, neu)}
      />,
      <Text {...klein} wrap="wrap">
        {worte.satz}
      </Text>,
      zeileGilt(wort(gilt.wert), gilt),
    ])
  }
  const board: RasterEintrag[] = [
    ...(ohneBoard
      ? [
          feld('board-neu', platz => [
            <Text wrap="wrap">{W.board.keins(projektImBoard)}</Text>,
            <Box key="board-einrichten-reihe" columnGap={ABSTAND.knoepfe}>
              {knopf($, e, 'board-einrichten', 'plus', W.board.einrichten, () => richteBoardEin($, projektImBoard), { platz, variant: 'primary' })}
            </Box>,
          ]),
        ]
      : []),
    feld('board-ready', () => [
      auswahl(
        'board-ready-wahl',
        W.board.ready,
        [
          { value: ERBT, label: readyOben.wert === null ? W.einstellungen.wieAuto(W.board.stufe[FOLGT_AUTO.ready[autoGilt.wert === true ? 0 : 1]]) : W.einstellungen.erbtVon(W.board.stufe[readyOben.wert]) },
          ...READY.map(r => ({ value: r, label: W.board.stufe[r] })),
        ],
        hier.ready ?? ERBT,
        wert => einstellen($, ziel, 'ready', wert === ERBT ? null : wert),
      ),
      <Text {...klein} wrap="wrap">
        {W.board.satz[readyGilt.wert]}
      </Text>,
      zeileFolgt(W.board.stufe[readyGilt.wert], readyGilt),
    ]),
    feld('board-spalten', () => [
      <Text weight={SCHRIFT.name} wrap="wrap">
        {W.board.spalten}
      </Text>,
      <Box key="board-spalten-knoepfe" columnGap={ABSTAND.knoepfe} flexWrap="wrap">
        {SPALTEN.map(s => (
          <Button key={`board-spalte-${s}`} label={s} variant={(spaltenGilt.wert ?? []).includes(s) ? 'primary' : 'secondary'} onPress={() => waehleSpalte(s)} />
        ))}
        {hoch && hier.readyAus !== null && <Button key="board-spalten-oben" label={W.board.wieOben} onPress={() => einstellen($, ziel, 'readyAus', null)} />}
      </Box>,
      ungewoehnlich.length > 0 && zustandsZeile($, e, HINWEIS_STIL, W.board.spaltenWarnung(ungewoehnlich.join(', ')), { schluessel: 'board-spalten-warnung', klein: true, umbrechen: true }),
      zeileGilt((spaltenGilt.wert ?? []).join(', '), spaltenGilt),
    ]),
    feld('board-zweige', () => [
      auswahl(
        'board-zweige-wahl',
        W.board.zweige,
        [
          ...(hoch ? [{ value: ERBT, label: W.einstellungen.erbtVon(zweigeOben.wert === true ? W.board.an : W.board.aus) }] : []),
          { value: 'an', label: W.board.an },
          { value: 'aus', label: W.board.aus },
        ],
        hier.zweigeHochladen === null ? ERBT : jaNein(hier.zweigeHochladen),
        wert => einstellen($, ziel, 'zweigeHochladen', wert === ERBT ? null : wert),
      ),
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
    feld('board-rootwork', () => [
      auswahl(
        'board-rootwork-wahl',
        W.board.rootwork,
        [
          ...(hoch ? [{ value: ERBT, label: W.einstellungen.erbtVon(rootworkOben.wert === true ? W.board.an : W.board.aus) }] : []),
          { value: 'an', label: W.board.an },
          { value: 'aus', label: W.board.aus },
        ],
        hier.kartenInRootwork === null ? ERBT : jaNein(hier.kartenInRootwork),
        wert => einstellen($, ziel, 'kartenInRootwork', wert === ERBT ? null : wert),
      ),
      <Text {...klein} wrap="wrap">
        {W.board.rootworkSatz}
      </Text>,
      zeileGilt(rootworkGilt.wert === true ? W.board.an : W.board.aus, rootworkGilt),
    ]),
    superBoardWahl('laufart'),
    superBoardZahl('volumenGrenze'),
    superBoardWahl('gegenpruefung'),
    superBoardZahl('pruefSchwelle'),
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
          zahlFeld('board-runden', W.board.runden, 'board.runden', werte.board.runden, W.board.rundenSatz),
        ]),
  ]

  // „Agententypen“: wo diese Modelle gelten (nur auf der Ebene Profil wählbar), dann je Typ ein Feld mit Modell und Aufwand; der Bauer hat dazu ein Modell für leichte und eines für schwere Karten.
  const modelle = lokal.modelle.map(m => ({ value: m.wert, label: m.name }))
  // Der Typ, als der die gewählte Sitzung selbst läuft: Ohne eigene Wahl gilt für sie, was in Claude gewählt ist (hooks/modell.ts).
  const selbst = ziel.ebene === 'sitzung' && werte.modellEinsetzen !== 'alle' ? modellTyp(lokal.sitzungen.find(s => s.id === ziel.sitzung)?.agententyp ?? 'orchestrator') : null
  const zeileSelbst = (
    <Text {...klein} wrap="wrap">
      {W.einstellungen.giltClaude}
    </Text>
  )
  // Der Model Router steht beim Bauer. Ohne Wahl auf einer Ebene gilt der mitgelieferte Wert des Weges, der am Ziel eingestellt ist; er wird als mitgeliefert angezeigt.
  const routerEigen = hier.modelRouter ?? null
  const routerGilt = geltend<boolean>(lokal, ziel, x => x.modelRouter)
  const routerOben = vonOben<boolean>(lokal, ziel, x => x.modelRouter)
  const routerWeg = geltend<Weg>(lokal, ziel, x => x.arbeitsweg).wert
  const anOderAus = (wert: boolean): string => (wert ? W.board.an : W.board.aus)
  const mitgeliefert = W.einstellungen.routerMitgeliefert(anOderAus(routerMitgeliefert(routerWeg)), routerWeg === null ? W.einstellungen.keinWert : W.weg[routerWeg])
  const routerFeld = () => [
    auswahl(
      'bauer-router-wahl',
      W.einstellungen.router,
      [
        { value: ERBT, label: routerOben.wert === null ? mitgeliefert : W.einstellungen.erbtVon(anOderAus(routerOben.wert)) },
        { value: 'an', label: W.board.an },
        { value: 'aus', label: W.board.aus },
      ],
      routerEigen === null ? ERBT : jaNein(routerEigen),
      wert => einstellen($, ziel, 'modelRouter', wert === ERBT ? null : wert),
    ),
    <Text key="bauer-router-satz" {...klein} wrap="wrap">
      {W.einstellungen.routerSatz}
    </Text>,
    routerGilt.wert === null ? (
      <Text key="bauer-router-gilt" {...klein} wrap="wrap">
        {mitgeliefert}
      </Text>
    ) : (
      zeileGilt(anOderAus(routerGilt.wert), routerGilt)
    ),
  ]
  const typen: RasterEintrag[] = AGENTEN.map(typ => {
    const g = geltendAgent(lokal, ziel, typ)
    const obenModell = vonOben<string>(lokal, ziel, x => x.agenten[typ].modell)
    const obenAufwand = vonOben<Aufwand>(lokal, ziel, x => x.agenten[typ].aufwand)
    const mitAufwand = lokal.modelle.find(m => m.wert === g.modell.wert)?.mitAufwand ?? true
    const eigenesModell = hier.agenten[typ].modell
    const eigenerAufwand = hier.agenten[typ].aufwand
    /** Ein Wahlfeld für ein Modell. Eine Wahl, die für diesen Typ nicht geht, ändert nichts und sagt, warum. */
    const modellWahl = (feldName: 'modell' | Schwere, label: string, eigenes: string | null | undefined, oben: string | null) =>
      auswahl(
        `agent-${typ}-${feldName}`,
        label,
        [...(hoch ? [{ value: ERBT, label: W.einstellungen.erbtVon(modellName(oben)) }] : []), ...modelle],
        eigenes ?? ERBT,
        wert => {
          const modell = lokal.modelle.find(m => m.wert === wert)
          const grund = modell?.grund ?? (modell !== undefined && !modell.typen.includes(typ) ? lokal.gesperrt[typ] : undefined)
          if (grund !== undefined) return setzeMeldung($, grund)
          const neu = wert === ERBT ? null : wert
          return feldName === 'modell' ? waehleAgent($, lokal, ziel, typ, 'modell', neu) : einstellen($, ziel, `agenten.${typ}.${feldName}`, neu)
        },
        modellName,
      )
    return feld(`agent-${typ}`, () => [
      <Text weight={SCHRIFT.name}>{W.agent[typ]}</Text>,
      modellWahl('modell', W.einstellungen.modell, eigenesModell, obenModell.wert),
      typ === selbst && eigenesModell == null ? zeileSelbst : zeileGilt(modellName(g.modell.wert), g.modell),
      ...(typ === 'bauer' ? routerFeld() : []),
      ...(typ === 'bauer'
        ? SCHWEREN.flatMap(schwere => {
            const gilt = geltendAgent(lokal, ziel, typ, schwere).modell
            return [
              modellWahl(schwere, W.einstellungen.modellSchwere[schwere], hier.agenten.bauer[schwere], vonOben<string>(lokal, ziel, x => x.agenten.bauer[schwere]).wert),
              zeileGilt(modellName(gilt.wert), gilt),
            ]
          })
        : []),
      mitAufwand ? (
        auswahl(
          `agent-${typ}-aufwand`,
          W.einstellungen.aufwand,
          [
            ...(hoch ? [{ value: ERBT, label: W.einstellungen.erbtVon(obenAufwand.wert === null ? W.einstellungen.keinWert : W.aufwand[obenAufwand.wert]) }] : []),
            ...AUFWAENDE.map(a => ({ value: a, label: W.aufwand[a] })),
          ],
          eigenerAufwand ?? ERBT,
          wert => waehleAgent($, lokal, ziel, typ, 'aufwand', wert === ERBT ? null : wert),
        )
      ) : (
        <Text {...klein}>{W.einstellungen.ohneAufwand}</Text>
      ),
      mitAufwand && (typ === selbst && eigenerAufwand == null ? zeileSelbst : zeileGilt(g.aufwand.wert === null ? W.einstellungen.keinWert : W.aufwand[g.aufwand.wert], g.aufwand)),
    ])
  })
  const agenten: RasterEintrag[] = [
    feld('agenten-einsatz', () => [
      hoch ? (
        <Text key="agenten-einsatz-name" weight={SCHRIFT.name} wrap="wrap">
          {`${W.einstellungen.einsetzen} ${W.einstellungen.einsatz[werte.modellEinsetzen]}.`}
        </Text>
      ) : (
        auswahl('agenten-einsatz-wahl', W.einstellungen.einsetzen, EINSETZEN.map(x => ({ value: x, label: W.einstellungen.einsatz[x] })), werte.modellEinsetzen, wert => einstellenHarness($, 'modellEinsetzen', wert))
      ),
      <Text key="agenten-einsatz-satz" {...klein} wrap="wrap">
        {W.einstellungen.einsatzSatz[werte.modellEinsetzen]}
      </Text>,
      <Text key="agenten-eigene" {...klein} wrap="wrap">
        {W.einstellungen.eigeneModelle}
      </Text>,
    ]),
    ...(lokal.modelle.length > 0
      ? []
      : [
          feld('agenten-ohne-modelle', platz => [
            zustandsZeile($, e, HINWEIS_STIL, W.einstellungen.ohneModelle, { schluessel: 'agenten-ohne-modelle-satz', umbrechen: true }),
            <Box key="agenten-neu-laden-reihe" columnGap={ABSTAND.knoepfe}>
              {knopf($, e, 'agenten-neu-laden', 'refresh-cw', W.leiste.neuLaden, () => neuLaden($), { platz })}
            </Box>,
          ]),
        ]),
    ...typen,
  ]

  // „Sperren“ (nur Ebene Profil): je Sperre ein Feld mit der Stufe und dem Satz, was sie hält; darunter die Nachfrage beim Abschwächen.
  const wartet = await leseSperreWartet($)
  /** Die Nachfrage unter dem Feld, dessen Wahl wartet. */
  const nachfrage = (key: string, hinweis: string, platz: number) => (
    <Box key={`${key}-nachfrage`} {...WARN_BOX} flexDirection="column" gap={ABSTAND.zeile}>
      <Text wrap="wrap">{hinweis}</Text>
      <Box key={`${key}-knoepfe`} columnGap={ABSTAND.knoepfe} flexWrap="wrap">
        {knopf($, e, `${key}-ja`, 'check', W.abschwaechen.ja, () => bestaetigeSperre($), { platz: imAbschnitt(platz), variant: 'primary' })}
        {knopf($, e, `${key}-nein`, 'x', W.abschwaechen.nein, () => setzeSperreWartet($, null), { platz: imAbschnitt(platz) })}
      </Box>
    </Box>
  )
  // „Freigaben“ (jede Ebene): je Handlung ein Schalter. Wartet eine Wahl, steht die Nachfrage nur am Ziel, für das sie getroffen wurde.
  const freigaben: RasterEintrag[] = FREIGABEN.map(name => {
    const gilt = geltend<boolean>(lokal, ziel, x => x[name])
    const oben = vonOben<boolean>(lokal, ziel, x => x[name])
    const anAus = (wert: boolean | null): string => (wert === true ? W.board.an : W.board.aus)
    const eigenes = hier[name] ?? null
    return feld(`freigabe-${name}`, platz => [
      auswahl(
        `freigabe-${name}-wahl`,
        W.freigaben.schalter[name].name,
        [...(hoch ? [{ value: ERBT, label: W.einstellungen.erbtVon(anAus(oben.wert)) }] : []), { value: 'an', label: W.board.an }, { value: 'aus', label: W.board.aus }],
        eigenes === null ? ERBT : jaNein(eigenes),
        wert => waehleFreigabe($, lokal, ziel, name, wert === ERBT ? null : wert),
      ),
      <Text {...klein} wrap="wrap">
        {W.freigaben.schalter[name].satz}
      </Text>,
      zeileGilt(anAus(gilt.wert), gilt),
      wartet !== null && 'schalter' in wartet && wartet.schalter === name && wartet.ebene === ziel.ebene && wartet.projekt === ziel.projekt && wartet.sitzung === ziel.sitzung && (ziel.ebene !== 'profil' || wartet.profil === ziel.profil) &&
        nachfrage(`freigabe-${name}`, W.freigaben.satz, platz),
    ])
  })
  const sperren: RasterEintrag[] = SPERREN.map(s =>
    feld(`sperre-${s}`, platz => [
      <Select key={`sperre-${s}-stufe`} label={W.sperre[s].name} options={STUFEN.map(st => ({ value: st, label: W.stufe[st] }))} value={werte.sperren[s]} onSelect={wert => waehleSperre($, lokal, s, wert as Stufe)} />,
      <Text {...klein} wrap="wrap">
        {W.sperre[s].satz}
      </Text>,
      wartet !== null && 'sperre' in wartet && wartet.sperre === s && nachfrage(`sperre-${s}`, `${W.abschwaechen.hinweis} ${W.abschwaechen.aus}`, platz),
    ]),
  )

  const abschnitt = (key: string, angabe: Parameters<typeof symbolFuer>[0], name: string, raster: string, felder: RasterEintrag[], mehr: JSX.Element | false = false) => (
    <Box key={key} {...ABSCHNITT_BOX} flexDirection="column" gap={ABSTAND.zeile}>
      {titel($, e, symbolFuer(angabe), name, { schluessel: `${key}-titel`, weight: SCHRIFT.abschnitt })}
      {felder.length === 0 ? (
        <Text dimColor wrap="wrap">
          {W.profile.keinZugang}
        </Text>
      ) : (
        zeichneRaster($, e, raster, innen, MIN_BREITE.feld, felder)
      )}
      {mehr}
    </Box>
  )

  return (
    <Box key="einstellungen" flexDirection="column" gap={ABSTAND.block}>
      {umschalter}
      {!hoch && lokal.profile.length > 1 && (
        <Text key="einst-alle-profile" {...klein} wrap="wrap">
          {W.einstellungen.alleProfile}
        </Text>
      )}
      {abschnitt('einst-allgemein', 'einstellungen', W.einstellungen.allgemein, 'allgemein-raster', allgemein)}
      {abschnitt('einst-zugaenge', 'profile', W.einstellungen.zugaenge(profil?.name ?? W.einstellungen.keinProfil), 'zugaenge-raster', zugangsFelder, zugaenge.mehr)}
      {abschnitt('einst-board', 'board', W.board.titel, 'board-raster', board)}
      {abschnitt('einst-agenten', 'agenten', W.einstellungen.agenten, 'agenten-raster', agenten)}
      {abschnitt('einst-freigaben', 'sperren', W.freigaben.titel, 'freigaben-raster', freigaben)}
      {hoch ? (
        <Text key="einst-sperren-hinweis" {...klein} wrap="wrap">
          {W.einstellungen.nurProfil}
        </Text>
      ) : (
        abschnitt('einst-sperren', 'sperren', W.einstellungen.sperren, 'sperren-raster', sperren)
      )}
      {!hoch && (await zeichneFelder($, e, lokal, vonHand, listen, breite))}
      {eintragen}
    </Box>
  )
}
