// Die Liste der geschützten Quellen: `<Harness>/.rootwork-datenschutz.json`, im Aufbau des alten Harness, und wer sie lesen darf.
// Kopiert aus harness-core/datenschutz/einstellungen.cjs und anmeldung.mjs. Die Datei hat der Mensch in der Hand; keine Sitzung schreibt sie.
// Aus einer kaputten Datei wird nie „nichts geschützt“: sie ist ungültig, und dann gilt die zuletzt gültige Liste.
import fs from "node:fs";
import path from "node:path";
import { cliOrdner, imHarnessAufloesen, kontenOrdner } from "../accounts/paths.mjs";
import { cliEintrag, liesRegister } from "../accounts/register.mjs";

export const LIST_NAME = ".rootwork-datenschutz.json";
// Der Schalter für die Arbeit in der App mit dem Firmenkonto ist eine Variable der Startumgebung, kein Schlüssel der Datei.
export const SWITCH_VARIABLE = "ROOTWORK_SITZUNG_FIRMENANMELDUNG";
// Was die Claude-Desktop-App ihren Prozessen über das angemeldete Konto mitgibt.
export const ADDRESS_VARIABLE = "CLAUDE_CODE_USER_EMAIL";
export const ANSWER_KINDS = Object.freeze(["E-Mail-Adresse", "Telefonnummer", "IBAN", "Schlüssel"]);

const DOMAIN_NAME = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/u;
const SOURCE_KINDS = ["werkzeug", "befehl", "pfad"];
const ROOT_KEYS = ["quellen", "firmenAnmeldung", "antwortpruefung"];
const SOURCE_KEYS = ["name", "art", "muster", "prozessWerkzeuge", "erklaerung", "projekte", "kennungFelder", "kennungSchalter", "kennungForm"];
const DEFAULT_ID_FIELDS = ["project_id"];
const DEFAULT_ID_SWITCHES = ["--remote", "--project-ref"];
const DEFAULT_ID_FORM = "[a-z]{20}";
const LOGIN_TEXT_KEYS = ["harness", "konto", "organisation"];
const LOGIN_KEYS = [...LOGIN_TEXT_KEYS, "domains", "selbstFreigabeSperren"];
const ACCOUNT_NAME = /^[a-z0-9](?:[a-z0-9_-]{0,38}[a-z0-9])?$/u;
const SECRET_NAME = /token|secret|passw|geheim|apikey|api_key/iu;
// Ein Muster in der Schreibweise /…/i träfe wörtlich die Schrägstriche: die Quelle wäre still frei.
const REGEX_LITERAL = /^\/.+\/(?:i|u|g|iu|ui|gi|ig|giu)$/u;

export const defaultList = () => ({
  quellen: [],
  firmenAnmeldung: { harness: "", konto: "", organisation: "", domains: [], selbstFreigabeSperren: true },
  antwortpruefung: { arten: [...ANSWER_KINDS] },
});

export const compilePattern = (pattern) => new RegExp(pattern, "iu");
export const compileIdForm = (form) => new RegExp(`^(?:${form})$`, "iu");

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isLine = (value) => typeof value === "string" && !/[\r\n]/u.test(value);
const isFilledLine = (value) => isLine(value) && value.trim() !== "";
const shortKey = (key) => (key.length > 40 ? `${key.slice(0, 40)}…` : key);
const placeOf = (where, key) => (where ? `${where}.${shortKey(key)}` : shortKey(key));

function checkKeys(value, allowed, where, problems) {
  for (const key of Object.keys(value)) if (!allowed.includes(key) && !SECRET_NAME.test(key)) problems.push(`${placeOf(where, key)}: unbekannter Schlüssel; erlaubt sind ${allowed.join(", ")}`);
}

function findSecretNames(value, where, problems) {
  if (Array.isArray(value)) return value.forEach((item, index) => findSecretNames(item, `${where}[${index}]`, problems));
  if (!isObject(value)) return undefined;
  for (const [key, item] of Object.entries(value)) {
    if (SECRET_NAME.test(key)) problems.push(`${placeOf(where, key)}: ein Geheimnis gehört nie in diese Datei`);
    findSecretNames(item, placeOf(where, key), problems);
  }
  return undefined;
}

