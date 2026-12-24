// Was nur ein Mensch ändert: die Einstellungsdatei, die Freigaben, das Protokoll und die Kennzeichen der Sitzung.
import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { handle } from "../mod/core/guards/settings.mjs";
import { setup } from "./guards-helpers.mjs";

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
    // Welcher Agent einen Kartenbefehl gibt, sagt nur der Harness.
    ["export ROOTWORK_HARNESS_AGENT=x; harness karte bericht 1", true], ["$env:ROOTWORK_HARNESS_AGENT = 'x'", true], ["grep -rn ROOTWORK_HARNESS_AGENT= mod", false],
  ];
  for (const [command, blocked] of table) {
    const answer = await handle({ tool_name: "Bash", tool_input: { command } }, s.ctx);
    assert.equal(Boolean(answer?.block), blocked, command);
    if (blocked) assert.match(answer.block, /^Angehalten: .*\.$/u);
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
