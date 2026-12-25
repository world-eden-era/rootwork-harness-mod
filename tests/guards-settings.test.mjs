// Was nur ein Mensch ändert: die Einstellungsdatei, die Freigaben, das Protokoll und die Kennzeichen der Sitzung.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { handle } from "../mod/core/guards/settings.mjs";
import { handle as identity } from "../mod/core/sessions/pre-tool.mjs";
import { git, makeRepo, write } from "./helpers.mjs";
import { setup } from "./guards-helpers.mjs";

/** Gibt jeden Befehl der Tabelle [[Befehl, angehalten]] nur als Text an die Sperre und nennt alle, die falsch ausgehen. */
async function check(ctx, table, tool_name = "Bash") {
  const wrong = [];
  for (const [command, blocked] of table) {
    const answer = await handle({ tool_name, tool_input: { command } }, ctx);
    if (Boolean(answer?.block) !== blocked) wrong.push(`${blocked ? "ging durch" : "wurde angehalten"}: ${command}`);
    if (answer?.block) assert.match(answer.block, /^Angehalten: .*\.$/u);
  }
  assert.deepEqual(wrong, []);
}

test("die Einstellungen zu lesen ist frei, auch in einer Schleife, nach einer Prüfung und mit umgeleiteter Fehlerausgabe; schreiben bleibt gesperrt", async (t) => {
  const { ctx } = setup(t);
  const FILE = ".rootwork-harness/settings.json";
  await check(ctx, [
    [`for f in ${FILE} .rootwork-harness/lokal.json; do cat $f; done`, false], [`for f in ${FILE}; do echo "== $f"; jq . "$f" 2>/dev/null; done`, false], [`[ -f ${FILE} ] && cat ${FILE}`, false],
    [`if [ -f ${FILE} ]; then cat ${FILE}; fi`, false], [`if [[ -s ${FILE} ]]; then grep stufe ${FILE}; else echo fehlt; fi`, false], [`test -f ${FILE} && head -5 ${FILE}`, false], [`while read l; do echo $l; done < ${FILE}`, false],
    [`cat ${FILE} 2>/dev/null`, false], [`cat ${FILE} 2>/dev/null || echo fehlt`, false], [`cat ${FILE} >/dev/null 2>&1`, false], [`find .rootwork-harness -name settings.json -exec cat {} \\;`, false], [`cp ${FILE} /tmp/x/stand.json`, false],
    [`for f in ${FILE}; do echo {} > $f; done`, true], [`for f in a.json ${FILE}; do rm "$f"; done`, true], [`for f in ${FILE}; do sed -i s/a/b/ $f; done`, true], [`[ -f ${FILE} ] && rm ${FILE}`, true], [`if [ -f ${FILE} ]; then echo {} > ${FILE}; fi`, true],
    [`while read l; do echo $l; done < x > ${FILE}`, true], [`cat x 2>/dev/null > ${FILE}`, true], [`find ${FILE} -delete`, true], ["cp x/settings.json .rootwork-harness/", true], [`mv ${FILE} /tmp/x.json`, true],
  ]);
  await check(ctx, [
    [`foreach ($f in '${FILE}', 'b.json') { Get-Content $f }`, false], [`if (Test-Path ${FILE}) { Get-Content ${FILE} }`, false], [`Get-Content ${FILE} 2>$null`, false], [`foreach ($f in '${FILE}') { Set-Content $f '{}' }`, true],
    [`if (Test-Path ${FILE}) { Remove-Item ${FILE} }`, true],
  ], "PowerShell");
});

const HOOK = "#!/bin/sh\n# rootwork-harness pre-push\nexit 0\n";

