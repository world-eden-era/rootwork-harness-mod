// Der Reiter „Profile“: die volle Verwaltung der Zugangs-Profile (Owner 18.12.2026: „A+B oder? volle einstellunge oder nicht? … es dürfen doch keine einstellungen im code verschwinden“): ein
// Profil ansehen (je Zugang Konto und Zustand, nie ein Schlüssel oder Wert), anmelden (der Mensch stimmt im Browser zu), anlegen, ändern (je Zugang das Konto oder bei Rootwork die Adresse,
// Zugänge dazunehmen und entfernen), umbenennen und löschen. Gewählt wird ein Profil in den Einstellungen, je Ebene. Die Zugänge, die zur Wahl stehen, kommen aus dem Register des Harness
// (Owner 19.12.2026: „Zudem kann ich bei den Profilen auch keine Zugänge noch hinzufügen … Wären ja dann auch in so einem Dropdown“); die, die es nicht gibt, nennt die Liste mit dem Grund.
// Jeder Knopf startet einen Befehl des Harness (`profil …`, `konto login`), sein Satz steht oben im Fenster.
// Darunter stehen die Anmeldungen, die es auf diesem Rechner gibt, auch ohne Profil: Aus jeder lässt sich ein Profil machen, und ein weiteres Konto bekommt hier seinen Namen und meldet sich an
// (Owner 24.12.2026: „profile werden nicht angezeigt“; Fehler 35). Leer ist der Reiter nie.
// Aufbau nach dem Raster (raster.tsx): jedes Profil ist ein Abschnitt über die ganze Breite, darin steht jeder Zugang als graues Feld, je nach Breite zu zweit bis viert nebeneinander.
// Offen steht, was gerade zählt: das Profil, das in dieser Sitzung gilt, zuerst, und das, woran der Mensch arbeitet. Die anderen sind zugeklappt und sagen, wie viele Zugänge sie haben und ob
// daran etwas fehlt; zehn Profile waren sonst 269 Zeilen lang (gemessen am 25.12.2026).
// Gelöscht wird nur ein Profil, das auf keiner Ebene mehr gewählt ist; sonst nennt der Abschnitt, wo es noch gilt.
import type { EngineInterface, RenderInput } from 'claude-code'

import type { Anmeldung, Lokal, Profil } from '../types'
import { fensterBreite, imAbschnitt, imFeld } from './breite'
import { getippterText, leereFeld, tippe } from './eingaben'
import { geltend, profilGiltFuer, zielDerSitzung } from './erbe'
import { aendern, anmelden, befehl, ladeLokal } from './harness'
import { langeListen } from './lange-listen'
import { type RasterEintrag, zeichneRaster } from './raster'
import { ABSCHNITT_BOX, ABSTAND, FEHLER_STIL, FELD_BOX, MIN_BREITE, OK_STIL, SCHRIFT, dienstStil } from './stil'
import { knopf, symbolFuer, titel, zustandsZeichen, zustandsZeile } from './symbole'
import { W, zugangName, zustandsWort } from './woerter'
import { leseKontoDienst, leseKontoProfil, leseProfilArbeit, setzeKontoDienst, setzeKontoProfil, setzeMeldung, setzeProfilArbeit } from './zustand'

const KEIN_KONTO = '__kein-konto__'
/** Der Wert der Auswahl „Kommt ins Profil“, wenn das weitere Konto in keines soll. */
const KEIN_PROFIL = '__kein-profil__'
/** Der Wert der Auswahl „Zugang hinzufügen …“, solange nichts gewählt ist. */
const NEUER_ZUGANG = '__neuer-zugang__'
const KONTO_FELD = 'konto-name'

/** Legt ein neues Profil ohne Zugänge an und öffnet das Feld zum Benennen. */
export async function neuesProfil($: EngineInterface, anzahl: number): Promise<void> {
  const antwort = await aendern($, ['profil', 'anlegen', W.profile.neuerName(anzahl + 1)])
  if (antwort.ok) await setzeProfilArbeit($, { modus: 'umbenennen', id: (antwort.daten as { id: string }).id })
}

export async function benenneUm($: EngineInterface, id: string, name: string): Promise<void> {
  if (name.trim() !== '') await aendern($, ['profil', 'umbenennen', id, name.trim()])
  await setzeProfilArbeit($, { modus: 'keiner', id: null })
}

export async function loescheProfil($: EngineInterface, id: string): Promise<void> {
  await aendern($, ['profil', 'loeschen', id])
  await setzeProfilArbeit($, { modus: 'keiner', id: null })
}

