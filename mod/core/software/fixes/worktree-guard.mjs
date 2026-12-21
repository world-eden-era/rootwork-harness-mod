// Der Wächter von super-board vergleicht unter Windows git-Pfade (C:/...) mit aufgelösten Pfaden (C:\...) und sperrt sonst jeden Worktree.
export const WAECHTER_PFAD = '.claude/hooks/guard-worktree-path.py'
// Die Zeile in root_of() von super-board und ihr Zielwortlaut (der Kommentar steht im Original auf Englisch).
export const ORIGINALZEILE = 'return repo_root(top) if top else None'
export const ZIELZEILE = 'return repo_root(os.path.normpath(top)) if top else None  # git prints C:/..., the resolved target uses \\ on Windows'

const regexMasken = (text) => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
// Eine ganze Zeile: Einzug (Leerzeichen, Tabulator), der Wortlaut, dann Zeilenende oder Dateiende.
const zeilenForm = (wortlaut) => new RegExp(`^([ \\t]*)${regexMasken(wortlaut)}(?=\\r|\\n|$)`, 'gmu')
const treffer = (text, wortlaut) => [...text.matchAll(zeilenForm(wortlaut))]

/**
 * Setzt den Fix in den Text des Wächters. Reine Funktion: ändert keine Datei. Ergebnis { art, text, grund }:
 * art = 'geaendert' (text ist der neue Text), 'schon' (steht schon da) oder 'abweichend' (text unverändert, grund nennt, was gefunden wurde).
 */
export function wendeAn(text) {
  const original = treffer(text, ORIGINALZEILE)
  const ziel = treffer(text, ZIELZEILE)
  if (original.length === 1 && ziel.length === 0) {
    const [fund] = original
    const ende = fund.index + fund[0].length
    return { art: 'geaendert', text: text.slice(0, fund.index) + fund[1] + ZIELZEILE + text.slice(ende), grund: null }
  }
  if (original.length === 0 && ziel.length === 1) return { art: 'schon', text, grund: null }
  return {
    art: 'abweichend',
    text,
    grund: `die Zeile "${ORIGINALZEILE}" kommt ${original.length}-mal vor und die Zielzeile ${ziel.length}-mal, erwartet ist genau eine von beiden`,
  }
}
