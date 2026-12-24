// Die neueste Fassung holen: in einen Nebenordner klonen, prüfen und, wenn sie neuer ist, von ihrer eigenen Einrichtung (install.mjs update) an ihren Platz setzen lassen. So weiß
// jede neue Fassung selbst, was sie beim Einspielen braucht. Danach wird Claude gefragt, ob es sie übernommen hat (claude.mjs, settle). Klappt etwas nicht, bleibt die alte Fassung;
// der Grund steht in runtime/harness/update.json: { versucht, geprueft, installiert, neuester, neuer, aktualisiert, fehler, code, begonnen }.
// Versionsvergleich und Anmeldung für git stammen aus dem alten Harness (harness-core/self-update/update-core.mjs).
import fs from "node:fs";
import path from "node:path";
import { run } from "../lib/exec.mjs";
import { variableEntfernen } from "../accounts/env.mjs";
import { liesRegister } from "../accounts/register.mjs";
import { isFile, readJson, writeJson } from "../lib/files.mjs";
import { withLock } from "../lib/lock.mjs";
import { HarnessError } from "../lib/result.mjs";
import { runtimeDir } from "../lib/root.mjs";
import { value } from "../lib/settings.mjs";
import { settle } from "./claude.mjs";
import { checkPlugin, fingerprint, installedVersion, installFile, pluginDir } from "./place.mjs";

export const DEFAULT_SOURCE = { repo: "https://github.com/world-eden-era/rootwork-harness-mod.git", zweig: "main" };
const SEMVER = /^(\d{1,6})\.(\d{1,6})\.(\d{1,6})(?:-(alpha|beta|rc)\.(\d{1,6}))?$/u;
/** Claude hat die Fassung im Harness nicht übernommen. */
export const NOT_TAKEN = "CLAUDE_NICHT_UEBERNOMMEN";
const PRE_ORDER = { alpha: 1, beta: 2, rc: 3 };

/** -1, 0, 1 nach SemVer mit Vorabkennung (alpha < beta < rc < fertig); null, wenn eine Seite keine Version ist. */
export function compareVersions(left, right) {
  const parts = (text) => {
    const match = SEMVER.exec(String(text ?? "").trim());
    return match ? [Number(match[1]), Number(match[2]), Number(match[3]), match[4] ? PRE_ORDER[match[4]] : 4, Number(match[5] ?? 0)] : null;
  };
  const a = parts(left); const b = parts(right);
  if (!a || !b) return null;
  const at = a.findIndex((number, index) => number !== b[index]);
  return at === -1 ? 0 : Math.sign(a[at] - b[at]);
}

/** Woher neue Fassungen kommen: die Einstellung, sonst was beim Einrichten festgehalten wurde, sonst das Repo des Harness. */
export function sourceOf(harness, settings) {
  const record = readJson(installFile(harness)) ?? {};
  return { repo: value(settings, "quelle.repo") || record.quelle || DEFAULT_SOURCE.repo, zweig: value(settings, "quelle.zweig") || record.zweig || DEFAULT_SOURCE.zweig };
}

export const stateFile = (harness) => path.join(runtimeDir(harness), "update.json");
export function readState(harness) { try { return readJson(stateFile(harness)) ?? {}; } catch { return {}; } }

/** Was hier liegt und was beim letzten Nachsehen gefunden wurde; ohne Netz. `geprueft` ist der Zeitpunkt, zu dem erfolgreich nachgesehen wurde; null heißt: Ob es eine neuere gibt, weiß niemand. */
export function status(harness, settings) {
  const installed = installedVersion(harness);
  const saved = readState(harness);
  // Kam seither eine andere Fassung auf anderem Weg hierher, sagt das letzte Nachsehen nichts über sie.
  const mine = saved.installiert === undefined || saved.installiert === installed ? saved : {};
  const newer = mine.neuer === true;
  return {
    installiert: installed, neuester: newer ? mine.neuester : installed, neuer: newer, art: settings.aktualisierung,
    geprueft: mine.fehler ? null : mine.geprueft ?? null, aktualisiert: saved.aktualisiert ?? null, fehler: mine.fehler ?? null,
  };
}

/** Hält fest, warum das letzte Nachsehen gescheitert ist; was früher gefunden wurde, bleibt. Gibt den neuen Stand zurück. */
export function noteFailure(harness, reason, code = null) {
  const { begonnen: _over, ...saved } = readState(harness);
  const next = { ...saved, versucht: new Date().toISOString(), installiert: installedVersion(harness), fehler: reason, code };
  writeJson(stateFile(harness), next);
  return next;
}

