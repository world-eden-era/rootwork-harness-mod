// Bereich „software“: super-board in einem Projekt einrichten, nachsehen und wieder entfernen, auch in Projekten ohne Code. Nichts davon legt ein Repo oder ein Board an.
import fs from "node:fs";
import path from "node:path";
import { gh } from "../cards/github.mjs";
import { run } from "../lib/exec.mjs";
import { comparable, isDirectory, isFile, readJson, readText, writeJson } from "../lib/files.mjs";
import { done, HarnessError } from "../lib/result.mjs";
import { projectDir, runtimeDir } from "../lib/root.mjs";
import { effective, value } from "../lib/settings.mjs";
import { environment, profileFor } from "../profiles/index.mjs";
import { addPonytail, addShortcuts, correct } from "./apply.mjs";
import { CONFLICTS, connect, gap, installedVersion, verifyCommands } from "./config.mjs";
import { addHelpers, helpersMissing } from "./helpers.mjs";
import { agentAccount, localLogin, sharedAccount } from "./identity.mjs";
import { addSource, applyLocal, boardFile, boardValues, exclude, localValues, removeLocal, unexclude } from "./local.mjs";
import { original } from "./originals.mjs";
import { emptyRecord, note, snapshot, undo, unsaved, unsavedSentence } from "./record.mjs";
import { install, missingTools, pinOf } from "./super-board.mjs";

const PACK_SKILLS = ["super-board", "super-build", "super-qa", "super-review", "super-collect", "visual", "git-sync", "ui-refine-loop", "pr-security-review"];

const recordDir = (ctx) => path.join(runtimeDir(ctx.harness), "software");
const recordFile = (ctx, id) => path.join(recordDir(ctx), `${id}.json`);

async function project(ctx, args) {
  const id = typeof args.projekt === "string" ? args.projekt : ctx.project;
  if (!id) throw new HarnessError("Es fehlt, um welches Projekt es geht (--projekt <Name>).", "PROJEKT_FEHLT");
  const dir = projectDir(ctx.harness, ctx.settings, id);
  if (!isDirectory(dir)) throw new HarnessError(`Den Ordner des Projekts ${id} gibt es nicht.`, "ORDNER_FEHLT");
  if (comparable(dir) === comparable(ctx.harness)) throw new HarnessError("In den Harness-Ordner selbst gehört super-board nicht; seine Skripte brauchen ein eigenes Projekt.", "KEIN_PROJEKT");
  const inside = await run("git", ["-C", dir, "rev-parse", "--show-toplevel"]);
  if (inside.code !== 0 || comparable(inside.stdout.trim()) !== comparable(dir)) throw new HarnessError(`Das Projekt ${id} hat noch kein eigenes Git. super-board braucht eins; lege es zuerst an.`, "KEIN_GIT");
  return { id, dir };
}

async function login(ctx, id) {
  try { return { login: (await gh(ctx, ["api", "user", "--jq", ".login"], { projekt: id })).trim() || null, problem: null }; }
  catch (error) { return { login: null, problem: error.message }; }
}

