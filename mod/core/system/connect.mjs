// Macht den Harness nach dem Einrichten, Aktualisieren und Umstellen fertig: schließt vorhandene Anmeldungen an, gibt Git Name und E-Mail, legt Zugangs-Profile an und trägt die Adressen von Rootwork und Roadmap
// und das Agentenkonto ein. Ein zweiter Lauf ändert nichts. Was sich nicht finden lässt, kommt als Punkt mit fertigem Befehl zurück; nach dem Zweck eines Profils fragt ein solcher Punkt einmal.
import path from "node:path";
import { ausAltemHarness, NUR_NOCH_HIER, uebernommen, uebernommenText } from "../accounts/alter-harness.mjs";
import { bind } from "../accounts/bind.mjs";
import { kontoSlug, schreibeKontenRegister } from "../accounts/einstellungen.mjs";
import { ghOrdnerSichern, kontoUmgebung, variableEntfernen } from "../accounts/env.mjs";
import { gitconfigSchreiben } from "../accounts/git.mjs";
import { cliOrdner } from "../accounts/paths.mjs";
import { run } from "../lib/exec.mjs";
import { isFile, isInside, readJson, writeJson } from "../lib/files.mjs";
import { HarnessError } from "../lib/result.mjs";
import { runtimeDir } from "../lib/root.mjs";
import { fieldOf, readOwn, setField, updateOwn } from "../lib/settings.mjs";
import { accountsIn, harnessPurpose, nameProfiles, purposeOf } from "../profiles/names.mjs";
import { stored } from "../switch/fields.mjs";
import { findOld, isOldHarness, oldIdentity, readOld, readyWords } from "../switch/old.mjs";
import { readRecord as readSwitch } from "../switch/record.mjs";
import { registerAccounts } from "../update/claude-accounts.mjs";
import { readRecord } from "../update/record.mjs";
import { accountsOf } from "./accounts.mjs";
import { isError, ownCommand, point } from "./words.mjs";

