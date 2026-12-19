// Der Abschnitt „Zugangs-Profile“: die volle Verwaltung (Owner 18.12.2026: „A+B oder? volle einstellunge oder nicht? … es dürfen doch keine einstellungen im code verschwinden“): ein Profil
// wählen (in den Einstellungen, je Ebene), ansehen (je Zugang Konto und Zustand, nie ein Schlüssel oder Wert), anmelden (der Mensch stimmt im Browser zu), anlegen, ändern (je Zugang das Konto,
// Zugänge dazunehmen und entfernen), umbenennen und löschen. Die Zugänge eines Profils sind ein offener Katalog (beispieldaten.ts, `ZUGAENGE`), nicht vier feste: Owner 16.12.2026 nannte GitHub,
// Supabase, Claude und APIs als Beispiel; Owner 19.12.2026: „Zudem kann ich bei den Profilen auch keine Zugänge noch hinzufügen. Ist das gewollt? Also, was weiß ich jetzt zum Beispiel Canva
// oder Versal, wenn ich Lust habe, oder da gibt es ja zig Sachen, oder nicht?“ (Sprachdiktat; „Versal“ ist Vercel) und „Wären ja dann auch in so einem Dropdown“.
// Aufbau nach dem Raster (raster.tsx; Owner 19.12.2026: „in so einem riesen Fenster wie Sperren, so eine lange Liste, vielleicht nochmal da drinne, das in eigene grau hinterlegte Felder nochmal
// zu legen“): jedes Profil ist eine Karte über die ganze Breite (die Liste der Zugänge ist lang), und darin steht jeder Zugang als graues Feld, je nach Breite zu zweit bis viert nebeneinander.
// Gelöscht wird nur ein Profil, das auf keiner Ebene mehr gewählt ist; sonst nennt der Abschnitt, wo es noch gilt. Im Prototyp ändern Anlegen, Ändern, Umbenennen und Löschen die Beispielwerte im
// Speicher der Sitzung; das Anmelden tut nichts außer einem Satz.
import type { EngineInterface, RenderInput } from 'claude-code'

import type { Dienst } from '../types'
import { ZUGAENGE } from './beispieldaten'
import { profilGiltFuer } from './erbe'
import { type RasterEintrag, fensterBreite, zeichneRaster } from './raster'
import { ABSTAND, DIENST_STIL, FELD_BOX, KARTE_BOX, MIN_BREITE, RASTER, SCHRIFT } from './stil'
import { titel, zustandsZeile } from './symbole'
import { W, zugangName } from './woerter'
import { aendereWerte, leseProfilArbeit, leseWerte, setzeMeldung, setzeProfilArbeit } from './zustand'

const KEIN_KONTO = '__kein-konto__'
/** Der Wert der Auswahl „Zugang hinzufügen …“, solange nichts gewählt ist. */
const NEUER_ZUGANG = '__neuer-zugang__'

/** Legt ein neues Profil ohne Zugänge an und öffnet das Feld zum Benennen. */
export async function neuesProfil($: EngineInterface): Promise<void> {
  const id = `profil-${Date.now().toString(36)}`
  await aendereWerte($, alt => ({ ...alt, profile: [...alt.profile, { id, name: W.profile.neuerName(alt.profile.length + 1), dienste: {} }] }))
  await setzeProfilArbeit($, { modus: 'umbenennen', id })
}

export async function benenneUm($: EngineInterface, id: string, name: string): Promise<void> {
  const neu = name.trim()
  if (neu !== '') await aendereWerte($, alt => ({ ...alt, profile: alt.profile.map(p => (p.id === id ? { ...p, name: neu } : p)) }))
  await setzeProfilArbeit($, { modus: 'keiner', id: null })
}

/** Wählt das Konto eines Zugangs; ohne Konto fehlt die Anmeldung, mit Konto gilt sie als gegeben (im Prototyp). */
export function waehleKonto($: EngineInterface, id: string, dienst: Dienst, konto: string | null): Promise<unknown> {
  return aendereWerte($, alt => ({
    ...alt,
    profile: alt.profile.map(p => (p.id === id ? { ...p, dienste: { ...p.dienste, [dienst]: { konto, zustand: konto === null ? 'fehlt' : 'angemeldet' } } } : p)),
  }))
}