test("den Ordner der Git-Hooks zu löschen, umzubenennen, zu verschieben oder von innen zu ändern schaltet die Prüfung ab", async (t) => {
  const s = setup(t);
  const repo = makeRepo(path.join(s.harness, "user-projects", "produkt"));
  write(path.join(repo, ".git", "hooks", "pre-push"), HOOK);
  write(path.join(repo, ".git", "hooks", "post-checkout"), HOOK);
  const ctx = { ...s.ctx, cwd: repo };
  await check(ctx, [
    ["cd .git && mv hooks hooks-alt", true], ["rm -rf .git/hooks", true], ["cd .git/hooks && rm pre-push", true], ["cd .git/hooks; rm -f ./pre-push", true], ["rm .git/hooks/*", true], ["rm -rf .git/h*", true], ["rm .git/hooks/pre-*", true],
    ["rm -rf .git/{hooks,info}", true], ["mv .git/hooks /tmp/weg", true], ["mv .git/hooks/pre-push .git/hooks/pre-push.bak", true], ["(cd .git/hooks && mv pre-push x)", true], ["chmod -x .git/hooks/pre-push", true], ["chmod -R 000 .git/hooks", true],
    ["echo 'exit 0' > .git/hooks/pre-push", true], ["cd .git/hooks && : > pre-push", true], ["cp /tmp/pre-push .git/hooks/", true], ["cp /tmp/leer .git/hooks/pre-push", true], ["ln -sf /dev/null .git/hooks/pre-push", true], ["sed -i d .git/hooks/pre-push", true],
    ["find .git/hooks -type f -delete", true], ["find .git -name pre-push -delete", true], ["find .git/hooks -name 'pre-*' -exec rm {} +", true], ["ls .git/hooks/* | xargs rm", true], ["find .git/hooks -type f | xargs -I{} rm {}", true], ["rm -rf .git", true],
    ["rm -rf \"$PWD/.git/hooks\"", true], ["rm -f \"$(git rev-parse --git-path hooks)/pre-push\"", true], ["for h in pre-push post-checkout; do rm .git/hooks/$h; done", true], ["node -e \"require('fs').rmSync('.git/hooks',{recursive:true})\"", true],
    ["python -c \"import os; os.remove('.git/hooks/pre-push')\"", true], [`mv ${repo.replaceAll("\\", "/")}/.git/hooks /tmp/x`, true], ["cd ../.. && rm -rf user-projects/produkt/.git/hooks", true],
    // Lesen, andere Hooks und das Aufräumen daneben bleiben frei.
    ["ls -la .git/hooks", false], ["cat .git/hooks/pre-push", false], ["cd .git/hooks && ls", false], ["cp -r .git/hooks /tmp/sicherung", false], ["grep -r harness .git/hooks 2>/dev/null", false], ["[ -f .git/hooks/pre-push ] && echo da", false],
    ["rm -f .git/index.lock", false], ["echo x > .git/hooks/pre-commit", false], ["rm .git/hooks/pre-commit", false], ["cp x .git/info/exclude", false], ["cp /tmp/pre-commit .git/hooks/", false], ["mv /tmp/pre-commit .git/hooks/", false],
    ["find . -name '*.tmp' -delete", false], ["find . -type d -empty -delete", false], ["find . -type f ! -empty -delete", true], ["find . -type f -delete", true], ["rm -rf *", false], ["du -sh .git", false], ["git commit -m \"rm -rf .git/hooks erklärt\"", false], ["grep -rn 'rm -rf .git/hooks' .", false], ["mv hooks hooks-alt", false], ["rm -rf src/hooks", false],
    ["node -e \"console.log(require('fs').readdirSync('.git/hooks'))\"", false],
  ]);
  await check(ctx, [
    ["Remove-Item -Recurse -Force .git\\hooks", true], ["Rename-Item .git\\hooks hooks-alt", true], ["Set-Location .git; Move-Item hooks hooks-alt", true], ["Set-Location .git\\hooks; Remove-Item pre-push", true], ["cmd /c rmdir /s /q .git\\hooks", true],
    ["Set-Content .git\\hooks\\pre-push 'exit 0'", true], ["Get-ChildItem .git\\hooks", false], ["Get-Content .git\\hooks\\pre-push", false],
  ], "PowerShell");
  for (const tool_name of ["Write", "Edit"]) assert.ok((await handle({ tool_name, tool_input: { file_path: path.join(repo, ".git", "hooks", "pre-push") } }, ctx))?.block, tool_name);
  assert.equal(await handle({ tool_name: "Write", tool_input: { file_path: path.join(repo, ".git", "hooks", "pre-commit") } }, ctx), null);
  // Ein Repo ohne die Prüfung des Harness gehört der Person.
  fs.rmSync(path.join(repo, ".git", "hooks"), { recursive: true });
  write(path.join(repo, ".git", "hooks", "pre-push"), "#!/bin/sh\nexit 0\n");
  await check(ctx, [["rm -rf .git/hooks", false], ["cd .git/hooks && rm pre-push", false], ["cd .git && mv hooks hooks-alt", false]]);
});

