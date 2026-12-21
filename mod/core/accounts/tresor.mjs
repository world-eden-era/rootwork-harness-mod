// Liest genau einen Eintrag des Windows-Tresors, nur lesend, für `harness konto uebernehmen --aus-tresor` und nur, wenn das Register ihn freigibt
// (`tresor[].uebernahme`). Nie wird geschrieben, aufgelistet oder ein Wert ausgegeben: er geht als Base64 aus dem Kindprozess direkt in die Tokendatei.

import { spawnSync } from "node:child_process";
import path from "node:path";
import { liesRegister } from "./register.mjs";

export const TRESOR_FRIST_MS = 30_000;
const ENDE_KEIN_EINTRAG = 3;
const ENDE_LESEFEHLER = 4;
const FEHLER_NICHT_GEFUNDEN = 1168; // ERROR_NOT_FOUND
const ZIEL_VARIABLE = "ROOTWORK_TRESOR_ZIEL";
// Was Windows PowerShell und die Übersetzung des kleinen Typs brauchen; Anmeldungen und Tokens anderer Programme gehören nicht dazu.
const KIND_VARIABLEN = Object.freeze([
  // accounts-erlaubt: durchreichen: nur die Namen der Variablen, die an den Kindprozess weitergereicht werden; dieser Baustein liest und schreibt an keinem dieser Orte
  "SystemRoot", "windir", "SystemDrive", "TEMP", "TMP", "USERPROFILE", "USERNAME", "USERDOMAIN", "LOCALAPPDATA", "APPDATA", "ProgramData", "ProgramFiles",
  "ProgramFiles(x86)", "CommonProgramFiles", "PATHEXT", "ComSpec", "PSModulePath", "NUMBER_OF_PROCESSORS", "PROCESSOR_ARCHITECTURE", "OS",
]);

// Typ 1 ist der allgemeine Eintrag (generic). Der Zeiger wird nach dem Kopieren der Bytes freigegeben. Schlägt das Lesen fehl, geht nur die Fehlernummer von Windows hinaus.
const SKRIPT = `
$ErrorActionPreference = 'Stop'
$quelle = @'
using System;
using System.Runtime.InteropServices;
public static class RootworkTresorLeser {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  private struct EINTRAG {
    public uint Flags; public uint Type; public IntPtr TargetName; public IntPtr Comment;
    public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
    public uint BlobSize; public IntPtr Blob; public uint Persist;
    public uint AttributeCount; public IntPtr Attributes; public IntPtr TargetAlias; public IntPtr UserName;
  }
  [DllImport("advapi32.dll", EntryPoint = "CredReadW", CharSet = CharSet.Unicode, SetLastError = true)]
  private static extern bool Lies(string ziel, uint typ, uint flags, out IntPtr eintrag);
  [DllImport("advapi32.dll", EntryPoint = "CredFree")]
  private static extern void Gib(IntPtr eintrag);
  public static int Fehler = 0;
  public static string Lesen(string ziel) {
    IntPtr zeiger;
    if (!Lies(ziel, 1, 0, out zeiger)) { Fehler = Marshal.GetLastWin32Error(); return null; }
    try {
      EINTRAG e = (EINTRAG)Marshal.PtrToStructure(zeiger, typeof(EINTRAG));
      byte[] bytes = new byte[e.BlobSize];
      if (bytes.Length > 0) Marshal.Copy(e.Blob, bytes, 0, bytes.Length);
      return Convert.ToBase64String(bytes);
    } finally { Gib(zeiger); }
  }
}
'@
Add-Type -TypeDefinition $quelle
$wert = [RootworkTresorLeser]::Lesen($env:${ZIEL_VARIABLE})
if ($null -eq $wert) {
  $nummer = [RootworkTresorLeser]::Fehler
  if ($nummer -eq ${FEHLER_NICHT_GEFUNDEN}) { exit ${ENDE_KEIN_EINTRAG} }
  [Console]::Error.Write('FEHLER ' + $nummer)
  exit ${ENDE_LESEFEHLER}
}
[Console]::Out.Write($wert)
`;

/** Die Einträge des Windows-Tresors, die das Register für ein CLI zur Übernahme freigibt (genaue Namen, nie ein Muster). Ohne `cliId`: alle freigegebenen. */
export function tresorZiele(register, cliId = null) {
  return (Array.isArray(register?.tresor) ? register.tresor : [])
    .filter((eintrag) => eintrag && eintrag.uebernahme === true && typeof eintrag.ziel === "string" && eintrag.ziel.trim() !== "" && !eintrag.ziel.includes("*") && (cliId === null || eintrag.cli === cliId))
    .map((eintrag) => eintrag.ziel);
}

