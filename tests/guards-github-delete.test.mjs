// Löschschutz für GitHub. Die Fälle stammen aus test/github-delete-guard.test.js des alten Harness; dazu Umgehungen.
import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { handle } from "../mod/core/guards/github-delete.mjs";
import { write } from "./helpers.mjs";
import { claude, said, setup } from "./guards-helpers.mjs";

// [Befehl, angehalten, ausgecheckter Zweig]
const TABLE = [
  ["git push origin --delete feature", true], ["git push --delete origin feature", true], ["git push origin -d feature", true], ["git push -d origin pkg/P1", true],
  ["git push origin :feature", true], ["git push origin :refs/heads/feature", true], ["git push origin --delete v1.0.0", true],
  ["git push --mirror origin", true], ["git push origin --mirror", true], ["git push --mirror", true], ["git push --mirror=origin", true],
  ["git push --prune origin", true], ["git push origin --prune", true], ["git push --prune origin main", true], ["git push -u --prune origin feature", true],
  ["git -C ../other push origin --prune", true], ["bash -c \"git push --mirror origin\"", true],
  ["git push --mir origin", true], ["git push --del origin x", true], ["git push --dele origin x", true], ["git push --pru origin refs/heads/*:refs/heads/*", true],
  ["git push --push-opt ci.skip --mirror origin", true], ["git push --mir=origin", true],
  ["git push --no-mirror origin feature", false], ["git push -u --no-verify origin feature", false], ["git push -n --porcelain origin feature", false], ["git push --dry origin feature", false],
  ["git push", false], ["git push origin main", false], ["git push -u origin feature", false],
  ["git -C ../other push origin --delete x", true], ["git -c core.autocrlf=false push origin --delete x", true], ["git.exe push origin --delete x", true],
  ["& git push origin --delete x", true], ["\"C:\\Program Files\\Git\\cmd\\git.exe\" push origin --delete x", true], ["cd repo && git push origin --delete x", true],
  ["git status; git push origin :x", true], ["bash -c \"git push origin --delete x\"", true], ["powershell -Command \"git push origin --delete x\"", true],
  ["git push --force origin main", true], ["git push -f origin main", true], ["git push origin main --force", true], ["git push --force-with-lease origin master", true],
  ["git push --force-with-lease=main origin main", true], ["git push origin +main", true], ["git push origin +HEAD:main", true], ["git push -f origin HEAD:refs/heads/main", true],
  ["git push -f origin feature main", true], ["git push -f", true, "main"], ["git push --force origin", true, "master"], ["git push -f origin HEAD", true, "master"], ["git push -f origin --all", true],
  ["gh repo delete example/lab --yes", true], ["gh release delete v1.0.0 --yes", true], ["gh api -X DELETE repos/example/lab", true],
  ["gh api --method DELETE repos/a/b/git/refs/heads/x", true], ["gh api --method=DELETE repos/a/b", true], ["gh api -XDELETE repos/a/b", true], ["gh api repos/a/b -X delete", true],
  ["& gh repo delete a/b --yes", true], ["gh -R a/b release delete v1", true],
  ["git push origin pkg/P30", false], ["git push origin HEAD", false], ["git push --dry-run origin main", false], ["git push -o ci.skip origin pkg/P30", false],
  ["git push -f origin pkg/P30", false], ["git push --force origin wip/try", false], ["git push origin +pkg/P30", false], ["git push -f", false, "pkg/P30"],
  ["git push -f origin HEAD", false, "wip/experiment"], ["git push --tags origin", false],
  ["git branch -D old", false], ["git tag -d v1", false], ["git reset --hard HEAD~1", false], ["git clean -fdx", false], ["git remote remove origin", false], ["git stash drop", false],
  ["gh pr create --fill", false], ["gh pr merge 3 --squash", false], ["gh api repos/a/b", false], ["gh api -X POST repos/a/b/issues", false], ["gh release create v1 --notes x", false],
  // Karten, Boards, Zweige über gh; graphql
  ["gh issue delete 7 --yes", true], ["gh project delete 1 --owner a", true], ["gh project item-delete 1 --id x", true], ["gh label delete alt", true], ["gh pr close 3 --delete-branch", true], ["gh pr close 3 -d", true],
  ["gh api graphql -f query='mutation{deleteRef(input:{refId:\"x\"}){clientMutationId}}'", true], ["gh api graphql -f query='mutation{deleteProjectV2(input:{})}'", true],
  // Was gh sonst noch löscht: eine Datei an einem Release, Zugänge des Repos, Variablen, Notizen. Umziehen löscht nichts, und Kurznamen und Erweiterungen von gh liegen auf diesem Rechner.
  ["gh release delete-asset v1 x.zip", true], ["gh release delete-asset v1 x.zip --yes", true], ["gh repo deploy-key delete 5", true], ["gh repo autolink delete 5 --yes", true], ["gh secret delete TOKEN", true], ["gh secret remove TOKEN --env prod", true],
  ["gh variable delete REGION", true], ["gh variable remove REGION", true], ["gh gist delete abc", true], ["gh ssh-key delete 5 --yes", true], ["gh gpg-key delete 5", true], ["gh codespace delete -c x", true], ["gh project field-delete --id f", true], ["gh api -X DELETE repos/a/b/releases/assets/5", true],
  ["gh run delete 5", false], ["gh issue transfer 7 a/c", false], ["gh alias delete co", false], ["gh extension remove x", false], ["gh repo archive a/b", false], ["gh project item-archive 1 --id x", false], ["gh project unlink 1", false], ["gh release view delete", false], ["gh release create delete --notes x", false],
  ["gh issue close 7", false], ["gh pr close 3", false], ["gh cache delete --all", false], ["gh api graphql -f query='query{viewer{login}}'", false], ["gh issue create --title 'delete alt'", false],
  ["git config alias.weg 'push --delete'; git weg origin x", true], ["G=git; $G push origin --delete x", true],
  ["rm -rf node_modules", false], ["Remove-Item -Recurse -Force .\\build", false], ["echo \"git push origin --delete x\"", false], ["echo gh repo delete", false],
  ["git commit -m \"Fix: git push --delete origin x\"", false],
  // Umgehungen: Hüllen, PowerShell-Schreibweisen, Verschachtelung
  ["if true; then git push origin --delete x; fi", true], ["(cd a && git push origin :x)", true], ["GIT_TRACE=1 git push origin --delete x", true],
  ["env -u HOME git push origin --delete x", true], ["timeout 30 git push origin --delete x", true], ["Start-Process git -ArgumentList 'push','origin','--delete','x'", true],
  ["iex \"git push origin --delete x\"", true], ["cmd /c git push origin --delete x", true], ["pwsh -c \"& { git push origin --delete x }\"", true],
  ["$out = git push origin --delete x", true], ["SHA=$(git rev-parse HEAD~1); git push origin \"$SHA:main\"", false], ["LEER=; git push origin \"$LEER:main\"", true], ["N=$(git push origin --delete x)", true], ["echo ok\ngit push origin --delete x", true], ["git push origin `\n --delete x", true],
  // Die Schnittstelle von GitHub ohne gh und der Zweigwechsel in derselben Zeile
  ["curl -X DELETE https://api.github.com/repos/a/b", true], ["curl -XDELETE 'https://api.github.com/repos/a/b/issues/7'", true], ["Invoke-RestMethod -Method Delete -Uri https://api.github.com/repos/a/b/git/refs/heads/x", true], ["curl https://api.github.com/repos/a/b", false],
  ["git switch main && git push --force", true], ["git switch main && git switch -c neu && git push --force", false, "main"],
  ["bash <<'EOF'\ngit push origin --delete x\nEOF", true], ["cat > a.txt <<'EOF'\ngit push origin --delete x\nEOF", false],
];

