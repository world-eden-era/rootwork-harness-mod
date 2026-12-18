// Die Zeitgrenze der Tests (übernommen aus dem alten Mod, tests/zeit.ts). Die Engine gibt jedem Test 5000 ms; die Tests dieses Mods prüfen Zustände und Texte, nie die Dauer, und auf einer Maschine,
// die ein anderes Programm voll auslastet, wird derselbe Test mehrfach so langsam (gemessen im alten Mod am 01.12.2026). Darum gilt für jeden Test dieselbe Grenze von 30 s.
import { test as engineTest, type TestRest } from 'claude-code/testing'

export const GRENZE_MS = 30_000

export function test(name: string, ...rest: TestRest): void {
  if (rest.length === 1) engineTest(name, { timeoutMs: GRENZE_MS }, rest[0])
  else engineTest(name, { timeoutMs: GRENZE_MS, ...rest[0] }, rest[1])
}
