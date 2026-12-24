#!/usr/bin/env node
// Legt das gh der Ersatzwelt in einen Ordner: unter Windows gh.exe (Python findet nur eine .exe), sonst ein ausführbares gh.
// Das Programm selbst bleibt hier im Repo; gh.mjs im Ziel lädt es nur.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const COMPILERS = ["C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe", "C:/Windows/Microsoft.NET/Framework/v4.0.30319/csc.exe"];
const quote = (value) => `'${String(value).replaceAll("'", "'\\''")}'`;

export function build(target) {
  const dir = path.resolve(target);
  fs.mkdirSync(dir, { recursive: true });
  const script = path.join(dir, "gh.mjs");
  fs.writeFileSync(script, `import ${JSON.stringify(new URL("./gh.mjs", import.meta.url).href)};\n`);
  // git-remote-standin: Der Verweis zeigt die Adresse auf GitHub, git spricht aber mit dem Bare-Repo (remote.<name>.standinBare).
  const helper = path.join(dir, "git-remote-standin");
  fs.writeFileSync(helper, [
    "#!/bin/sh",
    'bare=$(git config --get "remote.$1.standinBare") || { echo "git-remote-standin: remote.$1.standinBare is not set" >&2; exit 128; }',
    "while read -r line; do",
    '  case "$line" in',
    '    capabilities) printf "connect\\n\\n" ;;',
    '    connect\\ *) service=${line#connect }; printf "\\n"; exec git "${service#git-}" "$bare" ;;',
    '    "") exit 0 ;;',
    '    *) echo "git-remote-standin: unknown command: $line" >&2; exit 128 ;;',
    "  esac",
    "done",
    "",
  ].join("\n"), { mode: 0o755 });
  if (process.platform !== "win32") {
    const program = path.join(dir, "gh");
    fs.writeFileSync(program, `#!/bin/sh\nexec ${quote(process.execPath)} ${quote(script)} "$@"\n`, { mode: 0o755 });
    return program;
  }
  const compiler = COMPILERS.find((file) => fs.existsSync(file));
  if (!compiler) throw new Error(`Kein C#-Compiler gefunden (${COMPILERS.join(", ")}): Ohne ihn gibt es keine gh.exe.`);
  const program = path.join(dir, "gh.exe");
  fs.writeFileSync(path.join(dir, "gh.node"), process.execPath);
  try {
    execFileSync(compiler, ["/nologo", "/target:exe", "/optimize", `/out:${program}`, path.join(here, "gh.cs")], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  } catch (error) {
    throw new Error(`Die gh.exe ließ sich nicht bauen:\n${error.stdout ?? error.message}`);
  }
  return program;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [target] = process.argv.slice(2);
  if (!target) {
    console.error("Aufruf: node build.mjs <Zielordner>");
    process.exit(1);
  }
  console.log(build(target));
}