export const connectFile = (harness) => path.join(runtimeDir(harness), "anschluss.json");
const ADDRESS = /^https?:\/\/[^\s/?#@]+(?:[/?#]\S*)?$/u;
const GITHUB_NAME = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/iu;
const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+$/u;
const same = (left, right) => String(left ?? "").toLowerCase() === String(right ?? "").toLowerCase();

/** Prüft die genannten Angaben, bevor etwas geschrieben ist, und gibt sie bereinigt zurück: { konto, gitKonto, gitName, gitEmail, rootwork, roadmap, agentenkonto, aus }. */
export function checkGiven(given = {}) {
  const text = (name) => (typeof given[name] === "string" && given[name].trim() !== "" ? given[name].trim() : null);
  const wrong = (word, hint) => new HarnessError(`Die Angabe --${word} geht so nicht. ${hint}`, "ANGABE_FALSCH");
  for (const [name, word] of [["rootwork", "rootwork"], ["roadmap", "roadmap"]]) if (text(name) && !ADDRESS.test(text(name))) throw wrong(word, "Erwartet wird eine Web-Adresse ohne Anmeldedaten, zum Beispiel https://firma.example.");
  if (text("gitEmail") && !EMAIL.test(text("gitEmail"))) throw wrong("git-email", "Erwartet wird eine E-Mail-Adresse.");
  if (text("gitName") && /[\r\n]/u.test(text("gitName"))) throw wrong("git-name", "Erwartet wird ein Name in einer Zeile.");
  if (text("agentenkonto") && !GITHUB_NAME.test(text("agentenkonto"))) throw wrong("agentenkonto", "Erwartet wird der Anmeldename eines GitHub-Kontos.");
  const slug = (name) => (text(name) ? kontoSlug(text(name)) : null);
  return { konto: slug("konto"), gitKonto: slug("gitKonto"), gitName: text("gitName"), gitEmail: text("gitEmail"), rootwork: text("rootwork"), roadmap: text("roadmap"), agentenkonto: text("agentenkonto"), aus: text("aus") };
}

/** Name und E-Mail aus der Git-Einstellung dieses Rechners; nur gelesen. In einer Sitzung zeigt Git schon auf das Konto im Harness, dann zählt die Einstellung dahinter. */
async function machineIdentity(ctx) {
  const env = { ...ctx.env };
  if (env.GIT_CONFIG_GLOBAL && isInside(env.GIT_CONFIG_GLOBAL, ctx.harness)) variableEntfernen(env, "GIT_CONFIG_GLOBAL");
  const get = async (name) => { const ran = await run("git", ["config", "--global", "--get", name], { cwd: ctx.harness, env, timeoutMs: 15000 }); return ran.code === 0 ? ran.stdout.trim() || null : null; };
  return { name: await get("user.name"), email: await get("user.email") };
}

/** Name und E-Mail aus dem GitHub-Konto selbst, gelesen mit der Anmeldung dieses Kontos; {} ohne Netz oder ohne gültige Anmeldung. */
async function githubIdentity(ctx, slug) {
  const program = ctx.env.ROOTWORK_GH;
  const [file, first] = program ? [process.execPath, [program]] : ["gh", []];
  const ran = await run(file, [...first, "api", "user"], { cwd: ctx.harness, env: kontoUmgebung(ctx.harness, slug, { basis: ctx.env, modus: "strikt" }), timeoutMs: 20000 });
  let user = null;
  try { user = ran.code === 0 ? JSON.parse(ran.stdout) : null; } catch { /* keine lesbare Antwort: wie ohne Netz */ }
  return user?.login && user.id ? { name: String(user.name ?? "").trim() || user.login, email: `${user.id}+${user.login}@users.noreply.github.com` } : {};
}

/** Die erste Quelle mit einem Wert gewinnt, je Feld einzeln. Eine spätere Quelle wird erst gefragt, wenn noch etwas fehlt. */
async function identityFrom(sources) {
  const found = {};
  for (const source of sources) {
    if (found.name && found.email) break;
    const next = await source();
    found.name ??= next?.name || undefined; found.email ??= next?.email || undefined;
  }
  return found;
}

const upper = (slug) => slug[0].toUpperCase() + slug.slice(1);
const quoted = (value) => (typeof value === "string" ? value : JSON.stringify(value));

export async function connect(ctx, given = {}) {
  const { harness } = ctx;
  const named = checkGiven(given);
  const steps = []; const points = []; const notes = [];
  const result = () => ({ schritte: steps, punkte: points, hinweise: notes, geaendert: steps.length > 0 });
  const command = (...words) => ownCommand(harness, words);

  let memory;
  try { memory = readMemory(harness); }
  catch (error) { points.push(memoryPoint(harness, error)); return result(); }
  const { offen: open, angeboten: offered } = memory;
  for (const key of ["konto", "gitKonto", "gitName", "gitEmail", "rootwork"]) if (named[key]) open[key] = named[key];
  if (named.aus) memory.alt = path.resolve(named.aus);

  // Der alte Harness: wo er liegt und was dort eingestellt ist.
  let old = null; let values = { felder: [], ready: null, rootwork: null, fremd: [] };
  try { old = oldOf(harness, memory); if (old) values = readOld(old, harness); }
  catch (error) { points.push(oldPoint(error)); }

  // Was der alte Harness zu den Konten festlegt, gilt zuerst: Danach richtet sich, welches Konto angeschlossen wird.
  const taken = [];
  const take = (fields, main) => takeOld(ctx, fields, { main, offered, taken, points, notes });
  const pending = (accountFields) => pendingFields(harness, { old, values, offered }).filter(({ feld }) => feld.startsWith("konten.") === accountFields);
  await take(pending(true), null);

  let accounts;
  try {
    accounts = accountsOf(harness, open.konto);
    if (elsewhere(old) && !offered.has("anmeldungen") && !accounts.konten.some((account) => account.dienste.length)) {
      await takeLogins(ctx, { old, offered, steps, points, notes });
      accounts = accountsOf(harness, open.konto);
    }
  } catch (error) {
    if (taken.length) steps.push(takenWords(old, taken));
    writeMemory(harness, memory);
    points.push(point("konten-register", "fehler", `Die Konten lassen sich nicht lesen: ${error.message}`, `Repariere die Datei und ruf dann auf: ${command("rechner", "anschliessen")}`));
    return result();
  }
  const main = accounts.konten.find((account) => account.slug === accounts.haupt) ?? null;
  // Das genannte Konto ist noch nicht angemeldet: Bis dahin wartet die Angabe.
  if (main && open.konto === main.slug) delete open.konto;

  // Git braucht je Konto mit GitHub Name und E-Mail: Ohne sie nimmt es die Einstellung des Rechners, und Windows öffnet beim Hochladen ein Anmeldefenster.
  let register = accounts.kontenRegister; let oldRegister = null;
  for (const account of accounts.konten) {
    const isMain = account === main;
    const said = (open.gitKonto ?? main?.slug) === account.slug ? { name: open.gitName, email: open.gitEmail } : {};
    if (!account.github && !said.name && !said.email) continue;
    const found = await identityFrom([
      () => said, () => account.git,
      () => { try { return oldIdentity(old, account.slug, account.github); } catch (error) { oldRegister = `Die Konten des alten Harness lassen sich nicht lesen, darum fehlen von dort Name und E-Mail für Git: ${error.message}`; return {}; } },
      // Die Einstellung des Rechners gehört einem Menschen: Sie gilt für das Konto, mit dem er arbeitet, nie für ein zweites oder das eines Agenten.
      () => (isMain && !account.agent ? machineIdentity(ctx) : {}),
      () => (account.github ? githubIdentity(ctx, account.slug) : {}),
    ]);
    const missing = missingIdentity(found);
    if (missing) { if (account.github) points.push(gitPoint(harness, account, missing, isMain)); continue; }
    if (said.name || said.email) for (const key of ["gitKonto", "gitName", "gitEmail"]) delete open[key];
    const git = { ...account.git, name: found.name, email: found.email };
    if (git.name !== account.git.name || git.email !== account.git.email) {
      register = { ...register, konten: { ...register.konten, [account.slug]: { ...register.konten[account.slug], git } } };
      schreibeKontenRegister(accounts.kontenDir, register);
      steps.push(`Git-Angaben für das Konto ${account.slug}: ${git.name}, ${git.email}`);
    }
    account.git = git;
    if (gitconfigSchreiben(cliOrdner(accounts.folder(account.slug), accounts.register.clis.git), git).geaendert && !steps.at(-1)?.startsWith("Git-Angaben")) steps.push(`Git-Einstellung für das Konto ${account.slug} geschrieben`);
    // Ohne diese Datei zöge das Programm gh die Anmeldung in den Tresor des Rechners um.
    ghOrdnerSichern(cliOrdner(accounts.folder(account.slug), accounts.register.clis.gh));
  }

  if (oldRegister) notes.push(oldRegister);

  if (main) {
    try {
      const bound = bind(harness, { konto: main.slug, env: ctx.env });
      if (!bound.ok) points.push(point("nicht-angeschlossen", "fehler", `Das Konto ${main.slug} ließ sich nicht anschließen: ${bound.probleme.join("; ")}`, command("konto", "bind", "--konto", main.slug)));
      else if (bound.aktionen.some((action) => action.art === "geschrieben" && action.text.startsWith("env-Block"))) steps.push(`Anmeldungen angeschlossen: Konto ${main.slug}`);
    } catch (error) { points.push(point("nicht-angeschlossen", "fehler", `Das Konto ${main.slug} ließ sich nicht anschließen: ${error.message}`, command("konto", "bind", "--konto", main.slug))); }
  } else points.push(loginPoint(harness, accounts.konten));

  await profiles(ctx, { accounts, main, offered, open, rootwork: values.rootwork, purpose: harnessPurpose(harness, values.felder), steps, points });
  await settingsOf(ctx, { accounts, main, named, offered, steps, takeRest: () => take(pending(false), main) });
  if (taken.length) steps.push(takenWords(old, taken));
  if (values.fremd.length && old.ort !== "sicherung") notes.push(`Aus dem alten Harness nicht übernommen, weil es dafür hier keine Einstellung gibt: ${values.fremd.join(", ")}.`);

  // Einmal gesagt genügt; beim Umstellen und in „umstellung stand“ steht der Satz ohnehin.
  const ready = elsewhere(old) && !offered.has("satz:ready") ? readyWords(harness, values) : "";
  if (ready) { notes.push(ready); offered.add("satz:ready"); }

  writeMemory(harness, memory);
  return result();
}

/** Ob der Wert, der hier für dieses Feld steht, beim Umstellen oder Einrichten aus dem alten Harness kam. */
export function cameFromOld(harness, feld) {
  const wert = stored(readOwn(harness), feld);
  if (wert === undefined) return false;
  const record = readSwitch(harness);
  return (record?.aktiv === true && record.einstellungen.some((entry) => entry.feld === feld && entry.wert === wert)) || readMemory(harness).angeboten.has(`feld:${feld}`);
}

/**
 * Schließt eine Anmeldung an, die gerade geklappt hat. Rückgabe: was dem Satz darüber anzufügen ist, sonst "". Die Anmeldung selbst bleibt gültig, auch wenn hier etwas scheitert;
 * was fehlt, nennt danach auch die Selbstprüfung mit dem fertigen Befehl.
 */
export async function connectLogin(ctx) {
  try {
    const { punkte } = await connect(ctx);
    const missing = punkte.filter(isError).map((entry) => entry.satz);
    // Die Frage nach dem Zweck kommt nur einmal als Punkt; darum steht sie hier gleich dabei.
    const asked = punkte.filter((entry) => entry.id.startsWith("profil-zweck-")).map((entry) => ` ${entry.satz} Antworte im Reiter „Profile“ oder mit: harness profil zweck ${entry.id.slice("profil-zweck-".length)} firma (oder privat).`).join("");
    return `${missing.length ? ` Noch offen: ${missing.join(" ")} Was zu tun ist, sagt: harness rechner pruefen.` : ""}${asked}`;
  } catch (error) { return ` Das Konto ließ sich noch nicht anschließen: ${error.message} Noch einmal versuchen: harness rechner anschliessen.`; }
}

// Was sich der Harness dazu merkt: `offen` sind Angaben, die noch auf eine Anmeldung warten (ein Name für Git vor der ersten), `angeboten` ist, was er schon einmal eingetragen hat. Nimmt ein Mensch
// davon etwas wieder heraus, kommt es nicht von selbst zurück. `alt` ist der Ordner eines alten Harness, den jemand genannt hat.
function readMemory(harness) {
  const own = readJson(connectFile(harness)) ?? {};
  return { offen: { ...own.offen }, angeboten: new Set(own.angeboten ?? []), alt: own.alt ?? null };
}
function writeMemory(harness, { offen, angeboten, alt }) {
  const next = { offen, angeboten: [...angeboten].sort(), ...(alt ? { alt } : {}) };
  if (Object.keys(offen).length || angeboten.size || alt || isFile(connectFile(harness))) {
    if (JSON.stringify(readJson(connectFile(harness))) !== JSON.stringify(next)) writeJson(connectFile(harness), next);
  }
}
const memoryPoint = (harness, error) => point("anschluss-datei", "fehler", `${connectFile(harness)} lässt sich nicht lesen: ${error.message}. Darum wurde nichts angeschlossen.`, `Lösch diese eine Datei und ruf dann auf: ${ownCommand(harness, ["rechner", "anschliessen"])}`);
const oldPoint = (error) => point("alte-einstellungen", "fehler", error.message, "Repariere die genannte Datei oder benenn sie um; danach wird der Rest übernommen.");
/** Der alte Harness zu diesem; ein früher genannter Ordner, den es nicht mehr gibt, zählt nicht mehr. */
export const oldOf = (harness, memory = readMemory(harness)) => findOld(harness, memory.alt && isOldHarness(memory.alt) ? memory.alt : null);

/** Ob der alte Harness einen eigenen Ordner hat. Liegt er in diesem oder in dessen Sicherung, sind die Anmeldungen schon hier. */
const elsewhere = (old) => ["daneben", "genannt"].includes(old?.ort);
/** Der alte Harness in seinem eigenen Ordner oder null: die Quelle für Anmeldungen. */
export const oldElsewhere = (harness) => { const old = oldOf(harness); return elsewhere(old) ? old : null; };

/** Übernimmt einmal die Anmeldungen des alten Harness als Kopie, damit sich niemand neu anmelden muss. */
async function takeLogins({ harness, env }, { old, offered, steps, points, notes }) {
  let berichte;
  try { berichte = ausAltemHarness(harness, old.ordner); }
  catch (error) { points.push(point("alte-anmeldungen", "fehler", `Die Anmeldungen des alten Harness ließen sich nicht übernehmen: ${error.message}`, ownCommand(harness, ["konto", "uebernehmen"]))); return; }
  const words = uebernommenText(harness, berichte);
  if (words) {
    offered.add("anmeldungen");
    steps.push(`Anmeldungen aus dem alten Harness (${old.ordner}) als Kopie übernommen: ${words}`);
    notes.push(NUR_NOCH_HIER);
    await registerTaken({ harness, env }, berichte);
  }
  for (const { konto, ergebnisse } of berichte) for (const { cli, status, grund } of ergebnisse) {
    if (status === "fehler") points.push(point(`alte-anmeldung-${konto}-${cli}`, "fehler", `Die Anmeldung ${cli} im Konto ${konto} ließ sich nicht aus dem alten Harness übernehmen: ${grund}`, ownCommand(harness, ["konto", "uebernehmen", "--konto", konto, "--clis", cli])));
    if (status === "offen") notes.push(`Aus dem alten Harness nicht übernommen (Konto ${konto}, ${cli}): ${grund}`);
  }
}

/** Ein übernommenes Claude-Konto braucht das Plugin wie ein neu angemeldetes. Was dabei scheitert, steht in install.json und in der Selbstprüfung. */
export async function registerTaken({ harness, env }, berichte) {
  if (readRecord(harness) && berichte.some((bericht) => uebernommen(bericht).includes("claude"))) await registerAccounts(harness, env);
}

/** Was aus dem alten Harness noch zu übernehmen ist: [{ feld, wert }]. Nicht dabei ist, was hier schon gesetzt ist oder schon einmal übernommen wurde. */
function pendingFields(harness, { old, values, offered }) {
  // Liegt der alte Harness im selben Ordner, gehört die Übernahme zum Umstellen (dann nimmt „zurueck“ sie auch wieder zurück); hier zählt nur, was sofort gebraucht wird.
  const here = old && ["hier", "sicherung"].includes(old.ort);
  const own = readOwn(harness);
  // Ein leerer Text heißt überall „nicht gesetzt“.
  return values.felder.filter(({ feld }) => (!here || ["roadmap.adresse", "board.agentenkonto"].includes(feld)) && !offered.has(`feld:${feld}`) && [undefined, ""].includes(stored(own, feld)));
}
const pendingPoint = (harness, { feld, wert }) => point(`alt-${feld.replaceAll(".", "-")}`, "hinweis", `Im alten Harness war „${feld}“ auf ${quoted(wert)} gestellt. Das stellt nur ein Mensch ein, darum gilt es hier noch nicht.`,
  ownCommand(harness, ["einstellung", "setzen", "--feld", feld, "--wert", quoted(wert)]));

/** Für die Selbstprüfung, ohne etwas zu ändern: { old, punkte } mit den Einstellungen des alten Harness, die noch auf einen Menschen warten, und jeder Datei, die sich nicht lesen lässt. */
export function pendingOld(harness) {
  let memory;
  try { memory = readMemory(harness); } catch (error) { return { old: null, punkte: [memoryPoint(harness, error)] }; }
  let old = null;
  try {
    old = oldOf(harness, memory);
    return { old, punkte: old ? pendingFields(harness, { old, values: readOld(old, harness), offered: memory.angeboten }).map((entry) => pendingPoint(harness, entry)) : [] };
  } catch (error) { return { old, punkte: [oldPoint(error)] }; }
}

export const missingIdentity = (git) => [git?.name ? null : "Name", git?.email ? null : "E-Mail"].filter(Boolean).join(" und ");
export const gitPoint = (harness, { slug }, missing, isMain) => point(`git-name-${slug}`, "fehler", `Git hat für das Konto ${slug} noch keinen Eintrag für ${missing}. Bis dahin kann Windows beim Hochladen ein Anmeldefenster öffnen.`,
  ownCommand(harness, ["rechner", "anschliessen", ...(isMain ? [] : ["--git-konto", slug]), "--git-name", "<Name>", "--git-email", "<Adresse>"]));

/** Noch niemand ist angemeldet, mit dem Sitzungen arbeiten könnten. */
export function loginPoint(harness, konten) {
  const agents = konten.filter((account) => account.agent && account.dienste.length).map((account) => account.slug);
  return point("anmeldung-fehlt", "fehler", agents.length ? `Angemeldet ist nur ein Konto für Agenten (${agents.join(", ")}). Es fehlt deine eigene Anmeldung.` : "In diesem Harness ist noch niemand angemeldet.",
    `Melde dich im Fenster des Harness unter „Profile“ an oder mit: ${ownCommand(harness, ["konto", "login", "github", "--konto", "person"])}`);
}

/** Je Menschen-Konto ein Zugangs-Profil, auf einem Firmenrechner ohne Menschen eins für den Agenten; vorhandene bekommen nur dazu, was in ihrem Konto angemeldet ist und noch fehlt. */
async function profiles(ctx, { accounts, main, offered, open, rootwork, purpose, steps, points }) {
  const { harness } = ctx;
  const own = readOwn(harness);
  const list = structuredClone(own.profile ?? []);
  const known = new Set(list.flatMap(accountsIn));
  const labels = Object.fromEntries(accounts.dienste.map((service) => [service.id, service.name]));
  for (const profile of list) profile.dienste ??= {};
  const usable = accounts.konten.filter((account) => (!account.agent || account === main) && account.dienste.length);
  const made = [];
  for (const account of usable) {
    const key = `konto:${account.slug}`;
    if (!known.has(account.slug) && !offered.has(key)) {
      let id = account.slug;
      for (let n = 2; list.some((profile) => profile.id === id); n += 1) id = `${account.slug}-${n}`;
      const profile = { id, name: upper(account.slug), dienste: Object.fromEntries(account.dienste.map((service) => [service, { konto: account.slug }])) };
      list.push(profile);
      made.push({ profile, account });
    }
    offered.add(key);
  }
  // Erst jetzt die Namen: Ein neues Profil heißt gleich richtig, und ein früher vom Harness vergebener wird berichtigt.
  const named = nameProfiles(list, { konten: accounts.konten, main, purpose });
  for (const { profile, account } of made) steps.push(`Zugangs-Profil „${profile.name}“ angelegt: ${account.dienste.map((service) => labels[service]).join(", ")}`);
  for (const [profile, before] of named.renamed) if (!made.some((entry) => entry.profile === profile)) steps.push(`Zugangs-Profil „${before}“ heißt jetzt „${profile.name}“`);
  for (const profile of named.open) {
    if (offered.has(`zweck:${profile.id}`)) continue;
    offered.add(`zweck:${profile.id}`);
    points.push(point(`profil-zweck-${profile.id}`, "hinweis", `Ist das Zugangs-Profil „${profile.name}“ für die Firma oder privat? Davon hängt ab, wie es heißt.`, ownCommand(harness, ["profil", "zweck", profile.id, "<firma|privat>"])));
  }
  for (const account of usable) {
    // Ein Profil, das mehrere Konten mischt, hat jemand mit Bedacht zusammengestellt; dort wird nichts ergänzt.
    const mine = list.filter((entry) => { const names = accountsIn(entry); return names.length === 1 && names[0] === account.slug; });
    const zweck = account === main ? purpose : null;
    // Von selbst kommt eine Anmeldung nur in ein Profil, dessen Zweck passt; ist ihrer unbekannt und nennen die Profile verschiedene, in keines.
    const mixed = new Set(mine.map(purposeOf).filter(Boolean)).size > 1;
    for (const profile of mine.filter((entry) => !purposeOf(entry) || (zweck ? purposeOf(entry) === zweck : !mixed))) for (const service of account.dienste) {
      const once = `dienst:${profile.id}:${service}`;
      if (!offered.has(once) && !profile.dienste[service]?.konto) { profile.dienste[service] = { konto: account.slug }; steps.push(`Zugangs-Profil „${profile.name}“ ergänzt: ${labels[service]}`); }
      offered.add(once);
    }
  }
  let chosen = own.harness?.profil ?? null;
  if (!list.some((profile) => profile.id === chosen)) {
    chosen = (list.find((profile) => main && Object.values(profile.dienste ?? {}).some((entry) => entry?.konto === main.slug)) ?? (list.length === 1 ? list[0] : null))?.id ?? null;
    if (chosen) steps.push(`Das Zugangs-Profil „${list.find((profile) => profile.id === chosen).name}“ gilt jetzt überall, wo Projekt und Sitzung kein anderes wählen`);
  }
  const active = list.find((profile) => profile.id === chosen);
  // Eine genannte Adresse gilt immer, die des alten Harness nur, solange keine da ist und nur einmal.
  const address = open.rootwork ?? (offered.has("rootwork") ? null : rootwork);
  if (active && address) {
    if (open.rootwork ? active.dienste?.rootwork?.adresse !== address : !active.dienste?.rootwork?.adresse) {
      active.dienste = { ...active.dienste, rootwork: { adresse: address } };
      steps.push(`Adresse von Rootwork eingetragen: ${address}`);
    }
    delete open.rootwork;
    offered.add("rootwork");
  }
  if (JSON.stringify(list) !== JSON.stringify(own.profile ?? []) || chosen !== (own.harness?.profil ?? null)) {
    await updateOwn(harness, (next) => { next.profile = list; if (chosen) next.harness = { ...next.harness, profil: chosen }; });
  }
}

const takenWords = (old, taken) => `Aus dem alten Harness (${old.ordner}) übernommen: ${taken.join(", ")}`;

/** Setzt diese Einstellungen des alten Harness. Was nur ein Mensch stellt, wird in einer Sitzung von Claude zum offenen Punkt. */
async function takeOld({ harness, person }, fields, { main, offered, taken, points, notes }) {
  for (const { feld, wert } of fields) {
    // Das Agentenkonto darf nie das Konto des Menschen sein.
    if (feld === "board.agentenkonto" && same(wert, main?.github)) continue;
    if (fieldOf(feld, "profil")?.person && !person) { points.push(pendingPoint(harness, { feld, wert })); continue; }
    try { await setField(harness, { ebene: "profil", feld, wert, alle: true }); taken.push(feld); offered.add(`feld:${feld}`); }
    catch (error) { notes.push(`Die Einstellung „${feld}“ des alten Harness ließ sich nicht übernehmen: ${error.message}`); }
  }
}

/** Roadmap-Adresse, Agentenkonto und die übrigen Einstellungen des alten Harness (`takeRest`); eine genannte Angabe geht vor. */
async function settingsOf(ctx, { accounts, main, named, offered, steps, takeRest }) {
  const { harness } = ctx;
  // Eine Kennung je Einstellung, gleich woher der Wert kam: Was ein Mensch danach leert, bleibt leer.
  const set = async (feld, wert, words) => { await setField(harness, { ebene: "profil", feld, wert }); offered.add(`feld:${feld}`); steps.push(words); };
  if (named.roadmap && stored(readOwn(harness), "roadmap.adresse") !== named.roadmap) await set("roadmap.adresse", named.roadmap, `Adresse der Roadmap eingetragen: ${named.roadmap}`);
  if (named.agentenkonto && stored(readOwn(harness), "board.agentenkonto") !== named.agentenkonto) await set("board.agentenkonto", named.agentenkonto, `Agentenkonto eingetragen: ${named.agentenkonto}`);

  await takeRest();

  const agent = accounts.konten.find((account) => account.agent && account.github && !same(account.github, main?.github));
  if (agent && !stored(readOwn(harness), "board.agentenkonto") && !offered.has("feld:board.agentenkonto")) await set("board.agentenkonto", agent.github, `Agentenkonto eingetragen: ${agent.github}`);
}