/** Nimmt einen Zugang aus dem Katalog ins Profil, zuerst ohne Konto (es fehlt noch die Anmeldung). */
export function nimmZugangDazu($: EngineInterface, id: string, dienst: Dienst): Promise<unknown> {
  return aendereWerte($, alt => ({
    ...alt,
    profile: alt.profile.map(p => (p.id === id && p.dienste[dienst] === undefined ? { ...p, dienste: { ...p.dienste, [dienst]: { konto: null, zustand: 'fehlt' } } } : p)),
  }))
}

/** Nimmt einen Zugang aus dem Profil; das Konto selbst bleibt im Harness-Ordner, nur das Profil enthält den Zugang nicht mehr. */
export function entferneZugang($: EngineInterface, id: string, dienst: Dienst): Promise<unknown> {
  return aendereWerte($, alt => ({
    ...alt,
    profile: alt.profile.map(p => (p.id === id ? { ...p, dienste: Object.fromEntries(Object.entries(p.dienste).filter(([d]) => d !== dienst)) } : p)),
  }))
}

/** Löscht ein Profil, das auf keiner Ebene mehr gewählt ist; sonst ändert es nichts. */
export async function loescheProfil($: EngineInterface, id: string): Promise<void> {
  await aendereWerte($, alt => (profilGiltFuer(alt, id).length > 0 ? alt : { ...alt, profile: alt.profile.filter(p => p.id !== id) }))
  await setzeProfilArbeit($, { modus: 'keiner', id: null })
}

