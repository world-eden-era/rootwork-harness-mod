// Der Bau des Installer-Fensters für Windows: mod/installer/Rootwork-Installer.exe aus tools/installer/*.cs mit dem in Windows eingebauten C#-Compiler (.NET Framework 4.8, kein zusätzliches Werkzeug).
// Die fertige Datei liegt im Repo unter mod/, also in jedem ausgelieferten Harness. Rootwork hängt seine Angaben hinter genau diese Datei (Nutzlast.cs).
// Wächter gegen eine vergessene Neubauen-Runde: mod/installer/manifest.json trägt die Prüfsumme der Quellen (Zeilenenden LF), die der Datei und die Fassung des Harness; `--check` meldet jede Abweichung, auch auf Rechnern ohne Compiler.
// Aufruf: node scripts/build-installer.mjs --build | --check [--root <ordner>]
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const INSTALLER_NAME = "rootwork-installer";
export const INSTALLER_FILE = "Rootwork-Installer.exe";
/** Die Bibliotheken des Frameworks, gegen die der Installer gebaut wird (Fenster, Zeichnen, JSON). */
export const INSTALLER_REFERENCES = ["System.Windows.Forms.dll", "System.Drawing.dll", "System.Web.Extensions.dll", "System.IO.Compression.dll", "System.IO.Compression.FileSystem.dll"];

/** Wo die Quellen, die gebaute Datei und das Manifest liegen, vom Wurzelordner des Repos aus. */
export function installerPaths(root) {
  return { sources: join(root, "tools", "installer"), exe: join(root, "mod", "installer", INSTALLER_FILE), manifest: join(root, "mod", "installer", "manifest.json"), plugin: join(root, "mod", ".claude-plugin", "plugin.json") };
}

/** Die Quelldateien (*.cs) in fester Reihenfolge. */
export function installerSources(root) {
  return readdirSync(installerPaths(root).sources)
    .filter((name) => name.endsWith(".cs"))
    .sort();
}

/** Prüfsumme über Namen und Text aller Quellen; Zeilenenden werden auf LF gebracht (egal wie das Repo ausgecheckt ist). */
export function sourceHash(root) {
  const { sources } = installerPaths(root);
  const hash = createHash("sha256");
  for (const name of installerSources(root)) {
    hash.update(`${name}\n`);
    hash.update(readFileSync(join(sources, name), "utf8").replace(/\r\n/g, "\n"));
    hash.update("\n");
  }
  return hash.digest("hex");
}

/** Die Fassung des Harness: Harness und Installer tragen dieselbe. */
export const harnessVersion = (root) => String(JSON.parse(readFileSync(installerPaths(root).plugin, "utf8")).version);

/** Pfad des in Windows eingebauten C#-Compilers (csc.exe, Sprachstand C# 5); null außerhalb von Windows oder wenn er fehlt. */
export function findCsc(env = process.env) {
  if (process.platform !== "win32") return null;
  const path = join(env.windir ?? env.SystemRoot ?? "C:\\Windows", "Microsoft.NET", "Framework64", "v4.0.30319", "csc.exe");
  return existsSync(path) ? path : null;
}

/** Baut die Datei und schreibt das Manifest; wirft mit der Ausgabe des Compilers, wenn der Bau fehlschlägt. */
export function buildInstaller(root) {
  const csc = findCsc();
  if (!csc) throw new Error("Der C#-Compiler von Windows (csc.exe) wurde nicht gefunden: der Installer wird nur unter Windows gebaut.");
  const paths = installerPaths(root);
  mkdirSync(dirname(paths.exe), { recursive: true });
  const files = installerSources(root).map((name) => join(paths.sources, name));
  const version = harnessVersion(root);
  // Die Fassung steht in der fertigen Datei selbst (Eigenschaften › Produktversion), aus einer Quelle, die nur für diesen Bau entsteht.
  const temp = mkdtempSync(join(tmpdir(), "rw-installer-bau-"));
  try {
    const stamp = join(temp, "Fassung.cs");
    writeFileSync(stamp, `[assembly: System.Reflection.AssemblyInformationalVersion(${JSON.stringify(version)})]\n`, "utf8");
    const run = spawnSync(csc, ["-nologo", "-target:winexe", `-out:${paths.exe}`, ...INSTALLER_REFERENCES.map((reference) => `-r:${reference}`), ...files, stamp], { encoding: "utf8" });
    if (run.status !== 0) throw new Error(`Der Bau des Installers ist fehlgeschlagen:\n${run.stdout ?? ""}${run.stderr ?? ""}`);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
  const bytes = readFileSync(paths.exe);
  const manifest = { schema: 1, name: INSTALLER_NAME, file: INSTALLER_FILE, fassung: version, sha256: createHash("sha256").update(bytes).digest("hex"), size: bytes.length, sourceSha256: sourceHash(root) };
  writeFileSync(paths.manifest, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  return manifest;
}

/** Befunde: Manifest und Datei passen zueinander und zu den Quellen (leer = in Ordnung). */
export function checkInstaller(root) {
  const paths = installerPaths(root);
  const problems = [];
  if (!existsSync(paths.manifest)) return [`${paths.manifest} fehlt: node scripts/build-installer.mjs --build ausführen.`];
  if (!existsSync(paths.exe)) return [`${paths.exe} fehlt: node scripts/build-installer.mjs --build ausführen.`];
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(paths.manifest, "utf8"));
  } catch {
    return ["mod/installer/manifest.json ist kein JSON."];
  }
  const bytes = readFileSync(paths.exe);
  if (manifest.sha256 !== createHash("sha256").update(bytes).digest("hex")) problems.push("Die Prüfsumme der Datei im Manifest passt nicht zu mod/installer/Rootwork-Installer.exe.");
  if (manifest.size !== bytes.length) problems.push("Die Länge der Datei im Manifest passt nicht zu mod/installer/Rootwork-Installer.exe.");
  if (manifest.sourceSha256 !== sourceHash(root)) problems.push("Die Quellen in tools/installer haben sich geändert, die Datei wurde nicht neu gebaut: node scripts/build-installer.mjs --build ausführen.");
  if (manifest.fassung !== harnessVersion(root)) problems.push(`Der Installer trägt die Fassung ${manifest.fassung}, der Harness ${harnessVersion(root)}: node scripts/build-installer.mjs --build ausführen.`);
  if (bytes.length < 1024 || bytes.subarray(0, 2).toString("latin1") !== "MZ") problems.push("mod/installer/Rootwork-Installer.exe ist keine Windows-Programmdatei.");
  return problems;
}

function main(argv) {
  const rootArg = argv.indexOf("--root");
  const root = resolve(rootArg >= 0 ? argv[rootArg + 1] : join(dirname(fileURLToPath(import.meta.url)), ".."));
  if (argv.includes("--build")) {
    try {
      const manifest = buildInstaller(root);
      console.log(`Installer gebaut: ${manifest.size} Byte, Prüfsumme ${manifest.sha256}.`);
      return 0;
    } catch (error) {
      console.log(error instanceof Error ? error.message : String(error));
      return 1;
    }
  }
  const problems = checkInstaller(root);
  if (problems.length) {
    for (const problem of problems) console.log(problem);
    return 1;
  }
  console.log("Installer: Datei, Manifest und Quellen passen zueinander.");
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (!args.includes("--build") && !args.includes("--check")) {
    console.log("Aufruf: node scripts/build-installer.mjs --build | --check [--root <ordner>]");
    process.exitCode = 2;
  } else process.exitCode = main(args);
}
