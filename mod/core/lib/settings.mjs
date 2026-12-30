// Der eine Speicher der Einstellungen: <Harness>/.rootwork-harness/settings.json. Die Datei trägt nur, was jemand gesetzt hat; alles andere kommt aus defaults.mjs.
// Vererbung wie im Fenster (mod/hooks/erbe.ts): Sitzung, dann Projekt, dann Harness; leer (null) heißt von oben. Unbekannte Felder bleiben erhalten; eine kaputte Datei wird nie überschrieben.
import path from "node:path";
import { AGENT_NAMES, defaults, emptyLevel, HARNESS_FIELDS, LEVEL_FIELDS, RELEASE_SWITCHES, SETTINGS_VERSION, TYPES } from "./defaults.mjs";
import { readJson, writeJson } from "./files.mjs";
import { withLock } from "./lock.mjs";
import { HarnessError } from "./result.mjs";

export const settingsFile = (harness) => path.join(harness, ".rootwork-harness", "settings.json");

const isPlain = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
/** Legt `own` über `base`: Objekte Feld für Feld, alles andere ersetzt; null in `own` ersetzt nur, wo die Ebene leer sein darf. */
function layer(base, own) {
  if (!isPlain(base) || !isPlain(own)) return own === undefined ? base : own;
  const result = { ...base };
  for (const [key, value] of Object.entries(own)) result[key] = layer(base[key], value);
  return result;
}
const level = (own) => layer(emptyLevel(), own ?? {});

// Die Namen der Wege vor Fassung 2: Ein gespeichertes „direkt“ meinte den Weg, der jetzt „einfach“ heißt. Ohne das Nachziehen änderte sich die Bedeutung still.
const OLD_WAYS = { direkt: "einfach", allgemein: "erweitert" };
// Aus der einen Freigabe-Sperre sind vier Schalter geworden (Owner 30.12.2026). Ihr gespeicherter Wert gilt für alle vier: „aus“ heißt an, „sperre“ und „hinweis“ heißen aus.
// Das hängt am alten Schlüssel, nicht an der Fassung der Datei.
function splitRelease(own) {
  const { freigabe, ...sperren } = own.sperren ?? {};
  if (freigabe === undefined) return own;
  return { ...own, sperren, harness: { ...own.harness, ...Object.fromEntries(RELEASE_SWITCHES.map((name) => [name, freigabe === "aus"])) } };
}
/** Zieht eine ältere Datei auf den heutigen Stand nach; eine heutige bleibt, wie sie ist. */
export function migrate(input) {
  const own = splitRelease(input);
  if ((own.version ?? 1) >= SETTINGS_VERSION) return own;
  const renamed = (values) => (isPlain(values) && OLD_WAYS[values.arbeitsweg] ? { ...values, arbeitsweg: OLD_WAYS[values.arbeitsweg] } : values);
  const each = (levels) => (isPlain(levels) ? Object.fromEntries(Object.entries(levels).map(([id, values]) => [id, renamed(values)])) : levels);
  return { ...own, version: SETTINGS_VERSION, ...(own.harness ? { harness: renamed(own.harness) } : {}), ...(own.projekte ? { projekte: each(own.projekte) } : {}), ...(own.sitzungen ? { sitzungen: each(own.sitzungen) } : {}) };
}

/** Was in der Datei steht (ohne Vorgaben), auf die heutige Fassung nachgezogen; {} wenn es sie nicht gibt. */
export function readOwn(harness) {
  let own;
  try { own = readJson(settingsFile(harness)); }
  catch (error) { throw new HarnessError(`Die Einstellungen (${settingsFile(harness)}) lassen sich nicht lesen: ${error.message}. Es wurde nichts geändert.`, "EINSTELLUNGEN_KAPUTT"); }
  if (own === null) return {};
  if (!isPlain(own)) throw new HarnessError(`Die Einstellungen (${settingsFile(harness)}) sind kein Objekt. Es wurde nichts geändert.`, "EINSTELLUNGEN_KAPUTT");
  return migrate(own);
}

/** Die Einstellungen mit allen Vorgaben. */
export function withDefaults(own) {
  const all = layer(defaults(), own);
  all.projekte = Object.fromEntries(Object.entries(own.projekte ?? {}).map(([id, value]) => [id, level(value)]));
  all.sitzungen = Object.fromEntries(Object.entries(own.sitzungen ?? {}).map(([id, value]) => [id, level(value)]));
  return all;
}
export const readSettings = (harness) => withDefaults(readOwn(harness));