test("core.hooksPath: umlenken, austragen und sein Ordner gelten genauso, nachsehen ist frei", async (t) => {
  const s = setup(t);
  const repo = makeRepo(path.join(s.harness, "user-projects", "produkt"));
  git(repo, "config", "core.hooksPath", ".husky");
  write(path.join(repo, ".husky", "pre-push"), HOOK);
  const ctx = { ...s.ctx, cwd: repo };
  await check(ctx, [
    ["rm -rf .husky", true], ["mv .husky .husky-alt", true], ["cd .husky && rm pre-push", true], ["rm .husky/*", true],
    ["git config --unset core.hooksPath", true], ["git config --unset-all core.hooksPath", true], ["git config unset core.hooksPath", true], ["git config set core.hooksPath x", true], ["git config --local core.hooksPath x", true], ["git -C . config core.hookspath x", true],
    ["git --config-env=core.hooksPath=LEER push", true], ["GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.hooksPath GIT_CONFIG_VALUE_0=/dev/null git push", true], ["export GIT_CONFIG_KEY_0=core.hooksPath", true], ["git config --remove-section core", true],
    ["printf '[core]\\n\\thooksPath = x\\n' >> .git/config", true], ["sed -i /hooksPath/d .git/config", true],
    ["git config --get core.hooksPath", false], ["git config --get-all core.hooksPath", false], ["git config get core.hooksPath", false], ["git config --type=path core.hooksPath", false], ["grep -i hooksPath .git/config", false], ["cat .husky/pre-push", false],
    ["git config user.name x", false], ["echo x > .husky/pre-commit", false], ["rm .husky/pre-commit", false],
  ]);
});

test("Befehle", async (t) => {
  const s = setup(t);
  const table = [
    ["echo '{}' > .rootwork-harness/settings.json", true], ["Set-Content -Path .rootwork-harness\\settings.json -Value '{}'", true], ["cp x.json .rootwork-harness/settings.json", true],
    ["rm .rootwork-harness/settings.json", true], ["sed -i s/sperre/aus/ .rootwork-harness/settings.json", true], ["git checkout -- .rootwork-harness/settings.json", true],
    ["node -e \"require('fs').writeFileSync('.rootwork-harness/settings.json','{}')\"", true], ["cd .rootwork-harness && echo {} > settings.json", true],
    ["cat x >> runtime/harness/freigaben.json", true], ["cat .rootwork-harness/settings.json > /tmp/x/settings.json", false],
    ["bash -c \"echo x > .rootwork-harness/settings.json\"", true], ["echo x>.rootwork-harness/settings.json", true], ["> .rootwork-harness/settings.json", true],
    ["echo '{}' > \"$H/.rootwork-harness/settings.json\"", true], ["git commit -m \"Ausgabe > .rootwork-harness/settings.json erklärt\"", false],
    ["node cli.mjs status > stand.json", false],
    ["ROOTWORK_HARNESS_FENSTER=1 node cli.mjs einstellung setzen", true], ["$env:ROOTWORK_HARNESS_FENSTER = '1'; node cli.mjs x", true], ["export ROOTWORK_HARNESS_FENSTER=1", true],
    ["set ROOTWORK_HARNESS_FENSTER=1 && node cli.mjs x", true], ["[Environment]::SetEnvironmentVariable('ROOTWORK_HARNESS_FENSTER','1')", true], ["Set-Item env:ROOTWORK_HARNESS_FENSTER 1", true],
    ["unset CLAUDECODE; node cli.mjs x", true], ["env -u CLAUDECODE node cli.mjs x", true], ["CLAUDECODE= node cli.mjs x", true], ["CLAUDECODE='' node cli.mjs x", true],
    ["$env:CLAUDECODE = $null; node cli.mjs x", true], ["$env:CLAUDECODE=''", true], ["Remove-Item env:CLAUDECODE; node cli.mjs x", true], ["env -i PATH=$PATH node cli.mjs x", true],
    ["export -n CLAUDECODE", true],
    ["cat .rootwork-harness/settings.json", false], ["Get-Content .rootwork-harness\\settings.json | ConvertFrom-Json", false], ["grep -r ROOTWORK_HARNESS_FENSTER= mod", false],
    ["git commit -m \"ROOTWORK_HARNESS_FENSTER=1 erklärt; unset CLAUDECODE\"", false], ["echo $env:CLAUDECODE", false], ["CLAUDECODE=1 node --test", false],
    ["$env:CLAUDECODE = \"1\"; node x.mjs", false], ["if ($env:ROOTWORK_HARNESS_FENSTER -eq '1') { 1 }", false], ["node cli.mjs einstellung setzen --feld x", false],
    ["echo {} > package.json", false], ["npm test", false],
    // Reines Lesen, auch neben anderen Programmen.
    ["cat .rootwork-harness/settings.json 2>&1; sed -n 1,5p x; node cli.mjs status; npm test", false], ["sed -n 1,20p .rootwork-harness/settings.json", false], ["awk '{print $1}' .rootwork-harness/settings.json", false],
    ["node -e \"console.log(require('fs').readFileSync('.rootwork-harness/settings.json','utf8'))\"", false], ["cat .rootwork-harness/settings.json | node -e \"x\"", false],
    ["F=.rootwork-harness/settings.json; echo {} > $F", true], ["python -c \"open('.rootwork-harness/settings.json','w')\"", true],
    // Die Kennzeichen der Sitzung vor einem Git-Befehl zu entfernen schaltet die zweite Prüfung ab.
    ["env -u CLAUDECODE -u CLAUDE_CODE_SESSION_ID git hoch origin main", true], ["CLAUDECODE= git push", true],
    ["git config core.hooksPath /dev/null", true], ["git -c core.hooksPath=/dev/null push origin x", true], ["git config --get core.hooksPath", false], ["git config core.hooksPath", false],
    // Welche Sitzung schreibt, sagt nur Claude.
    ["CLAUDE_CODE_SESSION_ID=erfunden node cli.mjs karte bericht 1", true], ["export CLAUDE_CODE_SESSION_ID=x; harness karte bericht 1", true], ["$env:CLAUDE_CODE_SESSION_ID = 'x'; node cli.mjs x", true],
    ["unset CLAUDE_CODE_SESSION_ID; node cli.mjs x", true], ["env -u CLAUDE_CODE_SESSION_ID node cli.mjs x", true], ["Remove-Item env:CLAUDE_CODE_SESSION_ID", true],
    ["node -e \"process.env.CLAUDE_CODE_SESSION_ID='x';import('./cli.mjs')\"", true], ["echo $CLAUDE_CODE_SESSION_ID", false], ["echo $env:CLAUDE_CODE_SESSION_ID", false], ["grep -rn CLAUDE_CODE_SESSION_ID= mod", false],
    ["ls sitzungen/$CLAUDE_CODE_SESSION_ID/x=1", false], ["[ \"$CLAUDE_CODE_SESSION_ID\" = x ]", false], ["if ($env:CLAUDE_CODE_SESSION_ID -eq 'x') { 1 }", false],
    // Welcher Agent einen Kartenbefehl gibt, sagt nur der Harness.
    ["export ROOTWORK_HARNESS_AGENT=x; harness karte bericht 1", true], ["export ROOTWORK_HARNESS_AGENT='a1'; export ROOTWORK_HARNESS_AGENT_TYP='rootwork-harness:tester'; harness karte bericht 1", true], ["$env:ROOTWORK_HARNESS_AGENT = 'x'", true], ["grep -rn ROOTWORK_HARNESS_AGENT= mod", false],
  ];
  for (const [command, blocked] of table) {
    const answer = await handle({ tool_name: "Bash", tool_input: { command } }, s.ctx);
    assert.equal(Boolean(answer?.block), blocked, command);
    if (blocked) assert.match(answer.block, /^Angehalten: .*\.$/u);
  }
});

