// Die Grenzen aus Rootwork und das Limit des Claude-Abos. Rootwork führt je Konto, ob es aktiv ist, wer dort angemeldet sein muss und bei welcher Auslastung der Wochengrenze Schluss ist.
// Es gibt keinen Ersatzwert: Fehlt etwas oder stimmt die Form nicht, startet nichts.
import os from "node:os";
import { readText } from "../lib/files.mjs";
import { HarnessError } from "../lib/result.mjs";
import { value } from "../lib/settings.mjs";
import { askClaude } from "./environment.mjs";
import { lastLine } from "./outside.mjs";

const isObject = (entry) => entry !== null && typeof entry === "object" && !Array.isArray(entry);
const isText = (entry) => typeof entry === "string" && entry.trim() !== "";
const CHOICES = { nutzerkonto: "Nutzerkonto", firmenrechner: "Firmenrechner" };
const choiceOf = (limits) => (Object.hasOwn(CHOICES, limits.kontenwahl ?? "") ? limits.kontenwahl : null);

/** Was an der Antwort von Rootwork nicht stimmt, als Sätze; leer heißt: brauchbar. */
function problemsOf(limits) {
  if (!isObject(limits)) return ["Die Antwort ist kein Objekt."];
  const problems = [];
  if (limits.version !== 1) problems.push(`Die Fassung ist ${JSON.stringify(limits.version) ?? "nicht angegeben"}, erwartet ist 1.`);
  const accounts = isObject(limits.konten) ? Object.entries(limits.konten) : [];
  if (!accounts.length) problems.push("Es steht kein Konto darin.");
  for (const [name, account] of accounts) {
    if (!isObject(account)) { problems.push(`Das Konto „${name}“ hat keine Angaben.`); continue; }
    if (!["claude-abo", "lokal"].includes(account.anbieter)) problems.push(`Beim Konto „${name}“ fehlt der Anbieter (claude-abo oder lokal).`);
    if (typeof account.aktiv !== "boolean") problems.push(`Beim Konto „${name}“ fehlt, ob es aktiv ist.`);
    if (account.anmeldung !== undefined && !isText(account.anmeldung)) problems.push(`Beim Konto „${name}“ ist die erwartete Anmeldung leer.`);
    // Eine Wochengrenze hat nur ein Abo; für lokale Modelle liefert Rootwork keine.
    const threshold = account.wochenlimitHalt;
    if (account.anbieter === "claude-abo" && !(typeof threshold === "number" && threshold > 0 && threshold <= 1)) problems.push(`Beim Konto „${name}“ fehlt die Schwelle für die Wochengrenze (über 0, höchstens 1).`);
  }
  const choice = choiceOf(limits);
  if (choice && !(Array.isArray(limits.gewaehlteKonten) && limits.gewaehlteKonten.every(isText))) problems.push(`Zur Wahl „${CHOICES[choice]}“ fehlt die Liste der Konten.`);
  return problems;
}

/** Holt die Grenzen eines Boards. Das Lesetoken steht nur im Kopf dieser einen Anfrage: Keine Meldung nennt es, und eine Umleitung an eine andere Adresse bekommt es nie. */
export async function fetchLimits(ctx, out, { host, board, tokenFile }) {
  const token = readText(tokenFile)?.trim();
  if (!token) throw new HarnessError(`Das Lesetoken von Rootwork fehlt (${tokenFile}). Der Rootwork-Installer legt es dort ab.`, "LESETOKEN_FEHLT");
  const url = new URL(host.grenzenUrl);
  url.searchParams.set("board", board);
  let answer;
  try { answer = await out.fetch(url, { headers: { authorization: `Bearer ${token}`, accept: "application/json" }, redirect: "manual", signal: AbortSignal.timeout(value(ctx.settings, "runner.rootworkSek") * 1000) }); }
  catch (error) { throw new HarnessError(`Rootwork ist nicht erreichbar (${url.origin}): ${error.message}`, "ROOTWORK"); }
  if (answer.status === 404) throw new HarnessError(`Rootwork hat für das Board ${board} keine Grenzen. Trag sie in Rootwork ein.`, "GRENZEN_FEHLEN");
  if (answer.status === 401 || answer.status === 403) throw new HarnessError("Rootwork lehnt das Lesetoken dieses Rechners ab. Lass den Rootwork-Installer noch einmal laufen, er legt ein neues ab.", "LESETOKEN_ABGELEHNT");
  if (answer.status !== 200) throw new HarnessError(`Rootwork antwortet auf die Frage nach den Grenzen mit HTTP ${answer.status}.`, "ROOTWORK");
  let limits;
  try { limits = await answer.json(); } catch { throw new HarnessError("Rootwork antwortet auf die Frage nach den Grenzen nicht lesbar.", "ROOTWORK"); }
  const problems = problemsOf(limits);
  if (problems.length) throw new HarnessError(`Die Grenzen aus Rootwork sind ungültig. ${problems.join(" ")}`, "GRENZEN_UNGUELTIG");
  return limits;
}