/** Die Prüfläufe auf GitHub, die ein Hochladen oder ein Pull Request von selbst startet. */
function workflows(dir) {
  const folder = path.join(dir, ".github", "workflows");
  if (!isDirectory(folder)) return [];
  return fs.readdirSync(folder).filter((name) => /\.ya?ml$/u.test(name)).filter((name) => {
    const on = /^["']?on["']?\s*:(.*(?:\r?\n(?:[ \t#].*)?)*)/mu.exec(readText(path.join(folder, name)) ?? "");
    return on !== null && /\b(push|pull_request)\b/u.test(on[1]);
  });
}

/** Was vor der Arbeit mit super-board noch fehlt oder zu wissen ist, als Sätze. */
function open(ctx, { id, dir, board, who, agent }) {
  const sentences = [];
  const missing = installedVersion(dir) ? helpersMissing(ctx, dir) : [];
  if (missing.length) sentences.push(`Diese Zusatz-Skills fehlen: ${missing.join(", ")}. Das Einrichten holt sie nach.`);
  if (!who.login) sentences.push(who.problem ?? "GitHub ist nicht angemeldet. Melde dein Konto an.");
  if (effective(ctx.settings, { projekt: id }, "zweigeHochladen").wert !== true) sentences.push("Ohne dein Ja zu „Zweige hochladen“ beginnt /super-board run keine Karte auf dem Software-Weg, auch keine einzelne. Bis fünf Karten baut /implement-spec auch ohne dieses Ja, auf einem gemeinsamen Zweig.");
  const started = workflows(dir);
  sentences.push(started.length ? `Beim Hochladen starten in diesem Projekt von selbst Prüfläufe auf GitHub (${started.join(", ")}).` : "Beim Hochladen startet in diesem Projekt auf GitHub nichts von selbst.");
  if (!agent) sentences.push("Ohne eigenes Agentenkonto darf nur ein Rechner je Board super-board laufen lassen.");
  const own = (board?.config.verify_commands ?? verifyCommands(dir)).filter((command) => command !== CONFLICTS);
  sentences.push(own.length ? `Prüfbefehle des Projekts: ${own.join(", ")}.` : `Das Projekt nennt noch keine Prüfbefehle; vor dem Zusammenführen wird nur auf Konfliktzeichen geprüft.${board ? ` Eigene kommen in ${path.relative(dir, board.file).replaceAll("\\", "/")} unter „verify_commands“.` : ""}`);
  return sentences;
}

/** Richtet super-board ein oder zieht es nach; im Satz steht, was noch fehlt. */
async function setUp(ctx, args) {
  const { id, dir } = await project(ctx, args);
  const board = boardFile(dir);
  const who = await login(ctx, id);
  const agent = agentAccount(ctx, board);
  const shared = sharedAccount(ctx, who.login, agent);
  if (shared) throw new HarnessError(`${shared} Es wurde nichts eingerichtet.`, "AGENTENKONTO_GLEICH");
  const record = readJson(recordFile(ctx, id)) ?? emptyRecord();
  const pin = pinOf(ctx);
  const notes = [];
  const before = snapshot(dir);
  let version = installedVersion(dir);
  const fresh = version === null;

  if (fresh) {
    const own = PACK_SKILLS.filter((name) => [".claude", ".agents"].some((base) => fs.existsSync(path.join(dir, base, "skills", name))));
    if (own.length) throw new HarnessError(`Im Projekt liegen schon eigene Skills mit den Namen ${own.join(", ")}; super-board würde sie ersetzen. Es wurde nichts eingerichtet.`, "SKILL_VORHANDEN");
    const env = environment(ctx, profileFor(ctx, { sitzung: ctx.session, projekt: id }));
    const tools = await (ctx.superBoard?.missingTools ?? missingTools)(env);
    if (tools.length) throw new HarnessError(`Zum Einrichten fehlt auf diesem Rechner: ${tools.join(", ")}.`, "WERKZEUG_FEHLT", { fehlt: tools });
    try {
      await install(ctx, dir, env);
      version = installedVersion(dir);
      if (version !== pin.version) throw new HarnessError(`Nach dem Einrichten meldet super-board die Fassung ${version ?? "keine"}, erwartet ist ${pin.version}.`, "FASSUNG");
      await addHelpers(ctx, dir);
    } catch (error) {
      const half = emptyRecord();
      note(half, before, dir);
      undo(dir, half);
      throw error;
    }
    record.installed = version;
  } else if (helpersMissing(ctx, dir).length) {
    const added = await addHelpers(ctx, dir);
    // In einer fremden Einrichtung gelten sie nur auf diesem Rechner: Versioniertes ändert der Harness dort nicht, und mit neuen Dateien im Git begänne super-board keinen Lauf.
    const own = record.installed === version;
    if (!own) record.excluded = [...new Set([...record.excluded, ...await exclude(dir, [...added.map((name) => `.claude/skills/${name}/`), ".claude/super-board/lizenzen/"])])];
    notes.push(`Nachgeholt sind die Zusatz-Skills ${added.join(", ")}${own ? "" : ", nur auf diesem Rechner"}.`);
  }

  if (record.installed === version) {
    for (const step of correct(dir)) if (step.art === "abweichend" || step.art === "fehlt") notes.push(`Nicht korrigiert: ${step.name} (${step.file} sieht anders aus als erwartet).`);
    addShortcuts(dir);
    const ponytail = addPonytail(dir);
    if (ponytail) notes.push(ponytail);
  } else {
    notes.push(`super-board ist in diesem Projekt schon eingerichtet (Fassung ${version}). Daran ändert der Harness nichts; Agentenkonto und Zahl gleichzeitiger Karten gelten nur auf diesem Rechner.`);
  }
  notes.push(...await connect(ctx, { id, dir, agent }));
  addSource(dir);
  record.excluded = [...new Set([...record.excluded, ...await applyLocal(dir, { agent, gleichzeitig: value(ctx.settings, "board.gleichzeitig"), werte: boardValues(ctx.settings, { projekt: id }) })])];
  const changed = note(record, before, dir);
  if (record.installed || changed || record.excluded.length) writeJson(recordFile(ctx, id), record);

  const head = fresh ? `super-board ${version} ist im Projekt ${id} eingerichtet.` : changed ? `super-board ist im Projekt ${id} nachgezogen.` : `super-board ist im Projekt ${id} schon eingerichtet; es hat sich nichts geändert.`;
  const sentences = [head, ...notes, ...open(ctx, { id, dir, board: boardFile(dir), who, agent })];
  return { ...done(sentences.join(" "), { projekt: id, fassung: version, neu: fresh, geaendert: changed, agentenkonto: agent || null }), text: sentences.join("\n") };
}

/** Schreibt Agentenkonto, Zahl gleichzeitiger Karten und die Werte für super-board, wie sie jetzt eingestellt sind, in die Dateien dieses Rechners; liefert, womit super-board vorher und jetzt rechnet. */
export async function refresh(ctx, { id, dir }) {
  const vorher = localValues(dir);
  const added = await applyLocal(dir, { agent: agentAccount(ctx, boardFile(dir)), gleichzeitig: value(ctx.settings, "board.gleichzeitig"), werte: boardValues(ctx.settings, { projekt: id }) });
  // Was dabei neu entstand, nimmt „software entfernen“ wieder weg.
  if (added.length) {
    const record = readJson(recordFile(ctx, id)) ?? emptyRecord();
    record.excluded = [...new Set([...record.excluded, ...added])];
    writeJson(recordFile(ctx, id), record);
  }
  return { vorher, jetzt: localValues(dir) };
}

/**
 * Nach einer Änderung an Agentenkonto, Zahl oder einem Wert für super-board bekommt sie gleich jedes Projekt, in dem dieser Rechner super-board schon benutzt: super-board beansprucht seine Karten
 * und liest seine Board-Datei, bevor der Harness den Start des Laufs sieht. Liefert den Satz dazu.
 */
export async function refreshAll(ctx) {
  let known = [];
  try { known = fs.readdirSync(recordDir(ctx)).filter((name) => name.endsWith(".json")).map((name) => name.slice(0, -5)); } catch { /* noch nirgends eingerichtet */ }
  const fresh = [];
  for (const id of [...new Set([...Object.keys(ctx.settings.projekte), ...known])].sort()) {
    const dir = projectDir(ctx.harness, ctx.settings, id);
    if (!localValues(dir)) continue;
    const shared = sharedAccount(ctx, localLogin(ctx, id), agentAccount(ctx, boardFile(dir)));
    if (shared) return ` ${shared} Bis dahin rechnet super-board mit dem alten Stand.`;
    await refresh(ctx, { id, dir });
    fresh.push(id);
  }
  return fresh.length ? ` super-board rechnet damit ab sofort in: ${fresh.join(", ")}.` : "";
}

/** Womit super-board auf diesem Rechner arbeitet, und wo das von den Einstellungen abweicht. */
function seat(ctx, { dir, agent }) {
  const now = localValues(dir);
  if (!now) return [];
  const wanted = value(ctx.settings, "board.gleichzeitig");
  const later = "gilt ab dem nächsten Start eines Laufs";
  const who = `${now.agent ? `als ${now.agent}` : "ohne eigenes Agentenkonto"}${now.agent.toLowerCase() === agent.toLowerCase() ? "" : ` (eingestellt ist ${agent || "keines"}; das ${later})`}`;
  const why = now.eingestellt === wanted ? "super-board senkt die Zahl selbst, wenn GitHub bremst, und dabei bleibt es, bis du die Einstellung änderst" : `das ${later}`;
  return [`Auf diesem Rechner nimmt super-board seine Karten ${who}, höchstens ${now.gleichzeitig} gleichzeitig${now.gleichzeitig === wanted ? "" : ` (eingestellt sind ${wanted}; ${why})`}.`];
}

/** Nach dem Umschalten auf einen Weg, der super-board braucht, und nach einem Import: eingerichtet wird, wenn etwas fehlt. { satz, fehlt }; ein Fehler hält den Aufrufer nicht an. */
export async function ensure(ctx, id) {
  const dir = projectDir(ctx.harness, ctx.settings, id);
  if (!gap(dir, id)) return { satz: "super-board ist dafür eingerichtet.", fehlt: null };
  try { return { satz: (await setUp(ctx, { projekt: id })).satz, fehlt: gap(dir, id) }; }
  catch (error) { return { satz: `Dieser Weg braucht super-board, und es ist noch nicht eingerichtet: ${error.message} Danach: harness software einrichten --projekt ${id}`, fehlt: error.message }; }
}

/** Für die Selbstprüfung: die Projekte, in denen Dateien der Einrichtung noch nicht eingecheckt sind, als [{ id, dir, satz }]. */
/** Ob jede dieser Dateien (ganze Pfade) vom Einrichten in diesem Projekt stammt. */
export function areSetUp(ctx, id, files) {
  const record = readJson(recordFile(ctx, id));
  const dir = projectDir(ctx.harness, ctx.settings, id);
  const own = new Set([...Object.keys(record?.created ?? {}), ...Object.keys(record?.changed ?? {})].map((rel) => comparable(path.join(dir, rel))));
  return files.every((file) => own.has(comparable(file)));
}

export async function unsavedSetups(ctx) {
  let known = [];
  try { known = fs.readdirSync(recordDir(ctx)).filter((name) => name.endsWith(".json")).map((name) => name.slice(0, -5)).sort(); } catch { /* noch nirgends eingerichtet */ }
  const found = [];
  for (const id of known) {
    const dir = projectDir(ctx.harness, ctx.settings, id);
    const satz = isDirectory(dir) ? unsavedSentence(await unsaved(dir, readJson(recordFile(ctx, id)))) : null;
    if (satz) found.push({ id, dir, satz });
  }
  return found;
}

async function manual(ctx, args) {
  const found = await original(ctx, args._?.[0]);
  return { ...done(`Lies diese Datei ganz und richte dich danach: ${found.datei}`, found), text: found.datei };
}

async function status(ctx, args) {
  const { id, dir } = await project(ctx, args);
  const version = installedVersion(dir);
  const board = boardFile(dir);
  const agent = agentAccount(ctx, board);
  const sentences = [version ? `super-board ${version} ist im Projekt ${id} eingerichtet.` : `Im Projekt ${id} ist super-board nicht eingerichtet (harness software einrichten --projekt ${id}).`];
  const steps = version ? correct(dir, { write: false }) : [];
  const missing = steps.filter((step) => step.art !== "schon");
  if (missing.length) sentences.push(`Nicht gesetzt sind: ${missing.map((step) => step.name).join(", ")}.`);
  const files = await unsaved(dir, readJson(recordFile(ctx, id)));
  if (files.length) sentences.push(unsavedSentence(files));
  sentences.push(...seat(ctx, { dir, agent }), ...open(ctx, { id, dir, board, who: await login(ctx, id), agent }));
  return { ...done(sentences.join(" "), { projekt: id, fassung: version, ungesichert: files.length, korrekturen: steps, agentenkonto: agent || null, board: board?.slug ?? null }), text: sentences.join("\n") };
}

async function remove(ctx, args) {
  const { id, dir } = await project(ctx, args);
  const record = readJson(recordFile(ctx, id));
  if (!record) return done(`Der Harness hat im Projekt ${id} nichts angelegt; es bleibt alles, wie es ist.`);
  removeLocal(dir);
  const kept = undo(dir, record);
  await unexclude(dir, record.excluded);
  fs.rmSync(recordFile(ctx, id));
  const head = record.installed ? `super-board ist wieder aus dem Projekt ${id} entfernt.` : `Die Einträge dieses Rechners sind aus dem Projekt ${id} entfernt; super-board selbst war schon vorher da.`;
  return done(`${head}${kept.length ? ` Seit dem Einrichten geändert und darum behalten: ${kept.join(", ")}.` : ""}`, { projekt: id, behalten: kept });
}

export const commands = {
  stand: { hilfe: "--projekt <Name>", run: status },
  einrichten: { hilfe: "--projekt <Name>  (richtet super-board im Projekt ein; eine vorhandene Einrichtung bleibt)", run: setUp },
  entfernen: { hilfe: "--projekt <Name>  (nimmt nur weg, was einrichten angelegt hat)", run: remove },
  anleitung: { hilfe: "<Skill|ticketformat> [--projekt <Name>]  (nennt die Datei der Anleitung im Original, zum Beispiel grilling, to-spec, super-review)", run: manual },
};
