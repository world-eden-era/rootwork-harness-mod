// Ein Ersatz für das Programm gh, damit die Befehlszeile samt Ausgang geprüft werden kann: Es zeigt ein leeres Repo mit fertigem Board und meldet sich beim Anlegen einer Karte ab.
// Node lädt diese Datei vor jedem Programm (NODE_OPTIONS); sie tut nur etwas, wenn Node unter dem Namen „gh“ läuft.
import fs from "node:fs";
import path from "node:path";

if (path.basename(process.argv0).replace(/\.exe$/iu, "") === "gh") {
  const args = process.argv.slice(1);
  if (args.includes("create")) {
    process.stderr.write("To get started with GitHub CLI, please run:  gh auth login\n");
    process.exit(4);
  }
  const options = ["Backlog", "Ready", "Building", "QA", "Review", "Blocked", "Done"].map((name, index) => ({ id: `O${index}`, name }));
  const { query } = JSON.parse(fs.readFileSync(0, "utf8"));
  const board = { id: "P1", number: 1, title: "shop", url: "https://github.com/orgs/test/projects/1", readme: "", field: { id: "F", options } };
  const repository = query.includes("issues(first:100") ? { projectsV2: { nodes: [board] }, milestones: { nodes: [] }, issues: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] } } : { projectsV2: { nodes: [board] } };
  process.stdout.write(JSON.stringify({ data: { repository } }));
  process.exit(0);
}
