// Fünf Stellen in super-board: Zwei Rechner nehmen nie dieselbe Karte, das Pre-flight läuft auch mit vielen Karten unter Windows,
// die Agenten suchen gezielt nach Zweigen, und der Prüfer setzt den Pull Request vor dem Zusammenführen auf „bereit“.
const alsBytes = (text) => Buffer.from(text, 'utf8').toString('latin1')

const SPACE = (n) => ' '.repeat(n)

// ---- Fix 1: Zuständige in items() ------------------------------------------------------------------------------------------------------------------------------

const ITEMS_ISSUE_ALT = '... on Issue { number title url repository{ nameWithOwner } labels(first:30){ nodes{ name } } }'
const ITEMS_ISSUE_NEU = '... on Issue { number title url repository{ nameWithOwner } labels(first:30){ nodes{ name } } assignees(first:10){ nodes{ login } } }'
const ITEMS_PR_ALT = '... on PullRequest { number title url repository{ nameWithOwner } labels(first:30){ nodes{ name } } }'
const ITEMS_PR_NEU = '... on PullRequest { number title url repository{ nameWithOwner } labels(first:30){ nodes{ name } } assignees(first:10){ nodes{ login } } }'
const ITEMS_CONTENT_ALT = `{ number: .content.number, url: .content.url,\n${SPACE(28)}repository: .content.repository.nameWithOwner } end)) }`
const ITEMS_CONTENT_NEU = `{ number: .content.number, url: .content.url,\n${SPACE(28)}repository: .content.repository.nameWithOwner,\n${SPACE(28)}assignees: [ (.content.assignees.nodes // [])[].login ] } end)) }`

// ---- Fix 2: Claim gegenlesen -----------------------------------------------------------------------------------------------------------------------------------

// Der Schluss von try_claim_assignee bis zum Anfang der nächsten Funktion: die schließende Klammer des `|| {`-Blocks vom Hinzufügen, `return 0`, das Ende der Funktion.
const CLAIM_ALT = '  }\n  return 0\n}\n\ndispatch_lane() {'
const CLAIM_BLOCK = [
  '  # Harness change: adding an assignee does not fail when someone else already holds the card (an issue takes up to 10',
  '  # assignees), so the add above is not a mutex. Read the assignees back and go on only if they are exactly [bot_identity] (super-board',
  '  # run-workflow.md, step 3, Claim); any other set means another run or a person holds the card: take our own name off again and skip',
  '  # it. A failed read counts as lost.',
  '  local claim_seen',
  '  gh_checkpoint',
  '  claim_seen=$(gh issue view "$issue" --json assignees -q \'[.assignees[].login] | sort | join(",")\' 2>/dev/null) || claim_seen="?"',
  '  if [ "$(printf \'%s\' "$claim_seen" | tr \'[:upper:]\' \'[:lower:]\')" != "$(printf \'%s\' "$BOT_LOGIN" | tr \'[:upper:]\' \'[:lower:]\')" ]; then',
  '    gh issue edit "$issue" --remove-assignee "$BOT_LOGIN" >/dev/null 2>&1 || true',
  '    log "claim lost on #${issue} (assignees now: ${claim_seen}) - skipping this tick"',
  '    return 1',
  '  fi',
].join('\n')
const CLAIM_NEU = `  }\n${CLAIM_BLOCK}\n  return 0\n}\n\ndispatch_lane() {`

// ---- Fix 3: Pre-flight mit Dateien ----------------------------------------------------------------------------------------------------------------------------

const PREFLIGHT_ALT = [
  'jq -n --argjson targets "$TARGETS" --argjson merged "$MERGED" --argjson open "$OPEN" \\',
  '      --argjson closed "$CLOSED" --argjson cards "$CARDS" --arg files "$FILES" \\',
  `      --argjson th "$THRESHOLD" '`,
].join('\n')
const PREFLIGHT_NEU = [
  '# Harness change: the data go to jq as files, not as arguments. On Windows a command line holds about 32 KB, and a few dozen closed issues',
  '# and merged PRs with their text exceed that ("Argument list too long", exit 126): the pre-flight was blind and no card was built.',
  '_PF=$(mktemp -d); trap \'rm -rf "$_PF"\' EXIT',
  'printf \'%s\' "$TARGETS" > "$_PF/targets"; printf \'%s\' "$MERGED" > "$_PF/merged"; printf \'%s\' "$OPEN" > "$_PF/open"; printf \'%s\' "$CLOSED" > "$_PF/closed"; printf \'%s\' "$CARDS" > "$_PF/cards"',
  'jq -n --slurpfile targets_f "$_PF/targets" --slurpfile merged_f "$_PF/merged" --slurpfile open_f "$_PF/open" \\',
  '      --slurpfile closed_f "$_PF/closed" --slurpfile cards_f "$_PF/cards" --arg files "$FILES" \\',
  `      --argjson th "$THRESHOLD" '`,
  '  ($targets_f[0]) as $targets | ($merged_f[0]) as $merged | ($open_f[0]) as $open | ($closed_f[0]) as $closed | ($cards_f[0]) as $cards |',
].join('\n')

// ---- Fix 4 und 5: Anweisung der Agenten in super-board-wave.js ----------------------------------------------------------------------------------------------------

const BT = '`'

