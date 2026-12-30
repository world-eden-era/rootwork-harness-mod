// Das Fundament: Einstellungen mit Vorgaben und Vererbung, Sperre gegen gleichzeitiges Schreiben, Ort des Harness, Einschalten je Ordner, der eine Befehl und der eine Hook-Einstieg.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { defaults, HARNESS_FIELDS } from "../mod/core/lib/defaults.mjs";
import { effective, effectiveAgent, fieldOf, readOwn, readSettings, setField, settingsFile, updateOwn, value } from "../mod/core/lib/settings.mjs";
import { withLock } from "../mod/core/lib/lock.mjs";
import { run } from "../mod/core/lib/exec.mjs";
import { forTerminal, terminalCommand } from "../mod/core/lib/root.mjs";
import { parseArgs } from "../mod/core/cli.mjs";
import { git, makeHarness, makeRepo, read, tempDir, write } from "./helpers.mjs";

test("Einstellungen: ohne Datei gelten die Vorgaben, geschrieben wird nur, was jemand gesetzt hat", async (t) => {
  const harness = tempDir(t);
  assert.deepEqual(readSettings(harness), defaults());
  const now = await setField(harness, { ebene: "harness", feld: "untergrenzeGb", wert: "6" });
  assert.equal(now.untergrenzeGb, 6);
  assert.deepEqual(read(settingsFile(harness)), { untergrenzeGb: 6, version: 2 });
  await setField(harness, { ebene: "harness", feld: "untergrenzeGb", wert: null });
  assert.equal(readSettings(harness).untergrenzeGb, 4);
});

test("Vererbung: Sitzung, dann Projekt, dann Harness; Modell und Aufwand einzeln", async (t) => {
  const harness = tempDir(t);
  await setField(harness, { ebene: "projekt", id: "rootwork", feld: "arbeitsweg", wert: "software" });
  await setField(harness, { ebene: "projekt", id: "rootwork", feld: "agenten.bauer.aufwand", wert: "high" });
  await updateOwn(harness, (own) => { own.sitzungen = { s1: { projekt: "rootwork" } }; });
  let settings = await setField(harness, { ebene: "sitzung", id: "s1", feld: "agenten.bauer.modell", wert: "claude-opus" });
  assert.deepEqual(effective(settings, { sitzung: "s1" }, "arbeitsweg"), { wert: "software", ebene: "projekt", id: "rootwork" });
  assert.deepEqual(effectiveAgent(settings, { sitzung: "s1" }, "bauer"), { modell: "claude-opus", aufwand: "high" });
  assert.deepEqual(effectiveAgent(settings, { sitzung: "unbekannt" }, "bauer"), { modell: "claude-sonnet", aufwand: "xhigh" });
  settings = await setField(harness, { ebene: "sitzung", id: "s1", feld: "arbeitsweg", wert: "direkt" });
  assert.equal(effective(settings, { sitzung: "s1" }, "arbeitsweg").ebene, "sitzung");
  settings = await setField(harness, { ebene: "sitzung", id: "s1", feld: "arbeitsweg", wert: null });
  assert.equal(effective(settings, { sitzung: "s1" }, "arbeitsweg").ebene, "projekt");
});