test("angehaltene und freie Befehle", async (t) => {
  const s = setup(t);
  for (const [command, blocked, branch = "pkg/P30"] of TABLE) {
    write(path.join(s.harness, ".git", "HEAD"), `ref: refs/heads/${branch}\n`);
    const answer = await handle(s.call(command), s.ctx);
    assert.equal(Boolean(answer?.block), blocked, `${blocked ? "muss halten" : "muss durchlassen"}: ${command}`);
    if (blocked) assert.match(answer.block, /^Angehalten: Auf GitHub wird nur gelöscht.*\.$/u);
  }
});

test("verlangt die Person das Löschen im Chat, geht genau dieser Befehl durch", async (t) => {
  const s = setup(t);
  s.say(said("Lösch den Zweig feature auf GitHub."));
  assert.equal(await handle(s.call("git push origin --delete feature"), s.ctx), null);
  assert.equal(await handle(s.call("git push origin --delete feature"), s.ctx), null);
  assert.match((await handle(s.call("git push origin --delete anderer"), s.ctx)).block, /Soll ich den Zweig anderer auf GitHub löschen\?/u, "ein anderer Zweig ist eine andere Sache");
  s.say(claude("Soll ich das Repo auf GitHub löschen?"), said("Nein, auf keinen Fall."));
  assert.ok((await handle(s.call("gh repo delete a/b --yes"), s.ctx)).block);
});

