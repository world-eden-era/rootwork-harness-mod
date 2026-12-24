// Ein Wegwerf-Harness mit dem Projekt „demo“, in das super-board eingerichtet wird. Die Dateien von super-board sind die unveränderten aus 3.3.0; get.sh, die Zusatzpakete und GitHub
// sind ersetzt. Nie das Netz, nie ein echtes Projekt.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { context } from "../mod/core/cli.mjs";
import { commands } from "../mod/core/software/commands.mjs";
import { fakeGitHub } from "./cards-helpers.mjs";
import { git, makeHarness, makeRepo, repo, write } from "./helpers.mjs";

export const FIXTURES = path.join(repo, "tests", "fixtures", "super-board-3.3.0");
const posix = (file) => process.platform === "win32" ? file.replace(/^([A-Za-z]):/u, (_, drive) => `/${drive.toLowerCase()}`).replaceAll("\\", "/") : file;

/** Ein .tar.gz, wie GitHub es liefert: alles in einem Ordner. `entries`: { Pfad: Inhalt }; ein Pfad über 100 Zeichen steht wie dort in einem eigenen Kopf davor. */
export function tarball(entries, folder = "paket-test") {
  const blocks = [];
  const add = (name, body, type = "0") => {
    const header = Buffer.alloc(512);
    const put = (text, at) => header.write(text, at, "utf8");
    put(name.slice(0, 100), 0); put(name.endsWith(".sh") ? "0000755\0" : "0000644\0", 100); put("0000000\0", 108); put("0000000\0", 116);
    put(`${body.length.toString(8).padStart(11, "0")}\0`, 124); put("00000000000\0", 136); put("        ", 148); put(type, 156); put("ustar\0", 257);
    put(`${header.reduce((sum, byte) => sum + byte, 0).toString(8).padStart(6, "0")}\0 `, 148);
    blocks.push(header, body, Buffer.alloc((512 - (body.length % 512)) % 512));
  };
  add("pax_global_header", Buffer.from("52 comment=0123456789012345678901234567890123456789\n"), "g");
  for (const [name, content] of Object.entries(entries)) {
    const full = `${folder}/${name}`;
    if (full.length > 100) {
      const record = ` path=${full}\n`;
      let size = record.length + 2;
      if (String(size).length + record.length !== size) size = String(size).length + record.length;
      add("lang", Buffer.from(`${size}${record}`), "x");
    }
    add(full, Buffer.from(content));
  }
  return gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]));
}
const pinned = (data, more) => ({ commit: more.name.replaceAll("/", "-"), url: `https://example.invalid/${more.name}.tar.gz`, sha256: createHash("sha256").update(data).digest("hex"), ...more });

/** Was get.sh und install.sh in ein Projekt schreiben, in klein. `after` hängt an, um einen Abbruch zu spielen. */
export const getSh = (after = "") => `#!/usr/bin/env bash
set -euo pipefail
helpers=yes
while [ $# -gt 0 ]; do case "$1" in --ref) shift 2 ;; --target) target="$2"; shift 2 ;; --no-helper-skills) helpers=no; shift ;; *) shift ;; esac; done
[ -n "\${SUPER_BOARD_TARBALL:-}" ] || exit 9
[ "$helpers" = no ] || exit 8
src="${posix(FIXTURES)}"
mkdir -p "$target/.claude/bin" "$target/.claude/workflows" "$target/.claude/hooks" "$target/.claude/skills/super-board/references"
cp "$src"/super-board-*.py "$src"/super-board-*.sh "$target/.claude/bin/"
cp "$src/super-board-wave.js" "$target/.claude/workflows/"
cp "$src/guard-worktree-path.py" "$target/.claude/hooks/"
printf '3.3.0\\n' > "$target/.claude/skills/super-board/VERSION"
printf '# Ticket format\\n\\nTitel, Kontext, Kriterien.\\n' > "$target/.claude/skills/super-board/references/ticket-format.md"
printf '%s\\n' '{ "permissions": { "allow": ["Read"] }, "hooks": {} }' > "$target/.claude/settings.json"
${after}
`;