/** Die Bytes eines Eintrags als Text: UTF-16 (jedes zweite Byte null) oder UTF-8, ohne Nullzeichen am Ende. */
export function tresorBytesZuText(bytes) {
  if (!bytes.length) return "";
  const utf16 = bytes.length % 2 === 0 && bytes.length >= 2 && bytes.every((byte, index) => index % 2 === 0 || byte === 0);
  return bytes.toString(utf16 ? "utf16le" : "utf8").replace(/\u0000+$/u, "").trim();
}

// Die Umgebung des Kindprozesses: nur die Variablen der Liste (Groß- und Kleinschreibung des Namens zählt unter Windows nicht) und der Name des Eintrags.
function kindUmgebung(env, ziel) {
  const namen = new Map(Object.keys(env).map((name) => [name.toLowerCase(), name]));
  const umgebung = {};
  for (const name of KIND_VARIABLEN) {
    const vorhanden = namen.get(name.toLowerCase());
    if (vorhanden !== undefined && typeof env[vorhanden] === "string") umgebung[name] = env[vorhanden];
  }
  umgebung[ZIEL_VARIABLE] = ziel;
  return umgebung;
}

/**
 * Liest den Eintrag `ziel` (genauer Name, kein Muster) aus dem Windows-Tresor, wenn das Register ihn zur Übernahme freigibt.
 * Rückgabe { ok: true, wert } oder { ok: false, grund }. `grund` trägt nie einen Wert und nie die Ausgabe des Kindprozesses (nur eine Fehlernummer von Windows).
 * `starte` und `register` sind für Tests ersetzbar; kein Test liest einen echten Eintrag.
 */
export function tresorLesen(ziel, { plattform = process.platform, env = process.env, starte = spawnSync, register = liesRegister() } = {}) {
  if (plattform !== "win32") return { ok: false, grund: "den Windows-Tresor gibt es nur unter Windows" };
  if (typeof ziel !== "string" || !ziel.trim() || ziel.includes("*")) return { ok: false, grund: "der Name des Eintrags fehlt oder ist ein Muster" };
  if (!tresorZiele(register).includes(ziel)) return { ok: false, grund: `der Eintrag „${ziel}“ ist im Register nicht zur Übernahme freigegeben; er wird nicht gelesen` };
  const systemOrdner = env.SystemRoot || env.SYSTEMROOT || env.windir || "C:\\Windows";
  if (!path.win32.isAbsolute(systemOrdner)) return { ok: false, grund: "der Windows-Ordner ist nicht bestimmbar; der Windows-Tresor wird nicht gelesen" };
  const programm = path.win32.join(systemOrdner, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const lauf = starte(programm, ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(SKRIPT, "utf16le").toString("base64")], {
    env: kindUmgebung(env, ziel), encoding: "utf8", windowsHide: true, timeout: TRESOR_FRIST_MS, maxBuffer: 1 << 20, stdio: ["ignore", "pipe", "pipe"],
  });
  if (lauf.error) return { ok: false, grund: `der Windows-Tresor ließ sich nicht lesen (PowerShell: ${lauf.error.code ?? "Startfehler"})` };
  if (lauf.status === ENDE_KEIN_EINTRAG) return { ok: false, grund: `im Windows-Tresor gibt es den Eintrag „${ziel}“ nicht` };
  if (lauf.status === ENDE_LESEFEHLER) {
    const nummer = /FEHLER (\d{1,6})/u.exec(String(lauf.stderr ?? ""))?.[1];
    return { ok: false, grund: `der Eintrag „${ziel}“ ließ sich nicht lesen${nummer ? ` (Windows-Fehler ${nummer})` : ""}; das heißt nicht, dass es ihn nicht gibt` };
  }
  if (lauf.status !== 0) return { ok: false, grund: `der Windows-Tresor ließ sich nicht lesen (Ende-Code ${lauf.status})` };
  let bytes;
  try { bytes = Buffer.from(String(lauf.stdout ?? "").trim(), "base64"); } catch { bytes = Buffer.alloc(0); }
  const wert = tresorBytesZuText(bytes);
  bytes.fill(0);
  if (!wert) return { ok: false, grund: `der Eintrag „${ziel}“ im Windows-Tresor ist leer` };
  return { ok: true, wert };
}