test("die Datei an einem Release ist eine eigene Sache, ein Geheimnis und eine Variable auch", async (t) => {
  const s = setup(t);
  const asset = s.call("gh release delete-asset v1 x.zip");
  assert.match((await handle(asset, s.ctx)).block, /Soll ich die Datei x\.zip auf GitHub löschen\?/u);
  assert.match((await handle(s.call("gh secret delete --env prod TOKEN"), s.ctx)).block, /Soll ich das Geheimnis TOKEN auf GitHub löschen\?/u);
  assert.match((await handle(s.call("gh variable delete REGION"), s.ctx)).block, /Soll ich die Variable REGION auf GitHub löschen\?/u);
  for (const [text, call, free] of [
    ["Lösch das Release v1.", asset, false], ["Lösch x.zip aus dem Release.", asset, true], ["Entfern die Datei x.zip vom Release v1.", asset, true], ["Lösch die Datei y.zip.", asset, false],
    ["Lösch das Secret TOKEN.", s.call("gh secret delete TOKEN"), true], ["Lösch die Variable REGION.", s.call("gh variable delete REGION"), true], ["Lösch die Variable REGION.", s.call("gh secret delete TOKEN"), false],
  ]) {
    s.say(said(text));
    assert.equal((await handle(call, s.ctx)) === null, free, text);
  }
});

test("Verbindungen zu Diensten löschen auch nur mit deinem Wort", async (t) => {
  const s = setup(t);
  const call = (tool_name, tool_input = {}) => handle({ tool_name, tool_input, transcript_path: s.transcript }, s.ctx);
  assert.ok((await call("mcp__a3fb__delete_branch", { branch_id: "b" })).block);
  assert.ok((await call("mcp__github__delete_file", { path: "a" })).block);
  assert.equal(await call("mcp__a3fb__list_branches"), null);
  assert.equal(await call("mcp__ccd_session_mgmt__delete_session"), null, "die eigene App hat ihre eigene Rückfrage");
  s.say(said("Lösch den Testzweig der Datenbank."));
  assert.equal(await call("mcp__a3fb__delete_branch", { branch_id: "b" }), null);
});

test("freigabe.zweige wirkt: genau diese Zweige sind vor dem Überschreiben geschützt", async (t) => {
  const s = setup(t, { settings: { freigabe: { zweige: ["live"] } } });
  assert.ok((await handle(s.call("git push -f origin live"), s.ctx))?.block);
  assert.ok((await handle(s.call("git push origin +HEAD:live"), s.ctx))?.block);
  assert.equal(await handle(s.call("git push -f origin main"), s.ctx), null);
  assert.ok((await handle(s.call("git push origin --delete main"), s.ctx))?.block, "Löschen braucht immer ein Ja");
});

test("die Stufe entscheidet: hinweis sagt es nur, aus schweigt", async (t) => {
  const hint = setup(t, { settings: { sperren: { loeschschutz: "hinweis" } } });
  assert.ok((await handle(hint.call("gh repo delete a/b"), hint.ctx)).hint);
  const off = setup(t, { settings: { sperren: { loeschschutz: "aus" } } });
  assert.equal(await handle(off.call("gh repo delete a/b"), off.ctx), null);
});

test("ein ganzes Repo, ein geschützter Zweig und ein Name aus einem gewöhnlichen Wort: nur ausdrücklich, und nie ein Ort auf diesem Rechner", async (t) => {
  const s = setup(t);
  const [repo, main, feature, label] = [s.call("gh repo delete example/produkt --yes"), s.call("git push origin --delete main"), s.call("git push origin --delete feature"), s.call("gh label delete bug --yes")];
  const wrong = [];
  const check = async (entries, call, free) => {
    write(path.join(s.harness, "runtime", "harness", "freigaben.json"), {});
    s.say(...entries);
    if (((await handle(call, s.ctx)) === null) !== free) wrong.push(`${entries.at(-1).message.content}: ${call.tool_input.command}`);
  };
  for (const [text, call, free] of [
    ["lösch das repo", repo, false], ["lösch das repo produkt", repo, true], ["lösch das repo produkt auf meinem pc", repo, false], ["lösch das repo produkt von der platte", repo, false], ["lösch das repo produkt aus der liste", repo, false], ["lösch das repo produkt aus der roadmap", repo, false],
    ["lösch die karte im repo produkt", repo, false], ["lösch das im repo produkt", repo, false], ["Das Repo produkt behalten, die alten Einträge löschen.", repo, false],
    ["lösch den zweig", main, false], ["lösch alle zweige", main, false], ["lösch den zweig main", main, true], ["lösch den zweig", feature, true],
    ["lösch das feature", feature, false], ["das feature kann weg", feature, false], ["lösch den zweig feature", feature, true], ["lösch den bug", label, false], ["lösch bug", label, false], ["lösch das etikett bug", label, true],
  ]) await check([said(text)], call, free);
  await check([claude("Soll ich das Repo löschen?"), said("ja")], repo, false);
  await check([claude("Soll ich das Repo example/produkt auf GitHub löschen?"), said("ja")], repo, true);
  assert.deepEqual(wrong, []);
});
