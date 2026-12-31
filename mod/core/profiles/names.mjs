// Wie ein Zugangs-Profil heißt: Mensch und Zweck, zum Beispiel „Erika Muster – Firma“. Der Harness berichtigt nur Namen, die er selbst vergeben hat; die Kennung bleibt, damit jede Wahl an
// Projekt und Sitzung weiter gilt. Ist der Zweck nicht festzustellen, rät er nicht: Am Profil steht dann `zweckOffen`, bis ein Mensch ihn nennt („profil zweck“); die Antwort steht als `zweck` am Profil.
import path from "node:path";
import { readJson } from "../lib/files.mjs";
import { readOwn } from "../lib/settings.mjs";

export const ZWECKE = { firma: "Firma", privat: "privat" };

const upper = (slug) => slug[0].toUpperCase() + slug.slice(1);
export const accountsIn = (profile) => [...new Set(Object.values(profile.dienste ?? {}).map((entry) => entry?.konto).filter(Boolean))];

/** Der Zweck dieses Harness: die Einstellung „roadmap.art“, sonst das Firmenprofil (auch das eines alten Harness, `old` sind dessen übernehmbare Felder); sonst null. */
export function harnessPurpose(harness, old = []) {
  const set = readOwn(harness).roadmap?.art;
  if (ZWECKE[set]) return set;
  if (old.some(({ feld, wert }) => feld === "roadmap.art" && wert === "firma")) return "firma";
  try { return readJson(path.join(harness, ".rootwork-harness.local.json"))?.firm ? "firma" : null; } catch { return null; }
}

/** Der Zweck, den ein Name nennt („… – Firma“, „privat“), sonst null. */
export const purposeOfName = (name) => /(?:^|[–-]\s*)(firma|privat)(?: \d{1,6})?$/iu.exec(String(name ?? "").trim())?.[1].toLowerCase() ?? null;
export const purposeOf = (profile) => profile.zweck ?? purposeOfName(profile.name);

/** Ob der Harness diesen Namen vergeben hat: den zuletzt gemerkten, den des Kontoordners oder „Neues Profil N“ aus dem Fenster. Was ein Mensch benannt hat, bleibt. */
export function harnessGiven(profile, konto) {
  if (profile.selbstBenannt) return false;
  if (profile.vergeben) return profile.name === profile.vergeben;
  return new RegExp(`^(?:Neues Profil|${konto}|${upper(konto)})(?: \\d{1,6})?$`, "u").test(profile.name);
}

/**
 * Gibt jedem Profil mit genau einem Konto, dessen Namen der Harness vergeben hat, seinen richtigen Namen; ändert die Liste selbst. `konten` und `main` wie aus accountsOf, `purpose` aus
 * harnessPurpose: Er gilt für das Konto, mit dem der Harness arbeitet, nicht für weitere. Rückgabe: { renamed: [[Profil, alter Name]], open: [Profil] }.
 */
export function nameProfiles(list, { konten, main, purpose }) {
  const renamed = []; const open = [];
  for (const profile of list) {
    const names = accountsIn(profile);
    const account = names.length === 1 ? konten.find((entry) => entry.slug === names[0]) : null;
    if (!account || !harnessGiven(profile, account.slug)) { delete profile.zweckOffen; continue; }
    // Hinter dem Konto eines Agenten steht kein Mensch; sein Profil behält seinen Namen.
    const human = account.agent ? null : account.git?.name ?? (main && !main.agent ? main.git?.name : null);
    if (!human) continue;
    const zweck = profile.zweck ?? (account.slug === main?.slug ? purpose : null) ?? (profile.vergeben ? purposeOfName(profile.vergeben) : null);
    if (!zweck) { profile.zweckOffen = true; open.push(profile); continue; }
    delete profile.zweckOffen;
    const wanted = `${human} – ${ZWECKE[zweck]}`;
    let name = wanted;
    for (let n = 2; list.some((other) => other !== profile && other.name.toLowerCase() === name.toLowerCase()); n += 1) name = `${wanted} ${n}`;
    if (profile.name !== name) renamed.push([profile, profile.name]);
    profile.name = name;
    profile.vergeben = name;
  }
  return { renamed, open };
}