/** Ein Zugang im Profil: dazunehmen (ohne Angabe), Konto oder Adresse wählen, entfernen. */
export function aendereDienst($: EngineInterface, id: string, dienst: string, angabe: readonly string[] = []): Promise<unknown> {
  return aendern($, ['profil', 'dienst', id, dienst, ...angabe])
}

/** „Profil daraus anlegen“: ein Profil mit dem Namen des Kontos und allen Diensten, bei denen es angemeldet ist. Bricht beim ersten Fehler ab und sagt ihn. */
async function profilAusKonto($: EngineInterface, { konto, dienste }: Anmeldung): Promise<void> {
  await setzeMeldung($, W.laeuft)
  const angelegt = await befehl($, ['profil', 'anlegen', konto])
  let satz = angelegt.satz
  if (angelegt.ok) {
    const { id } = angelegt.daten as { id: string }
    satz = W.profile.darausFertig(konto)
    for (const dienst of dienste) {
      if (dienst.id === null) continue
      const antwort = await befehl($, ['profil', 'dienst', id, dienst.id, '--konto', konto])
      if (!antwort.ok) {
        satz = antwort.satz
        break
      }
    }
  }
  await ladeLokal($)
  await setzeMeldung($, satz)
}

/** Ein weiteres Konto: Ein Befehl legt es an, meldet es beim gewählten Dienst an und trägt es, sobald das geklappt hat, ins gewählte Profil ein. */
async function weiteresKonto($: EngineInterface, dienst: string, profil: string | null): Promise<void> {
  const name = getippterText(KONTO_FELD).trim()
  if (name === '') {
    await setzeMeldung($, W.profile.kontoNameFehlt)
    return
  }
  // Klappt es nicht, bleibt der Name stehen: Der nächste Versuch gilt demselben Konto.
  if ((await anmelden($, dienst, { konto: null, profil, neuesKonto: name })).ok) leereFeld(KONTO_FELD)
}

async function weiteresKontoMit($: EngineInterface, name: string, dienst: string, profil: string | null): Promise<void> {
  tippe(KONTO_FELD, name)
  await weiteresKonto($, dienst, profil)
}

