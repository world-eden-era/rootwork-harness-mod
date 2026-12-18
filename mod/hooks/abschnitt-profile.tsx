// Der Abschnitt „Zugangs-Profile“: die volle Verwaltung (Owner 18.12.2026: „A+B oder? volle einstellunge oder nicht? … es dürfen doch keine einstellungen im code verschwinden“): ein Profil
// wählen (in den Einstellungen, je Ebene), ansehen (je Dienst Konto und Zustand, nie ein Schlüssel oder Wert), anmelden (der Mensch stimmt im Browser zu), anlegen, ändern (je Dienst das Konto),
// umbenennen und löschen. Ein Profil bündelt GitHub, Supabase, Claude und APIs (Owner 16.12.2026). Gelöscht wird nur ein Profil, das auf keiner Ebene mehr gewählt ist; sonst nennt der Abschnitt, wo es noch
// gilt. Im Prototyp ändern Anlegen, Ändern, Umbenennen und Löschen die Beispielwerte im Speicher der Sitzung; das Anmelden tut nichts außer einem Satz.
import type { EngineInterface, RenderInput } from 'claude-code'

import type { Dienst, Profil } from '../types'
import { KONTEN } from './beispieldaten'
import { profilGiltFuer } from './erbe'
import { ABSTAND, DIENST_STIL, KARTE_BOX, SCHRIFT } from './stil'
import { W } from './woerter'
import { aendereWerte, leseProfilArbeit, leseWerte, setzeMeldung, setzeProfilArbeit } from './zustand'

const DIENSTE: readonly Dienst[] = ['github', 'supabase', 'claude', 'apis']
const KEIN_KONTO = '__kein-konto__'

const leereDienste = (): Profil['dienste'] => ({
  github: { konto: null, zustand: 'fehlt' },
  supabase: { konto: null, zustand: 'fehlt' },
  claude: { konto: null, zustand: 'fehlt' },
  apis: { konto: null, zustand: 'fehlt' },
})

/** Legt ein neues Profil ohne Konten an und öffnet das Feld zum Benennen. */
export async function neuesProfil($: EngineInterface): Promise<void> {
  const id = `profil-${Date.now().toString(36)}`
  await aendereWerte($, alt => ({ ...alt, profile: [...alt.profile, { id, name: W.profile.neuerName(alt.profile.length + 1), dienste: leereDienste() }] }))
  await setzeProfilArbeit($, { modus: 'umbenennen', id })
}

export async function benenneUm($: EngineInterface, id: string, name: string): Promise<void> {
  const neu = name.trim()
  if (neu !== '') await aendereWerte($, alt => ({ ...alt, profile: alt.profile.map(p => (p.id === id ? { ...p, name: neu } : p)) }))
  await setzeProfilArbeit($, { modus: 'keiner', id: null })
}

/** Wählt das Konto eines Dienstes; ohne Konto fehlt die Anmeldung, mit Konto gilt sie als gegeben (im Prototyp). */
export function waehleKonto($: EngineInterface, id: string, dienst: Dienst, konto: string | null): Promise<unknown> {
  return aendereWerte($, alt => ({
    ...alt,
    profile: alt.profile.map(p => (p.id === id ? { ...p, dienste: { ...p.dienste, [dienst]: { konto, zustand: konto === null ? 'fehlt' : 'angemeldet' } } } : p)),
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
  return (
    <Box key="profile" flexDirection="column" gap={ABSTAND.block}>
      <Button key="profil-neu" label={W.profile.neu} onPress={() => neuesProfil($)} />
      {werte.profile.length === 0 && <Text dimColor>{W.profile.keine}</Text>}
      {werte.profile.map(p => {
        const aktiv = arbeit.id === p.id ? arbeit.modus : 'keiner'
        const orte = profilGiltFuer(werte, p.id)
        return (
          <Box key={`profil-${p.id}`} {...KARTE_BOX} flexDirection="column" gap={ABSTAND.zeile}>
            <Text weight={SCHRIFT.name}>{p.name}</Text>
            {DIENSTE.map(d => {
              const z = p.dienste[d]
              const s = DIENST_STIL[z.zustand]
              return (
                <Box key={`profil-${p.id}-${d}`} gap={ABSTAND.knoepfe} alignItems="center">
                  <Text>
                    <Text dimColor>{`${W.dienst[d]} · `}</Text>
                    <Text>{`${z.konto ?? W.keinKonto} · `}</Text>
                    <Text color={s.farbe}>{`${s.symbol} ${W.dienstZustand[z.zustand]}`}</Text>
                  </Text>
                  {aktiv === 'aendern' && (
                    <Select
                      key={`profil-${p.id}-${d}-konto`}
                      label={W.profile.konto}
                      options={[{ value: KEIN_KONTO, label: W.keinKonto }, ...KONTEN[d].map(k => ({ value: k, label: k }))]}
                      value={z.konto ?? KEIN_KONTO}
                      onSelect={wert => waehleKonto($, p.id, d, wert === KEIN_KONTO ? null : wert)}
                    />
                  )}
                  {z.zustand !== 'angemeldet' && (
                    <Button key={`profil-${p.id}-${d}-anmelden`} label={W.profile.anmelden} onPress={() => setzeMeldung($, W.ohneWirkung(W.aktion.anmelden(W.dienst[d])))} />
                  )}
                </Box>
              )
            })}
            {aktiv === 'keiner' && (
              <Box key={`profil-${p.id}-knoepfe`} gap={ABSTAND.knoepfe}>
                <Button key={`profil-${p.id}-aendern`} label={W.profile.aendern} onPress={() => setzeProfilArbeit($, { modus: 'aendern', id: p.id })} />
                <Button key={`profil-${p.id}-umbenennen`} label={W.profile.umbenennen} onPress={() => setzeProfilArbeit($, { modus: 'umbenennen', id: p.id })} />
                <Button key={`profil-${p.id}-loeschen`} label={W.profile.loeschen} onPress={() => setzeProfilArbeit($, { modus: 'loeschen', id: p.id })} />
              </Box>
            )}
            {aktiv === 'aendern' && (
              <Button key={`profil-${p.id}-fertig`} label={W.profile.fertig} variant="primary" onPress={() => setzeProfilArbeit($, { modus: 'keiner', id: null })} />
            )}
            {aktiv === 'umbenennen' && (
              <Box key={`profil-${p.id}-name`} flexDirection="column" gap={ABSTAND.zeile}>
                <Input key={`profil-${p.id}-name-feld`} label={W.profile.name} placeholder={W.profile.namensfeld} value={p.name} onSubmit={wert => benenneUm($, p.id, wert)} />
                <Button key={`profil-${p.id}-name-abbrechen`} label={W.profile.abbrechen} onPress={() => setzeProfilArbeit($, { modus: 'keiner', id: null })} />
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
