// Das Fenster an echten Antworten des Kerns (kern.ts): Zugänge mit Grund und Ablauf, ein weiteres Konto, „wartet“ und „terminal“, der Stand der Version, „So lassen“ und die Selbstprüfung.
import { expect } from 'claude-code/testing'

import { W, zeitpunkt } from '../hooks/woerter'
import { alleKnoten, gibt, mitSchluessel, textZeilen } from './baum'
import { LOKAL } from './beispiel'
import { KERN } from './kern'
import { type Antwort, befehle, kopie, mit, oeffne, starte, text, zuReiter } from './welt'
import { test } from './zeit'

/** Die Antwort des Kerns auf einen Befehl des Fensters; einen, den kern.ts nicht kennt, hat dort noch niemand gemessen. */
function echt(args: string[]): Antwort | undefined {
  const befehl = args.slice(0, args.lastIndexOf('--sitzung')).join(' ')
  if (args[0] === 'fenster' || befehl === 'rechner pruefen') return undefined
  return KERN.antworten[befehl] ?? { ok: false, satz: `Nicht gemessen: ${befehl}` }
}

/** Der Stand im Fenster: die Beispieldaten, darüber alles, was hier zählt, vom Kern. */
const lokal = (teil: object = KERN.anfang) => {
  const stand = kopie({ ...LOKAL, ...KERN.anfang, ...teil })
  stand.werte.harness.profil = 'person'
  return stand
}

test('Kern: jeder Zugang sagt seinen Zustand, die Tage bis zum Ablauf und warum die letzte Anmeldung nicht ging', async ($, on) => {
  const w = await starte($, on, { lokal: lokal() })
  const ui = await oeffne($, w)
  await zuReiter(ui, 'profile')
  // Zugeklappt sagt ein Profil schon, dass daran etwas fehlt.
  expect(alleKnoten(mitSchluessel(await ui.drawn(), 'profil-kunde'), k => k.type === 'Svg').map(k => k.props?.alt)).toContain(W.profile.etwasFehlt)
  for (const p of ['kunde', 'firma']) await ui.press({ key: `profil-${p}-klappe` })
  const b = await ui.drawn()
  const zeilen = (key: string) => textZeilen(mitSchluessel(b, key))
  const grund = 'Letzte Anmeldung: Die Anmeldung wurde im Browser abgelehnt; nichts wurde geschrieben.'
  expect(zeilen('profil-person-vercel')).toEqual(['Vercel', 'person', W.profile.wem(null), 'läuft in 5 Tagen ab', W.profile.anmelden])
  expect(zeilen('profil-kunde-vercel')).toEqual(['Vercel', 'kunde', W.profile.wem(null), 'ist abgelaufen', W.profile.anmelden])
  expect(zeilen('profil-firma-github')).toEqual(['GitHub', W.keinKonto, 'fehlt', grund, W.profile.anmelden])
  expect(zeilen('profil-person-claude')).toEqual(['Claude', 'person', W.profile.wem(null), 'angemeldet'])
  // Was bald abläuft, ist gelb; was abgelaufen ist, geht nicht mehr und ist rot.
  const farbe = (key: string) => String(alleKnoten(mitSchluessel(b, key), k => k.type === 'Svg')[0]?.props?.source)
  expect(farbe('profil-person-vercel-zustand')).toContain(LOKAL.werte.aussehen.farben.gelb)
  expect(farbe('profil-kunde-vercel-zustand')).toContain(LOKAL.werte.aussehen.farben.rot)
  // Bei den Einstellungen steht beim geltenden Profil dasselbe.
  await zuReiter(ui, 'einstellungen')
  expect(textZeilen(mitSchluessel(await ui.drawn(), 'profil-dienst-vercel'))).toContain('läuft in 5 Tagen ab')
  await ui.unmount()
})

test('Kern: ein weiteres Konto entsteht mit einem Befehl, kommt ins gewählte Profil, und das Fenster wartet auf den Browser', async ($, on) => {
  const w = await starte($, on, { lokal: lokal(), antworten: echt })
  const ui = await oeffne($, w)
  await zuReiter(ui, 'profile')
  await ui.input({ key: 'konto-name', text: 'Meine Firma', kind: 'change' })
  await ui.select({ key: 'konto-profil', value: 'firma' })
  await ui.press({ key: 'konto-anlegen' })
  expect(await text(ui)).toContain('Öffne https://github.example/login/device und gib den Code ABCD-1234 ein.')
  Object.assign(w.stand.lokal, kopie(KERN.danach))
  await w.warte()
  expect(befehle(w.log)).toEqual(['konto login github --neues-konto Meine Firma --profil firma', 'konto warten github --konto meine-firma'].map(mit))
  expect(await text(ui)).toContain('Angemeldet als beispiel-firma.')
  await ui.press({ key: 'profil-firma-klappe' })
  expect(textZeilen(mitSchluessel(await ui.drawn(), 'profil-firma-github'))).toEqual(['GitHub', 'meine-firma', W.profile.wem('beispiel-firma'), 'angemeldet'])
  await ui.unmount()
})