export async function zeichneProfile($: EngineInterface, e: RenderInput<'Pane'>) {
  const { Box, Text, Button, Select, Input } = $.ui.resolve(e)
  const werte = await leseWerte($)
  const arbeit = await leseProfilArbeit($)
  const innen = fensterBreite(e) - RASTER.karteInnen
  return (
    <Box key="profile" flexDirection="column" gap={ABSTAND.block}>
      <Box key="profil-leiste" gap={ABSTAND.knoepfe}>
        <Button key="profil-neu" label={W.profile.neu} onPress={() => neuesProfil($)} />
      </Box>
      {werte.profile.length === 0 && <Text dimColor>{W.profile.keine}</Text>}
      {werte.profile.map(p => {
        const aktiv = arbeit.id === p.id ? arbeit.modus : 'keiner'
        const orte = profilGiltFuer(werte, p.id)
        const eintraege = Object.entries(p.dienste)
        const frei = ZUGAENGE.filter(z => p.dienste[z.id] === undefined)
        // Jeder Zugang des Profils ist ein graues Feld: Name, Konto, Zustand; beim Ändern dazu das Wahlfeld für das Konto und der Knopf „Entfernen“, sonst bei Bedarf „Anmelden“.
        const felder: RasterEintrag[] = eintraege.map(([d, z]) => {
          const s = DIENST_STIL[z.zustand]
          const konten = ZUGAENGE.find(x => x.id === d)?.konten ?? []
          return {
            key: `profil-${p.id}-${d}`,
            baue: () => (
              <Box key={`profil-${p.id}-${d}`} {...FELD_BOX} flexDirection="column" flexGrow={1} gap={ABSTAND.zeile}>
                <Text weight={SCHRIFT.name}>{zugangName(d)}</Text>
                <Text wrap="wrap">{z.konto ?? W.keinKonto}</Text>
                {zustandsZeile($, e, s, W.dienstZustand[z.zustand], { schluessel: `profil-${p.id}-${d}-zustand`, klein: true })}
                {aktiv === 'aendern' && (
                  <Select
                    key={`profil-${p.id}-${d}-konto`}
                    label={W.profile.konto}
                    options={[{ value: KEIN_KONTO, label: W.keinKonto }, ...konten.map(k => ({ value: k, label: k }))]}
                    value={z.konto ?? KEIN_KONTO}
                    onSelect={wert => waehleKonto($, p.id, d, wert === KEIN_KONTO ? null : wert)}
                  />
                )}
                {(aktiv === 'aendern' || z.zustand !== 'angemeldet') && (
                  <Box key={`profil-${p.id}-${d}-knoepfe`} gap={ABSTAND.knoepfe}>
                    {aktiv === 'aendern' && <Button key={`profil-${p.id}-${d}-entfernen`} label={W.profile.entfernen} onPress={() => entferneZugang($, p.id, d)} />}
                    {z.zustand !== 'angemeldet' && (
                      <Button key={`profil-${p.id}-${d}-anmelden`} label={W.profile.anmelden} onPress={() => setzeMeldung($, W.ohneWirkung(W.aktion.anmelden(zugangName(d))))} />
                    )}
                  </Box>
                )}
              </Box>
            ),
          }
        })
        return (
          <Box key={`profil-${p.id}`} {...KARTE_BOX} flexDirection="column" gap={ABSTAND.zeile}>
            {titel($, e, 'key-round', p.name, { schluessel: `profil-${p.id}-titel`, weight: SCHRIFT.abschnitt })}
            {eintraege.length === 0 ? <Text dimColor>{W.profile.keinZugang}</Text> : zeichneRaster($, e, `profil-${p.id}-raster`, innen, MIN_BREITE.feld, felder)}
            {aktiv === 'aendern' &&
              (frei.length > 0 ? (
                <Select
                  key={`profil-${p.id}-zugang-neu`}
                  label={W.profile.zugangHinzufuegen}
                  options={[{ value: NEUER_ZUGANG, label: W.profile.zugangWaehlen }, ...frei.map(z => ({ value: z.id, label: z.name }))]}
                  value={NEUER_ZUGANG}
                  onSelect={wert => (wert === NEUER_ZUGANG ? undefined : nimmZugangDazu($, p.id, wert))}
                />
              ) : (
                <Text size={SCHRIFT.klein} dimColor>
                  {W.profile.alleDrin}
                </Text>
              ))}
            {aktiv === 'keiner' && (
              <Box key={`profil-${p.id}-knoepfe`} gap={ABSTAND.knoepfe}>
                <Button key={`profil-${p.id}-aendern`} label={W.profile.aendern} onPress={() => setzeProfilArbeit($, { modus: 'aendern', id: p.id })} />
                <Button key={`profil-${p.id}-umbenennen`} label={W.profile.umbenennen} onPress={() => setzeProfilArbeit($, { modus: 'umbenennen', id: p.id })} />
                <Button key={`profil-${p.id}-loeschen`} label={W.profile.loeschen} onPress={() => setzeProfilArbeit($, { modus: 'loeschen', id: p.id })} />
              </Box>
            )}
            {aktiv === 'aendern' && (
              <Box key={`profil-${p.id}-fertig-zeile`} gap={ABSTAND.knoepfe}>
                <Button key={`profil-${p.id}-fertig`} label={W.profile.fertig} variant="primary" onPress={() => setzeProfilArbeit($, { modus: 'keiner', id: null })} />
              </Box>
            )}
            {aktiv === 'umbenennen' && (
              <Box key={`profil-${p.id}-name`} flexDirection="column" gap={ABSTAND.zeile}>
                <Input key={`profil-${p.id}-name-feld`} label={W.profile.name} placeholder={W.profile.namensfeld} value={p.name} onSubmit={wert => benenneUm($, p.id, wert)} />
                <Box key={`profil-${p.id}-name-knoepfe`} gap={ABSTAND.knoepfe}>
                  <Button key={`profil-${p.id}-name-abbrechen`} label={W.profile.abbrechen} onPress={() => setzeProfilArbeit($, { modus: 'keiner', id: null })} />
                </Box>
              </Box>
            )}
            {aktiv === 'loeschen' && (
              <Box key={`profil-${p.id}-frage`} flexDirection="column" gap={ABSTAND.zeile}>
                <Text wrap="wrap">{orte.length > 0 ? W.profile.inBenutzung(p.name, orte.join(', ')) : W.profile.loeschenFrage(p.name)}</Text>
                <Box gap={ABSTAND.knoepfe}>
                  {orte.length === 0 && <Button key={`profil-${p.id}-ja`} label={W.profile.jaLoeschen} variant="primary" onPress={() => loescheProfil($, p.id)} />}
                  <Button key={`profil-${p.id}-nein`} label={W.profile.abbrechen} onPress={() => setzeProfilArbeit($, { modus: 'keiner', id: null })} />
                </Box>
              </Box>
            )}
          </Box>
        )
      })}
    </Box>
  )
}
