// Tests des Rasters (hooks/raster.tsx): reine Rechnung, ohne Engine. Wie viele Blöcke nebeneinander stehen und wie breit jeder ist, folgt aus der Breite des Fensters (Owner 19.12.2026:
// „bei so schmalen Sachen, das alleine zu stellen nach links, das ist totaler Schwachsinn“).
import { expect } from 'claude-code/testing'
import { test } from './zeit'

import { spaltenFuer, teileInZeilen, zellenBreite } from '../hooks/raster'

const eintraege = (n: number, breit: readonly number[] = []) => Array.from({ length: n }, (_, i) => ({ nr: i, breit: breit.includes(i) }))
const aufbau = (n: number, spalten: number, breit: readonly number[] = []) => teileInZeilen(eintraege(n, breit), spalten).map(z => z.map(x => x.nr))

test('Raster: wie viele Blöcke in eine Breite passen, mit einer Lücke von einer Zelle; mindestens einer, auch bei einem sehr schmalen Fenster', () => {
  expect(spaltenFuer(98, 22)).toBe(4)
  expect(spaltenFuer(98, 30)).toBe(3)
  expect(spaltenFuer(98, 44)).toBe(2)
  expect(spaltenFuer(94, 30)).toBe(3)
  expect(spaltenFuer(54, 30)).toBe(1)
  expect(spaltenFuer(138, 30)).toBe(4)
  expect(spaltenFuer(10, 30)).toBe(1)
})

test('Raster: die Blöcke verteilen sich gleichmäßig auf die nötigen Zeilen, nie ein einzelner Block allein hinter einer vollen Zeile, wenn es sich vermeiden lässt', () => {
  expect(aufbau(3, 3)).toEqual([[0, 1, 2]])
  expect(aufbau(5, 3)).toEqual([[0, 1, 2], [3, 4]])
  expect(aufbau(5, 4)).toEqual([[0, 1, 2], [3, 4]])
  expect(aufbau(4, 3)).toEqual([[0, 1], [2, 3]])
  expect(aufbau(7, 3)).toEqual([[0, 1, 2], [3, 4], [5, 6]])
  expect(aufbau(5, 1)).toEqual([[0], [1], [2], [3], [4]])
  expect(aufbau(2, 3)).toEqual([[0, 1]])
  expect(aufbau(0, 3)).toEqual([])
})

test('Raster: ein breiter Block steht allein in einer ganzen Zeile und trennt die Blöcke davor und danach', () => {
  expect(aufbau(4, 2, [0])).toEqual([[0], [1, 2], [3]])
  expect(aufbau(4, 2, [2])).toEqual([[0, 1], [2], [3]])
  expect(aufbau(4, 2, [0, 1, 2, 3])).toEqual([[0], [1], [2], [3]])
  expect(aufbau(5, 3, [4])).toEqual([[0, 1], [2, 3], [4]])
})

test('Raster: die Breite eines Blocks füllt seine Zeile bis auf den Rest der Teilung; ein einzelner Block der letzten Zeile steht über die ganze Zeile', () => {
  expect(zellenBreite(3, 94)).toBe(30)
  expect(zellenBreite(2, 94)).toBe(46)
  expect(zellenBreite(1, 94)).toBe(94)
  expect(zellenBreite(4, 98)).toBe(23)
  for (const breite of [58, 94, 98, 134, 138]) {
    for (let anzahl = 1; anzahl <= 5; anzahl += 1) {
      const b = zellenBreite(anzahl, breite)
      const belegt = anzahl * b + (anzahl - 1)
      expect(belegt, `${anzahl} Blöcke in ${breite}`).toBeLessThanOrEqual(breite)
      expect(breite - belegt, `${anzahl} Blöcke in ${breite}: der Rest der Teilung bleibt kleiner als die Zahl der Blöcke`).toBeLessThan(anzahl)
    }
  }
})
