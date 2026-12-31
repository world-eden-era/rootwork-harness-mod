// Der Reiter „Live“: die Karten, an denen gerade gearbeitet wird, mit dem Plan als Kästchen (Owner 18.12.2026 im Auswahlfenster: „Karten in Arbeit mit Plan (Empfehlung)“).
// Je Karte nur kurz plus „öffnen“ (Owner 21.12.2026 auf den Vorschlag, statt aufzuklappen: „Ja, umbauen“): Nummer und Titel, darunter klein grau wer arbeitet und der Weg, dann die Kästchen mit
// „3 von 6“, unten der Knopf, der die Karte öffnet (in der App, oeffnen.ts), und die Zahl der Kommentare. Die Planschritte im Wortlaut und die Kommentare stehen nur in Rootwork oder in der
// Roadmap; der Mod baut die Karte nicht nach.
// Ist der Statuskommentar der Sitzung älter als eingestellt (`stillMinuten`), blinkt nichts mehr, und darunter steht „keine Meldung seit …“.
// Je Projekt ein Block, den der Mensch auf- und zuklappt (Owner 25.12.2026: „projekte in live ansicht nicht auf und zu klappbar, projekt der session muss immer oben angeheftet sein“). Das
// Projekt der Sitzung steht immer als erstes, auch wenn dort gerade niemand arbeitet, und ist aufgeklappt. Darunter stehen die Karten, an denen die Sitzung und ihre Agenten sonst noch
// gearbeitet haben, je mit dem Knopf, der sie öffnet: Eine Sitzung, die nur steuert, hat selbst keine Karte (Owner 25.12.2026: „das macht gar keinen sinn das ich dort die karten der sitzung
// nicht öffnen kann“). Alle anderen Projekte liegen zusammen in einer Karte „Weitere Projekte“, die zugeklappt beginnt und sagt, wie viele es sind (Owner 25.12.2026: „die projekte sollten
// auch eine aufklappbare karte sein … akak weitere projekte“); gehört die Sitzung zu keinem Projekt, heißt sie „Projekte“ und ist offen. Was der Mensch klappt, bleibt so, bis die Sitzung
// endet. In einem Projekt stehen die Karten nach Spalte, je Spalte im Raster (raster.tsx), höchstens so viele wie eingestellt (`live.hoechstens`), die übrigen auf Knopfdruck; ebenso die
// Projekte. Sind es insgesamt mehr Karten, kommt eine Suche dazu; solange gesucht wird, ist alles mit Treffern offen (Fehler 116: Die Seite wurde beliebig lang).
// Ganz oben steht, was der Sitzung zu ihrer Karte fehlt: Sie hat etwas ohne Karte geändert, oder an der Karte ist etwas offen (Fehler 19). Was beim Öffnen einer Karte zu sagen ist, steht
// an ihrem Knopf (oeffnung.tsx).
import type { EngineInterface, RenderInput } from 'claude-code'

import type { Karte, Lokal, Schritt, SitzungsKarte, Spalte } from '../types'
import { fensterBreite, imAbschnitt, imFeld } from './breite'
import { eigenesProjekt, geltend, verbindungFuer, zielDerSitzung } from './erbe'
import { halteAn } from './harness'
import { kaestchenText } from './kaestchen'
import { NUR_SUCHE, langeListen, passtZu } from './lange-listen'
import { oeffne } from './oeffnen'
import { zeichneOeffnung } from './oeffnung'
import { type RasterEintrag, zeichneRaster } from './raster'
import { ABSCHNITT_BOX, ABSTAND, FEHLER_STIL, FELD_BOX, HINWEIS_STIL, LISTE, MIN_BREITE, SCHRIFT, WARN_BOX } from './stil'
import { knopf, symbolFuer, titel, zustandsZeichen, zustandsZeile } from './symbole'
import { W, planZahlen } from './woerter'
import { leseKarten, leseOeffnung, lesePuls } from './zustand'

const SPALTEN: readonly Spalte[] = ['Backlog', 'Ready', 'Building', 'QA', 'Review', 'Blocked', 'Done']

const platzDerSpalte = (k: Karte): number => Math.max(0, SPALTEN.indexOf(k.spalte ?? 'Backlog'))

/** Die Karten je Projekt: das der Sitzung zuerst und immer, die anderen nach Namen, damit beim Nachladen nichts springt; darin die Spalten des Boards von links nach rechts. */
function nachProjekt(karten: readonly Karte[], eigenes: string | null): [string, Karte[]][] {
  const andere = [...new Set(karten.map(k => k.projekt))].filter(p => p !== eigenes).sort((a, b) => a.localeCompare(b, 'de'))
  return [...(eigenes === null ? [] : [eigenes]), ...andere].map(p => [p, karten.filter(k => k.projekt === p).sort((a, b) => platzDerSpalte(a) - platzDerSpalte(b))])
}