/** Nach einem Einsetzen, das geklappt hat, gilt ein früherer Fehlschlag nicht mehr. */
export function forgetFailure(harness) {
  const { fehler, code, ...rest } = readState(harness);
  if (fehler) writeJson(stateFile(harness), rest);
}

/** Die Umgebung für git und gh mit den Konten des Profils (`accounts`) oder nur ohne fremde Zugänge, für alles andere, was hier gestartet wird. */
export async function childEnv(ctx, { accounts = false } = {}) {
  try {
    const profiles = await import("../profiles/index.mjs");
    const profile = profiles.profileFor(ctx, { sitzung: ctx.session ?? null, projekt: ctx.project ?? null });
    // Die Umgebung ist schon vollständig; über ctx.env gelegt kämen die entfernten fremden Token zurück.
    return accounts ? profiles.environment(ctx, profile) : profiles.ownEnvironment(ctx, profile);
  } catch {
    // Lassen sich die Konten nicht lesen, gälte ein fremdes Token still statt des gewählten Kontos: Dann lieber keins.
    const env = { ...ctx.env };
    for (const cli of Object.values(liesRegister().clis)) for (const name of [...(cli.entfernen ?? []), cli.tokendatei?.variable]) if (name) variableEntfernen(env, name);
    return env;
  }
}

/** Warum git gescheitert ist: seine Zeile „fatal: …“; danach kommen oft noch Ratschläge. */
const gitReason = (stderr) => /^(?:fatal|error): *(.+?)\.?\s*$/mu.exec(stderr)?.[1] ?? stderr.trim().split("\n")[0];

/** Der Zugang der GitHub-Anmeldung geht nur als Kopfzeile über die Umgebung an git, nie als Argument und nie in eine Datei. */
export async function gitEnvironment(ctx, repo) {
  const env = await childEnv(ctx, { accounts: true });
  const result = { ...env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" };
  if (!/^https:\/\/github\.com\//iu.test(repo)) return { env: result, secrets: [] };
  const asked = await run("gh", ["auth", "token"], { env, timeoutMs: 10000 });
  const token = asked.code === 0 ? asked.stdout.trim() : "";
  if (!token) return { env: result, secrets: [] };
  const basic = Buffer.from(`x-access-token:${token}`, "utf8").toString("base64");
  const index = Number.parseInt(env.GIT_CONFIG_COUNT ?? "0", 10) || 0;
  return {
    env: { ...result, GIT_CONFIG_COUNT: String(index + 1), [`GIT_CONFIG_KEY_${index}`]: "http.https://github.com/.extraheader", [`GIT_CONFIG_VALUE_${index}`]: `AUTHORIZATION: basic ${basic}` },
    secrets: [token, basic],
  };
}

const scripts = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const file = path.join(dir, entry.name);
  return entry.isDirectory() ? scripts(file) : entry.name.endsWith(".mjs") ? [file] : [];
});

/** Lässt sich die geholte Fassung laden? Jede Datei wird geprüft und der Befehl einmal gestartet. */
async function verify(clone, env) {
  const source = path.join(clone, "mod");
  const version = checkPlugin(source);
  const installer = path.join(clone, "install.mjs");
  if (!isFile(installer)) throw new HarnessError("Der neuen Fassung fehlt die Einrichtung (install.mjs).", "FASSUNG_UNVOLLSTAENDIG");
  const checks = await Promise.all([installer, ...scripts(path.join(source, "core"))].map(async (file) => ({ file, ran: await run(process.execPath, ["--check", file], { env, timeoutMs: 60000 }) })));
  const broken = checks.find((check) => check.ran.code !== 0);
  if (broken) throw new HarnessError(`Die neue Fassung hat einen Fehler in ${path.relative(clone, broken.file)}.`, "FASSUNG_KAPUTT");
  const help = await run(process.execPath, [path.join(source, "core", "cli.mjs"), "--json"], { cwd: clone, env, timeoutMs: 60000 });
  if (help.code !== 0) {
    let reason = "";
    try { reason = JSON.parse(help.stdout).satz; } catch { /* sie antwortet nicht einmal */ }
    throw new HarnessError(`Die neue Fassung lässt sich nicht starten. ${reason}`.trim(), "FASSUNG_KAPUTT");
  }
  return version;
}