function checkPattern(value, kind, where, problems) {
  if (!isFilledLine(value)) return void problems.push(`${where}.muster fehlt: ein regulärer Ausdruck in einer Zeile, ohne Schrägstriche außen herum`);
  if (kind !== "pfad" && REGEX_LITERAL.test(value)) return void problems.push(`${where}.muster steht ohne Schrägstriche und Schalter außen herum: statt /abc/i nur abc`);
  let pattern;
  try { pattern = compilePattern(value); } catch (error) { return void problems.push(`${where}.muster ist kein gültiger regulärer Ausdruck (${String(error.message).split(": ").pop()})`); }
  if (pattern.test("")) problems.push(`${where}.muster trifft schon einen leeren Text und grenzt damit nichts ein; oft steht ein Strich | am Anfang oder am Ende`);
}

function readStrings(value, fallback, fits, message, problems) {
  if (value === undefined) return [...fallback];
  if (Array.isArray(value) && value.every((item) => isFilledLine(item) && fits(item.trim()))) return value.map((item) => item.trim());
  problems.push(message);
  return [...fallback];
}

const usableForm = (form) => { try { return !compileIdForm(form).test(""); } catch { return false; } };

// Die geschützten Projekte einer Quelle und die Orte ihrer Kennung. Ohne `projekte` ist jeder Aufruf geschützt, den das Muster trifft.
function readProjects(raw, kind, where, problems) {
  let form = DEFAULT_ID_FORM;
  if (raw.kennungForm !== undefined) {
    if (isFilledLine(raw.kennungForm) && usableForm(raw.kennungForm.trim())) form = raw.kennungForm.trim();
    else problems.push(`${where}.kennungForm muss ein regulärer Ausdruck in einer Zeile sein, der keinen leeren Text trifft`);
  }
  const fields = readStrings(raw.kennungFelder, DEFAULT_ID_FIELDS, (item) => !/\s/u.test(item), `${where}.kennungFelder muss eine Liste von Feldnamen sein, zum Beispiel project_id`, problems);
  const switches = readStrings(raw.kennungSchalter, DEFAULT_ID_SWITCHES, (item) => /^--[^\s=]+$/u.test(item), `${where}.kennungSchalter muss eine Liste von Schaltern sein, zum Beispiel --remote`, problems);
  let projects = [];
  if (raw.projekte !== undefined) {
    if (!Array.isArray(raw.projekte) || !raw.projekte.every(isFilledLine)) problems.push(`${where}.projekte muss eine Liste von Projektkennungen sein`);
    else {
      projects = raw.projekte.map((item) => item.trim());
      const pattern = compileIdForm(form);
      projects.forEach((id, position) => { if (!pattern.test(id)) problems.push(`${where}.projekte[${position}] hat nicht die Form aus kennungForm; eine Kennung, die nie zutrifft, schützt nichts`); });
      if (new Set(projects.map((id) => id.toLowerCase())).size !== projects.length) problems.push(`${where}.projekte nennt eine Kennung doppelt`);
    }
  }
  if (projects.length && kind === "pfad") problems.push(`${where}.projekte gilt nur für die Arten werkzeug und befehl`);
  if (projects.length && kind === "werkzeug" && !fields.length) problems.push(`${where}.kennungFelder darf nicht leer sein, wenn projekte etwas nennt`);
  if (projects.length && kind === "befehl" && !switches.length) problems.push(`${where}.kennungSchalter darf nicht leer sein, wenn projekte etwas nennt`);
  return { projekte: projects, kennungFelder: fields, kennungSchalter: switches, kennungForm: form };
}

