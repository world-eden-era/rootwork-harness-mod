// Git im Harness-Ordner: Ausnahmen in .git/info/exclude, `git check-ignore` und die erzeugte gitconfig eines Kontos.
//
// Konten, Schlüssel und Laufzeitdaten liegen im Harness-Ordner und dürfen nie in ein Commit kommen: Das Hilfsprogramm macht nach der Installation
// `git add -A`, ein älterer Stand der .gitignore kennt die Zeilen nicht. Darum steht jeder geschützte Ort zusätzlich lokal in `.git/info/exclude`
// (nicht versioniert), und `bind` und `check` prüfen mit `git check-ignore`, dass Git ihn wirklich ausnimmt.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { KontenFehler, istObjekt, istText } from "./einstellungen.mjs";

/** Ein Git-Aufruf ohne Shell. Rückgabe { status, stdout, stderr, fehler }; status null, wenn Git nicht startet. */
export function gitLauf(argumente, { cwd, timeout = 30_000, env } = {}) {
  const lauf = spawnSync("git", argumente, { cwd, encoding: "utf8", windowsHide: true, timeout, ...(env ? { env } : {}) });
  return { status: lauf.status ?? null, stdout: String(lauf.stdout ?? ""), stderr: String(lauf.stderr ?? ""), fehler: lauf.error ? lauf.error.message : null };
}

// Der echte Pfad (Verweise und 8.3-Namen aufgelöst); gibt es das Ende noch nicht, gilt der echte Pfad des tiefsten vorhandenen Ordners davor.
function echterPfad(pfad) {
  const rest = [];
  let aktuell = path.resolve(pfad);
  for (;;) {
    try { return path.join(fs.realpathSync.native(aktuell), ...rest.reverse()); } catch { /* weiter nach oben */ }
    const eltern = path.dirname(aktuell);
    if (eltern === aktuell) return path.resolve(pfad);
    rest.push(path.basename(aktuell));
    aktuell = eltern;
  }
}

/** Die Git-Wurzel, zu der `ordner` gehört, oder null (kein Repository, Git nicht startbar). */
export function gitWurzelVon(ordner) {
  if (!fs.existsSync(ordner)) return null;
  const lauf = gitLauf(["-C", ordner, "rev-parse", "--show-toplevel"]);
  const text = lauf.status === 0 ? lauf.stdout.trim() : "";
  return text ? path.resolve(text) : null;
}

/**
 * Ignoriert Git `pfad` (eine Datei oder ein noch nicht vorhandener Pfad unter einem ignorierten Ordner)? Gehört der Pfad zu keinem Repository, kann nichts
 * committet werden: ignoriert. Lässt sich Git nicht fragen, gilt der Pfad als nicht ignoriert (sicher: dann meldet der Aufrufer es).
 */
export function istIgnoriert(wurzel, pfad) {
  const git = gitWurzelVon(wurzel);
  if (!git) return true;
  const ziel = path.resolve(pfad);
  const relativ = path.relative(echterPfad(git), echterPfad(ziel));
  if (relativ.startsWith("..") || path.isAbsolute(relativ)) return true;
  const lauf = gitLauf(["-C", git, "check-ignore", "-q", "--", relativ.split(path.sep).join("/")]);
  return lauf.status === 0;
}

/** Die Datei `info/exclude` des Repositorys von `ordner` (auch bei einem Worktree) oder null. */
export function ausnahmeDatei(ordner) {
  const lauf = gitLauf(["-C", ordner, "rev-parse", "--git-path", "info/exclude"]);
  const text = lauf.status === 0 ? lauf.stdout.trim() : "";
  return text ? path.resolve(ordner, text) : null;
}

/**
 * Trägt geschützte Orte in `.git/info/exclude` ein, soweit Git sie nicht schon ausnimmt. `orte`: relativ zu `wurzel`, ein Ordner mit `/` am Ende.
 * Die Zeile ist immer von der Git-Wurzel aus verankert (`/user-projects/x/runtime/`), auch wenn `wurzel` in einem größeren Repository liegt.
 * Rückgabe { ok, hinzugefuegt: [Zeile], schonIgnoriert: [Ort], grund } (ok false: Git ignoriert einen Ort trotz Zeile nicht; grund sagt welchen).
 */
