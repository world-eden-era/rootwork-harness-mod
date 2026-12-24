// Läuft nach dem Start einer Sitzung für sich: die ganze Selbstprüfung, deren Ergebnis die nächste Sitzung und das Fenster zeigen. `node background.mjs <Harness>`.
import path from "node:path";
import { pathToFileURL } from "node:url";
import { selfCheck } from "./check.mjs";

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  try { await selfCheck({ harness: process.argv[2], env: process.env }); } catch { /* beim nächsten Start noch einmal */ }
}