export async function zeichneProfile($: EngineInterface, e: RenderInput<'Pane'>, lokal: Lokal) {
  const { Box, Text, Input } = $.ui.resolve(e)
  const listen = await langeListen($, e)
  const arbeit = await leseProfilArbeit($)
  const breite = fensterBreite(e)
  const innen = imAbschnitt(breite)

  /** Jeder Zugang des Profils ist ein graues Feld: Name, Konto, Zustand; beim Ändern dazu die Wahl und „Entfernen“, sonst bei Bedarf „Anmelden“. */
  const zugangsFeld = (p: Profil, d: string, aendern: boolean): RasterEintrag => {
    const z = p.dienste[d] ?? { konto: null, zustand: 'fehlt' as const }
    const zugang = lokal.zugaenge.find(x => x.id === d)
    const weg = z.anmelden ?? zugang?.anmelden
    const schluessel = `profil-${p.id}-${d}`
    const anmeldbar = z.zustand !== 'angemeldet' && (weg === 'harness' || weg === 'anleitung')
    return {
      key: schluessel,
      baue: b => (
        <Box key={schluessel} {...FELD_BOX} flexDirection="column" flexGrow={1} gap={ABSTAND.zeile}>
          <Text weight={SCHRIFT.name}>{zugangName(d, lokal.zugaenge)}</Text>
          <Text wrap="wrap">{z.konto ?? W.keinKonto}</Text>
          {z.wem !== undefined && (
            <Text key={`${schluessel}-wem`} size={SCHRIFT.klein} dimColor wrap="wrap">
              {W.profile.wem(z.wem)}
            </Text>
          )}
          {zustandsZeile($, e, dienstStil(z), zustandsWort(z), { schluessel: `${schluessel}-zustand`, klein: true })}
          {z.grund != null && z.grund !== '' && (
            <Text key={`${schluessel}-grund`} size={SCHRIFT.klein} dimColor wrap="wrap">
              {W.profile.grund(z.grund)}
            </Text>
          )}
          {weg === 'claude' && (
            <Text size={SCHRIFT.klein} dimColor wrap="wrap">
              {W.profile.verwaltetClaude}
            </Text>
          )}
          {aendern && weg === 'adresse' && (
            <Input
              key={`${schluessel}-adresse`}
              label={W.profile.adresse}
              placeholder={W.profile.adresseFeld}
              value={z.konto ?? ''}
              submitLabel={W.profile.speichern}
              onSubmit={wert => (wert.trim() === '' ? undefined : aendereDienst($, p.id, d, ['--adresse', wert.trim()]))}
            />
          )}
          {aendern &&
            (zugang?.konten.length ?? 0) > 0 &&
            listen.wahl(`${schluessel}-konto`, {
              label: W.profile.konto,
              optionen: [
                ...(z.konto === null ? [{ value: KEIN_KONTO, label: W.keinKonto }] : []),
                ...(zugang?.konten ?? []).map(k => ({ value: k, label: zugang?.namen[k] === undefined ? k : `${k} (${zugang.namen[k]})` })),
              ],
              wert: z.konto ?? KEIN_KONTO,
              onSelect: wert => (wert === KEIN_KONTO ? undefined : aendereDienst($, p.id, d, ['--konto', wert])),
            })}
          {(aendern || anmeldbar) && (
            <Box key={`${schluessel}-knoepfe`} columnGap={ABSTAND.knoepfe} flexWrap="wrap">
              {aendern && knopf($, e, `${schluessel}-entfernen`, 'trash-2', W.profile.entfernen, () => aendereDienst($, p.id, d, ['--entfernen']), { platz: imFeld(b) })}
              {anmeldbar && knopf($, e, `${schluessel}-anmelden`, 'log-in', W.profile.anmelden, () => anmelden($, d, { konto: z.konto, profil: p.id }), { platz: imFeld(b) })}
            </Box>
          )}
        </Box>
      ),
    }
  }

  /** Eine vorhandene Anmeldung: das Konto, wo es angemeldet ist, und die Profile, die es benutzen; benutzt es keines, der Knopf, der eines daraus macht. */
  const kontoFeld = (a: Anmeldung): RasterEintrag => {
    const namen = lokal.profile.filter(p => Object.values(p.dienste).some(z => z.konto === a.konto)).map(p => p.name)
    const schluessel = `anmeldung-${a.konto}`
    return {
      key: schluessel,
      baue: b => (
        <Box key={schluessel} {...FELD_BOX} flexDirection="column" flexGrow={1} gap={ABSTAND.zeile}>
          <Text weight={SCHRIFT.name} wrap="wrap">
            {a.konto}
          </Text>
          <Text wrap="wrap">{a.dienste.map(d => d.text).join(', ')}</Text>
          <Text size={SCHRIFT.klein} dimColor wrap="wrap">
            {namen.length > 0 ? W.profile.inProfilen(W.listen.namen(namen)) : W.profile.inKeinem}
          </Text>
          {namen.length === 0 && (
            <Box key={`${schluessel}-knoepfe`} columnGap={ABSTAND.knoepfe}>
              {knopf($, e, `${schluessel}-profil`, 'plus', W.profile.daraus, () => profilAusKonto($, a), { platz: imFeld(b), variant: 'primary' })}
            </Box>
          )}
        </Box>
      ),
    }
  }

  // Ein weiteres Konto meldet sich bei einem Dienst an, den der Harness selbst anmelden kann.
  const anmeldbare = lokal.zugaenge.filter(z => z.anmelden === 'harness' || z.anmelden === 'anleitung')
  const gewaehlt = await leseKontoDienst($)
  const dienst = anmeldbare.find(z => z.id === gewaehlt)?.id ?? anmeldbare[0]?.id
  const gewaehltesProfil = await leseKontoProfil($)
  const insProfil = lokal.profile.find(p => p.id === gewaehltesProfil)?.id ?? null
  const weiteres = dienst !== undefined && (
    <Box key="konto-neu" {...ABSCHNITT_BOX} flexDirection="column" gap={ABSTAND.zeile}>
      {titel($, e, symbolFuer('profile'), W.profile.weiteres, { schluessel: 'konto-neu-titel', weight: SCHRIFT.abschnitt })}
      <Text key="konto-neu-satz" size={SCHRIFT.klein} dimColor wrap="wrap">
        {W.profile.weiteresSatz}
      </Text>
      <Input
        key={KONTO_FELD}
        label={W.profile.kontoName}
        placeholder={W.profile.kontoNameFeld}
        value={getippterText(KONTO_FELD)}
        submitLabel={W.profile.anlegenUndAnmelden}
        onInput={text => tippe(KONTO_FELD, text)}
        onSubmit={text => weiteresKontoMit($, text, dienst, insProfil)}
      />
      {listen.wahl('konto-dienst', { label: W.profile.dienst, optionen: anmeldbare.map(z => ({ value: z.id, label: z.name })), wert: dienst, onSelect: wert => setzeKontoDienst($, wert) })}
      {lokal.profile.length > 0 &&
        listen.wahl('konto-profil', {
          label: W.profile.insProfil,
          optionen: [{ value: KEIN_PROFIL, label: W.profile.inKeins }, ...lokal.profile.map(p => ({ value: p.id, label: p.name }))],
          wert: insProfil ?? KEIN_PROFIL,
          onSelect: wert => setzeKontoProfil($, wert === KEIN_PROFIL ? '' : wert),
        })}
      <Box key="konto-neu-reihe" columnGap={ABSTAND.knoepfe}>
        {knopf($, e, 'konto-anlegen', 'log-in', W.profile.anlegenUndAnmelden, () => weiteresKonto($, dienst, insProfil), { platz: innen, variant: 'primary' })}
      </Box>
    </Box>
  )

  const gilt = geltend<string>(lokal, zielDerSitzung(lokal), x => x.profil).wert
  // Woran der Mensch gerade arbeitet, muss dastehen, auch wenn es weit hinten in der Liste liegt.
  const rang = (p: Profil): number => (p.id === gilt ? 0 : p.id === arbeit.id ? 1 : 2)
  const profile = listen.anfang('profile', [...lokal.profile].sort((a, b) => rang(a) - rang(b)), breite, { von: W.profile.gezeigt })
  const anmeldungen = listen.anfang('anmeldungen', lokal.anmeldungen, innen)

  return (
    <Box key="profile" flexDirection="column" gap={ABSTAND.block}>
      <Box key="profil-leiste" columnGap={ABSTAND.knoepfe}>
        {knopf($, e, 'profil-neu', 'plus', W.profile.neu, () => neuesProfil($, lokal.profile.length), { platz: breite })}
      </Box>
      {lokal.profile.length === 0 && (
        <Text key="profil-keine" wrap="wrap">
          {W.profile.keine}
        </Text>
      )}
      {profile.gezeigte.map(p => {
        const aktiv = arbeit.id === p.id ? arbeit.modus : 'keiner'
        const { offen, kopf } = listen.klappe(`profil-${p.id}`, W.profile.kopf(p.name, Object.keys(p.dienste).length), p.id === gilt || aktiv !== 'keiner', innen)
        const schlecht = Object.values(p.dienste).map(dienstStil).filter(s => s !== OK_STIL)
        const zeichen = schlecht.includes(FEHLER_STIL) ? FEHLER_STIL : schlecht[0]
        if (!offen) {
          return (
            <Box key={`profil-${p.id}`} {...ABSCHNITT_BOX} columnGap={ABSTAND.angaben} flexWrap="wrap" alignItems="center">
              {kopf}
              {zeichen !== undefined && zustandsZeichen($, e, zeichen, W.profile.etwasFehlt, `profil-${p.id}-zeichen`)}
            </Box>
          )
        }
        const orte = profilGiltFuer(lokal, p.id)
        const dienste = Object.keys(p.dienste)
        const zugaenge = listen.anfang(`profil-${p.id}-zugaenge`, dienste, innen)
        const frei = lokal.zugaenge.filter(z => p.dienste[z.id] === undefined)
        const fertig = () => setzeProfilArbeit($, { modus: 'keiner', id: null })
        return (
          <Box key={`profil-${p.id}`} {...ABSCHNITT_BOX} flexDirection="column" gap={ABSTAND.zeile}>
            <Box key={`profil-${p.id}-kopf`} columnGap={ABSTAND.angaben} flexWrap="wrap" alignItems="center">
              {kopf}
              {p.id === gilt && titel($, e, 'pin', W.profile.giltHier, { schluessel: `profil-${p.id}-gilt`, klein: true })}
            </Box>
            {p.zweckOffen === true && (
              <Box key={`profil-${p.id}-zweck`} flexDirection="column" gap={ABSTAND.zeile}>
                <Text wrap="wrap">{W.profile.zweckFrage}</Text>
                <Box key={`profil-${p.id}-zweck-knoepfe`} columnGap={ABSTAND.knoepfe} flexWrap="wrap">
                  {knopf($, e, `profil-${p.id}-firma`, 'check', W.profile.firma, () => aendern($, ['profil', 'zweck', p.id, 'firma']), { platz: innen })}
                  {knopf($, e, `profil-${p.id}-privat`, 'check', W.profile.privat, () => aendern($, ['profil', 'zweck', p.id, 'privat']), { platz: innen })}
                </Box>
              </Box>
            )}
            {dienste.length === 0 ? (
              <Text dimColor wrap="wrap">
                {W.profile.keinZugang}
              </Text>
            ) : (
              zeichneRaster($, e, `profil-${p.id}-raster`, innen, MIN_BREITE.feld, zugaenge.gezeigte.map(d => zugangsFeld(p, d, aktiv === 'aendern')))
            )}
            {zugaenge.mehr}
            {aktiv === 'aendern' &&
              (frei.length > 0 ? (
                listen.wahl(`profil-${p.id}-zugang-neu`, {
                  label: W.profile.zugangHinzufuegen,
                  optionen: [{ value: NEUER_ZUGANG, label: W.profile.zugangWaehlen }, ...frei.map(z => ({ value: z.id, label: z.name }))],
                  wert: NEUER_ZUGANG,
                  onSelect: wert => (wert === NEUER_ZUGANG ? undefined : aendereDienst($, p.id, wert)),
                })
              ) : (
                <Text size={SCHRIFT.klein} dimColor wrap="wrap">
                  {W.profile.alleDrin}
                </Text>
              ))}
            {aktiv === 'aendern' &&
              lokal.nichtWaehlbar.map(n => (
                <Text key={`profil-${p.id}-nicht-${n.id}`} size={SCHRIFT.klein} dimColor wrap="wrap">
                  {W.profile.nichtZurWahl(n.name, n.grund)}
                </Text>
              ))}
            {aktiv === 'keiner' && (
              <Box key={`profil-${p.id}-knoepfe`} columnGap={ABSTAND.knoepfe} flexWrap="wrap">
                {knopf($, e, `profil-${p.id}-aendern`, 'pencil', W.profile.aendern, () => setzeProfilArbeit($, { modus: 'aendern', id: p.id }), { platz: innen })}
                {knopf($, e, `profil-${p.id}-umbenennen`, 'pencil', W.profile.umbenennen, () => setzeProfilArbeit($, { modus: 'umbenennen', id: p.id }), { platz: innen })}
                {knopf($, e, `profil-${p.id}-loeschen`, 'trash-2', W.profile.loeschen, () => setzeProfilArbeit($, { modus: 'loeschen', id: p.id }), { platz: innen })}
              </Box>
            )}
            {aktiv === 'aendern' && (
              <Box key={`profil-${p.id}-fertig-zeile`} columnGap={ABSTAND.knoepfe}>
                {knopf($, e, `profil-${p.id}-fertig`, 'check', W.profile.fertig, fertig, { platz: innen, variant: 'primary' })}
              </Box>
            )}
            {aktiv === 'umbenennen' && (
              <Box key={`profil-${p.id}-name`} flexDirection="column" gap={ABSTAND.zeile}>
                <Input key={`profil-${p.id}-name-feld`} label={W.profile.name} placeholder={W.profile.namensfeld} value={p.name} submitLabel={W.profile.speichern} onSubmit={wert => benenneUm($, p.id, wert)} />
                <Box key={`profil-${p.id}-name-knoepfe`} columnGap={ABSTAND.knoepfe}>
                  {knopf($, e, `profil-${p.id}-name-abbrechen`, 'x', W.profile.abbrechen, fertig, { platz: innen })}
                </Box>
              </Box>
            )}
            {aktiv === 'loeschen' && (
              <Box key={`profil-${p.id}-frage`} flexDirection="column" gap={ABSTAND.zeile}>
                <Text wrap="wrap">{orte.length > 0 ? W.profile.inBenutzung(p.name, W.listen.namen(orte)) : W.profile.loeschenFrage(p.name)}</Text>
                <Box key={`profil-${p.id}-frage-knoepfe`} columnGap={ABSTAND.knoepfe} flexWrap="wrap">
                  {orte.length === 0 && knopf($, e, `profil-${p.id}-ja`, 'trash-2', W.profile.jaLoeschen, () => loescheProfil($, p.id), { platz: innen, variant: 'primary' })}
                  {knopf($, e, `profil-${p.id}-nein`, 'x', W.profile.abbrechen, fertig, { platz: innen })}
                </Box>
              </Box>
            )}
          </Box>
        )
      })}
      {profile.mehr}
      <Box key="anmeldungen" {...ABSCHNITT_BOX} flexDirection="column" gap={ABSTAND.zeile}>
        {titel($, e, symbolFuer('profile'), W.profile.anmeldungen, { schluessel: 'anmeldungen-titel', weight: SCHRIFT.abschnitt })}
        {lokal.anmeldungen.length === 0 ? (
          <Text key="anmeldungen-keine" dimColor wrap="wrap">
            {W.profile.keineAnmeldung}
          </Text>
        ) : (
          zeichneRaster($, e, 'anmeldungen-raster', innen, MIN_BREITE.feld, anmeldungen.gezeigte.map(kontoFeld))
        )}
        {anmeldungen.mehr}
      </Box>
      {weiteres}
    </Box>
  )
}