const lookup = (value, dotted) => dotted.split(".").reduce((at, key) => (at === null || at === undefined ? undefined : at[key]), value);
/** Ein Wert des ganzen Harness, zum Beispiel value(settings, "live.taktSekunden"). */
export const value = (settings, dotted) => lookup(settings, dotted);

/** Der geltende Wert eines Feldes einer Ebene mit seiner Herkunft. `target`: { sitzung?, projekt? }. */
export function effective(settings, target, dotted) {
  const session = target?.sitzung ? settings.sitzungen[target.sitzung] : undefined;
  // Ein genanntes Projekt geht vor: Eine Karte aus einem anderen Projekt folgt den Einstellungen dort.
  const project = target?.projekt ?? session?.projekt ?? null;
  const chain = [["sitzung", target?.sitzung ?? null, session], ["projekt", project, project ? settings.projekte[project] : undefined], ["harness", null, settings.harness]];
  for (const [ebene, id, values] of chain) {
    const found = lookup(values, dotted);
    if (found !== null && found !== undefined) return { wert: found, ebene, id };
  }
  return { wert: null, ebene: null, id: null };
}

/** Wo ein Wert eingestellt ist, in Worten; `session` ist die Sitzung, die fragt. */
export const placeWords = ({ ebene, id }, session = null) => (ebene === "sitzung" ? (id === session ? "für diese Sitzung" : `für die Sitzung ${String(id).slice(0, 8)}`) : ebene === "projekt" ? `für das Projekt ${id}` : "für den ganzen Harness");

/** Modell und Aufwand eines Agententyps, je Feld einzeln geerbt. `schwere` („leicht“ oder „schwer“) gilt nur beim Bauer: Er bekommt sein Modell nach der Schwere der Karte. */
export const effectiveAgent = (settings, target, type, schwere = null) => ({
  modell: (type === "bauer" && schwere ? effective(settings, target, `agenten.bauer.${schwere}`).wert : null) ?? effective(settings, target, `agenten.${type}.modell`).wert,
  aufwand: effective(settings, target, `agenten.${type}.aufwand`).wert,
});

/** Die Beschreibung eines Feldes oder null, wenn es das Feld nicht gibt. */
export function fieldOf(dotted, ebene) {
  if (ebene === "harness" && HARNESS_FIELDS[dotted]) return HARNESS_FIELDS[dotted];
  const match = /^agenten\.([a-z]+)\.(modell|aufwand)$/u.exec(dotted);
  if (match) return TYPES.includes(match[1]) ? LEVEL_FIELDS[`agenten.<typ>.${match[2]}`] : null;
  return LEVEL_FIELDS[dotted] ?? null;
}