test('Kern: meldet der Mensch sich selbst im Terminal an, stehen die Zeilen dafür im Fenster', async ($, on) => {
  const w = await starte($, on, { lokal: lokal(), antworten: echt })
  const ui = await oeffne($, w)
  await zuReiter(ui, 'profile')
  await ui.press({ key: 'profil-kunde-klappe' })
  await ui.press({ key: 'profil-kunde-vercel-anmelden' })
  await w.warte()
  expect(befehle(w.log)).toEqual([mit('konto login vercel --konto kunde')])
  const t = await text(ui)
  for (const teil of ['Vercel meldest du selbst im Terminal an (Konto kunde).', 'konto run --konto kunde --anmelden -- vercel login']) expect(t).toContain(teil)
  await ui.unmount()
})

test('Kern: „Aktuell“ steht nur da, wenn wirklich nachgesehen wurde; sonst steht da, dass niemand nachgesehen hat oder warum es nicht ging', async ($, on) => {
  const w = await starte($, on, { lokal: lokal() })
  const ui = await oeffne($, w)
  const kopf = async () => textZeilen(mitSchluessel(await ui.drawn(), 'kopf-version')).join('\n')
  expect(await kopf()).toContain(`0.2.0 · ${W.kopf.nieNachgesehen}`)
  Object.assign(w.stand.lokal, kopie(KERN.gescheitert))
  await ui.press({ key: 'kopf-aktualisieren' })
  expect(await kopf()).toContain('Nicht aktualisiert: Die neueste Fassung ließ sich nicht holen: Git meldet')
  Object.assign(w.stand.lokal, kopie(KERN.danach))
  await ui.press({ key: 'kopf-aktualisieren' })
  expect(await kopf()).toContain(W.kopf.aktuell(zeitpunkt(KERN.danach.fassung?.geprueft ?? '')))
  await ui.unmount()
})

test('Kern: „So lassen“ nimmt den Hinweis auf Fremdes weg, bis etwas dazukommt', async ($, on) => {
  const w = await starte($, on, { lokal: lokal(), antworten: echt })
  const ui = await oeffne($, w)
  expect(await text(ui)).toContain('Im Benutzerordner liegt Fremdmaterial, das nicht zum Harness gehört')
  Object.assign(w.stand.lokal, kopie(KERN.danach))
  await ui.press({ key: 'hinweis-so-lassen' })
  expect(befehle(w.log)).toEqual([mit('repo so-lassen')])
  expect(await text(ui)).toContain('Ein Fund bleibt, wie er ist.')
  expect(gibt(await ui.drawn(), 'hinweis-fremdmaterial')).toBe(false)
  await ui.unmount()
})

test('Kern: fehlt der Selbstprüfung eine Angabe, trägt der Mensch sie im Fenster ein, ohne Terminal', async ($, on) => {
  const w = await starte($, on, { lokal: lokal(), antworten: echt })
  const ui = await oeffne($, w)
  await zuReiter(ui, 'harness')
  await w.warte()
  const punkt = async (nr: number) => textZeilen(mitSchluessel(await ui.drawn(), `pruefpunkt-${nr}`))
  // Der Befehl mit seinen Platzhaltern steht nirgends: Er wäre so, wie er dasteht, falsch.
  expect((await punkt(0)).join('\n')).not.toContain('<')
  await ui.input({ key: 'angabe-git-name-person-git-name', text: 'Erika Muster', kind: 'change' })
  await ui.press({ key: 'pruefpunkt-0-eintragen' })
  expect(befehle(w.log)).toEqual([])
  expect(await text(ui)).toContain(W.harness.angabeFehlt('E-Mail-Adresse für Git'))
  await ui.input({ key: 'angabe-git-name-person-git-email', text: ' erika@example.invalid ', kind: 'change' })
  await ui.press({ key: 'pruefpunkt-0-eintragen' })
  expect(befehle(w.log)).toEqual(['rechner anschliessen --git-name Erika Muster --git-email erika@example.invalid', 'rechner pruefen'].map(mit))
  expect(await text(ui)).toContain('Git-Angaben für das Konto person: Erika Muster, erika@example.invalid.')
  // Bei einer einzigen Angabe genügt die Eingabetaste.
  await ui.input({ key: 'angabe-rootwork-adresse-rootwork', text: 'https://rootwork.example/' })
  expect(befehle(w.log)).toEqual(['rechner anschliessen --rootwork https://rootwork.example/', 'rechner pruefen'].map(mit))
  Object.assign(w.stand.lokal, kopie(KERN.danach))
  await ui.press({ key: 'harness-pruefen' })
  expect(await text(ui)).toContain(W.harness.pruefungOk)
  await ui.unmount()
})
