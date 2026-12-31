// Ein Firmenrechner in klein für die Tests des Runners: ein Wegwerf-Harness, ein Repo auf der eigenen Platte statt auf GitHub und Ersatz für alles Äußere. Keine geplante Aufgabe, kein
// echter Lauf, kein Netz, nichts installiert. Git ist echt; Windows PowerShell auch, aber die Befehle für den Aufgabenplaner heißen in den Tests anders und arbeiten auf einer Datei.
import { execFileSync } from "node:child_process";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import path from "node:path";
import { execute } from "../mod/core/cli.mjs";
import { run as realRun } from "../mod/core/lib/exec.mjs";
import { NEEDED } from "../mod/core/software/helpers.mjs";
import { logins } from "./accounts-helpers.mjs";
import { git, makeHarness, makeRepo, write } from "./helpers.mjs";

export const windows = process.platform === "win32";
export const LIMITS_URL = "https://rootwork.invalid/functions/v1/grenzen";
export const READ_TOKEN = `rwt_${"Lt5".repeat(12)}`;
export const AGENT = "shop-agent";
export const EMAIL = "agent@example.invalid";
/** Die Einstellungen eines Harness, in dem der Agent arbeiten darf. */
export const READY = { board: { agentenkonto: AGENT }, projekte: { shop: { zweigeHochladen: true, laufart: "claude-p" } } };
/** Der Name des Kontos, wie er in Rootwork steht: mit Leerzeichen und Umlaut, wie Menschen Konten nennen. */
export const ACCOUNT = "Büro Rechner";
export const SET_UP = ["runner", "einrichten", "--board", "shop", "--projekt-repo", "acme/shop", "--konto", ACCOUNT, "--grenzen-url", LIMITS_URL, "--zweig", "main"];

export const boardConfig = (extra = {}) => ({ worker_backend: "claude-p", max_dispatches: 12, no_progress_cycles: 30, base_branch: "main", human_approves_merge: true, tick_seconds: 240, notifications: { bot_identity: "team-agent" }, ...extra });
export const limits = (extra = {}, account = {}) => ({ version: 1, zeitzone: "Europe/Berlin", konten: { [ACCOUNT]: { anbieter: "claude-abo", aktiv: true, anmeldung: EMAIL, wochenlimitHalt: 0.8, ...account } }, ...extra });
export const limitEvent = (info) => `${JSON.stringify({ type: "rate_limit_event", rate_limit_info: { status: "allowed", rateLimitType: "five_hour", ...info } })}\n`;

// Der Aufgabenplaner als Datei. Die Befehle, die nur ein Objekt bauen (New-ScheduledTask…), sind die echten: So fällt ein falscher Schalter auf. Die anderen werden im Skript umbenannt.
// Gleichnamige Funktionen genügen nicht: Der erste echte Befehl lädt das Modul nach, das überschreibt sie, und der Test legt echte Aufgaben an.
const PLANNER = (file) => `
$store = '${file}'
function Load { if (Test-Path -LiteralPath $store) { Get-Content -Raw -Encoding UTF8 -LiteralPath $store | ConvertFrom-Json } }
function Save($task) { ConvertTo-Json -Depth 8 $task | Set-Content -Encoding UTF8 -LiteralPath $store }
function Fake-GetScheduledTask { [CmdletBinding()] param($TaskName, $TaskPath)
  $task = Load
  if (-not $task -or $task.TaskName -ne $TaskName) { $PSCmdlet.ThrowTerminatingError((New-Object Management.Automation.ErrorRecord ((New-Object Exception 'gibt es nicht'), 'fehlt', 'ObjectNotFound', $TaskName))) }
  $task }
function Fake-GetScheduledTaskInfo { [CmdletBinding()] param($TaskName, $TaskPath) [pscustomobject]@{ LastRunTime = $null; NextRunTime = [DateTime]'2026-12-24T12:00:00' } }
function Fake-RegisterScheduledTask { [CmdletBinding()] param($TaskName, $TaskPath, $Action, $Trigger, $Settings, $Principal, $Description, [switch]$Force)
  if ((Load) -and -not $Force) { throw 'gibt es schon' }
  Save @{ TaskName = $TaskName; State = $(if ($Settings.Enabled) { 'Ready' } else { 'Disabled' }); Description = $Description
    Actions = @(@{ Execute = $Action.Execute; Arguments = $Action.Arguments; WorkingDirectory = $Action.WorkingDirectory })
    Triggers = @(@{ Repetition = @{ Interval = $Trigger.Repetition.Interval; Duration = $Trigger.Repetition.Duration } })
    Settings = @{ Enabled = $Settings.Enabled; MultipleInstances = "$($Settings.MultipleInstances)"; ExecutionTimeLimit = $Settings.ExecutionTimeLimit; Battery = $Settings.DisallowStartIfOnBatteries }
    Principal = @{ LogonType = "$($Principal.LogonType)"; RunLevel = "$($Principal.RunLevel)" } }
  Load }
function Switch-Task($on) { $task = Load; $task.Settings.Enabled = $on; $task.State = $(if ($on) { 'Ready' } else { 'Disabled' }); Save $task }
function Fake-EnableScheduledTask { [CmdletBinding()] param($TaskName, $TaskPath) Switch-Task $true }
function Fake-DisableScheduledTask { [CmdletBinding()] param($TaskName, $TaskPath) Switch-Task $false }
function Fake-UnregisterScheduledTask { [CmdletBinding(SupportsShouldProcess = $true)] param($TaskName, $TaskPath) Remove-Item -LiteralPath $store }
`;