/** Prüft einen Wert gegen die Beschreibung seines Feldes und gibt ihn in der gespeicherten Form zurück; wirft mit einem Satz für Menschen. */
export function checkValue(dotted, field, raw, settings, ebene = null) {
  const absent = (hint) => new HarnessError(`Für „${dotted}“ ${hint}`, "WERT_FALSCH");
  const wrong = (hint) => new HarnessError(`„${raw}“ geht bei „${dotted}“ nicht. ${hint}`, "WERT_FALSCH");
  if (field.werte && field.art !== "liste") {
    const allowed = ebene && ebene !== "sitzung" ? field.werte.filter((entry) => !field.nurSitzung?.includes(entry)) : field.werte;
    if (field.nurSitzung?.includes(raw) && !allowed.includes(raw)) throw wrong(`Das gibt es nur für eine einzelne Sitzung oder als Etikett an einer Karte. Möglich ist hier: ${allowed.join(", ")}.`);
    if (!allowed.includes(raw)) throw wrong(`Möglich ist: ${allowed.join(", ")}.`);
    return raw;
  }
  switch (field.art) {
    case "zahl": {
      const text = String(raw).trim(); const number = Number(text);
      const range = `Möglich ist eine ganze Zahl von ${field.min} bis ${field.max}.`;
      if (!text) throw absent(`fehlt der Wert. ${range}`);
      if (!/^\d+$/u.test(text) || number < field.min || number > field.max) throw wrong(range);
      return number;
    }
    case "jaNein": {
      const yes = [true, "true", "an", "ja"]; const no = [false, "false", "aus", "nein"];
      if (yes.includes(raw)) return true;
      if (no.includes(raw)) return false;
      throw wrong("Möglich ist an oder aus.");
    }
    case "liste": {
      const list = Array.isArray(raw) ? raw : String(raw).split(",").map((part) => part.trim()).filter(Boolean);
      const choice = `Möglich sind: ${field.werte.join(", ")}.`;
      if (!list.length) throw absent(`muss mindestens ein Eintrag gewählt bleiben. ${choice}`);
      if (list.some((entry) => !field.werte.includes(entry))) throw wrong(choice);
      return [...new Set(list)];
    }
    case "farbe":
      if (!/^#[0-9a-f]{6}$/iu.test(String(raw))) throw wrong("Erwartet wird eine Farbe wie #8a8a8a.");
      return String(raw).toLowerCase();
    case "texte": return Array.isArray(raw) ? raw.map(String) : String(raw).split(",").map((part) => part.trim()).filter(Boolean);
    case "profil":
      if (!settings.profile.some((profile) => profile.id === raw)) throw wrong("Dieses Zugangs-Profil gibt es nicht.");
      return raw;
    case "modell":
      if (!/^(claude-(opus|sonnet|haiku)|ollama:.+)$/u.test(String(raw))) throw wrong("Möglich sind claude-opus, claude-sonnet, claude-haiku oder ollama:<Name>.");
      if (String(raw).startsWith("ollama:")) {
        const type = dotted.split(".")[1]; const allowed = settings.lokal?.typen ?? [];
        if (!allowed.includes(type)) throw wrong(`Ein lokales Modell gibt es nur für ${allowed.map((name) => AGENT_NAMES[name] ?? name).join(", ") || "keinen Agententyp"}; ändern lässt sich das mit „lokal.typen“.`);
      }
      return raw;
    case "zuordnung":
    case "daten": {
      const parsed = typeof raw === "string" ? (() => { try { return JSON.parse(raw); } catch { throw wrong("Erwartet wird JSON."); } })() : raw;
      if (field.art === "zuordnung" ? !isPlain(parsed) : !Array.isArray(parsed)) throw wrong(field.art === "zuordnung" ? "Erwartet wird ein JSON-Objekt." : "Erwartet wird eine JSON-Liste.");
      return parsed;
    }
    default: return String(raw);
  }
}

function assign(object, dotted, next) {
  const keys = dotted.split("."); const last = keys.pop();
  let at = object;
  for (const key of keys) { if (!isPlain(at[key])) at[key] = {}; at = at[key]; }
  if (next === undefined) delete at[last]; else at[last] = next;
}

/** Ändert die Datei unter einer Sperre: `change` bekommt den eigenen Inhalt (ohne Vorgaben) und ändert ihn. Gibt die neuen Einstellungen mit Vorgaben zurück. */
export function updateOwn(harness, change) {
  return withLock(path.join(harness, "runtime", "harness", "locks"), "settings", () => {
    const own = readOwn(harness);
    change(own);
    own.version = SETTINGS_VERSION;
    writeJson(settingsFile(harness), own);
    return withDefaults(own);
  });
}

/** Setzt ein Feld auf einer Ebene; `raw` null heißt „von oben“ (nur auf Projekt und Sitzung) oder die Vorgabe (auf dem Harness). */
export async function setField(harness, { ebene, id = null, feld, wert }) {
  const field = fieldOf(feld, ebene);
  if (!field) throw new HarnessError(`Eine Einstellung „${feld}“ gibt es auf der Ebene ${ebene} nicht.`, "FELD_UNBEKANNT");
  if (ebene !== "harness" && !id) throw new HarnessError(`Es fehlt, für ${ebene === "projekt" ? "welches Projekt" : "welche Sitzung"} das gelten soll.`, "ZIEL_FEHLT");
  return updateOwn(harness, (own) => {
    const checked = wert === null ? undefined : checkValue(feld, field, wert, withDefaults(own), ebene);
    const levelField = LEVEL_FIELDS[feld] !== undefined || feld.startsWith("agenten.");
    const base = ebene === "harness" ? (levelField ? "harness" : "") : `${ebene === "projekt" ? "projekte" : "sitzungen"}`;
    if (ebene === "harness") { assign(own, base ? `${base}.${feld}` : feld, checked); return; }
    own[base] ??= {};
    own[base][id] ??= {};
    assign(own[base][id], feld, checked);
  });
}
