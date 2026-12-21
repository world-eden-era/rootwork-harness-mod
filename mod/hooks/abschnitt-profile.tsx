// Der Reiter „Profile“: die volle Verwaltung der Zugangs-Profile (Owner 18.12.2026: „A+B oder? volle einstellunge oder nicht? … es dürfen doch keine einstellungen im code verschwinden“): ein
// Profil ansehen (je Zugang Konto und Zustand, nie ein Schlüssel oder Wert), anmelden (der Mensch stimmt im Browser zu), anlegen, ändern (je Zugang das Konto oder bei Rootwork die Adresse,
// Zugänge dazunehmen und entfernen), umbenennen und löschen. Gewählt wird ein Profil in den Einstellungen, je Ebene. Die Zugänge, die zur Wahl stehen, kommen aus dem Register des Harness
// (Owner 19.12.2026: „Zudem kann ich bei den Profilen auch keine Zugänge noch hinzufügen … Wären ja dann auch in so einem Dropdown“); die, die es nicht gibt, nennt die Liste mit dem Grund.
// Jeder Knopf startet einen Befehl des Harness (`profil …`, `konto login`), sein Satz steht oben im Fenster.
// Aufbau nach dem Raster (raster.tsx): jedes Profil ist ein Abschnitt über die ganze Breite, darin steht jeder Zugang als graues Feld, je nach Breite zu zweit bis viert nebeneinander.
// Gelöscht wird nur ein Profil, das auf keiner Ebene mehr gewählt ist; sonst nennt der Abschnitt, wo es noch gilt.
import type { EngineInterface, RenderInput } from 'claude-code'

import type { Lokal, Profil } from '../types'
import { profilGiltFuer } from './erbe'
import { aendern, anmelden } from './harness'
import { type RasterEintrag, fensterBreite, zeichneRaster } from './raster'
import { ABSCHNITT_BOX, ABSTAND, DIENST_STIL, FELD_BOX, MIN_BREITE, RASTER, SCHRIFT } from './stil'
import { knopf, symbolFuer, titel, zustandsZeile } from './symbole'
import { W, zugangName } from './woerter'
import { leseProfilArbeit, setzeProfilArbeit } from './zustand'

const KEIN_KONTO = '__kein-konto__'
/** Der Wert der Auswahl „Zugang hinzufügen …“, solange nichts gewählt ist. */
const NEUER_ZUGANG = '__neuer-zugang__'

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