function readSource(raw, index, names, problems) {
  const where = `quellen[${index}]`;
  if (!isObject(raw)) return void problems.push(`${where} muss ein Objekt mit name, art, muster und erklaerung sein`);
  checkKeys(raw, SOURCE_KEYS, where, problems);
  if (!isFilledLine(raw.name)) problems.push(`${where}.name fehlt`);
  else {
    const name = raw.name.trim().toLowerCase();
    if (names.has(name)) problems.push(`${where}.name steht schon bei quellen[${names.get(name)}]`);
    else names.set(name, index);
  }
  if (!SOURCE_KINDS.includes(raw.art)) problems.push(`${where}.art muss werkzeug, befehl oder pfad sein`);
  checkPattern(raw.muster, raw.art, where, problems);
  let tools = [];
  if (raw.prozessWerkzeuge !== undefined) {
    if (!Array.isArray(raw.prozessWerkzeuge) || !raw.prozessWerkzeuge.every(isFilledLine)) problems.push(`${where}.prozessWerkzeuge muss eine Liste von Werkzeugnamen sein`);
    else tools = raw.prozessWerkzeuge.map((tool) => tool.trim());
  }
  const explanation = typeof raw.erklaerung === "string" ? raw.erklaerung.trim() : "";
  if (!explanation) problems.push(`${where}.erklaerung fehlt: ein Text, warum die Quelle geschützt ist`);
  return { name: String(raw.name ?? "").trim(), art: raw.art, muster: raw.muster, prozessWerkzeuge: tools, erklaerung: explanation, ...readProjects(raw, raw.art, where, problems) };
}

function readLogin(raw, login, problems) {
  if (!isObject(raw)) return void problems.push("firmenAnmeldung muss ein Objekt mit harness, konto, organisation, domains und selbstFreigabeSperren sein");
  checkKeys(raw, LOGIN_KEYS, "firmenAnmeldung", problems);
  for (const key of LOGIN_TEXT_KEYS) {
    if (raw[key] === undefined) continue;
    if (!isLine(raw[key])) problems.push(`firmenAnmeldung.${key} muss ein Text in einer Zeile sein`);
    else login[key] = raw[key].trim();
  }
  if (raw.domains !== undefined) {
    const domains = Array.isArray(raw.domains) ? raw.domains.map((domain) => (isLine(domain) ? domain.trim().toLowerCase() : "")) : null;
    if (!domains || !domains.every((domain) => DOMAIN_NAME.test(domain))) problems.push("firmenAnmeldung.domains muss eine Liste von Domains sein, ohne @ und Platzhalter");
    else login.domains = [...new Set(domains)];
  }
  if (raw.selbstFreigabeSperren !== undefined) {
    if (typeof raw.selbstFreigabeSperren !== "boolean") problems.push("firmenAnmeldung.selbstFreigabeSperren muss true oder false sein");
    else login.selbstFreigabeSperren = raw.selbstFreigabeSperren;
  }
  if (login.konto) {
    login.konto = login.konto.toLowerCase();
    if (!ACCOUNT_NAME.test(login.konto)) problems.push("firmenAnmeldung.konto: erlaubt sind Kleinbuchstaben, Ziffern, - und _");
  }
  if (login.harness.startsWith("~") || /%(?!HARNESS%)[^%\\/]+%/iu.test(login.harness)) problems.push("firmenAnmeldung.harness: ein Pfad oder %HARNESS%, ohne ~ und andere Variablen");
  return undefined;
}

function readAnswerCheck(raw, check, problems) {
  const allowed = `eine Liste aus ${ANSWER_KINDS.join(", ")}`;
  if (!isObject(raw)) return void problems.push(`antwortpruefung muss ein Objekt sein; darin arten als ${allowed}`);
  checkKeys(raw, ["arten"], "antwortpruefung", problems);
  if (raw.arten === undefined) return undefined;
  const kinds = Array.isArray(raw.arten) ? raw.arten.map((kind) => (typeof kind === "string" ? kind.normalize("NFC") : kind)) : null;
  if (!kinds || !kinds.every((kind) => ANSWER_KINDS.includes(kind))) problems.push(`antwortpruefung.arten muss ${allowed} sein`);
  else check.arten = ANSWER_KINDS.filter((kind) => kinds.includes(kind));
  return undefined;
}

/** Prüft den gelesenen Inhalt: { list, problems }, alle Probleme auf einmal; mit einem Problem ist `list` null. */
export function validateList(raw) {
  const problems = [];
  const list = defaultList();
  if (!isObject(raw)) return { list: null, problems: ["die Datei muss ein JSON-Objekt sein"] };
  findSecretNames(raw, "", problems);
  checkKeys(raw, ROOT_KEYS, "", problems);
  if (raw.quellen !== undefined) {
    if (!Array.isArray(raw.quellen)) problems.push("quellen muss eine Liste sein");
    else {
      const names = new Map();
      list.quellen = raw.quellen.map((source, index) => readSource(source, index, names, problems));
    }
  }
  if (raw.firmenAnmeldung !== undefined) readLogin(raw.firmenAnmeldung, list.firmenAnmeldung, problems);
  if (raw.antwortpruefung !== undefined) readAnswerCheck(raw.antwortpruefung, list.antwortpruefung, problems);
  return problems.length ? { list: null, problems } : { list, problems };
}