const BUILDS_ONLY = new Set(["New-ScheduledTaskAction", "New-ScheduledTaskTrigger", "New-ScheduledTaskSettingsSet", "New-ScheduledTaskPrincipal"]);
/** Das Skript für den Aufgabenplaner als Datei. Bliebe darin ein Befehl, der den echten Planer erreicht, bricht der Test ab, bevor PowerShell startet. */
export function onFakePlanner(script, file) {
  const text = `${PLANNER(file)}\n${script.replace(/\b(Get|Register|Enable|Disable|Unregister)-(ScheduledTask(?:Info)?)\b/gu, "Fake-$1$2")}`;
  const real = [...text.matchAll(/\w+-ScheduledTask\w*|schtasks|Schedule\.Service|ScheduledTasks\b/giu)].map(([name]) => name).filter((name) => !BUILDS_ONLY.has(name));
  if (real.length) throw new Error(`Der Test würde den echten Aufgabenplaner benutzen: ${real.join(", ")}`);
  return text;
}

/** Ein gestartetes super-board, das der Test selbst enden lässt. */
export class FakeRunner extends EventEmitter {
  constructor(script, slug, options) { super(); Object.assign(this, { script, slug, options, pid: 4242 }); }
  say(text) { fs.writeSync(this.options.stdio[1], text); }
  finish(code = 0) { this.emit("close", code); }
}