// Die Formenliste der Lesungen (READ_SHAPES). Eingefügt wird eine Zeile vor dem Satz über den Fehlschlag eines Aufrufs; als Anker dient die vorige Zeile mit, damit `alt` im neuen Text nicht mehr vorkommt.
const LESUNG_ZEILE_VORHER = `  ${BT}- issue state: --kind state -- issue view <N> --json state --jq .state${BT},`
const LESUNG_ZEILE_NACHHER = `  ${BT}A read whose output misses its shape exits 64 for that call only and prints the valid form: fix the read, do not halt.${BT},`
const LESUNG_ALT = `${LESUNG_ZEILE_VORHER}
${LESUNG_ZEILE_NACHHER}`
const LESUNG_NEU = [
  LESUNG_ZEILE_VORHER,
  `  ${BT}- a lookup of PRs or issues by branch or state (pr list --head <branch> --state all ..., issue list ...): --kind json -- <gh args>. Never --kind prs-open, prs-merged or issues-closed: those are the pre-flight's fixed lists (title, body, url, headRefName, files), and any other query shape halts the whole run.${BT},`,
  LESUNG_ZEILE_NACHHER,
].join(String.fromCharCode(10))

// Der Schritt „PR bereit setzen“ der Prüf-Lane (REVIEW_MEMORY). Die Zeile kommt vor „Merge only via …“; als Anker dient der Kommentar davor.
const READY_ZEILE_VORHER = `  // Merge policy + migrations live in the gate (run.md → Merge protocol step 5).`
const READY_ZEILE_NACHHER = `  ${BT}Merge only via super-board-merge-gate.sh.`
const READY_ALT = `${READY_ZEILE_VORHER}\n${READY_ZEILE_NACHHER}`
const READY_NEU = [
  READY_ZEILE_VORHER,
  `  ${BT}Before the merge gate mark the PR ready: gh pr ready <PR> (run.md -> Merge protocol step 1; idempotent, no-op if already ready). The builder opens a draft, and merging a draft fails and halts the run.${BT},`,
  READY_ZEILE_NACHHER,
].join(String.fromCharCode(10))

/**
 * Die fünf Fixe. `stellen`: { alt, neu }; `alt` steht im Original genau einmal, `neu` nach dem Fix genau einmal. Beide kommen mit \n; bei einer Datei mit CRLF werden sie umgewandelt.
 */
export const FIXE = Object.freeze([
  Object.freeze({
    id: 'zustaendigeInItems',
    name: 'Zuständige in der Kartenliste (super-board-card.sh, items)',
    pfad: '.claude/bin/super-board-card.sh',
    stellen: Object.freeze([
      Object.freeze({ alt: ITEMS_ISSUE_ALT, neu: ITEMS_ISSUE_NEU }),
      Object.freeze({ alt: ITEMS_PR_ALT, neu: ITEMS_PR_NEU }),
      Object.freeze({ alt: ITEMS_CONTENT_ALT, neu: ITEMS_CONTENT_NEU }),
    ]),
  }),
  Object.freeze({
    id: 'claimGegenlesen',
    name: 'Claim gegenlesen (super-board-run.sh, try_claim_assignee)',
    pfad: '.claude/bin/super-board-run.sh',
    stellen: Object.freeze([Object.freeze({ alt: CLAIM_ALT, neu: CLAIM_NEU })]),
  }),
  Object.freeze({
    id: 'preflightDateien',
    name: 'Pre-flight mit Dateien statt Argumenten (super-board-preflight.sh)',
    pfad: '.claude/bin/super-board-preflight.sh',
    stellen: Object.freeze([Object.freeze({ alt: PREFLIGHT_ALT, neu: PREFLIGHT_NEU })]),
  }),
  Object.freeze({
    id: 'laneLesungen',
    name: 'Lesungen der Lanes (super-board-wave.js, READ_SHAPES)',
    pfad: '.claude/workflows/super-board-wave.js',
    stellen: Object.freeze([Object.freeze({ alt: LESUNG_ALT, neu: LESUNG_NEU })]),
  }),
  Object.freeze({
    id: 'laneReady',
    name: 'PR bereit setzen vor dem Merge in der Anweisung des Prüfers (super-board-wave.js, REVIEW_MEMORY)',
    pfad: '.claude/workflows/super-board-wave.js',
    stellen: Object.freeze([Object.freeze({ alt: READY_ALT, neu: READY_NEU })]),
  }),
])
export const FIX_IDS = Object.freeze(FIXE.map((fix) => fix.id))

const zaehle = (text, suche) => {
  let n = 0
  for (let i = text.indexOf(suche); i !== -1; i = text.indexOf(suche, i + suche.length)) n += 1
  return n
}

/**
 * Setzt einen Fix in den Text. Reine Funktion. Ergebnis { art, text, grund }: art = 'geaendert', 'schon' oder 'abweichend' (text unverändert; grund nennt, was gefunden wurde).
 */
export function wendeAn(text, fix) {
  const crlf = text.includes('\r\n')
  const form = (s) => alsBytes(crlf ? s.replace(/\n/gu, '\r\n') : s)
  const zahlen = fix.stellen.map((stelle) => ({ alt: zaehle(text, form(stelle.alt)), neu: zaehle(text, form(stelle.neu)) }))
  if (zahlen.every((z) => z.alt === 1 && z.neu === 0)) {
    let ergebnis = text
    for (const stelle of fix.stellen) ergebnis = ergebnis.replace(form(stelle.alt), () => form(stelle.neu))
    return { art: 'geaendert', text: ergebnis, grund: null }
  }
  if (zahlen.every((z) => z.alt === 0 && z.neu === 1)) return { art: 'schon', text, grund: null }
  return {
    art: 'abweichend',
    text,
    grund: `die Stellen kommen im Originalwortlaut ${zahlen.map((z) => z.alt).join('/')}-mal vor und im Wortlaut des Fixes ${zahlen.map((z) => z.neu).join('/')}-mal; erwartet ist 1/…/1 und 0/…/0 (Original) oder 0/…/0 und 1/…/1 (schon angewendet)`,
  }
}
