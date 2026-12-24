// Der Stand jeder Anmeldung: je Dienst und Konto eine Datei unter runtime/harness/anmeldungen/ mit Adresse, Code und Sätzen, nie mit einem Token.
// Der letzte Fehlschlag bleibt darin stehen, bis eine Anmeldung klappt: So kann das Fenster sagen, warum ein Dienst fehlt.
import fs from "node:fs";
import path from "node:path";
import { readJson, writeJson } from "../lib/files.mjs";
import { runtimeDir } from "../lib/root.mjs";
import { belegZeit } from "./env.mjs";

// So lange nach der Frist darf der Vorgang im Hintergrund noch sein Ergebnis schreiben; danach zählt er als abgebrochen.
const NACHLAUF_MS = 15_000;
const NICHT_BESTAETIGT = "Die Anmeldung wurde nicht bestätigt.";

const standOrdner = (harness) => path.join(runtimeDir(harness), "anmeldungen");
export const standDatei = (harness, dienst, konto) => path.join(standOrdner(harness), `${dienst}-${konto}.json`);
/** Eine Standdatei oder null; eine halbe oder kaputte ist nur ein verlorener Merker. */
const lesen = (datei) => { try { return readJson(datei); } catch { return null; } };
export const standLesen = (harness, dienst, konto) => lesen(standDatei(harness, dienst, konto));

export const lebt = (pid) => { try { process.kill(pid, 0); return true; } catch (fehler) { return fehler.code === "EPERM"; } };
export const wartetNoch = (stand, nachlaufMs = 0) => stand?.stand === "wartet" && Date.parse(stand.bis) + nachlaufMs > Date.now() && lebt(stand.pid);

/** Der Fehlschlag, den ein Stand trägt: sein eigener, der einer abgebrochenen Anmeldung oder der von davor. */
function fehlschlagAus(stand) {
  if (!stand || stand.stand === "fertig") return null;
  if (stand.stand === "wartet" && !wartetNoch(stand, NACHLAUF_MS)) return { satz: NICHT_BESTAETIGT, zeit: stand.bis ?? stand.seit ?? null, profile: stand.profile };
  return stand.letzterFehler ?? (stand.stand === "fehler" ? { satz: stand.satz, zeit: stand.seit ?? null, profile: stand.profile } : null);
}

/** Schreibt den neuen Stand und nimmt mit, was bleiben muss: den letzten Fehlschlag und die Profile, in die das Konto nach dem Erfolg kommt. */
export function standSchreiben(harness, { dienst, konto, ...neu }) {
  const vorher = standLesen(harness, dienst, konto);
  // Eine Anmeldung, die inzwischen von einer neueren abgelöst ist, überschreibt deren Stand nicht.
  if (vorher?.seit && neu.seit && vorher.seit > neu.seit) return;
  const selberLauf = vorher?.seit === neu.seit;
  const profile = [...new Set([...(neu.profile ?? []), ...(selberLauf ? vorher?.profile ?? [] : [])])];
  // Der Fehlschlag merkt sich, für welche Profile er war: Die nächste Anmeldung bei diesem Konto kann für ein anderes sein.
  const letzterFehler = neu.stand === "fertig" ? null : neu.stand === "fehler" ? { satz: neu.satz, zeit: new Date().toISOString(), ...(profile.length ? { profile } : {}) } : fehlschlagAus(vorher);
  writeJson(standDatei(harness, dienst, konto), { dienst, konto, ...neu, ...(profile.length ? { profile } : {}), ...(letzterFehler ? { letzterFehler } : {}) });
}

/** Ein weiteres Profil bekommt das Konto, sobald die laufende Anmeldung klappt. */
export function profilVormerken(harness, { dienst, konto }, profil) {
  // Erst jetzt lesen: Wird die Anmeldung gerade fertig, bleibt ihr Ergebnis stehen.
  const stand = standLesen(harness, dienst, konto);
  if (stand?.stand !== "wartet" || stand.profile?.includes(profil)) return;
  writeJson(standDatei(harness, stand.dienst, stand.konto), { ...stand, profile: [...(stand.profile ?? []), profil] });
}

/** Der Stand, wie ihn Befehle zeigen: ohne die inneren Angaben; eine abgebrochene Anmeldung zählt als fehlgeschlagen. */
export function standZeigen(stand) {
  const { pid, profile, letzterFehler, verlangt, ...sichtbar } = stand;
  if (stand.stand !== "wartet" || wartetNoch(stand, NACHLAUF_MS)) return sichtbar;
  return { dienst: stand.dienst, konto: stand.konto, stand: "fehler", satz: NICHT_BESTAETIGT };
}

function alle(harness) {
  let namen = [];
  try { namen = fs.readdirSync(standOrdner(harness)).filter((name) => name.endsWith(".json")).sort(); } catch { return []; }
  return namen.map((name) => lesen(path.join(standOrdner(harness), name))).filter((stand) => stand?.dienst && stand.konto);
}
/** Alle Anmeldungen, von denen es einen Stand gibt. */
export const anmeldungen = (harness) => alle(harness).map(standZeigen);
/** Die jüngste Anmeldung bei diesem Dienst, die für ein Profil gestartet wurde; das Profil nennt sein Konto dafür vielleicht noch nicht. */
export const anmeldungFuerProfil = (harness, dienst, profil) => alle(harness).filter((stand) => stand.dienst === dienst && stand.profile?.includes(profil))
  .sort((a, b) => String(b.seit ?? "").localeCompare(String(a.seit ?? "")))[0] ?? null;

/**
 * Warum die letzte Anmeldung bei diesem Dienst gescheitert ist, als Satz, oder null. `ordner` sind die Ordner der Programme des Dienstes: Liegt dort eine jüngere Anmeldung
 * (auf anderem Weg entstanden, zum Beispiel übernommen), ist der alte Fehlschlag erledigt. Der Grund gehört zu dem Profil, für das angemeldet wurde; war keines genannt, zu jedem mit
 * diesem Konto, bei dem der Dienst nicht `gesund` ist.
 */
export function grund(stand, ordner = [], register = undefined, { profil = null, gesund = false } = {}) {
  const fehlschlag = fehlschlagAus(stand);
  if (!fehlschlag || (fehlschlag.profile?.length ? !fehlschlag.profile.includes(profil) : gesund)) return null;
  const zeit = Date.parse(fehlschlag.zeit ?? "");
  const juenger = ordner.some(([cliId, dir]) => (belegZeit(cliId, dir, { register }) ?? 0) > zeit);
  return juenger ? null : fehlschlag.satz;
}

/** Wartet, bis die laufende Anmeldung fertig ist, und gibt ihren letzten Stand zurück; null, wenn es keine gibt. */
export async function aufErgebnisWarten(harness, dienst, konto, { taktMs = 300 } = {}) {
  let stand = standLesen(harness, dienst, konto);
  while (wartetNoch(stand, NACHLAUF_MS)) {
    await new Promise((weiter) => setTimeout(weiter, taktMs));
    // Während die Datei ersetzt wird, ist sie einen Augenblick lang nicht lesbar: Dann gilt der letzte Stand.
    stand = standLesen(harness, dienst, konto) ?? stand;
  }
  return stand ? standZeigen(stand) : null;
}