export function makeRunner(t, { settings = {}, board = boardConfig(), programs = ["VERSION", "run", "stop"], loggedIn = true, token = true, name = "harness" } = {}) {
  const h = makeHarness(t, { settings, name });
  const at = (...parts) => path.join(h.harness, ...parts);
  const agent = (...parts) => at(".accounts", "agent", ...parts);

  // Das Repo auf „GitHub“: ein Ordner nebenan, auf den die Git-Einstellungen des Agentenkontos github.com umlenken.
  const origin = makeRepo(path.join(h.base, "remote", "acme", "shop.git"));
  const files = { VERSION: [".claude/skills/super-board/VERSION", "3.3.0\n"], run: [".claude/bin/super-board-run.sh", "exit 0\n"], stop: [".claude/bin/super-board-stop.sh", "exit 0\n"] };
  for (const program of programs) write(path.join(origin, files[program][0]), files[program][1]);
  // Die Zusatz-Skills, die super-board verlangt, sind im Repo eingecheckt: Fehlten sie, holte das Einrichten sie aus dem Netz.
  for (const name of NEEDED) write(path.join(origin, ".claude", "skills", name, "SKILL.md"), `---\nname: ${name}\n---\n`);
  if (board) write(path.join(origin, ".claude", "super-board", "configs", "shop.json"), board);
  write(path.join(origin, "README.md"), "# Laden\n");
  const push = (message) => { git(origin, "add", "-A"); git(origin, "commit", "-q", "-m", message); };
  push("Anfang");
  git(origin, "branch", "-M", "main");
  write(agent("git", "gitconfig"), `[url "file:///${h.base.replaceAll("\\", "/")}/remote/"]\n\tinsteadOf = https://github.com/\n`);
  const login = (account = AGENT) => logins(h.harness, "agent", { gh: account, claude: true });
  if (loggedIn) login();
  const tokenFile = agent("rootwork", "rootwork-lesetoken");
  if (token) write(tokenFile, `${READ_TOKEN}\n`);

  const planner = path.join(h.base, "aufgabenplaner.json");
  // Was die Tests verstellen; was der Ersatz gesehen hat, steht in calls, fetched und runs.
  const world = {
    platform: "win32", tools: { python3: true, jq: true, pgrep: true }, processes: "", github: { login: AGENT, id: 77 }, claude: { loggedIn: true, email: EMAIL, authMethod: "claude.ai" },
    probe: () => ({ code: 0, stdout: limitEvent({}) }), answer: () => ({ status: 200, body: limits() }), registryPath: "", install: () => ({ code: 0 }),
    now: new Date("2026-12-24T10:00:00Z"), booted: new Date("2026-12-24T06:00:00Z"), alive: [], calls: [], fetched: [], runs: [], ticks: [], delays: [], ended: [], notes: [],
  };
  const answer = (value) => ({ code: 0, stdout: "", stderr: "", timedOut: false, missing: false, ...value });
  const TOOL = [[/^python3 /u, "python3", { stdout: "3\n" }], [/^jq /u, "jq", { stdout: "jq-1.7\n" }], [/^pgrep /u, "pgrep", { code: 1 }]];
  async function run(file, args, options = {}) {
    const program = path.win32.basename(file).toLowerCase().replace(/\.exe$/u, "");
    world.calls.push({ program, args, env: options.env });
    if (program === "git") return realRun(file, args, options);
    if (program === "gh") return world.github ? answer({ stdout: JSON.stringify(world.github) }) : answer({ code: 1, stderr: "HTTP 401: Bad credentials" });
    if (program === "claude") return answer(args[0] === "auth" ? { stdout: JSON.stringify(world.claude), code: world.claude.loggedIn ? 0 : 1 } : await world.probe(options));
    if (program === "bash") { const [, tool, good] = TOOL.find(([pattern]) => pattern.test(args[1])); return answer(world.tools[tool] ? good : { code: 127, stderr: `${tool}: command not found` }); }
    if (["winget", "where", "python"].includes(program)) return answer(world.install(program, args));
    if (program === "powershell") {
      const script = args.at(-1);
      if (script.includes("Win32_Process")) return answer({ stdout: world.processes });
      if (script.includes("GetEnvironmentVariable")) return answer({ stdout: world.registryPath });
      return realRun(file, [...args.slice(0, -1), onFakePlanner(script, planner)], options);
    }
    throw new Error(`Nicht vorgesehen: ${file} ${args.join(" ")}`);
  }
  const outer = {
    run, home: h.home, pid: 1000,
    get platform() { return world.platform; },
    spawn: (_bash, [script, slug], options) => { const child = new FakeRunner(script, slug, options); world.runs.push(child); return child; },
    alive: (pid) => world.alive.includes(pid), now: () => world.now, bootedAt: () => world.booted,
    fetch: async (url, options) => { world.fetched.push({ url: String(url), options }); const { status, body } = await world.answer(url); return new Response(typeof body === "string" ? body : JSON.stringify(body ?? null), { status }); },
    timer: {
      setInterval: (action, ms) => { world.ticks.push({ action, ms }); return world.ticks.at(-1); }, clearInterval: (entry) => { entry.stopped = true; },
      setTimeout: (action, ms) => { world.delays.push({ action, ms }); return world.delays.at(-1); }, clearTimeout: (entry) => { entry.stopped = true; },
    },
    end: (child) => { world.ended.push(child); child.finish(137); }, note: (text) => world.notes.push(text),
  };

  // Der Aufruf wie im Terminal eines Menschen oder vom Installer; `session` wie aus einer Claude-Sitzung.
  const env = { ...h.env, ROOTWORK_HARNESS_DEV: "1", ROOTWORK_HARNESS_DIR: h.harness };
  const harness = (argv, { session = false, extra = {} } = {}) => execute(argv, { cwd: h.harness, env: { ...env, ...extra, ...(session ? { CLAUDECODE: "1" } : {}) }, adapt: (ctx) => Object.assign(ctx, { runner: outer }) });
  /** Wie über die Kommandozeile: ein Fehler kommt als Ergebnis mit seinen Daten zurück. */
  const ask = (argv, options) => harness(argv, options).catch((error) => ({ ok: false, satz: error.message, code: error.code, daten: error.daten }));
  const runnerDir = at("runtime", "harness", "runner");
  /** Ein fertig eingerichteter Rechner, ohne den Weg über „einrichten“: Den prüfen die Tests dafür. */
  const prepared = (konten = { [ACCOUNT]: "agent" }) => {
    execFileSync("git", ["clone", "-q", origin, at("user-projects", "shop")], { env: h.env, stdio: "ignore" });
    write(path.join(runnerDir, "shop.json"), { version: 1, board: "shop", projekt: "shop", zweig: "main", grenzenUrl: LIMITS_URL, konten });
  };
  return {
    h, env, world, outer, prepared, at, login, tokenFile, planner, runnerDir, origin, push, harness, ask,
    project: at("user-projects", "shop"),
    task: () => (fs.existsSync(planner) ? JSON.parse(fs.readFileSync(planner, "utf8").replace(/^\uFEFF/u, "")) : null),
    state: () => JSON.parse(fs.readFileSync(path.join(runnerDir, "shop.zustand.json"), "utf8")),
    /** Alles, was der Runner an Dateien hat, als ein Text: Darin darf nie ein Zugang stehen. */
    written: () => fs.readdirSync(runnerDir).map((file) => fs.readFileSync(path.join(runnerDir, file), "utf8")).join("\n"),
  };
}

export const statuses = (result) => Object.fromEntries(result.daten.schritte.map(({ id, status }) => [id, status]));
/** Wartet, bis eine Bedingung gilt: Der Lauf arbeitet nebenher weiter, während der Test ihn steuert. */
export async function until(condition, what) {
  for (let left = 1000; left; left -= 1) { if (condition()) return; await new Promise((resolve) => setTimeout(resolve, 10)); }
  throw new Error(`Darauf vergeblich gewartet: ${what}`);
}
