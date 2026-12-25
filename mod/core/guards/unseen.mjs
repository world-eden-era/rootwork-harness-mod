// Was ein eigenes Skript (Python, Node) in ein Projekt schreibt, sieht vorher niemand. Darum merkt sich der Harness vor dem ersten Befehl einer Antwort, was im Projekt schon geändert war, und sagt am
// Ende der Antwort einmal, was dazukam, ohne dass eine Karte davon weiß. Er hält dabei nichts an und beschuldigt niemanden: Was vorher schon so war, was eine andere Sitzung oder ein Lauf in diesem
// Projekt getan haben kann und was Git selbst umstellt, zählt nicht. Ohne Befehl fragt er Git nicht.
import fs from "node:fs";
import path from "node:path";
import { isInside } from "../lib/files.mjs";
import { projectDir, projectOf } from "../lib/root.mjs";
import { value } from "../lib/settings.mjs";
import * as store from "../sessions/store.mjs";
import { dirtyFiles, readGit, workTree } from "./changed-files.mjs";

// Antwortet Git nicht so schnell, wird nicht verglichen: Der Vergleich darf keine Antwort aufhalten.
const WAIT_MS = 700;
const MOST = 1000;
/** Befehle, mit denen Git selbst Dateien umstellt. */
const TURNS = /^(?:stash|switch|checkout|merge|rebase|pull|reset|cherry-pick|revert|am)$/u;
const turns = (command) => { const git = readGit(command); return Boolean(git) && TURNS.test(git.verb) && !git.rest.some((word) => /^-[bBcC]$/u.test(word)); };

const print = (file) => { try { const { mtimeMs, size } = fs.statSync(file); return `${Math.round(mtimeMs)}:${size}`; } catch { return "weg"; } };

/** Ob eine Karte oder ein Lauf dieser Sitzung in diesem Projekt schon für die Arbeit steht; `since`: auch eine Karte, die seither abgeschlossen wurde. */
const covered = (record, projekt, since = Infinity) => [...store.cardsOf(record), ...store.runsOf(record), ...(record?.fertig ?? []).filter((card) => card.zeit >= since)].some((entry) => entry.projekt === projekt);

// Die Werkzeuge im Projekt richten super-board und der Harness selbst ein; der Commit dazu gehört trotzdem auf eine Karte.
const TOOLS = /^(?:\.claude\/|(?:agents|claude)\.md$|\.gitignore$)|(?:^|\/)__pycache__\//iu;
const slashes = (text) => text.replaceAll("\\", "/").toLowerCase();

/** Die eingetragenen Projekte, deren Ordner eine Befehlszeile nennt: Ein Skript aus dem Ordner des Harness schreibt dorthin, ohne hineinzuwechseln. */
const namedProjects = (ctx, line) => Object.keys(ctx.settings.projekte).map((id) => projectDir(ctx.harness, ctx.settings, id)).filter((dir) => slashes(line).includes(slashes(isInside(dir, ctx.harness) ? path.relative(ctx.harness, dir) : dir)));

/** Vor einem Befehl: hält je Arbeitskopie einmal fest, was dort schon geändert ist. `line` ist die ganze Zeile, `list` ihre Aufrufe. */
export async function before(ctx, line, list) {
  const record = store.read(ctx.harness, ctx.session);
  const folders = [...list.map(({ cwd }) => cwd), ...namedProjects(ctx, line), ...(ctx.project ? [projectDir(ctx.harness, ctx.settings, ctx.project)] : [])];
  const tops = new Map();
  for (const folder of new Set(folders)) {
    const projekt = projectOf(ctx.harness, folder);
    const top = projekt && ctx.settings.projekte[projekt] ? workTree(folder) : null;
    if (top && !covered(record, projekt)) tops.set(top, projekt);
  }
  // Danach stehen Dateien anders da, ohne dass jemand sie geändert hat; der nächste Befehl hält den Stand neu fest.
  const turned = list.some(turns);
  const change = {};
  for (const [top, projekt] of tops) {
    if (turned) { if (record?.vorher?.[top]) change[top] = undefined; continue; }
    if (record?.vorher?.[top]) continue;
    const dirty = await dirtyFiles(top, WAIT_MS);
    if (dirty && dirty.length <= MOST) change[top] = { projekt, zeit: Date.now(), dateien: Object.fromEntries(dirty.map(({ file }) => [file, print(file)])) };
  }
  if (Object.keys(change).length) await store.update(ctx.harness, ctx.session, (entry) => { entry.vorher = { ...entry.vorher, ...change }; });
}

/** Am Ende der Antwort: ein Satz über das, was sich seither geändert hat, oder null. `isFree` (way.mjs) sagt, welche Dateien keine Karte brauchen. */
export async function after(ctx, isFree) {
  const record = store.read(ctx.harness, ctx.session);
  if (!record?.vorher) return null;
  await store.update(ctx.harness, ctx.session, (entry) => { delete entry.vorher; });
  const words = [];
  const human = [];
  for (const [top, { projekt, zeit, dateien }] of Object.entries(record.vorher)) {
    // Dass es hier keine Karten gibt oder keine begonnen ist (Stufe „hinweis“), hat die Sperre dann schon gesagt.
    if (covered(record, projekt, zeit) || record.ohneKarte?.projekt === projekt || record.gesagt?.keine) continue;
    const short = (file) => path.relative(top, file).replaceAll("\\", "/");
    const files = ((await dirtyFiles(top, WAIT_MS)) ?? []).map(({ file }) => file).filter((file) => dateien[file] !== print(file) && !TOOLS.test(short(file)) && !isFree(ctx, file));
    if (!files.length || store.remembered(ctx.harness).some((other) => other.id !== ctx.session && other.projekt === projekt && other.benutzt >= zeit)) continue;
    const { githubRepo } = await import("../cards/github.mjs");
    const { cardRef } = await import("../sessions/index.mjs");
    if (cardRef(ctx, { agent: null, folder: top }) || !await githubRepo(top)) continue;
    const { naming } = await import("../repo/state.mjs");
    const shown = files.slice(0, value(ctx.settings, "hinweise.namen")).map(short);
    const what = `Während dieser Antwort haben sich im Projekt ${projekt} Dateien geändert, ohne dass eine Karte davon weiß: ${naming(shown, files.length - shown.length)}.`;
    words.push(`${what} Sag der Sitzung, zu welcher Karte das gehört; sie beginnt sie mit „harness karte beginnen <Nummer>“ oder legt eine an.`);
    human.push(`${what} Sag der Sitzung im Chat, zu welcher Karte das gehört, oder lass sie eine anlegen.`);
  }
  if (!words.length) return null;
  const text = words.join("\n");
  await store.update(ctx.harness, ctx.session, (entry) => { entry.kartenSatz = human.join("\n"); });
  return { hint: text };
}

/** Bei einer neuen Nachricht: Was von einer abgebrochenen Antwort übrig ist, gehört nicht zur nächsten. */
export async function handle(input, ctx) {
  if (ctx.session && store.read(ctx.harness, ctx.session)?.vorher) await store.update(ctx.harness, ctx.session, (entry) => { delete entry.vorher; });
  return null;
}
