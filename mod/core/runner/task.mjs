// Die geplante Aufgabe von Windows, die in festen Abständen „harness runner lauf“ aufruft. Sie wird immer ausgeschaltet angelegt; ein und aus schalten nur die eigenen Befehle dafür.
// Alles geht über Windows PowerShell mit einem Skript als Argument. Verglichen wird dort, damit Umlaute in einem Pfad nichts verfälschen; zurück kommt eine Zeile JSON.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { comparable, readText, writeText } from "../lib/files.mjs";
import { HarnessError } from "../lib/result.mjs";
import { pluginRoot } from "../lib/root.mjs";
import { tickSeconds } from "./board.mjs";
import { lastLine } from "./outside.mjs";
import { filesOf } from "./place.mjs";

export const NOT_WINDOWS = "Den Agenten automatisch starten kann der Harness bisher nur unter Windows. Auf diesem Rechner geht es noch nicht.";

/** Der Aufgabenplaner hat einen Namensraum für alle: Die Kennung des Harness-Ordners hält zwei Harnesse mit demselben Board auseinander. */
export const taskName = (harness, board) => `RootworkRunner-${crypto.createHash("sha256").update(comparable(harness)).digest("hex").slice(0, 8)}-${board}`;

/** Ein Text für PowerShell; auch die typografischen Anführungszeichen beenden dort einen Text. */
const quote = (text) => `'${String(text).replace(/['‘’‚‛]/gu, "$&$&")}'`;

async function powershell(out, script, what) {
  if (out.platform !== "win32") throw new HarnessError(NOT_WINDOWS, "NUR_WINDOWS");
  const whole = [
    "$ErrorActionPreference = 'Stop'",
    "try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch { }",
    "try {", script, "} catch { Write-Output $_.Exception.Message; exit 1 }",
  ].join("\n");
  const ran = await out.run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", whole], { timeoutMs: 120000 });
  let answer = null;
  try { answer = JSON.parse(ran.stdout.trim().split("\n").pop()); } catch { /* unten */ }
  if (ran.code !== 0 || !answer) throw new HarnessError(`${what}: ${ran.missing ? "Windows PowerShell ist nicht zu finden" : lastLine(ran)}`, "AUFGABE");
  return answer;
}

/** Die Aufgabe in `$task`, oder leer, wenn es sie nicht gibt; jeder andere Grund bleibt ein Fehler. */
const find = (name) => `$task = $null
try { $task = Get-ScheduledTask -TaskName ${quote(name)} -TaskPath '\\' } catch { if ($_.CategoryInfo.Category -ne 'ObjectNotFound') { throw } }`;

/** Das Skript, das die Aufgabe ausführt. Es liegt als Datei neben der Host-Datei: Verschachtelte Anführungszeichen in der Aufgabe selbst scheitern unter dem Aufgabenplaner still. */
function scriptText(files, board) {
  return [
    `# Angelegt von „harness runner einrichten“ für das Board ${board}. Änderungen gehen beim nächsten Einrichten verloren.`,
    "try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch { }",
    `$log = ${quote(files.output)}`,
    "if ((Test-Path -LiteralPath $log) -and (Get-Item -LiteralPath $log).Length -gt 1MB) { Move-Item -LiteralPath $log -Destination \"$log.alt\" -Force }",
    `$said = & ${quote(process.execPath)} ${quote(path.join(pluginRoot, "core", "cli.mjs"))} runner lauf --board ${board} 2>&1`,
    "$code = $LASTEXITCODE",
    "\"$(Get-Date -Format s)  $(($said | ForEach-Object { \"$_\" }) -join ' ')\" | Out-File -Append -Encoding utf8 -LiteralPath $log",
    "exit $code", "",
  ].join("\r\n");
}

/** Schreibt das Skript neu, wenn es fehlt oder anders ist, und gibt zurück, ob es das war. Mit Kennung am Anfang: ohne sie liest Windows PowerShell Umlaute falsch. */
function writeScript(files, board) {
  const text = scriptText(files, board);
  if (readText(files.script) === text) return false;
  writeText(files.script, `\ufeff${text}`);
  return true;
}

/**
 * Legt die Aufgabe an oder bringt sie auf den richtigen Stand: { ergebnis: "neu" | "vorhanden" | "repariert", an }. Neu heißt ausgeschaltet; eine vorhandene bleibt, wie sie geschaltet ist.
 * Sie startet mindestens jede Minute, sonst im Takt des Boards, nie zweimal zugleich und ohne Zeitgrenze.
 */
