// Ein alter Harness zum Umstellen, im Wegwerf-Ordner.
import assert from "node:assert/strict";
import path from "node:path";
import { installer, sandbox, snapshot } from "./install-helpers.mjs";
import { git, makeRepo, write } from "./helpers.mjs";

const call = (name) => ({ type: "command", command: `node "$CLAUDE_PROJECT_DIR/.claude/${name}.js"` });
export const PUSH = "#!/bin/sh\n# rootwork-freigabe pre-push\nexit 0\n";

/** Ein alter Harness, dessen Repo der Harness-Ordner selbst ist, wie er wirklich dasteht: versioniert, mit eigenem Zustand, einer Arbeitskopie, Projekten und fremden Dateien daneben. */
export function oldHarness(t, { vorher = () => {} } = {}) {
  const box = sandbox(t);
  const at = (...parts) => path.join(box.harness, ...parts);
  write(at(".gitignore"), "runtime/\nuser-projects/\n.accounts/\n.secrets/\n.claude/state/\n.claude/worktrees/\n.claude/settings.local.json\n.rootwork-harness/\n.rootwork-harness.local.json\n");
  write(at(".claude", "settings.json"), { hooks: { PreToolUse: [{ matcher: "Bash", hooks: [call("github-delete-guard"), call("mein-eigener")] }] }, statusLine: call("statusline") });
  for (const name of ["github-delete-guard", "statusline", "mein-eigener"]) write(at(".claude", `${name}.js`), "");
  write(at(".claude", "skills", "i-have-adhd", "SKILL.md"), "---\nname: i-have-adhd\n---\n");
  write(at(".claude", "commands", "regeln-pruefen.md"), "Regeln prüfen\n");
  write(at(".claude", "commands", "save-work.md"), "Sichern\n");
  write(at(".claude", "skills", "ohne-ersatz", "SKILL.md"), "---\nname: ohne-ersatz\n---\n");
  write(at(".claude", "commands", "alter-befehl.md"), "Ohne Ersatz\n");
  write(at(".claude", "rules", "rootwork-harness", "kern.md"), "Regel\n");
  write(at(".claude", "rules", "owner-rules.md"), "Eigene Regel\n");
  write(at("docs", "08-sessions-rollen.md"), "| Rolle | Aufgabe |\n");
  write(at("harness-core", "cli.mjs"), "");
  write(at("CLAUDE.md"), "@.claude/rules/owner-rules.md\n");
  write(at("package.json"), { name: "alter-harness" });
  write(at(".rootwork-harness.json"), { karten: { ready: "agenten" }, voice: { an: true } });
  makeRepo(box.harness);
  write(at(".rootwork-harness.local.json"), { agentenkonto: { login: "agent-konto" } });
  write(at(".claude", "state", "arbeitsweg", "s.json"), {});
  write(at(".accounts", "notiz.txt"), "bleibt\n");
  write(at("runtime", "protokoll.txt"), "bleibt\n");
  write(at("notizen", "eigene.md"), "Das gehört niemandem als mir\n");
  const project = makeRepo(at("user-projects", "app"));
  git(box.harness, "worktree", "add", "-q", "-b", "neben", at(".claude", "worktrees", "neben"));
  write(at(".claude", "worktrees", "neben", "offen.txt"), "ungesichert\n");
  write(at(".git", "hooks", "pre-push"), PUSH);
  vorher({ box, at });
  const answer = installer(box, ["install"]);
  assert.equal(answer.ok, true, answer.satz);
  assert.equal(answer.daten.alterHarness, true);
  return { box, at, project };
}
/** Nur, was dem Menschen und dem alten Harness gehört; der neue schreibt in .rootwork-harness, runtime/harness und die lokale Einstellungsdatei. */
export const theirs = (harness) => Object.fromEntries(Object.entries(snapshot(harness)).filter(([file]) => !/^(?:\.rootwork-harness|runtime)[\\/]|settings\.local\.json$/u.test(file)));
