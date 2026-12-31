// Tests des Reiters „Profile“: die Verwaltung der Zugangs-Profile, die vorhandenen Anmeldungen ohne Profil und ein weiteres Konto (Owner 24.12.2026: „profile werden nicht angezeigt“).
import { expect } from 'claude-code/testing'

import { W } from '../hooks/woerter'
import { gibt, mitSchluessel, textVon, textZeilen } from './baum'
import { LOKAL } from './beispiel'
import { befehle, kopie, mit, oeffne, starte, text, zuReiter } from './welt'
import { test } from './zeit'

test('Profile: anlegen, umbenennen, ändern und löschen starten ihre Befehle; „Anmelden“ nennt, was zu tun ist', async ($, on) => {
  const w = await starte($, on, {
    antworten: args => {
      if (args[1] === 'anlegen') return { ok: true, satz: 'Angelegt.', daten: { id: 'agent' } }
      if (args[0] === 'konto') return { ok: true, satz: 'So meldest du dich an:', daten: { zeilen: ['vercel login im Terminal'] } }
      return undefined
    },
  })
  const ui = await oeffne($, w)
  await zuReiter(ui, 'profile')
  expect(textZeilen(mitSchluessel(await ui.drawn(), 'profil-privat-github'))).toEqual(['GitHub', 'person', 'angemeldet'])
  await ui.press({ key: 'profil-privat-vercel-anmelden' })
  expect(befehle(w.log)).toEqual([mit('konto login vercel --konto person')])
  expect(textVon(await ui.drawn())).toContain('vercel login im Terminal')
  await ui.press({ key: 'profil-neu' })
  expect(befehle(w.log)).toEqual([mit('profil anlegen Neues Profil 4')])
  await ui.input({ key: 'profil-agent-name-feld', text: 'Testkonto' })
  expect(befehle(w.log)).toEqual([mit('profil umbenennen agent Testkonto')])
  await ui.press({ key: 'profil-privat-aendern' })
  expect(await text(ui)).toContain('Nicht zur Wahl: Shopify.')
  await ui.select({ key: 'profil-privat-zugang-neu', value: 'rootwork' })
  await ui.select({ key: 'profil-privat-github-konto', value: 'firma' })
  await ui.press({ key: 'profil-privat-vercel-entfernen' })
  expect(befehle(w.log)).toEqual(['profil dienst privat rootwork', 'profil dienst privat github --konto firma', 'profil dienst privat vercel --entfernen'].map(mit))
  await ui.press({ key: 'profil-privat-fertig' })
  await ui.press({ key: 'profil-privat-loeschen' })
  expect(await text(ui)).toContain(W.profile.inBenutzung('Privat', 'alles ohne eigene Wahl (Ebene Profil)'))
  await ui.press({ key: 'profil-privat-nein' })
  await ui.press({ key: 'profil-agent-klappe' })
  await ui.press({ key: 'profil-agent-loeschen' })
  await ui.press({ key: 'profil-agent-ja' })
  expect(befehle(w.log)).toEqual([mit('profil loeschen agent')])
  await ui.unmount()
})

test('Profile: bei Rootwork zählt die Adresse, bei Claude verwaltet Claude die Anmeldung', async ($, on) => {
  const w = await starte($, on)
  const ui = await oeffne($, w)
  await zuReiter(ui, 'profile')
  expect(textZeilen(mitSchluessel(await ui.drawn(), 'profil-privat-claude'))).toContain(W.profile.verwaltetClaude)
  // Offen ist das Profil, das hier gilt; die anderen klappt der Mensch auf.
  expect(gibt(await ui.drawn(), 'profil-firma-aendern')).toBe(false)
  expect(textVon(mitSchluessel(await ui.drawn(), 'profil-firma-klappe'))).toBe(W.profile.kopf('Firma', 2))
  await ui.press({ key: 'profil-firma-klappe' })
  await ui.press({ key: 'profil-firma-aendern' })
  await ui.input({ key: 'profil-firma-rootwork-adresse', text: 'https://neu.example' })
  expect(befehle(w.log)).toEqual([mit('profil dienst firma rootwork --adresse https://neu.example')])
  await ui.unmount()
})

test('Profile: ohne ein Profil steht nie eine leere Seite da, sondern jede vorhandene Anmeldung mit „Profil daraus anlegen“', async ($, on) => {
  const lokal = { ...kopie(LOKAL), profile: [] }
  lokal.werte.harness.profil = null
  const w = await starte($, on, { lokal, antworten: args => (args[1] === 'anlegen' ? { ok: true, satz: 'Angelegt.', daten: { id: 'person' } } : undefined) })
  const ui = await oeffne($, w)
  await zuReiter(ui, 'profile')
  const b = await ui.drawn()
  expect(textZeilen(b)).toContain(W.profile.keine)
  expect(textZeilen(mitSchluessel(b, 'anmeldung-person'))).toEqual(['person', 'GitHub (beispiel-person), Claude', W.profile.inKeinem, W.profile.daraus])
  await ui.press({ key: 'anmeldung-person-profil' })
  expect(befehle(w.log)).toEqual(['profil anlegen person', 'profil dienst person github --konto person', 'profil dienst person claude --konto person'].map(mit))
  expect(await text(ui)).toContain(W.profile.darausFertig('person'))
  await ui.unmount()
})