/** Liest die Liste eines Harness und wirft nie: { file, exists, list, problems }; ohne Datei ist nichts geschützt. */
export function readList(harness) {
  const file = path.join(harness, LIST_NAME);
  const invalid = (problem) => ({ file, exists: true, list: null, problems: [problem] });
  let bytes;
  try { bytes = fs.readFileSync(file); } catch (error) {
    return error?.code === "ENOENT" ? { file, exists: false, list: defaultList(), problems: [] } : invalid(`die Datei ist da, aber nicht lesbar (${error?.code})`);
  }
  if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)) return invalid("die Datei ist als UTF-16 gespeichert; speichere sie als UTF-8");
  const text = bytes.toString("utf8").replace(/^\uFEFF/u, "");
  if (!text.trim()) return invalid("die Datei ist leer; soll nichts geschützt sein, steht {} darin oder die Datei fehlt");
  let raw;
  try { raw = JSON.parse(text); } catch { return invalid("die Datei ist kein JSON"); }
  return { file, exists: true, ...validateList(raw) };
}

export const problemText = (result) => `${result.file}: ${result.problems.join("; ")}`;

// ---- Wer die Quellen lesen darf ------------------------------------------------------------------------------------------------------

/** Der Harness mit der Anmeldung der Firma: `firmenAnmeldung.harness` (relativ zur Wurzel, %HARNESS% oder absolut), ohne Angabe dieser. */
export const firmHarness = (harness, list) => (list.firmenAnmeldung.harness ? imHarnessAufloesen(harness, list.firmenAnmeldung.harness) : path.resolve(harness));

/** Wo die Anmeldung der Firma liegt: { harness, account, claudeDirectory }, oder null, wenn kein Konto eingestellt ist. */
export function firmLogin(harness, list) {
  const account = list?.firmenAnmeldung?.konto;
  if (!account) return null;
  const firm = firmHarness(harness, list);
  return { harness: firm, account, claudeDirectory: cliOrdner(kontenOrdner(firm, account), cliEintrag(liesRegister(), "claude")) };
}

export function canonical(value) {
  const rest = [];
  let at = path.resolve(value);
  for (;;) {
    try { return path.join(fs.realpathSync.native(at), ...rest); } catch { /* weiter oben */ }
    if (path.dirname(at) === at) return path.resolve(value);
    rest.unshift(path.basename(at));
    at = path.dirname(at);
  }
}

/** Meinen zwei Pfade denselben Ordner? Verknüpfungen und Kurznamen sind aufgelöst; unter Windows zählt Groß- und Kleinschreibung nicht. */
export function sameDirectory(first, second, platform = process.platform) {
  const form = (value) => (platform === "win32" ? canonical(value).toLowerCase() : canonical(value));
  return form(first) === form(second);
}

/** Trägt die Adresse genau eine der Domains? */
export function companyAddress(address, domains) {
  const parts = String(address ?? "").trim().toLowerCase().split("@");
  return parts.length === 2 && parts[0] !== "" && (domains ?? []).includes(parts[1]);
}

/**
 * Steht dieser Prozess unter der Anmeldung der Firma? Trägt er CLAUDE_CONFIG_DIR, entscheidet allein dieser Ordner (ein gestarteter Prozess erbt den
 * Schalter und die Konto-Angaben der App); sonst der Schalter der Startumgebung oder ein Konto der App mit einer Adresse der Firma.
 */
export function underFirmLogin({ harness, list, env = process.env, platform = process.platform }) {
  const configured = String(env.CLAUDE_CONFIG_DIR ?? "").trim();
  if (configured) {
    const login = list ? firmLogin(harness, list) : null;
    return Boolean(login && sameDirectory(configured, login.claudeDirectory, platform));
  }
  if (env[SWITCH_VARIABLE] === "1") return true;
  return companyAddress(env[ADDRESS_VARIABLE], list?.firmenAnmeldung?.domains);
}
