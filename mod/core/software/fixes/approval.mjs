// Ein „done“ von einem Agentenkonto gibt im Freigabe-Skript von super-board nichts frei; die Liste der Konten steht in .claude/super-board/agentenkonten.json.
export const FREIGABE_PFAD = '.claude/bin/super-board-approval.py'
// Die Zeile, nach der der Block eingefügt wird.
export const ANKERZEILE = 'DONE = re.compile(r"\\s*done[.!]?\\s*\\Z", re.I)'
// Die Prüfung des done-Autors im Original (zwei Zeilen) und die Bedingung, die dazukommt.
export const PRUEFZEILE_1 = 'if (author.get("type") == "User" and author.get("login")'
export const PRUEFZEILE_2 = 'and permission(author["login"]) in ("write", "maintain", "admin")):'
export const NEUE_BEDINGUNG = 'and not is_agent_account(author["login"])'

// Der eingefügte Block (Zeilen ohne Zeilenende; Kommentare englisch wie in super-board). Die Vorgabe steht hier und im Block gleich.
export const BLOCK = [
  '# Harness change: a `done` from an agent account never counts as human approval.',
  '# The accounts come from .claude/super-board/agentenkonten.json (written by the harness, never versioned):',
  '# {"version": 1, "konten": ["my-agent-account"], "muster": "(^|[-_.])agent($|[-_.])"}',
  '# "konten" are GitHub logins (case-insensitive), "muster" is a regular expression or null. A missing, unreadable or',
  '# invalid file means the safe default below, never "no agent accounts". Who posts the request stays unchanged.',
  'AGENT_ACCOUNTS_FILE = Path(__file__).resolve().parent.parent / "super-board" / "agentenkonten.json"',
  'AGENT_DEFAULT_ACCOUNTS = []',
  'AGENT_DEFAULT_PATTERN = r"(^|[-_.])agent($|[-_.])"',
  '',
  '',
  'def is_agent_account(login):',
  '    accounts, pattern = AGENT_DEFAULT_ACCOUNTS, AGENT_DEFAULT_PATTERN',
  '    try:',
  '        data = json.loads(AGENT_ACCOUNTS_FILE.read_text(encoding="utf-8"))',
  '        if (isinstance(data, dict) and isinstance(data.get("konten"), list)',
  '                and all(isinstance(k, str) for k in data["konten"])',
  '                and (data.get("muster") is None or isinstance(data.get("muster"), str))):',
  '            accounts, pattern = data["konten"], data.get("muster")',
  '    except (OSError, ValueError):',
  '        pass',
  '    name = str(login).lower()',
  '    if name in [k.lower() for k in accounts]:',
  '        return True',
  '    if not pattern:',
  '        return False',
  '    try:',
  '        return re.search(pattern, name, re.I) is not None',
  '    except re.error:',
  '        return re.search(AGENT_DEFAULT_PATTERN, name, re.I) is not None',
]

const regexMasken = (text) => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
// Eine ganze Zeile: Einzug (Leerzeichen, Tabulator), der Wortlaut, dann Zeilenende oder Dateiende.
const zeilenForm = (wortlaut) => new RegExp(`^([ \\t]*)${regexMasken(wortlaut)}(?=\\r|\\n|$)`, 'gmu')
const treffer = (text, wortlaut) => [...text.matchAll(zeilenForm(wortlaut))]
// Die zwei Prüfzeilen zusammen: Einzug 1, Zeilenende, Einzug 2.
const prueffolgeForm = () => new RegExp(`^([ \\t]*)${regexMasken(PRUEFZEILE_1)}(\\r?\\n)([ \\t]*)${regexMasken(PRUEFZEILE_2)}(?=\\r|\\n|$)`, 'gmu')
const bedingungForm = () => new RegExp(`^([ \\t]*)${regexMasken(NEUE_BEDINGUNG)}(?=\\r|\\n|$)`, 'gmu')
const funktionForm = () => /^def is_agent_account\(/gmu

/**
 * Setzt den Fix in den Text des Skripts. Reine Funktion: ändert keine Datei. Ergebnis { art, text, grund }:
 * art = 'geaendert' (text ist der neue Text), 'schon' (steht schon da) oder 'abweichend' (text unverändert, grund nennt, was gefunden wurde).
 */
export function wendeAn(text) {
  const anker = treffer(text, ANKERZEILE)
  const folge = [...text.matchAll(prueffolgeForm())]
  const funktion = [...text.matchAll(funktionForm())]
  const bedingung = [...text.matchAll(bedingungForm())]
  if (anker.length === 1 && folge.length === 1 && funktion.length === 0 && bedingung.length === 0) {
    const a = anker[0]
    const f = folge[0]
    const eolAnker = /^(\r?\n)/u.exec(text.slice(a.index + a[0].length))?.[1] ?? '\n'
    const einfuegung = eolAnker + BLOCK.join(eolAnker)
    const neueFolge = `${f[1]}${PRUEFZEILE_1}${f[2]}${f[3]}${NEUE_BEDINGUNG}${f[2]}${f[3]}${PRUEFZEILE_2}`
    // Die spätere Stelle zuerst ersetzen, damit der Index der früheren stimmt; die Reihenfolge im Text ist nicht festgelegt.
    const stellen = [
      { start: a.index + a[0].length, ende: a.index + a[0].length, neu: einfuegung },
      { start: f.index, ende: f.index + f[0].length, neu: neueFolge },
    ].sort((x, y) => y.start - x.start)
    let ergebnis = text
    for (const s of stellen) ergebnis = ergebnis.slice(0, s.start) + s.neu + ergebnis.slice(s.ende)
    return { art: 'geaendert', text: ergebnis, grund: null }
  }
  if (anker.length === 1 && folge.length === 0 && funktion.length === 1 && bedingung.length === 1) return { art: 'schon', text, grund: null }
  return {
    art: 'abweichend',
    text,
    grund: `die Ankerzeile DONE kommt ${anker.length}-mal vor, die Prüfung des done-Autors im Originalwortlaut ${folge.length}-mal, `
      + `is_agent_account ${funktion.length}-mal, die neue Bedingung ${bedingung.length}-mal; erwartet ist entweder 1/1/0/0 (Original) oder 1/0/1/1 (schon angewendet)`,
  }
}