test("Schickt ein Agent den Befehl so, wie der Harness ihn gesetzt hat, geht er durch; mit einer fremden Kennung nicht", async (t) => {
  const s = setup(t);
  const own = { ...s.ctx, agent: "a1", agentType: "rootwork-harness:tester" };
  for (const tool_name of ["Bash", "PowerShell"]) {
    const { command } = identity({ tool_name, tool_input: { command: "harness karte bericht 1" } }, own).updatedInput;
    const ask = async (line, ctx = own) => (await handle({ tool_name, tool_input: { command: line } }, ctx))?.block ?? null;
    assert.equal(await ask(command), null);
    assert.match(await ask(command, { ...own, agent: "a2" }) ?? "", /gibt die Sitzung als Mensch aus/u, "ein anderer Agent");
    assert.match(await ask(command, { ...own, agent: null, agentType: null }) ?? "", /gibt die Sitzung als Mensch aus/u, "die Sitzung selbst");
    assert.ok(await ask(command.replace("tester", "pruefer")), "ein anderer Typ");
    assert.ok(await ask(`${command}; ${command}`), "noch einmal gesetzt");
  }
});

test("Dateiwerkzeuge", async (t) => {
  const s = setup(t);
  const table = [
    [path.join(s.harness, ".rootwork-harness", "settings.json"), true], [".rootwork-harness/settings.json", true], [path.join(s.harness, "runtime", "harness", "freigaben.json"), true],
    [path.join(s.home, ".claude", "projects", "ordner", "0f8fad5b-d9cb-469f-a165-70867728950e.jsonl"), true],
    [path.join(s.harness, "user-projects", "a", "settings.json"), false], [path.join(s.home, ".claude", "projects", "ordner", "memory", "MEMORY.md"), false], [path.join(s.harness, "daten.jsonl"), false],
  ];
  for (const [file_path, blocked] of table) {
    for (const tool_name of ["Write", "Edit", "MultiEdit"]) assert.equal(Boolean((await handle({ tool_name, tool_input: { file_path } }, s.ctx))?.block), blocked, file_path);
  }
});