test("Einstellungen: ein falscher Wert und ein unbekanntes Feld werden mit einem Satz abgelehnt, die Datei bleibt", async (t) => {
  const harness = tempDir(t);
  await assert.rejects(setField(harness, { ebene: "harness", feld: "arbeitsweg", wert: "schnell" }), /Möglich ist: einfach, erweitert, software/u);
  await assert.rejects(setField(harness, { ebene: "projekt", id: "a", feld: "arbeitsweg", wert: "direkt" }), /Möglich ist hier: einfach, erweitert, software/u);
  for (const wert of ["viel", "2,5", "2.5", 2.5, "-3", "65", "1e1"]) await assert.rejects(setField(harness, { ebene: "harness", feld: "untergrenzeGb", wert }), (error) => error.message === `„${wert}“ geht bei „untergrenzeGb“ nicht. Möglich ist eine ganze Zahl von 1 bis 64.`, String(wert));
  // Ein leeres Feld ist keine 0, auch wo 0 erlaubt wäre.
  for (const wert of ["", "  "]) await assert.rejects(setField(harness, { ebene: "harness", feld: "sitzungenTage", wert }), (error) => error.message === "Für „sitzungenTage“ fehlt der Wert. Möglich ist eine ganze Zahl von 0 bis 3650.");
  for (const wert of ["", " , ", []]) await assert.rejects(setField(harness, { ebene: "harness", feld: "readyAus", wert }), /^HarnessError: Für „readyAus“ muss mindestens ein Eintrag gewählt bleiben\. Möglich sind: ./u);
  await assert.rejects(setField(harness, { ebene: "harness", feld: "readyAus", wert: "Keller" }), /„Keller“ geht bei „readyAus“ nicht\. Möglich sind: /u);
  await assert.rejects(setField(harness, { ebene: "projekt", id: "a", feld: "untergrenzeGb", wert: "5" }), /gibt es auf der Ebene projekt nicht/u);
  await assert.rejects(setField(harness, { ebene: "harness", feld: "profil", wert: "firma" }), /Dieses Zugangs-Profil gibt es nicht/u);
  await assert.rejects(setField(harness, { ebene: "harness", feld: "sperren.loeschschutz", wert: "manchmal" }), /Möglich ist: aus, hinweis, sperre/u);
  await assert.rejects(setField(harness, { ebene: "harness", feld: "agenten.pruefer.modell", wert: "ollama:probe" }), /nur für Planer, Bauer, Tester/u);
  assert.equal(fs.existsSync(settingsFile(harness)), false);
});

test("Einstellungen: eine kaputte Datei wird gemeldet und nie überschrieben; fremde Felder bleiben erhalten", async (t) => {
  const harness = tempDir(t);
  write(settingsFile(harness), "{ kaputt");
  await assert.rejects(setField(harness, { ebene: "harness", feld: "untergrenzeGb", wert: "5" }), /lassen sich nicht lesen/u);
  assert.equal(fs.readFileSync(settingsFile(harness), "utf8"), "{ kaputt");
  write(settingsFile(harness), { spaeter: { neu: 1 } });
  await setField(harness, { ebene: "harness", feld: "untergrenzeGb", wert: "5" });
  assert.deepEqual(readOwn(harness).spaeter, { neu: 1 });
});

test("Einstellungen von früher: aus direkt wird einfach, aus allgemein erweitert; beim nächsten Schreiben steht es so in der Datei", async (t) => {
  const harness = tempDir(t);
  write(settingsFile(harness), { version: 1, harness: { arbeitsweg: "allgemein" }, projekte: { a: { arbeitsweg: "direkt" }, b: { arbeitsweg: "software" } } });
  const now = readSettings(harness);
  assert.deepEqual([now.harness.arbeitsweg, now.projekte.a.arbeitsweg, now.projekte.b.arbeitsweg], ["erweitert", "einfach", "software"]);
  await setField(harness, { ebene: "sitzung", id: "s1", feld: "arbeitsweg", wert: "direkt" });
  const file = read(settingsFile(harness));
  assert.deepEqual([file.version, file.harness.arbeitsweg, file.projekte.a.arbeitsweg, file.sitzungen.s1.arbeitsweg], [2, "erweitert", "einfach", "direkt"]);
  assert.equal(readSettings(harness).sitzungen.s1.arbeitsweg, "direkt", "das neue direkt bleibt direkt");
});

test("Jede Einstellung des Harness hat eine Vorgabe und eine Erklärung", () => {
  const all = defaults();
  for (const [dotted, field] of Object.entries(HARNESS_FIELDS)) {
    assert.notEqual(value(all, dotted), undefined, dotted);
    assert.ok(field.text.length > 15, dotted);
    assert.ok(field.werte || field.art, dotted);
  }
  assert.equal(fieldOf("agenten.niemand.modell", "harness"), null);
});

test("Sperre: zwanzig gleichzeitige Änderungen gehen alle durch, keine geht verloren", async (t) => {
  const harness = tempDir(t);
  await Promise.all(Array.from({ length: 20 }, (_, i) => updateOwn(harness, (own) => { own.projekte ??= {}; own.projekte[`p${i}`] = {}; })));
  assert.equal(Object.keys(readOwn(harness).projekte).length, 20);
});

