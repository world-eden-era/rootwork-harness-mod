// Feste, geprüfte Pakete von GitHub: laden, Prüfsumme prüfen, ansehen. Geladen wird nur, was im Harness-Ordner fehlt oder nicht stimmt.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { isFile, replaceFileSync } from "../lib/files.mjs";
import { HarnessError } from "../lib/result.mjs";
import { runtimeDir } from "../lib/root.mjs";
import { value } from "../lib/settings.mjs";

const sha256 = (buffer) => createHash("sha256").update(buffer).digest("hex");

/** Wie lange Laden und Einrichten je dauern dürfen. */
export const deadline = (ctx) => (value(ctx.settings, "fristen.softwareSek") ?? 600) * 1000;

async function download(url, ms) {
  const answer = await fetch(url, { signal: AbortSignal.timeout(ms) });
  if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
  return Buffer.from(await answer.arrayBuffer());
}

/** Die geprüfte Datei eines Pakets { name, commit, url, sha256 } im Harness-Ordner. */
export async function archive(ctx, pin) {
  const file = path.join(runtimeDir(ctx.harness), "super-board", `${pin.commit}.tar.gz`);
  if (isFile(file) && sha256(fs.readFileSync(file)) === pin.sha256) return file;
  let data;
  try { data = await (ctx.superBoard?.download ?? download)(pin.url, deadline(ctx)); }
  catch (error) { throw new HarnessError(`${pin.name} lässt sich gerade nicht laden (${error.message}). Prüf die Verbindung und versuch es noch einmal.`, "LADEN"); }
  if (sha256(data) !== pin.sha256) throw new HarnessError(`Die geladene Datei von ${pin.name} hat nicht die erwartete Prüfsumme. Es wurde nichts eingerichtet.`, "PRUEFSUMME");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, data);
  replaceFileSync(`${file}.tmp`, file);
  return file;
}

/** Die Dateien eines .tar.gz, ohne den einen Ordner, in den GitHub alles packt: { name, data, ausfuehrbar }. Verweise und Pfade nach oben kommen nicht vor. */
export function* files(file) {
  const tar = gunzipSync(fs.readFileSync(file));
  const field = (at, from, length) => tar.toString("utf8", at + from, at + from + length).replace(/\0[\s\S]*$/u, "");
  let long = null;
  for (let at = 0; at + 512 <= tar.length && field(at, 0, 100);) {
    const head = at;
    const size = parseInt(field(head, 124, 12).trim() || "0", 8);
    const data = tar.subarray(head + 512, head + 512 + size);
    at += 512 + Math.ceil(size / 512) * 512;
    const type = field(head, 156, 1) || "0";
    if (type === "x") { long = /(?:^|\n)\d+ path=([^\n]+)\n/u.exec(data.toString("utf8"))?.[1] ?? null; continue; }
    if (type === "g") continue;
    const folder = field(head, 345, 155);
    const parts = (long ?? (folder ? `${folder}/${field(head, 0, 100)}` : field(head, 0, 100))).split("/").slice(1);
    long = null;
    if (type === "0" && parts.length && parts.every((part) => part && part !== "..")) yield { name: parts.join("/"), data, ausfuehrbar: (parseInt(field(head, 100, 8).trim() || "0", 8) & 0o100) !== 0 };
  }
}

/** Eine Datei des Pakets oder null. */
export function member(file, name) {
  for (const entry of files(file)) if (entry.name === name) return entry.data;
  return null;
}