export async function placeTask(ctx, out, board, config) {
  if (out.platform !== "win32") throw new HarnessError(NOT_WINDOWS, "NUR_WINDOWS");
  const files = filesOf(ctx.harness, board);
  const renewed = writeScript(files, board);
  const minutes = Math.max(1, Math.ceil(tickSeconds(config) / 60));
  const name = taskName(ctx.harness, board);
  const answer = await powershell(out, `
$arguments = ${quote(`-NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File "${files.script}"`)}
$folder = ${quote(ctx.harness)}
${find(name)}
$right = $false
if ($task) {
  $action = @($task.Actions)[0]; $every = @($task.Triggers)[0].Repetition.Interval
  $right = @($task.Actions).Count -eq 1 -and $action.Execute -eq 'powershell.exe' -and $action.Arguments -eq $arguments -and $action.WorkingDirectory -eq $folder -and $every -and [Xml.XmlConvert]::ToTimeSpan($every).TotalMinutes -eq ${minutes}
}
$on = [bool]($task -and $task.Settings.Enabled)
if (-not $right) {
  $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $arguments -WorkingDirectory $folder
  $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes ${minutes}) -RepetitionDuration (New-TimeSpan -Days 3650)
  $settings = New-ScheduledTaskSettingsSet -Disable:(-not $on) -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Seconds 0) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
  $who = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
  Register-ScheduledTask -TaskName ${quote(name)} -TaskPath '\\' -Action $action -Trigger $trigger -Settings $settings -Principal $who -Description ${quote(`Rootwork: Der Agent arbeitet die Karten des Boards ${board} ab.`)} -Force | Out-Null
}
ConvertTo-Json -Compress @{ da = [bool]$task; richtig = [bool]$right; an = $on }`, "Die geplante Aufgabe ließ sich nicht anlegen");
  return { ergebnis: !answer.da ? "neu" : answer.richtig && !renewed ? "vorhanden" : "repariert", an: answer.an };
}

/** Der Stand der Aufgabe: { da, an, laeuft, letzterStart, naechsterStart }. */
export function taskState(ctx, out, board) {
  const name = taskName(ctx.harness, board);
  return powershell(out, `
${find(name)}
if (-not $task) { ConvertTo-Json -Compress @{ da = $false; an = $false; laeuft = $false } }
else {
  $info = Get-ScheduledTaskInfo -TaskName ${quote(name)} -TaskPath '\\'
  $iso = { param($at) if ($at -and $at.Year -gt 2000) { $at.ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ') } }
  ConvertTo-Json -Compress @{ da = $true; an = [bool]$task.Settings.Enabled; laeuft = ("$($task.State)" -eq 'Running'); letzterStart = (& $iso $info.LastRunTime); naechsterStart = (& $iso $info.NextRunTime) }
}`, "Der Stand der geplanten Aufgabe lässt sich nicht lesen");
}

/** Schaltet die Aufgabe ein oder aus; danach steht fest, was gilt. */
export async function switchTask(ctx, out, board, on) {
  const name = taskName(ctx.harness, board);
  const answer = await powershell(out, `
${find(name)}
if ($task) { ${on ? "Enable" : "Disable"}-ScheduledTask -TaskName ${quote(name)} -TaskPath '\\' | Out-Null; ${find(name)} }
ConvertTo-Json -Compress @{ da = [bool]$task; an = [bool]($task -and $task.Settings.Enabled) }`, `Die geplante Aufgabe ließ sich nicht ${on ? "einschalten" : "ausschalten"}`);
  if (answer.da && answer.an !== on) throw new HarnessError(`Windows hat die geplante Aufgabe nicht ${on ? "eingeschaltet" : "ausgeschaltet"}.`, "AUFGABE");
  return answer;
}

/** Entfernt die Aufgabe und ihr Skript; true, wenn es sie gab. */
export async function removeTask(ctx, out, board) {
  const name = taskName(ctx.harness, board);
  const answer = out.platform === "win32" ? await powershell(out, `
${find(name)}
if ($task) { Unregister-ScheduledTask -TaskName ${quote(name)} -TaskPath '\\' -Confirm:$false }
ConvertTo-Json -Compress @{ da = [bool]$task }`, "Die geplante Aufgabe ließ sich nicht entfernen") : { da: false };
  fs.rmSync(filesOf(ctx.harness, board).script, { force: true });
  return answer.da;
}