test("Sperre: eine liegen gebliebene wird übernommen, eine frische hält an", async (t) => {
  const dir = tempDir(t);
  await withLock(dir, "a", async () => { await assert.rejects(withLock(dir, "a", () => 1, { waitMs: 80 }), /Ein anderer Vorgang/u); });
  const { lockPath } = await import("../mod/core/lib/lock.mjs");
  fs.mkdirSync(lockPath(dir, "b"));
  fs.utimesSync(lockPath(dir, "b"), new Date(0), new Date(0));
  assert.equal(await withLock(dir, "b", () => 7), 7);
});

test("Schalter: Werte mit Leerzeichen, Gleichheitszeichen, Rest nach zwei Strichen", () => {
  assert.deepEqual(parseArgs(["konto", "run", "--konto", "firma", "--json", "--", "gh", "--version"]), { _: ["konto", "run"], konto: "firma", json: true, rest: ["gh", "--version"] });
  assert.deepEqual(parseArgs(["--text=a=b", "--leer="]), { _: [], rest: [], text: "a=b", leer: "" });
});

test("Befehl: eine JSON-Zeile, Fehler als Satz mit Ausgang 1, außerhalb eines Harness gilt der eigene", (t) => {
  const { cli, base } = makeHarness(t);
  const list = cli(["einstellung", "zeigen"], { cwd: base });
  assert.equal(list.ok, true);
  assert.equal(list.ausgang, 0);
  const wrong = cli(["quatsch", "machen"]);
  assert.equal(wrong.ok, false);
  assert.equal(wrong.ausgang, 1);
  assert.match(wrong.satz, /Den Bereich „quatsch“ gibt es nicht/u);
  assert.match(cli(["einstellung", "quatsch"]).satz, /„einstellung quatsch“ gibt es nicht/u);
  assert.match(cli(["--hilfe"]).satz, /^rechner: Arbeitsspeicher messen, Harness prüfen und Anmeldungen anschließen$/mu);
});

test("Befehl: eine Sitzung darf keine Sperre und keinen Arbeitsweg umstellen, das Fenster schon", (t) => {
  const { cli, harness } = makeHarness(t);
  for (const feld of ["sperren.loeschschutz", "nachMain", "arbeitsweg"]) {
    const refused = cli(["einstellung", "setzen", "--feld", feld, "--wert", feld === "arbeitsweg" ? "einfach" : "aus"], { session: true });
    assert.equal(refused.ok, false, feld);
    assert.match(refused.satz, /nur ein Mensch/u);
  }
  assert.equal(cli(["einstellung", "setzen", "--feld", "sperren.loeschschutz", "--wert", "aus"]).ok, true);
  assert.equal(readSettings(harness).sperren.loeschschutz, "aus");
  assert.equal(cli(["einstellung", "setzen", "--feld", "live.taktSekunden", "--wert", "30"], { session: true }).ok, true);
});

test("Projekt: anlegen schaltet das Plugin in Projekt und Arbeitskopie ein, ohne dass Git es sieht; entfernen nimmt nur die eigene Zeile weg", async (t) => {
  const { cli, harness } = makeHarness(t);
  const project = makeRepo(path.join(harness, "user-projects", "laden"));
  write(path.join(project, ".claude", "settings.local.json"), { env: { A: "1" } });
  git(project, "worktree", "add", "-q", path.join(harness, "user-projects", "laden-kopie"), "-b", "karte-7");
  const added = cli(["projekt", "eintragen", "--projekt", "laden"]);
  assert.equal(added.ok, true, added.satz);
  for (const dir of [project, path.join(harness, "user-projects", "laden-kopie")]) {
    const local = read(path.join(dir, ".claude", "settings.local.json"));
    assert.deepEqual(Object.values(local.enabledPlugins), [true]);
    assert.equal(git(dir, "status", "--short"), "", "Git sieht die lokale Einstellung nicht");
  }
  assert.equal(read(path.join(project, ".claude", "settings.local.json")).env.A, "1");
  assert.equal(cli(["projekt", "liste"]).daten.projekte[0].id, "laden");
  const { disableFolder } = await import("../mod/core/lib/enable.mjs");
  assert.equal(disableFolder(harness, project), true);
  assert.deepEqual(read(path.join(project, ".claude", "settings.local.json")), { env: { A: "1" } });
});