const LONG = `skills/engineering/implement/${"sehr-langer-ordner/".repeat(5)}hilfe.md`;
export const LONG_FILE = LONG.replace("skills/engineering/", ".claude/skills/");
/** Die Zusatzpakete in klein: zwei Pakete, ein langer Pfad, ein Skript, etwas, das nicht dazugehört. */
function helperPacks() {
  const skills = (names) => Object.fromEntries(names.map((name) => [`skills/engineering/${name}/SKILL.md`, `---\nname: ${name}\n---\n`]));
  const first = tarball({
    LICENSE: "MIT eins\n", "README.md": "nicht dabei\n", ...skills(["implement", "tdd", "codebase-design", "code-review", "diagnosing-bugs", "to-spec", "to-tickets"]),
    "skills/productivity/grilling/SKILL.md": "---\nname: grilling\n---\n", "skills/engineering/implement/hilfe.sh": "echo da\n", [LONG]: "tief\n", "skills/misc/anderes/SKILL.md": "nicht dabei\n",
  });
  const second = tarball({ LICENSE: "MIT zwei\n", "skills/verification-before-completion/SKILL.md": "erst belegen\n", "skills/testing-strategy/SKILL.md": "Testplan\n" });
  return {
    data: { "acme/eins": first, "acme/zwei": second },
    pins: [
      pinned(first, { name: "acme/eins", skills: /^skills\/(?:engineering|productivity)\/([^/]+)\/(.+)$/u }),
      pinned(second, { name: "acme/zwei", skills: /^skills\/(verification-before-completion|testing-strategy)\/(.+)$/u }),
    ],
  };
}

/** Ein Harness mit dem Projekt „demo“ und ein ctx wie beim Befehl. `github`: Angaben für das Ersatz-GitHub; `remote: false`: ohne Repo auf GitHub; `code: false`: ohne package.json. */
export function setupSoftware(t, { settings = {}, login = "person", script = getSh(), sha, github = { board: false }, remote = true, code = true, session = null } = {}) {
  const h = makeHarness(t, { settings });
  const dir = makeRepo(path.join(h.harness, "user-projects", "demo"));
  write(path.join(dir, ".claude", "settings.json"), { permissions: { allow: ["Glob"] } });
  if (code) write(path.join(dir, "package.json"), { scripts: { test: "node --test", dev: "vite" } });
  write(path.join(dir, ".github", "workflows", "check.yml"), "name: check\non:\n  push:\n    branches: [main]\njobs: {}\n");
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "Projekt");
  if (remote) git(dir, "remote", "add", "origin", "https://github.com/acme/demo.git");
  const fake = fakeGitHub({ repo: "acme/demo", login, ...github });
  const data = tarball({ "get.sh": script });
  const pin = { ...pinned(data, { name: "super-board", version: "3.3.0" }), ...(sha ? { sha256: sha } : {}) };
  const packs = helperPacks();
  const loads = [];
  const download = async (url) => { loads.push(url); return Object.entries(packs.data).find(([name]) => url.includes(name))?.[1] ?? data; };
  // Die Befehle laufen hier im Testprozess, mit dem Quellordner des Plugins.
  const env = { ...h.env, ROOTWORK_HARNESS_DEV: "1", ROOTWORK_HARNESS_DIR: h.harness, ...(session ? { CLAUDECODE: "1", CLAUDE_CODE_SESSION_ID: session } : {}) };
  const ctx = (cwd = h.harness) => Object.assign(context({ cwd, env }), { gh: fake.gh, superBoard: { pin, download, helpers: packs.pins } });
  const run = (name, args = { projekt: "demo" }) => commands[name].run(ctx(), args);
  return { h, dir, run, ctx, github: fake, loads };
}

/** Alle Dateien des Projekts außer .git, mit Inhalt. */
export function files(dir, rel = "") {
  return Object.fromEntries(fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).filter((entry) => entry.name !== ".git")
    .flatMap((entry) => entry.isDirectory() ? Object.entries(files(dir, `${rel}${entry.name}/`)) : [[`${rel}${entry.name}`, fs.readFileSync(path.join(dir, rel, entry.name), "utf8")]]));
}
export const text = (dir, rel) => fs.readFileSync(path.join(dir, rel), "utf8");