const kartenText = (k: { nummer: number; titel: string | null; projekt: string | null; spalte?: Spalte | null }): string => `#${k.nummer} ${k.titel ?? ''} ${k.projekt ?? ''} ${k.spalte ?? ''}`

export async function zeichneLive($: EngineInterface, e: RenderInput<'Pane'>, lokal: Lokal) {
  const { Box, Text, Input } = $.ui.resolve(e)
  const stand = await leseKarten($)
  const phaseAn = await lesePuls($)
  const jetzt = await $.clock.now()
  const listen = await langeListen($, e)
  const oeffnung = await leseOeffnung($)
  const breite = fensterBreite(e)
  const innen = imAbschnitt(breite)

  /** Eine Karte in Arbeit; in der Karte „Weitere Projekte“ liegt sie als Feld. */
  const block = (k: Karte, imBlock: boolean): RasterEintrag => {
    const z = planZahlen(k.plan)
    const wer = k.agententyp === null ? W.live.sitzungArbeitet : W.live.arbeitet(W.agent[k.agententyp])
    const stilleMinuten = k.zuletzt === undefined || !k.plan.some(s => s.stand === 'laeuft') ? 0 : Math.floor((jetzt - k.zuletzt) / 60_000)
    const ziel = k.projekt === lokal.projekt ? zielDerSitzung(lokal) : { ebene: 'projekt' as const, projekt: k.projekt, sitzung: '' }
    const still = stilleMinuten > (geltend<number>(lokal, ziel, x => x.stillMinuten).wert ?? Number.POSITIVE_INFINITY)
    const plan: readonly Schritt[] = still ? k.plan.map(s => (s.stand === 'laeuft' ? { ...s, stand: 'offen' as const } : s)) : k.plan
    const schluessel = `karte-${k.projekt}-${k.nummer}`
    const oeffnen = `${schluessel}-oeffnen`
    return {
      key: schluessel,
      baue: b => (
        <Box key={schluessel} {...(imBlock ? FELD_BOX : ABSCHNITT_BOX)} flexDirection="column" flexGrow={1} gap={ABSTAND.zeile}>
          <Text weight={SCHRIFT.name} wrap="wrap">{`#${k.nummer} ${k.titel}`}</Text>
          <Text size={SCHRIFT.klein} dimColor wrap="wrap">
            {`${wer} · ${W.weg[k.weg]}`}
          </Text>
          <Box key={`${schluessel}-plan`} columnGap={ABSTAND.knoepfe} flexWrap="wrap">
            {kaestchenText(Text, plan, phaseAn)}
            <Text dimColor>{W.live.von(z.erledigt, z.gesamt)}</Text>
          </Box>
          {still && zustandsZeile($, e, HINWEIS_STIL, W.live.still(W.live.minuten(stilleMinuten)), { schluessel: `${schluessel}-still`, klein: true, umbrechen: true })}
          <Box key={`${schluessel}-aktionen`} columnGap={ABSTAND.angaben} flexWrap="wrap" alignItems="center">
            {knopf(
              $,
              e,
              oeffnen,
              'external-link',
              W.oeffnen.wo(verbindungFuer(lokal, k.projekt).verbunden),
              () => oeffne($, lokal, { projekt: k.projekt, nummer: k.nummer, adresse: k.adresse.rootwork }, oeffnen),
              { platz: imAbschnitt(b) },
            )}
            <Text size={SCHRIFT.klein} dimColor>
              {W.live.kommentare(k.kommentare.length)}
            </Text>
          </Box>
          {zeichneOeffnung($, e, oeffnung, oeffnen, imAbschnitt(b))}
        </Box>
      ),
    }
  }

  const { karte, kartenHinweis, anhalten } = lokal
  const halt = anhalten !== null && (
    <Box key="live-anhalten" columnGap={ABSTAND.angaben} flexWrap="wrap" alignItems="center">
      {anhalten.an && (
        <Text key="live-anhalten-satz" color={FEHLER_STIL.farbe} wrap="wrap">
          {W.live.angehalten}
        </Text>
      )}
      {knopf($, e, 'live-anhalten-knopf', anhalten.an ? 'play' : 'circle-x', anhalten.an ? W.live.weiterlaufen : W.live.anhalten, () => halteAn($, anhalten.an), { platz: breite })}
    </Box>
  )
  const zweistellig = (zahl: number): string => String(zahl).padStart(2, '0')
  const weckruf = lokal.uhr?.weckruf ?? null
  const um = weckruf === null || weckruf <= jetzt ? null : new Date(weckruf)
  const verpasst = lokal.uhr?.ausgefallen
  const stunde = (zeit: Date): string => `${zweistellig(zeit.getHours())}:${zweistellig(zeit.getMinutes())}`
  const uhr = lokal.uhr != null && (
    <Text key="live-uhr" size={SCHRIFT.klein} dimColor wrap="wrap">
      {um === null && verpasst !== undefined ? W.live.uhrAusgefallen(stunde(new Date(verpasst))) : W.live.uhr(um === null ? null : stunde(um))}
    </Text>
  )
  const eigenes = eigenesProjekt(lokal)
  const eigene = kartenHinweis != null && kartenHinweis !== '' && (
    <Box key="live-eigene" {...WARN_BOX} flexDirection="column" gap={ABSTAND.zeile}>
      <Box key="live-eigene-zeile" columnGap={ABSTAND.angaben} flexWrap="wrap" alignItems="center">
        <Box key="live-eigene-satz" columnGap={ABSTAND.knoepfe}>
          {zustandsZeichen($, e, HINWEIS_STIL, W.hinweise.titel)}
          <Text wrap="wrap">{kartenHinweis}</Text>
        </Box>
        {karte !== null &&
          knopf(
            $,
            e,
            'live-eigene-oeffnen',
            'external-link',
            W.live.eigeneOeffnen,
            () => oeffne($, lokal, { projekt: karte.projekt ?? lokal.projekt, nummer: karte.nummer, adresse: karte.adresse?.rootwork }, 'live-eigene-oeffnen'),
            { platz: innen },
          )}
      </Box>
      {zeichneOeffnung($, e, oeffnung, 'live-eigene-oeffnen', innen)}
    </Box>
  )

  const zeilenName = (k: SitzungsKarte): string => `live-sitzung-${k.projekt ?? 'ohne'}-${k.nummer}`

  /** Alle Karten, an denen die Sitzung und ihre Agenten gearbeitet haben. Der Block fehlt nur, wenn jede davon schon mit ihrem Knopf dasteht: als Karte in Arbeit (`sichtbar`) oder am Hinweis. */
  const sitzungsKarten = (sichtbar: readonly Karte[], gesucht: string) => {
    const meine = lokal.kartenDerSitzung ?? []
    const stehtDa = (k: SitzungsKarte): boolean =>
      sichtbar.some(x => x.nummer === k.nummer && x.projekt === k.projekt) || (eigene !== false && k.nummer === karte?.nummer && k.projekt === karte.projekt)
    const passende = meine.filter(k => passtZu(kartenText(k), gesucht))
    // Steht hier gerade die Antwort auf einen Klick, bleibt der Block stehen, auch wenn die Karte inzwischen als „in Arbeit“ gelesen ist.
    if ((meine.every(stehtDa) && !meine.some(k => oeffnung?.bei === `${zeilenName(k)}-oeffnen`)) || passende.length === 0) return null
    const { gezeigte, mehr } = listen.anfang('live-sitzung', passende, innen, { schritt: LISTE.sitzungsKarten, von: W.live.gezeigt })
    const zeile = (k: SitzungsKarte) => {
      const schluessel = zeilenName(k)
      return (
        <Box key={schluessel} flexDirection="column" gap={ABSTAND.zeile}>
          <Box key={`${schluessel}-zeile`}>
            {knopf(
              $,
              e,
              `${schluessel}-oeffnen`,
              'external-link',
              [`#${k.nummer}`, k.titel, k.projekt !== null && k.projekt !== eigenes ? `(${k.projekt})` : null].filter(Boolean).join(' '),
              () => oeffne($, lokal, { projekt: k.projekt, nummer: k.nummer, adresse: k.adresse?.rootwork }, `${schluessel}-oeffnen`),
              { platz: innen },
            )}
          </Box>
          {zeichneOeffnung($, e, oeffnung, `${schluessel}-oeffnen`, innen)}
        </Box>
      )
    }
    return (
      <Box key="live-sitzung" {...ABSCHNITT_BOX} flexDirection="column" gap={ABSTAND.zeile}>
        {titel($, e, symbolFuer('karte'), W.live.kartenDerSitzung, { schluessel: 'live-sitzung-titel', weight: SCHRIFT.abschnitt })}
        {gezeigte.map(zeile)}
        {mehr}
      </Box>
    )
  }

  if (stand === null) {
    return (
      <Box key="live" flexDirection="column" gap={ABSTAND.block}>
        {halt}
        {uhr}
        {eigene}
        <Text dimColor>{W.liest}</Text>
        {sitzungsKarten([], '')}
      </Box>
    )
  }

  const { hoechstens } = lokal.werte.live
  const saetze = listen.anfang('live-saetze', [...(stand.fehler === null ? [] : [stand.fehler]), ...stand.meldungen], breite, { schritt: LISTE.saetze, von: W.live.saetzeGezeigt })
  const gesucht = listen.gesucht('live-suche')
  const sucht = gesucht !== ''
  const merke = (schluessel: string): string => (sucht ? `${schluessel}${NUR_SUCHE}` : schluessel)
  const passende = sucht ? stand.liste.filter(k => passtZu(kartenText(k), gesucht)) : stand.liste
  const projekte = nachProjekt(passende, eigenes)

  /** Ein Projekt mit seinen Karten; `platz`: Zellen für den ganzen Block. */
  const projekt = ([name, karten]: [string, Karte[]], platz: number, imBlock: boolean) => {
    const schluessel = `live-projekt-${name}`
    const gelesen = stand.fehler === null && !stand.unlesbar.some(u => u.projekt === name)
    const wort = stand.liste.some(k => k.projekt === name) || gelesen ? W.live.projekt(name, karten.length, sucht) : W.live.nichtGelesen(name)
    const { offen, kopf } = listen.klappe(schluessel, wort, sucht || name === eigenes, platz, merke(schluessel))
    const { gezeigte, mehr } = listen.anfang(schluessel, offen ? karten : [], platz, { schritt: hoechstens, von: W.live.gezeigt, merke: merke(schluessel) })
    const spalten = [...new Set(gezeigte.map(k => k.spalte ?? null))]
    return (
      <Box key={schluessel} flexDirection="column" gap={ABSTAND.zeile}>
        <Box key={`${schluessel}-kopf`} columnGap={ABSTAND.angaben} flexWrap="wrap" alignItems="center">
          {kopf}
          {name === eigenes && titel($, e, 'pin', W.live.diesesProjekt, { schluessel: `${schluessel}-angeheftet`, klein: true })}
        </Box>
        {name === eigenes && sitzungsKarten(gezeigte, gesucht)}
        {offen && karten.length === 0 && !sucht && gelesen && (
          <Text key={`${schluessel}-leer`} dimColor wrap="wrap">
            {W.live.hierKeine}
          </Text>
        )}
        {spalten.map(spalte => (
          <Box key={`${schluessel}-${spalte ?? 'ohne'}`} flexDirection="column" gap={ABSTAND.zeile}>
            {spalte !== null && (
              <Text key={`${schluessel}-${spalte}-name`} weight={SCHRIFT.abschnitt}>
                {spalte}
              </Text>
            )}
            {zeichneRaster(
              $,
              e,
              `live-raster-${name}-${spalte ?? 'ohne'}`,
              platz,
              MIN_BREITE.karte,
              gezeigte.filter(k => (k.spalte ?? null) === spalte).map(k => block(k, imBlock)),
            )}
          </Box>
        ))}
        {mehr}
      </Box>
    )
  }

  /** Alle Projekte außer dem der Sitzung, zusammen in einer Karte. */
  const weitere = () => {
    const andere = projekte.filter(([name]) => name !== eigenes)
    if (andere.length === 0) return null
    const wort = W.live.weitereProjekte(eigenes !== null, andere.length, andere.reduce((n, [, karten]) => n + karten.length, 0))
    const { offen, kopf } = listen.klappe('live-weitere', wort, sucht || eigenes === null, innen, merke('live-weitere'))
    const { gezeigte, mehr } = listen.anfang('live-weitere', offen ? andere : [], innen, { schritt: hoechstens, von: W.live.projekteGezeigt, merke: merke('live-weitere') })
    return (
      <Box key="live-weitere" {...ABSCHNITT_BOX} flexDirection="column" gap={ABSTAND.block}>
        <Box key="live-weitere-kopf">{kopf}</Box>
        {gezeigte.map(p => projekt(p, innen, true))}
        {mehr}
      </Box>
    )
  }

  return (
    <Box key="live" flexDirection="column" gap={ABSTAND.block}>
      {halt}
      {uhr}
      {eigene}
      {saetze.gezeigte.length > 0 && (
        <Text key="live-saetze" size={SCHRIFT.klein} dimColor wrap="wrap">
          {saetze.gezeigte.join(' ')}
        </Text>
      )}
      {saetze.mehr}
      {(stand.liste.length > hoechstens || sucht) && listen.suchfeld('live-suche', W.listen.suche, W.live.sucheFeld)}
      {eigenes === null && stand.liste.length === 0 && stand.fehler === null && <Text>{W.live.keine}</Text>}
      {stand.liste.length > 0 && passende.length === 0 && !(lokal.kartenDerSitzung ?? []).some(k => passtZu(kartenText(k), gesucht)) && (
        <Text wrap="wrap">{W.live.nichtsGefunden(gesucht)}</Text>
      )}
      {projekte.filter(([name]) => name === eigenes).map(p => projekt(p, breite, false))}
      {!projekte.some(([name]) => name === eigenes) && sitzungsKarten([], gesucht)}
      {weitere()}
    </Box>
  )
}