test("Projekt: eine Arbeitskopie gehört zu dem Repo, aus dem sie stammt", async (t) => {
  const { harness } = makeHarness(t);
  const { projectOf } = await import("../mod/core/lib/root.mjs");
  const project = makeRepo(path.join(harness, "user-projects", "laden"));
  const copy = path.join(harness, "irgendwo", "kopie");
  git(project, "worktree", "add", "-q", copy, "-b", "karte-9");
  assert.equal(projectOf(harness, copy), "laden");
  assert.equal(projectOf(harness, path.join(project)), "laden");
  assert.equal(projectOf(harness, harness), null);
  fs.mkdirSync(path.join(harness, "user-projects", "Ohne Git", "tief"), { recursive: true });
  assert.equal(projectOf(harness, path.join(harness, "user-projects", "Ohne Git", "tief")), "Ohne Git");
});

test("Hook: außerhalb des Harness still; eine kaputte Schutzprüfung hält an, eine andere nicht", async (t) => {
  const { harness, plugin, base } = makeHarness(t);
  const { handle } = await import(pathToFileURL(path.join(plugin, "core", "hook.mjs")).href);
  const input = { hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "x" }, cwd: harness, session_id: "s" };
  write(path.join(plugin, "core", "guards", "kaputt.mjs"), "export function handle() { throw new Error('kaputt'); }\n");
  write(path.join(plugin, "core", "guards", "sagt.mjs"), "export const handle = (e, ctx) => ({ hint: `Hinweis ${ctx.session}`, updatedInput: { ...e.tool_input, model: 'haiku' } });\n");
  write(path.join(plugin, "core", "guards", "liest.mjs"), "export const handle = (e) => ({ context: `Modell ${e.tool_input.model}` });\n");
  const handlers = (...list) => ({ PreToolUse: list });
  assert.equal(await handle({ ...input, cwd: base }, { env: {}, handlers: handlers({ file: "guards/sagt.mjs" }) }), null);
  // Eine Sitzung des Harness, die in einen Ordner außerhalb wechselt, behält ihre Sperren; Claude nennt ihren Startordner.
  assert.ok(await handle({ ...input, cwd: base }, { env: { CLAUDE_PROJECT_DIR: harness }, handlers: handlers({ file: "guards/sagt.mjs" }) }));
  assert.equal(await handle({ ...input, cwd: base }, { env: { CLAUDE_PROJECT_DIR: base }, handlers: handlers({ file: "guards/sagt.mjs" }) }), null);
  const both = await handle(input, { handlers: handlers({ file: "guards/kaputt.mjs" }, { file: "guards/sagt.mjs" }, { file: "guards/liest.mjs" }) });
  assert.match(both.hookSpecificOutput.additionalContext, /Modell haiku[\s\S]*Hinweis s/u);
  assert.equal(both.hookSpecificOutput.updatedInput.model, "haiku");
  const stopped = await handle(input, { handlers: handlers({ file: "guards/kaputt.mjs", outward: true }) });
  assert.equal(stopped.hookSpecificOutput.permissionDecision, "deny");
  const missing = await handle(input, { handlers: handlers({ file: "guards/fehlt.mjs", outward: true }), env: {} });
  assert.equal(missing.hookSpecificOutput.permissionDecision, "deny");
  assert.match(fs.readFileSync(path.join(harness, "runtime", "harness", "log", "hooks.log"), "utf8"), /kaputt/u);
});