/** Das eine Konto, unter dem hier gearbeitet wird: in Rootwork aktiv, von der Wahl dort gemeint und auf diesem Rechner eingerichtet. */
export function chooseAccount(limits, host) {
  if (limits.weg === "api") throw new HarnessError("In Rootwork ist für Software-Karten ein Zugang über die Programmierschnittstelle gewählt. Der Agent auf diesem Rechner arbeitet nur mit einem Claude-Abo.", "WEG_API");
  const choice = choiceOf(limits);
  const active = Object.keys(limits.konten).filter((name) => limits.konten[name].aktiv && (!choice || limits.gewaehlteKonten.includes(name)));
  const hint = choice ? ` Gewählt ist „${CHOICES[choice]}“; ändern lässt sich das in Rootwork unter Organisation › KI, Zeile „Agenten für Software-Karten“.` : "";
  const list = (names) => names.map((name) => `„${name}“`).join(", ");
  if (!active.length) throw new HarnessError(`Der Agent startet nicht: In Rootwork ist kein passendes Claude-Abo aktiv.${hint}`, "KEIN_KONTO");
  const here = active.filter((name) => Object.hasOwn(host.konten, name));
  if (!here.length) throw new HarnessError(`In Rootwork ist ${list(active)} aktiv, auf diesem Rechner ist aber nur ${list(Object.keys(host.konten))} eingerichtet.${hint}`, "KONTO_UNBEKANNT");
  if (here.length > 1) throw new HarnessError(`In Rootwork sind mehrere Konten dieses Rechners zugleich aktiv (${list(here)}); es darf nur eines sein.${hint}`, "KONTO_MEHRDEUTIG");
  const account = limits.konten[here[0]];
  if (account.anbieter !== "claude-abo") throw new HarnessError(`Das aktive Konto „${here[0]}“ ist ein lokales Modell. Karten arbeitet der Agent nur mit einem Claude-Abo ab.`, "KONTO_LOKAL");
  if (!isText(account.anmeldung)) throw new HarnessError(`In Rootwork steht beim Konto „${here[0]}“ nicht, wer dort bei Claude angemeldet sein muss. Ohne das lässt sich nicht prüfen, ob es das richtige Abo ist.`, "ANMELDUNG_UNBEKANNT");
  return { name: here[0], slug: host.konten[here[0]], schwelle: account.wochenlimitHalt, anmeldung: account.anmeldung.trim() };
}

const percent = (part) => `${Math.round(part * 100)} %`;

/** Ob nach den Ereignissen von Claude Schluss ist: { grund, bis } oder null. Jede abgelehnte Anfrage zählt; die Wochengrenze schon ab der Schwelle aus Rootwork. */
function judge(events, threshold) {
  for (const event of events) {
    const info = event.rate_limit_info ?? event;
    if (!isObject(info)) continue;
    const weekly = String(info.rateLimitType ?? "").startsWith("seven_day");
    const used = [info.utilization, info.surpassedThreshold].find((entry) => typeof entry === "number") ?? null;
    const bis = typeof info.resetsAt === "number" ? new Date(info.resetsAt * 1000).toISOString() : null;
    if (info.status === "rejected") return { grund: `Claude nimmt in diesem Abo keine Anfragen mehr an, die ${weekly ? "Wochengrenze" : "Grenze"} ist erreicht`, bis };
    if (weekly && used !== null && used >= threshold) return { grund: `Die Wochengrenze ist zu ${percent(used)} verbraucht, Schluss ist bei ${percent(threshold)}`, bis };
  }
  return null;
}

/** Eine kleine Anfrage unter dem Konto; Claude nennt dabei den Stand des Limits: { halt } oder { fehler, abgemeldet }. Sie läuft neben den Projekten, damit sie nirgends als Sitzung auftaucht. */
export async function probe(ctx, out, env, threshold) {
  const args = ["-p", "ok", "--model", value(ctx.settings, "runner.modell"), "--output-format", "stream-json", "--verbose", "--max-turns", "1"];
  const ran = await askClaude(out, args, { env, timeoutMs: value(ctx.settings, "runner.probeSek") * 1000, cwd: os.tmpdir() });
  const events = ran.stdout.split("\n").filter((line) => line.includes("rate_limit_event"))
    .map((line) => { try { return JSON.parse(line); } catch { return null; } }).filter((event) => event?.type === "rate_limit_event");
  if (events.length) return { halt: judge(events, threshold) };
  if (/"error":\s*"authentication_failed"|Not logged in/u.test(ran.stdout + ran.stderr)) return { fehler: "Die Claude-Anmeldung fehlt oder ist abgelaufen", abgemeldet: true };
  if (ran.code !== 0) return { fehler: lastLine(ran), abgemeldet: false };
  return { halt: null };
}
