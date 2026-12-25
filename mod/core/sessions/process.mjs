// Ob der Prozess einer Sitzung noch derselbe ist. Prozesse werden nur angesehen, nie beendet.
import { spawnSync } from "node:child_process";

const WAIT_MS = 5000;
const SLACK_MS = 1000;

/** Ob es den Prozess nicht mehr gibt. Signal 0 fragt nur nach; darf man ihn nicht ansehen, gibt es ihn. */
export const processGone = (pid) => { if (!pid) return false; try { process.kill(pid, 0); return false; } catch (error) { return error.code === "ESRCH"; } };

/** Was dieser Aufruf schon erfragt hat; ein Befehl fragt mehrmals nach denselben Sitzungen, und eine Abfrage dauert unter Windows eine halbe Sekunde. */
const asked = new Map();

/** Seit wann es diese Prozesse gibt: Nummer → Millisekunden. Was sich nicht lesen lässt, fehlt; dann entscheidet die Stille. */
function startTimes(all) {
  const pids = all.filter((pid) => !asked.has(pid));
  if (!pids.length) return asked;
  const [file, args] = process.platform === "win32"
    ? ["powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `Get-Process -Id ${pids.join(",")} -ErrorAction SilentlyContinue | ForEach-Object { "$($_.Id) $($_.StartTime.ToUniversalTime().ToString('o'))" }`]]
    : ["ps", ["-o", "pid=,lstart=", "-p", pids.join(",")]];
  const ran = spawnSync(file, args, { encoding: "utf8", timeout: WAIT_MS, windowsHide: true, env: { ...process.env, LC_ALL: "C" } });
  for (const pid of pids) asked.set(pid, NaN);
  for (const [, pid, since] of String(ran.stdout ?? "").matchAll(/^\s*(\d+)\s+(.+?)\s*$/gmu)) asked.set(Number(pid), Date.parse(since));
  return asked;
}

/** Die Sitzungen, deren Prozessnummer nachweislich ein anderes Programm bekommen hat: Es ist später gestartet, als sich die Sitzung zuletzt daraus meldete. */
export function replaced(records) {
  const known = records.filter((record) => record.prozess && record.prozessGesehen);
  if (!known.length) return [];
  const since = startTimes([...new Set(known.map((record) => record.prozess))]);
  return known.filter((record) => since.get(record.prozess) > record.prozessGesehen + SLACK_MS);
}

/**
 * Die Sitzungen, deren Prozess nachweislich noch läuft: Es gab ihn schon, als sich die Sitzung zuletzt daraus meldete (`prozessGesehen`). Hat inzwischen ein anderes Programm dieselbe Nummer
 * bekommen, ist es später gestartet. In einem Prozess läuft höchstens eine Sitzung: die, die sich zuletzt daraus gemeldet hat.
 */
export function stillThere(records, everyone) {
  const seen = (record) => record.prozessGesehen ?? 0;
  const known = records.filter((record) => record.prozess && seen(record) && !everyone.some((other) => other.prozess === record.prozess && seen(other) > seen(record)));
  if (!known.length) return [];
  const since = startTimes([...new Set(known.map((record) => record.prozess))]);
  return known.filter((record) => since.get(record.prozess) <= seen(record) + SLACK_MS);
}