test("Hook: laufen im Ordner noch die Hooks des alten Harness, schweigen Sperren und Regeln des Plugins", async (t) => {
  const { harness, plugin } = makeHarness(t);
  const { handle } = await import(pathToFileURL(path.join(plugin, "core", "hook.mjs")).href);
  write(path.join(plugin, "core", "guards", "sagt.mjs"), "export const handle = () => ({ hint: 'da' });\n");
  const input = { hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: {}, cwd: harness };
  const run = (beside) => handle(input, { handlers: { PreToolUse: [{ file: "guards/sagt.mjs", beside }] } });
  assert.ok(await run(false));
  write(path.join(harness, ".claude", "settings.json"), { hooks: { PreToolUse: [{ hooks: [{ type: "command", command: "node \"$CLAUDE_PROJECT_DIR/.claude/arbeitsweg-sperre.js\"" }] }] } });
  assert.ok(await run(false), "ein Eintrag ohne sein Skript tut nichts und schaltet nichts ab");
  write(path.join(harness, ".claude", "arbeitsweg-sperre.js"), "");
  assert.equal(await run(false), null);
  assert.ok(await run(true));
});

test("Ein Befehl für das eigene Terminal steht ganz da: node, Pfad, Wörter; Erklärungen bleiben, wie sie sind", () => {
  const start = terminalCommand([]);
  assert.match(start, /^node "[^"\\]+\/core\/cli\.mjs"$/u);
  assert.equal(terminalCommand(["profil", "anlegen", "Mein Profil"]), `${start} profil anlegen "Mein Profil"`);
  assert.equal(forTerminal("Sonst: harness konto run --konto wee --anmelden -- vercel login"), `Sonst: ${start} konto run --konto wee --anmelden -- vercel login`);
  assert.equal(forTerminal("harness konto login claude --konto wee --jahr"), `${start} konto login claude --konto wee --jahr`);
  assert.equal(forTerminal("(harness konto run setzt --global-config X)"), "(harness konto run setzt --global-config X)");
});

test("Hook: Das Ja der Person ist erst verbraucht, wenn keine Sperre den Befehl anhält; scheitert das Buchen, wird angehalten", async (t) => {
  const { harness, base, plugin } = makeHarness(t);
  const { handle } = await import(pathToFileURL(path.join(plugin, "core", "hook.mjs")).href);
  const transcript = write(path.join(base, "s.jsonl"), `${JSON.stringify({ type: "user", uuid: "u-1", origin: { kind: "human" }, message: { role: "user", content: "Stell die Seite live." } })}\n`);
  const store = path.join(harness, "runtime", "harness", "freigaben.json");
  const guards = path.join(plugin, "core", "guards");
  write(path.join(guards, "haelt.mjs"), "export const handle = () => ({ block: 'Erst die Karte.' });\n");
  write(path.join(guards, "bucht-falsch.mjs"), "export const handle = (e, ctx) => { ctx.booking.run = async () => { throw new Error('Platte voll'); }; return null; };\n");
  const run = async (command, ...files) => (await handle({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command }, cwd: harness, session_id: "s", transcript_path: transcript },
    { env: {}, handlers: { PreToolUse: files.map((file) => ({ file: `guards/${file}.mjs`, outward: true })) } }))?.hookSpecificOutput ?? null;
  const LIVE = "vercel --prod";
  assert.equal((await run(LIVE, "release", "haelt")).permissionDecisionReason, "Erst die Karte.");
  assert.equal(fs.existsSync(store), false, "der Befehl lief nicht, also ist nichts verbraucht");
  assert.equal(await run(LIVE, "github-delete", "release"), null);
  assert.equal(Object.keys(read(store)).length, 1);
  assert.match((await run("vercel promote abc", "release")).permissionDecisionReason, /verbraucht/u);
  assert.equal((await run(LIVE, "bucht-falsch")).permissionDecision, "deny");
  assert.match(fs.readFileSync(path.join(harness, "runtime", "harness", "log", "hooks.log"), "utf8"), /Platte voll/u);
});

test("Kein Test startet das echte gh: Im Suchpfad steht ein Ersatz ohne Netz vorn, auch in der Umgebung der Tests", async (t) => {
  for (const env of [process.env, makeHarness(t).env]) {
    assert.doesNotMatch((await run("gh", ["--version"], { env })).stdout, /^gh version/u); // zuerst, damit auch ein Fehler hier nichts ins Netz schickt
    const { stdout, code, missing } = await run("gh", ["pr", "view", "3"], { env });
    assert.deepEqual([stdout, missing], ["", false]);
    assert.notEqual(code, 0);
  }
});
