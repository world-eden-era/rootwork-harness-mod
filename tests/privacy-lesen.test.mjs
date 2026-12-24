// Der Auftrag an die Anmeldung der Firma, ohne echtes claude: was der Lauf bekommt, was zurückkommt und wann nichts startet.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { order } from "../mod/core/privacy/commands.mjs";
import { withDefaults } from "../mod/core/lib/settings.mjs";
import { makeHarness, write } from "./helpers.mjs";
import { logins, SECRETS } from "./accounts-helpers.mjs";

const LIST = {
  quellen: [{ name: "Datenbank", art: "werkzeug", muster: "__execute_sql$", erklaerung: "Kundendaten", prozessWerkzeuge: ["mcp__db__execute_sql", "Read"] }],
  firmenAnmeldung: { konto: "firma", organisation: "Beispiel Verein" },
};

function setup(t, { login = true, list = LIST } = {}) {
  const h = makeHarness(t);
  write(path.join(h.harness, ".rootwork-datenschutz.json"), list);
  logins(h.harness, "firma", { claude: login });
  const ctx = {
    harness: h.harness, cwd: h.harness, pluginRoot: h.plugin, settings: withDefaults({}),
    env: { ...h.env, ANTHROPIC_API_KEY: "fremd", CLAUDE_CODE_USER_EMAIL: "person@privat.invalid", ROOTWORK_SITZUNG_FIRMENANMELDUNG: "1" },
  };
  return { h, ctx };
}

/** Ein claude, das `auth status` beantwortet und dann `answer` liefert. */
function fakeClaude({ answer = "Zwölf Einträge ohne Auffälligkeiten.", org = "Beispiel Verein", code = 0 } = {}) {
  const calls = [];
  const run = async (program, args, options) => {
    calls.push({ program, args, options });
    if (args[0] === "auth") return { code: 0, stdout: JSON.stringify({ loggedIn: true, authMethod: "claude.ai", orgName: org }) };
    const settingsFile = args[args.indexOf("--settings") + 1];
    calls.at(-1).settings = JSON.parse(fs.readFileSync(settingsFile, "utf8"));
    calls.at(-1).settingsFile = settingsFile;
    return { code, stdout: `${JSON.stringify({ type: "result", subtype: "success", result: answer, permission_denials: [] })}\n` };
  };
  return { calls, run };
}
const start = (ctx, claude, sourceName = "datenbank", free = 32) => order(ctx, { sourceName, task: "Zähle die Einträge.", run: claude.run, program: "claude", free });

test("reicht der freie Arbeitsspeicher nicht, startet nichts, und der Satz sagt, wie viel fehlt", async (t) => {
  const { ctx } = setup(t);
  const claude = fakeClaude();
  await assert.rejects(start(ctx, claude, "datenbank", 4), (error) => error.code === "SPEICHER" && /^Angehalten: Der Lese-Lauf braucht etwa 1 GB Arbeitsspeicher, frei sind 4 GB und 4 GB sollen frei bleiben, es fehlen 1 GB;/u.test(error.message));
  assert.equal(claude.calls.length, 0);
});