test('Profile: eine Anmeldung, die ein Profil benutzt, nennt es; scheitert ein Schritt beim Anlegen, steht sein Satz da', async ($, on) => {
  const w = await starte($, on, { antworten: args => (args[1] === 'anlegen' ? { ok: true, satz: 'Angelegt.', daten: { id: 'verein' } } : args[1] === 'dienst' ? { ok: false, satz: 'Das Konto verein gibt es nicht.' } : undefined) })
  const ui = await oeffne($, w)
  await zuReiter(ui, 'profile')
  expect(textZeilen(mitSchluessel(await ui.drawn(), 'anmeldung-person'))).toEqual(['person', 'GitHub (beispiel-person), Claude', 'im Profil Privat'])
  await ui.press({ key: 'anmeldung-verein-profil' })
  expect(await text(ui)).toContain('Das Konto verein gibt es nicht.')
  await ui.unmount()
})

test('Profile: ein weiteres Konto bekommt einen Namen und meldet sich gleich an; das Fenster sagt, wie es ausging', async ($, on) => {
  const w = await starte($, on, {
    antworten: args => {
      if (args[1] === 'login') return args[4] === 'Vergeben' ? { ok: false, satz: 'Das Konto vergeben gibt es schon.', code: 'KONTO_VORHANDEN' } : { ok: true, satz: 'Stimme im Browser zu.', daten: { konto: 'meine-firma', stand: 'wartet' } }
      if (args[1] === 'warten') return { ok: true, satz: 'GitHub ist angemeldet.' }
      return undefined
    },
  })
  const ui = await oeffne($, w)
  await zuReiter(ui, 'profile')
  // Zur Wahl stehen nur Dienste, die der Harness anmelden kann.
  expect((mitSchluessel(await ui.drawn(), 'konto-dienst').props?.options as { label: string }[]).map(o => o.label)).toEqual(['GitHub', 'Vercel', 'Canva'])
  await ui.press({ key: 'konto-anlegen' })
  expect(befehle(w.log)).toEqual([])
  expect(await text(ui)).toContain(W.profile.kontoNameFehlt)
  await ui.input({ key: 'konto-name', text: 'Meine Firma', kind: 'change' })
  await ui.press({ key: 'konto-anlegen' })
  expect(await text(ui)).toContain('Stimme im Browser zu.')
  await w.warte()
  expect(befehle(w.log)).toEqual(['konto login github --neues-konto Meine Firma', 'konto warten github --konto meine-firma'].map(mit))
  expect(await text(ui)).toContain('GitHub ist angemeldet.')
  await ui.select({ key: 'konto-dienst', value: 'vercel' })
  await ui.input({ key: 'konto-name', text: 'Vergeben' })
  expect(befehle(w.log)).toEqual([mit('konto login vercel --neues-konto Vergeben')])
  expect(await text(ui)).toContain('Das Konto vergeben gibt es schon.')
  // Nach einem Fehlschlag steht der Name noch da.
  expect(mitSchluessel(await ui.drawn(), 'konto-name').props?.value).toBe('Vergeben')
  await ui.unmount()
})

test('Profile: ist nirgends jemand angemeldet, steht das da, mit dem Weg zum ersten Konto', async ($, on) => {
  const w = await starte($, on, { lokal: { ...kopie(LOKAL), profile: [], anmeldungen: [] } })
  const ui = await oeffne($, w)
  await zuReiter(ui, 'profile')
  const b = await ui.drawn()
  expect(textZeilen(b)).toContain(W.profile.keineAnmeldung)
  expect(gibt(b, 'konto-anlegen')).toBe(true)
  await ui.unmount()
})

test('Profile: je Zugang steht, wem die Anmeldung gehört; ist der Zweck offen, beantwortet ein Knopf die Frage', async ($, on) => {
  const lokal = kopie(LOKAL)
  lokal.profile[0] = { id: 'privat', name: 'Privat', zweckOffen: true, dienste: { ...lokal.profile[0]!.dienste, github: { konto: 'person', zustand: 'angemeldet', anmelden: 'harness', wem: 'beispiel-person' }, claude: { konto: 'person', zustand: 'angemeldet', anmelden: 'claude', wem: null } } }
  const w = await starte($, on, { lokal })
  const ui = await oeffne($, w)
  await zuReiter(ui, 'profile')
  const b = await ui.drawn()
  expect(textZeilen(mitSchluessel(b, 'profil-privat-github'))).toEqual(['GitHub', 'person', 'Gehört beispiel-person.', 'angemeldet'])
  expect(textZeilen(mitSchluessel(b, 'profil-privat-claude'))).toContain(W.profile.wem(null))
  expect(textZeilen(b)).toContain(W.profile.zweckFrage)
  await ui.press({ key: 'profil-privat-firma' })
  expect(befehle(w.log)).toEqual([mit('profil zweck privat firma')])
  await ui.unmount()
})
