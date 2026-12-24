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
import { CONFLICTS, connect, installedVersion, verifyCommands } from "./config.mjs";
import { addHelpers, helpersMissing } from "./helpers.mjs";
import { applyLocal, boardFile, botIdentity, removeLocal, unexclude } from "./local.mjs";
import { emptyRecord, note, snapshot, undo } from "./record.mjs";
import { install, missingTools, pinOf } from "./super-board.mjs";

const PACK_SKILLS = ["super-board", "super-build", "super-qa", "super-review", "super-collect", "visual", "git-sync", "ui-refine-loop", "pr-security-review"];

const recordFile = (ctx, id) => path.join(runtimeDir(ctx.harness), "software", `${id}.json`);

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

const agentAccount = (ctx, board) => String(value(ctx.settings, "board.agentenkonto") || botIdentity(board?.config) || "").trim();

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
  if (effective(ctx.settings, { projekt: id }, "zweigeHochladen").wert !== true) sentences.push("Ohne dein Ja zu „Zweige hochladen“ bleiben Vorhaben ab sechs Karten im Backlog; kleinere laufen auf einem gemeinsamen Zweig.");
  const started = workflows(dir);
  sentences.push(started.length ? `Beim Hochladen starten in diesem Projekt von selbst Prüfläufe auf GitHub (${started.join(", ")}).` : "Beim Hochladen startet in diesem Projekt auf GitHub nichts von selbst.");
  if (!agent) sentences.push("Ohne eigenes Agentenkonto darf nur ein Rechner je Board super-board laufen lassen.");
  const own = (board?.config.verify_commands ?? verifyCommands(dir)).filter((command) => command !== CONFLICTS);
  sentences.push(own.length ? `Prüfbefehle des Projekts: ${own.join(", ")}.` : `Das Projekt nennt noch keine Prüfbefehle; vor dem Zusammenführen wird nur auf Konfliktzeichen geprüft.${board ? ` Eigene kommen in ${path.relative(dir, board.file).replaceAll("\\", "/")} unter „verify_commands“.` : ""}`);
  return sentences;
}

/** Richtet super-board ein oder zieht es nach. Auch beim Umschalten auf den erweiterten oder den Software-Weg und nach einem Import; dann steht im Satz, was noch fehlt. */
export async function setUp(ctx, args) {
  const { id, dir } = await project(ctx, args);
  const board = boardFile(dir);
  const who = await login(ctx, id);
  const agent = agentAccount(ctx, board);
  if (agent && who.login && agent.toLowerCase() === who.login.toLowerCase()) {
    throw new HarnessError(`Das Agentenkonto ${agent} ist dein eigenes GitHub-Konto. super-board könnte dann deine Karten nicht von seinen unterscheiden. Trage als Agentenkonto ein zweites GitHub-Konto ein. Es wurde nichts eingerichtet.`, "AGENTENKONTO_GLEICH");
  }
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
  } else if (helpersMissing(ctx, dir).length) notes.push(`Nachgeholt sind die Zusatz-Skills ${(await addHelpers(ctx, dir)).join(", ")}.`);

  if (record.installed === version) {
    for (const step of correct(dir)) if (step.art === "abweichend" || step.art === "fehlt") notes.push(`Nicht korrigiert: ${step.name} (${step.file} sieht anders aus als erwartet).`);
    addShortcuts(dir);
    const ponytail = addPonytail(dir);
    if (ponytail) notes.push(ponytail);
  } else {
    notes.push(`super-board ist in diesem Projekt schon eingerichtet (Fassung ${version}). Daran ändert der Harness nichts; Agentenkonto und Zahl gleichzeitiger Karten gelten nur auf diesem Rechner.`);
  }
  notes.push(...await connect(ctx, { id, dir, agent }));
  record.excluded = [...new Set([...record.excluded, ...await applyLocal(dir, { agent, gleichzeitig: value(ctx.settings, "board.gleichzeitig") })])];
  const changed = note(record, before, dir);
  if (record.installed || changed || record.excluded.length) writeJson(recordFile(ctx, id), record);

  const head = fresh ? `super-board ${version} ist im Projekt ${id} eingerichtet.` : changed ? `super-board ist im Projekt ${id} nachgezogen.` : `super-board ist im Projekt ${id} schon eingerichtet; es hat sich nichts geändert.`;
  const sentences = [head, ...notes, ...open(ctx, { id, dir, board: boardFile(dir), who, agent })];
  return { ...done(sentences.join(" "), { projekt: id, fassung: version, neu: fresh, geaendert: changed, agentenkonto: agent || null }), text: sentences.join("\n") };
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
  sentences.push(...open(ctx, { id, dir, board, who: await login(ctx, id), agent }));
  return { ...done(sentences.join(" "), { projekt: id, fassung: version, korrekturen: steps, agentenkonto: agent || null, board: board?.slug ?? null }), text: sentences.join("\n") };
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
};