export async function zeichneProfile($: EngineInterface, e: RenderInput<'Pane'>, lokal: Lokal) {
  const { Box, Text, Select, Input } = $.ui.resolve(e)
  const arbeit = await leseProfilArbeit($)
  const innen = fensterBreite(e) - RASTER.abschnittInnen

  /** Jeder Zugang des Profils ist ein graues Feld: Name, Konto, Zustand; beim Ändern dazu die Wahl und „Entfernen“, sonst bei Bedarf „Anmelden“. */
  const zugangsFeld = (p: Profil, d: string, aendern: boolean): RasterEintrag => {
    const z = p.dienste[d] ?? { konto: null, zustand: 'fehlt' as const }
    const zugang = lokal.zugaenge.find(x => x.id === d)
    const weg = z.anmelden ?? zugang?.anmelden
    const schluessel = `profil-${p.id}-${d}`
    const anmeldbar = z.zustand !== 'angemeldet' && (weg === 'harness' || weg === 'anleitung')
    return {
      key: schluessel,
      baue: () => (
        <Box key={schluessel} {...FELD_BOX} flexDirection="column" flexGrow={1} gap={ABSTAND.zeile}>
          <Text weight={SCHRIFT.name}>{zugangName(d, lokal.zugaenge)}</Text>
          <Text wrap="wrap">{z.konto ?? W.keinKonto}</Text>
          {zustandsZeile($, e, DIENST_STIL[z.zustand], W.dienstZustand[z.zustand], { schluessel: `${schluessel}-zustand`, klein: true })}
          {weg === 'claude' && (
            <Text size={SCHRIFT.klein} dimColor>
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
          {aendern && (zugang?.konten.length ?? 0) > 0 && (
            <Select
              key={`${schluessel}-konto`}
              label={W.profile.konto}
              options={[
                ...(z.konto === null ? [{ value: KEIN_KONTO, label: W.keinKonto }] : []),
                ...(zugang?.konten ?? []).map(k => ({ value: k, label: zugang?.namen[k] === undefined ? k : `${k} (${zugang.namen[k]})` })),
              ]}
              value={z.konto ?? KEIN_KONTO}
              onSelect={wert => (wert === KEIN_KONTO ? undefined : aendereDienst($, p.id, d, ['--konto', wert]))}
            />
          )}
          {(aendern || anmeldbar) && (
            <Box key={`${schluessel}-knoepfe`} gap={ABSTAND.knoepfe} flexWrap="wrap">
              {aendern && knopf($, e, `${schluessel}-entfernen`, 'trash-2', W.profile.entfernen, () => aendereDienst($, p.id, d, ['--entfernen']))}
              {anmeldbar && knopf($, e, `${schluessel}-anmelden`, 'log-in', W.profile.anmelden, () => anmelden($, d, { konto: z.konto, profil: p.id }))}
            </Box>
          )}
        </Box>
      ),
    }
  }

  return (
    <Box key="profile" flexDirection="column" gap={ABSTAND.block}>
      <Box key="profil-leiste" gap={ABSTAND.knoepfe}>
        {knopf($, e, 'profil-neu', 'plus', W.profile.neu, () => neuesProfil($, lokal.profile.length))}
      </Box>
      {lokal.profile.length === 0 && <Text dimColor>{W.profile.keine}</Text>}
      {lokal.profile.map(p => {
        const aktiv = arbeit.id === p.id ? arbeit.modus : 'keiner'
        const orte = profilGiltFuer(lokal, p.id)
        const dienste = Object.keys(p.dienste)
        const frei = lokal.zugaenge.filter(z => p.dienste[z.id] === undefined)
        const fertig = () => setzeProfilArbeit($, { modus: 'keiner', id: null })
        return (
          <Box key={`profil-${p.id}`} {...ABSCHNITT_BOX} flexDirection="column" gap={ABSTAND.zeile}>
            {titel($, e, symbolFuer('profile'), p.name, { schluessel: `profil-${p.id}-titel`, weight: SCHRIFT.abschnitt })}
            {dienste.length === 0 ? (
              <Text dimColor>{W.profile.keinZugang}</Text>
            ) : (
              zeichneRaster($, e, `profil-${p.id}-raster`, innen, MIN_BREITE.feld, dienste.map(d => zugangsFeld(p, d, aktiv === 'aendern')))
            )}
            {aktiv === 'aendern' &&
              (frei.length > 0 ? (
                <Select
                  key={`profil-${p.id}-zugang-neu`}
                  label={W.profile.zugangHinzufuegen}
                  options={[{ value: NEUER_ZUGANG, label: W.profile.zugangWaehlen }, ...frei.map(z => ({ value: z.id, label: z.name }))]}
                  value={NEUER_ZUGANG}
                  onSelect={wert => (wert === NEUER_ZUGANG ? undefined : aendereDienst($, p.id, wert))}
                />
              ) : (
                <Text size={SCHRIFT.klein} dimColor>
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
              <Box key={`profil-${p.id}-knoepfe`} gap={ABSTAND.knoepfe} flexWrap="wrap">
                {knopf($, e, `profil-${p.id}-aendern`, 'pencil', W.profile.aendern, () => setzeProfilArbeit($, { modus: 'aendern', id: p.id }))}
                {knopf($, e, `profil-${p.id}-umbenennen`, 'pencil', W.profile.umbenennen, () => setzeProfilArbeit($, { modus: 'umbenennen', id: p.id }))}
                {knopf($, e, `profil-${p.id}-loeschen`, 'trash-2', W.profile.loeschen, () => setzeProfilArbeit($, { modus: 'loeschen', id: p.id }))}
              </Box>
            )}
            {aktiv === 'aendern' && (
              <Box key={`profil-${p.id}-fertig-zeile`} gap={ABSTAND.knoepfe}>
                {knopf($, e, `profil-${p.id}-fertig`, 'check', W.profile.fertig, fertig, { variant: 'primary' })}
              </Box>
            )}
            {aktiv === 'umbenennen' && (
              <Box key={`profil-${p.id}-name`} flexDirection="column" gap={ABSTAND.zeile}>
                <Input key={`profil-${p.id}-name-feld`} label={W.profile.name} placeholder={W.profile.namensfeld} value={p.name} submitLabel={W.profile.speichern} onSubmit={wert => benenneUm($, p.id, wert)} />
                <Box key={`profil-${p.id}-name-knoepfe`} gap={ABSTAND.knoepfe}>
                  {knopf($, e, `profil-${p.id}-name-abbrechen`, 'x', W.profile.abbrechen, fertig)}
                </Box>
              </Box>
            )}
            {aktiv === 'loeschen' && (
              <Box key={`profil-${p.id}-frage`} flexDirection="column" gap={ABSTAND.zeile}>
                <Text wrap="wrap">{orte.length > 0 ? W.profile.inBenutzung(p.name, orte.join(', ')) : W.profile.loeschenFrage(p.name)}</Text>
                <Box key={`profil-${p.id}-frage-knoepfe`} gap={ABSTAND.knoepfe}>
                  {orte.length === 0 && knopf($, e, `profil-${p.id}-ja`, 'trash-2', W.profile.jaLoeschen, () => loescheProfil($, p.id), { variant: 'primary' })}
                  {knopf($, e, `profil-${p.id}-nein`, 'x', W.profile.abbrechen, fertig)}
                </Box>
              </Box>
            )}
          </Box>
        )
      })}
    </Box>
  )
}
