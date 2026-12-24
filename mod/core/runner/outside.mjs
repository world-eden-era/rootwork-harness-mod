// Alles Äußere des Runners an einer Stelle: Programme, Netz, Uhr und Prozesse. `ctx.runner` ersetzt einzelne davon; die Tests starten so nie eine echte Aufgabe und nie einen echten Lauf.
import { spawn } from "node:child_process";
import os from "node:os";
import { run } from "../lib/exec.mjs";
import { terminateProcessTree } from "../lib/watch/process-tree.mjs";

function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (error) { return error.code === "EPERM"; }
}

export const outside = (ctx) => ({
  platform: process.platform, home: ctx.env.USERPROFILE || ctx.env.HOME || os.homedir(), pid: process.pid,
  run, spawn, alive,
  fetch: (...args) => globalThis.fetch(...args),
  now: () => new Date(),
  bootedAt: () => new Date(Date.now() - os.uptime() * 1000),
  timer: { setTimeout, clearTimeout, setInterval, clearInterval },
  // Nur für einen Prozess, den der Lauf selbst gestartet hat, mit allem darunter.
  end: (child) => terminateProcessTree(child, { env: ctx.env }),
  // Fortschritt für den Installer: Er liest die Fehlerausgabe mit, die Antwort steht allein in der Standardausgabe.
  note: (text) => process.stderr.write(`${text}\n`),
  ...ctx.runner,
});

/** Die letzte sprechende Zeile einer Ausgabe, für eine Fehlermeldung. */
export const lastLine = (ran) => (ran.timedOut ? "es hat zu lange gedauert" : `${ran.stdout ?? ""}\n${ran.stderr ?? ""}`.trim().split(/\r?\n/u).pop().trim().slice(0, 300) || ran.error || `Ausgang ${ran.code}`);