export function ausnahmenEintragen(wurzel, orte, { dryRun = false } = {}) {
  const git = gitWurzelVon(wurzel);
  if (!git) return { ok: true, hinzugefuegt: [], schonIgnoriert: [], grund: "kein Git-Repository: nichts kann committet werden" };
  const vorsatz = path.relative(echterPfad(git), echterPfad(wurzel)).split(path.sep).filter(Boolean).join("/");
  const hinzugefuegt = [];
  const schonIgnoriert = [];
  for (const ort of orte) {
    const sauber = String(ort).replaceAll("\\", "/").replace(/^\.?\//u, "");
    const istOrdner = sauber.endsWith("/");
    const fuehler = istOrdner ? path.join(wurzel, sauber, ".rootwork-ausnahme") : path.join(wurzel, sauber);
    if (istIgnoriert(wurzel, fuehler)) { schonIgnoriert.push(ort); continue; }
    hinzugefuegt.push(`/${vorsatz ? `${vorsatz}/` : ""}${sauber}`);
  }
  if (!hinzugefuegt.length || dryRun) return { ok: true, hinzugefuegt, schonIgnoriert, grund: null };
  const datei = ausnahmeDatei(wurzel);
  if (!datei) return { ok: false, hinzugefuegt: [], schonIgnoriert, grund: "die Datei .git/info/exclude ist nicht zu finden" };
  let vorher = "";
  try { vorher = fs.readFileSync(datei, "utf8"); } catch { vorher = ""; }
  const vorhanden = new Set(vorher.split(/\r?\n/u));
  const neu = hinzugefuegt.filter((zeile) => !vorhanden.has(zeile));
  if (neu.length) {
    fs.mkdirSync(path.dirname(datei), { recursive: true });
    fs.appendFileSync(datei, `${vorher && !vorher.endsWith("\n") ? "\n" : ""}${neu.join("\n")}\n`);
  }
  for (const ort of orte) {
    const sauber = String(ort).replaceAll("\\", "/").replace(/^\.?\//u, "");
    const fuehler = sauber.endsWith("/") ? path.join(wurzel, sauber, ".rootwork-ausnahme") : path.join(wurzel, sauber);
    if (!istIgnoriert(wurzel, fuehler)) return { ok: false, hinzugefuegt, schonIgnoriert, grund: `Git ignoriert ${ort} trotz der Zeile in ${datei} nicht (eine andere Regel hebt sie auf?)` };
  }
  return { ok: true, hinzugefuegt, schonIgnoriert, grund: null };
}

/**
 * Nimmt die Zeilen wieder aus .git/info/exclude, die `ausnahmenEintragen` für diese Orte geschrieben hat (dieselbe Form: `/<Vorsatz>/<Ort>`). Andere Zeilen und die .gitignore bleiben unberührt.
 * Rückgabe { ok, entfernt: [Zeile] }.
 */
export function ausnahmenEntfernen(wurzel, orte, { dryRun = false } = {}) {
  const git = gitWurzelVon(wurzel);
  const datei = git ? ausnahmeDatei(wurzel) : null;
  if (!datei) return { ok: true, entfernt: [] };
  const vorsatz = path.relative(echterPfad(git), echterPfad(wurzel)).split(path.sep).filter(Boolean).join("/");
  const gesucht = new Set(orte.map((ort) => `/${vorsatz ? `${vorsatz}/` : ""}${String(ort).replaceAll("\\", "/").replace(/^\.?\//u, "")}`));
  let text;
  try { text = fs.readFileSync(datei, "utf8"); } catch { return { ok: true, entfernt: [] }; }
  const ohneUmbruch = (zeile) => zeile.replace(/\r?\n$/u, "");
  const zeilen = text.split(/(?<=\n)/u);
  const entfernt = zeilen.filter((zeile) => gesucht.has(ohneUmbruch(zeile))).map(ohneUmbruch);
  if (entfernt.length && !dryRun) fs.writeFileSync(datei, zeilen.filter((zeile) => !gesucht.has(ohneUmbruch(zeile))).join(""));
  return { ok: true, entfernt };
}

// ---- gitconfig eines Kontos ---------------------------------------------------------------------------------------------------------

const quoteWert = (wert) => `"${String(wert).replaceAll("\\", "\\\\").replaceAll("\"", "\\\"")}"`;

/**
 * Der Text der gitconfig eines Kontos (GIT_CONFIG_GLOBAL): Identität aus accounts.json, die Liste der Anmelde-Helfer zurückgesetzt (der Git Credential
 * Manager des Systems gilt nicht) und für github.com die GitHub-CLI als Helfer. Zusätzliche Einstellungen aus `git.extra` ({"core.longpaths": "true"}).
 * Wirft KontenFehler ohne Name oder E-Mail: ohne Identität bindet der Harness Git nicht (die globale ~/.gitconfig gälte dann nicht mehr).
 */
export function gitconfigErzeugen(gitEintrag) {
  if (!istObjekt(gitEintrag) || !istText(gitEintrag.name) || !istText(gitEintrag.email)) {
    throw new KontenFehler(["die Git-Identität fehlt: accounts.json konten.<Konto>.git braucht name und email (harness konto anlegen <Konto> --git-name ... --git-email ...)"], "GIT_IDENTITAET");
  }
  const zeilen = [
    "# Erzeugt von harness konto bind. Nicht von Hand ändern: bind erzeugt die Datei neu aus accounts.json.",
    "[user]",
    `\tname = ${quoteWert(gitEintrag.name.trim())}`,
    `\temail = ${quoteWert(gitEintrag.email.trim())}`,
    "[credential]",
    "\thelper =",
  ];
  for (const host of ["https://github.com", "https://gist.github.com"]) {
    zeilen.push(`[credential "${host}"]`, "\thelper =", "\thelper = !gh auth git-credential");
  }
  const gruppen = new Map();
  for (const [schluessel, wert] of Object.entries(gitEintrag.extra ?? {}).sort(([a], [b]) => a.localeCompare(b, "en"))) {
    const teile = String(schluessel).split(".");
    if (teile.length < 2 || teile.some((teil) => !/^[A-Za-z0-9_-]+$/u.test(teil))) throw new KontenFehler([`git.extra: ${JSON.stringify(schluessel)} ist kein Name der Form abschnitt.schluessel`], "GIT_EXTRA");
    const name = teile.at(-1);
    const abschnitt = teile.length > 2 ? `${teile[0]} "${teile.slice(1, -1).join(".")}"` : teile[0];
    if (!gruppen.has(abschnitt)) gruppen.set(abschnitt, []);
    gruppen.get(abschnitt).push(`\t${name} = ${quoteWert(wert)}`);
  }
  for (const [abschnitt, eintraege] of gruppen) zeilen.push(`[${abschnitt}]`, ...eintraege);
  return `${zeilen.join("\n")}\n`;
}

/** Schreibt die gitconfig eines Kontos nach `<ordner>/gitconfig` (nur bei geändertem Inhalt). Rückgabe { datei, geaendert }. */
export function gitconfigSchreiben(gitOrdner, gitEintrag, { dryRun = false } = {}) {
  const text = gitconfigErzeugen(gitEintrag);
  const datei = path.join(gitOrdner, "gitconfig");
  let alt = null;
  try { alt = fs.readFileSync(datei, "utf8"); } catch { alt = null; }
  if (alt === text) return { datei, geaendert: false };
  if (!dryRun) {
    fs.mkdirSync(gitOrdner, { recursive: true });
    const temp = `${datei}.neu-${process.pid}`;
    try { fs.writeFileSync(temp, text); fs.renameSync(temp, datei); } finally { fs.rmSync(temp, { force: true }); }
  }
  return { datei, geaendert: true };
}