test("der Lauf bekommt das Konto der Firma, die Sperren des Plugins und nur die Werkzeuge der Quelle", async (t) => {
  const { h, ctx } = setup(t);
  const claude = fakeClaude();
  const result = await start(ctx, claude);
  assert.equal(result.text, "Zwölf Einträge ohne Auffälligkeiten.");
  const [, run] = claude.calls;
  assert.equal(run.options.env.CLAUDE_CONFIG_DIR, path.join(h.harness, ".accounts", "firma", "claude"));
  assert.equal(run.options.env.ANTHROPIC_API_KEY, undefined);
  assert.equal(run.options.env.CLAUDE_CODE_USER_EMAIL, undefined);
  assert.equal(run.options.env.ROOTWORK_SITZUNG_FIRMENANMELDUNG, undefined);
  assert.equal(run.options.silenceMs, 30 * 60_000);
  assert.equal(run.options.timeoutMs, undefined, "keine Gesamtdauer");
  assert.match(run.options.input, /Feste Regeln:[\s\S]*Zähle die Einträge\./u);
  const after = (flag) => run.args[run.args.indexOf(flag) + 1];
  assert.equal(after("--model"), "sonnet");
  assert.equal(after("--tools"), "Read");
  assert.equal(after("--allowedTools"), "mcp__db__execute_sql");
  assert.ok(run.args.includes("WebFetch") && run.args.includes("--no-session-persistence") && !run.args.includes("--strict-mcp-config"));
  assert.equal(run.settings.hooks.PreToolUse[0].hooks[0].command, `node "${path.join(h.plugin, "core", "hook.mjs")}"`);
  assert.equal(fs.existsSync(run.settingsFile), false, "die Hilfsdatei bleibt nicht liegen");
});

test("eine Antwort mit Personendaten oder Schlüsseln bleibt zurück, ohne den Fund zu nennen", async (t) => {
  const { ctx } = setup(t);
  for (const [answer, kind] of [["Kontakt: anna@firma-beispiel.de", "E-Mail-Adresse"], ["Tel. 030 12345678", "Telefonnummer"], ["DE89370400440532013000", "IBAN"], [`Token ${SECRETS.gh}`, "Schlüssel"]]) {
    await assert.rejects(start(ctx, fakeClaude({ answer })), (error) => error.code === "ZURUECKGEHALTEN" && error.message.includes(kind) && !error.message.includes(answer.split(" ").at(-1)));
  }
});

test("falsche Organisation, fehlende Anmeldung oder unbekannte Quelle: nichts läuft", async (t) => {
  const wrong = fakeClaude({ org: "Fremde Firma" });
  await assert.rejects(start(setup(t).ctx, wrong), (error) => error.code === "KEINE_ANMELDUNG");
  assert.equal(wrong.calls.length, 1, "nur die Prüfung der Anmeldung");
  const none = fakeClaude();
  await assert.rejects(start(setup(t, { login: false }).ctx, none), (error) => error.code === "KEINE_ANMELDUNG" && /claude auth login/u.test(error.message));
  await assert.rejects(start(setup(t, { list: { ...LIST, firmenAnmeldung: {} } }).ctx, none), { code: "KEINE_ANMELDUNG" });
  await assert.rejects(start(setup(t).ctx, none, "Unbekannt"), { code: "QUELLE_UNBEKANNT" });
  assert.equal(none.calls.length, 0);
  await assert.rejects(start(setup(t).ctx, fakeClaude({ code: 1 })), { code: "LAUF_GESCHEITERT" });
});

test("neben dem alten Harness liest nur der alte Befehl", async (t) => {
  const { h, ctx } = setup(t);
  write(path.join(h.harness, ".claude", "settings.json"), { hooks: { PreToolUse: [{ hooks: [{ type: "command", command: "node \"$CLAUDE_PROJECT_DIR/.claude/github-delete-guard.js\"" }] }] } });
  write(path.join(h.harness, ".claude", "github-delete-guard.js"), "");
  await assert.rejects(start(ctx, fakeClaude()), (error) => /auftrag\.mjs/u.test(error.message));
});

test("der Befehl: ohne Quelle oder ohne Auftrag ein Satz, der Auftrag kommt über die Standardeingabe", (t) => {
  const h = makeHarness(t);
  assert.equal(h.cli(["lesen", "auftrag"], { input: "x" }).code, "AUFRUF");
  assert.equal(h.cli(["lesen", "auftrag", "--quelle", "Datenbank"], { input: "" }).code, "AUFRUF");
  assert.equal(h.cli(["lesen", "auftrag", "--quelle", "Datenbank"], { input: "Zähle." }).code, "QUELLE_UNBEKANNT");
});