/** Ob die geholte Fassung die hier ersetzen soll: eine höhere Nummer oder bei gleicher Nummer ein anderer Inhalt. */
function isNewer(harness, clone, version, before) {
  if (compareVersions(version, version) === null) throw new HarnessError(`Die geholte Fassung trägt die Nummer ${version}. Damit lässt sich nicht sagen, ob sie neuer ist als ${before ?? "die hier"}; eingesetzt wurde nichts.`, "VERSION_UNKLAR");
  const order = compareVersions(version, before);
  // Eine Nummer hier, die sich nicht einordnen lässt, ist keine veröffentlichte Fassung: Dann zählt nur der Inhalt.
  return before === null || order > 0 || (!order && fingerprint(path.join(clone, "mod")) !== fingerprint(pluginDir(harness)));
}

async function place(harness, clone, env) {
  const placed = await run(process.execPath, [path.join(clone, "install.mjs"), "update", "--target", harness, "--json"], { cwd: harness, env, timeoutMs: 300000 });
  let answer = null;
  try { answer = JSON.parse(placed.stdout.trim().split("\n").pop()); } catch { /* gleich gemeldet */ }
  // Lehnt nur Claude ab, liegen die Dateien schon; was Claude führt, fragt der Aufrufer gleich selbst noch einmal nach.
  if (!answer?.ok && answer?.code !== NOT_TAKEN) throw new HarnessError(answer?.satz ?? "Die neue Fassung ließ sich nicht einspielen.", "EINSPIELEN");
}

/** Sieht nach und setzt die neue Fassung ein, wenn `apply`. Gibt { vorher, fassung, neuer, aktualisiert, aelter } zurück; gelungen ist es erst, wenn auch Claude die Fassung übernommen hat. */
export function update(ctx, { apply }) {
  const { harness } = ctx;
  const running = path.join(runtimeDir(harness), "locks");
  return withLock(running, "update", async () => {
    if (!isFile(installFile(harness))) throw new HarnessError("Dieser Harness wurde nicht eingerichtet, darum gibt es nichts zu aktualisieren.", "NICHT_EINGERICHTET");
    const clone = path.join(runtimeDir(harness), `update-${process.pid}`);
    fs.rmSync(clone, { recursive: true, force: true });
    let secrets = [];
    let result; let trouble;
    try {
      const env = await childEnv(ctx);
      const from = sourceOf(harness, ctx.settings);
      const git = await gitEnvironment(ctx, from.repo);
      secrets = git.secrets;
      const cloned = await run("git", ["clone", "--quiet", "--depth", "1", "--branch", from.zweig, from.repo, clone], { env: git.env, timeoutMs: 180000 });
      if (cloned.code !== 0) throw new HarnessError(`Die neueste Fassung ließ sich nicht holen: ${cloned.missing ? "Git fehlt auf diesem Rechner." : `Git meldet „${gitReason(cloned.stderr)}“.`}`, "HOLEN");
      const version = await verify(clone, env);
      const before = installedVersion(harness);
      const newer = isNewer(harness, clone, version, before);
      if (newer && apply) await place(harness, clone, env);
      trouble = await settle(harness, env, { repair: apply });
      result = { vorher: before, fassung: version, neuer: newer, aktualisiert: newer && apply, aelter: compareVersions(version, before) === -1 };
    } catch (error) {
      const reason = secrets.reduce((text, secret) => text.split(secret).join("***"), String(error.message));
      noteFailure(harness, reason, error.code);
      throw new HarnessError(reason, error.code);
    } finally {
      fs.rmSync(clone, { recursive: true, force: true, maxRetries: 5 });
    }
    const now = new Date().toISOString();
    writeJson(stateFile(harness), {
      versucht: now, geprueft: now, installiert: installedVersion(harness), neuester: result.fassung, neuer: result.neuer && !apply,
      aktualisiert: result.aktualisiert ? now : readState(harness).aktualisiert ?? null, fehler: trouble, code: trouble ? NOT_TAKEN : null,
    });
    if (trouble && apply) throw new HarnessError(`${result.aktualisiert ? `Die Dateien von Version ${result.fassung} liegen an ihrem Platz. ` : ""}${trouble}`, NOT_TAKEN);
    return result;
  }, { waitMs: 2000, staleMs: 900000 });
}
