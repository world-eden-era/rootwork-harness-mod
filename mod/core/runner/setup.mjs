// „harness runner einrichten“: bringt einen Firmenrechner so weit, wie es ohne Mensch geht, und sagt für den Rest, wer was tut. Jeder Aufruf macht da weiter, wo der vorige aufgehört hat;
// was schon stimmt, bleibt. Die Aufgabe entsteht ausgeschaltet. Kennungen und Zustände der Schritte liest der Rootwork-Installer, sie heißen darum wie im früheren Harness.
import fs from "node:fs";
import path from "node:path";
import { ghBenutzerLesen } from "../accounts/env.mjs";
import { normalizeRemote } from "../guards/release.mjs";
import { comparable, isDirectory, readJson, writeJson } from "../lib/files.mjs";
import { done, HarnessError } from "../lib/result.mjs";
import { projectDir, terminalCommand } from "../lib/root.mjs";
import { setField, updateOwn, value } from "../lib/settings.mjs";
import { registerProject } from "../projects/commands.mjs";
import { commands as software } from "../software/commands.mjs";
import { register } from "../update/claude.mjs";
import { installFile } from "../update/place.mjs";
import { checkBoard, configFile, missingPrograms } from "./board.mjs";
import { accountEnvironment, githubIdentity } from "./environment.mjs";
import { foreignProfile, githubLogin, inspect, namesOther, skipped, step } from "./inspect.mjs";
import { lastLine, outside } from "./outside.mjs";
import { accountFor, accountPlace, filesOf, projectOf, readHost, wishOf } from "./place.mjs";
import { NOT_WINDOWS, placeTask, taskState } from "./task.mjs";

const STEPS = ["profil", "projekt", "projekt-programme", "board-konfig", "voraussetzungen", "pruefung", "host-datei", "aufgabe", "anmeldung-gh", "anmeldung-claude", "lesetoken"];
const NEEDS_PROJECT = new Set(["projekt-programme", "board-konfig", "pruefung"]);

const git = (job, args, timeoutMs = 60000) => job.out.run("git", args, { env: job.env, timeoutMs });

/** Das Projekt unter user-projects/<Repo>: ein vorhandener Klon bleibt unberührt, ein fehlender wird mit der Anmeldung des Agenten geholt. */
async function placeProject(job) {
  const { ctx, out, dir, wish, github } = job;
  const address = `https://github.com/${wish.repo.org}/${wish.repo.name}`;
  if (comparable(projectDir(ctx.harness, ctx.settings, wish.repo.name)) !== comparable(dir)) return step("fehler", `Das Projekt ${wish.repo.name} ist im Harness mit einem anderen Ordner eingetragen. Der Agent arbeitet nur in ${dir}; trag das Projekt zuerst aus.`);
  const there = isDirectory(dir);
  if (fs.existsSync(dir) && !there) return step("fehler", `${dir} ist eine Datei und kein Ordner. Es wurde nichts geändert.`);
  if (there && fs.readdirSync(dir).length) {
    if (!fs.existsSync(path.join(dir, ".git"))) return step("fehler", `${dir} ist nicht leer und kein Git-Projekt. Der Ordner wurde nicht angefasst.`);
    const origin = await git(job, ["-C", dir, "config", "--get", "remote.origin.url"]);
    if (origin.code !== 0 || normalizeRemote(origin.stdout) !== normalizeRemote(address)) return step("fehler", `${dir} gehört ${origin.code === 0 ? `zu ${normalizeRemote(origin.stdout)}` : "zu keinem Repo auf GitHub"}, erwartet wird ${wish.repo.org}/${wish.repo.name}. Der Ordner wurde nicht angefasst.`);
    return catchUp(job);
  }
  if (!github.richtig) return step("wartet", "Das Projekt wird geholt, sobald der Agent bei GitHub angemeldet ist.");
  out.note(`klone ${wish.repo.org}/${wish.repo.name} …`);
  // Daneben holen und dann umbenennen: Bricht das Holen ab, liegt nie ein halbes Projekt am Platz.
  const beside = path.join(path.dirname(dir), `.neu-${wish.repo.name}`);
  const remove = (folder) => fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
  remove(beside);
  const cloned = await git(job, ["clone", "--quiet", "--branch", wish.zweig, "--", `${address}.git`, beside], value(ctx.settings, "runner.klonenMinuten") * 60000);
  if (cloned.code !== 0) {
    remove(beside);
    return step("fehler", `${wish.repo.org}/${wish.repo.name} ließ sich nicht holen: ${lastLine(cloned)}. Das Konto des Agenten braucht Zugriff auf das Repo, und den Zweig ${wish.zweig} muss es geben.`);
  }
  if (there) fs.rmdirSync(dir);
  fs.renameSync(beside, dir);
  return step("neu", `Das Projekt liegt in ${dir}.`);
}

/** Fehlt in einem vorhandenen Klon, was der Agent braucht, liegt es vielleicht schon auf GitHub. Nur vorwärts und nur auf dem richtigen Zweig; eigene Änderungen gehen nie verloren. */
async function catchUp(job) {
  const { dir, wish } = job;
  const found = checkBoard(dir, wish.board);
  if (!missingPrograms(dir).length && !found.fehlt && !found.probleme.length) return step("vorhanden", `Das Projekt liegt schon in ${dir}.`);
  const branch = (await git(job, ["-C", dir, "rev-parse", "--abbrev-ref", "HEAD"])).stdout.trim();
  if (branch !== wish.zweig) return found.fehlt ? step("fehler", `${dir} steht auf dem Zweig ${branch || "unbekannt"} statt auf ${wish.zweig}, und dort fehlt die Board-Datei. Der Ordner wurde nicht geändert.`) : step("vorhanden", `Das Projekt liegt schon in ${dir}, auf dem Zweig ${branch}.`);
  if (!job.github.richtig) return step("vorhanden", `Das Projekt liegt schon in ${dir}.`);
  const pulled = await git(job, ["-C", dir, "pull", "--ff-only", "--quiet"], value(job.ctx.settings, "runner.klonenMinuten") * 60000);
  return step("vorhanden", pulled.code === 0 ? `Das Projekt liegt schon in ${dir} und ist auf dem Stand von GitHub.` : `Das Projekt liegt schon in ${dir}. Auf den Stand von GitHub bringen ließ es sich nicht: ${lastLine(pulled)}`);
}

/**
 * Sorgt dafür, dass in den Sitzungen des Projekts kein fremdes Konto gilt. Kommt ein solches Profil von der Ebene Profil, bekommt das Projekt ein eigenes mit denselben Einstellungen, das nur das Konto des Agenten nennt;
 * was jemand am Projekt selbst gewählt hat, bleibt und ist dann ein Fehler.
 */
async function placeProfile(job) {
  const { ctx, wish, slug } = job;
  const repo = wish.repo.name;
  const foreign = foreignProfile(ctx, repo, slug);
  if (!foreign) return step("ok", `Im Projekt gilt nur das Konto ${slug}.`);
  if (ctx.settings.projekte[repo]?.profil) return step("fehler", `Am Projekt ${repo} ist das Zugangs-Profil „${foreign.name}“ gewählt, und das nennt ein anderes Konto als ${slug}. Wähle dort ein anderes Profil.`);
  const mine = (profile) => ["github", "claude"].every((service) => profile.dienste?.[service]?.konto === slug) && !namesOther(profile, slug);
  let chosen = ctx.settings.profile.find(mine);
  await updateOwn(ctx.harness, (own) => {
    if (!chosen) {
      own.profile ??= [];
      const free = (n) => !own.profile.some(({ id }) => id === `agent-${slug}${n}`);
      const end = free("") ? "" : `-${Array.from({ length: own.profile.length + 1 }, (_, n) => n + 2).find((n) => free(`-${n}`))}`;
      // Es ersetzt das bisher geltende Profil nur beim Konto: Was dort eingestellt ist, bleibt für das Projekt.
      const before = own.profile.find((profile) => profile.id === foreign.id)?.werte;
      chosen = { id: `agent-${slug}${end}`, name: `Agent (${slug})${end.replace("-", " ")}`, dienste: { github: { konto: slug }, claude: { konto: slug } }, ...(before ? { werte: structuredClone(before) } : {}) };
      own.profile.push(chosen);
    }
    ((own.projekte ??= {})[repo] ??= {}).profil = chosen.id;
  });
  ctx.reload();
  return step("ok", `Im Projekt gilt jetzt das Zugangs-Profil „${chosen.name}“ mit dem Konto ${slug}.`);
}

/** Der Name des Agenten auf den Karten ist sein GitHub-Konto; steht noch keiner fest, ist es das angemeldete. */
async function placeAgent({ ctx, out, env, place }) {
  if (value(ctx.settings, "board.agentenkonto")) return;
  const login = ghBenutzerLesen(place.gh) ?? (await githubIdentity(out, env)).login;
  await setField(ctx.harness, { ebene: "profil", feld: "board.agentenkonto", wert: login });
  ctx.reload();
}

/** Trägt den Harness bei Claude auch für das Konto des Agenten ein; es entsteht meist erst nach dem Einrichten des Harness. Ohne das liefen die Arbeiter ohne seine Regeln und Sperren. */
async function placePlugin({ ctx, place }) {
  const record = readJson(installFile(ctx.harness));
  if (!record || !isDirectory(place.claude) || record.claude?.some((dir) => comparable(dir) === comparable(place.claude))) return;
  await register(ctx.harness, ctx.env, place.claude);
  writeJson(installFile(ctx.harness), { ...record, claude: [...record.claude ?? [], place.claude] });
}

/** super-board im Projekt auf dieses Konto einstellen, mit dem vorhandenen Befehl. Das Konto dieses Rechners ist hier das des Agenten; mit dem eines Menschen vergleicht er es darum nicht. */
const placeSuperBoard = ({ ctx, wish }) => software.einrichten.run(Object.create(ctx, { gh: { value: async () => "" } }), { projekt: wish.repo.name });

/** Die Host-Datei: neu, ergänzt um ein weiteres Konto oder unverändert. Was schon anders darin steht, ändert nur ein Mensch (entfernen und neu einrichten). */
function placeHost({ ctx, wish, slug, host }) {
  const wanted = { version: 1, board: wish.board, projekt: wish.repo.name, zweig: wish.zweig, grenzenUrl: wish.grenzenUrl };
  if (!host) {
    writeJson(filesOf(ctx.harness, wish.board).host, { ...wanted, konten: { [wish.konto]: slug } });
    return step("neu", "Die Einrichtung dieses Rechners ist gespeichert.");
  }
  const other = Object.keys(wanted).filter((key) => host[key] !== wanted[key]);
  if (other.length) return step("fehler", `Das Board ${wish.board} ist auf diesem Rechner schon anders eingerichtet (${other.map((key) => `${key}: ${host[key]}`).join(", ")}). Entferne es zuerst: ${terminalCommand(["runner", "entfernen", "--board", wish.board])}`);
  if (host.konten[wish.konto]) return step("vorhanden", "Die Einrichtung dieses Rechners ist schon gespeichert.");
  writeJson(filesOf(ctx.harness, wish.board).host, { ...host, konten: { ...host.konten, [wish.konto]: slug } });
  return step("ergaenzt", `Das Konto „${wish.konto}“ ist dazugekommen.`);
}

const TASK = { neu: "Die geplante Aufgabe ist angelegt und ausgeschaltet.", vorhanden: "Die geplante Aufgabe ist schon da.", repariert: "Die geplante Aufgabe war veraltet und stimmt wieder; ein- oder ausgeschaltet ist sie wie vorher." };

/** Was noch zu tun ist und von wem: „Owner“ ist der Mensch, „Installer“ der Rootwork-Installer, „Projekt“ wer das Repo pflegt. */
function openPoints({ ctx, wish, slug, steps, on, place, github }) {
  const { board, repo } = wish;
  const agent = value(ctx.settings, "board.agentenkonto");
  const point = (id, wer, was, grund, { befehl = null, adresse = null } = {}) => ({ id, wer, was, befehl, adresse, grund });
  const isOpen = (id) => steps[id].status === "offen";
  return [
    isOpen("anmeldung-gh") && point("anmeldung-gh", "Owner", "Den Agenten bei GitHub anmelden, mit seinem eigenen Konto", steps["anmeldung-gh"].text, { befehl: terminalCommand(["konto", "login", "github", "--konto", slug, ...(github.da ? ["--ersetzen", "--erwartet-login", agent] : [])]), adresse: "https://github.com/login/device" }),
    isOpen("anmeldung-claude") && point("anmeldung-claude", "Owner", "Den Agenten bei Claude anmelden, mit dem Abo, das in Rootwork steht", steps["anmeldung-claude"].text, { befehl: terminalCommand(["konto", "login", "claude", "--konto", slug]) }),
    isOpen("voraussetzungen") && point("setup/werkzeuge", "Installer", "Die fehlenden Programme anlegen", steps.voraussetzungen.text, { befehl: terminalCommand(["runner", "werkzeuge"]) }),
    isOpen("projekt-programme") && point("projekt-programme", "Projekt", `super-board im Repo ${repo.name} einrichten und einchecken`, steps["projekt-programme"].text, { befehl: terminalCommand(["software", "einrichten", "--projekt", repo.name]) }),
    isOpen("board-konfig") && point("board-konfig", "Projekt", `Die Board-Datei im Repo ${repo.name} anlegen (/super-board onboard) und einchecken`, steps["board-konfig"].text),
    isOpen("lesetoken") && point("lesetoken", "Installer", "Das Lesetoken von Rootwork ablegen", `Ohne die Datei ${place.tokenFile} bekommt der Agent keine Grenzen und startet nicht.`),
    steps.aufgabe.status === "nicht-windows" && point("aufgabe-cron", "Owner", "Den Agenten auf einem Windows-Rechner einrichten", NOT_WINDOWS),
    !on && steps.aufgabe.status !== "nicht-windows" && point("rootwork-eintrag", "Owner", `In Rootwork für das Board ${board} das Konto „${wish.konto}“ aktiv schalten, mit Anmeldung und Schwelle`, "Der Agent holt sich seine Grenzen bei jedem Start aus Rootwork; ohne sie startet er nicht."),
    !on && steps.aufgabe.status !== "nicht-windows" && point("einschalten", "Owner", "Den Agenten einschalten", "Er schaltet sich nie von selbst ein.", { befehl: terminalCommand(["runner", "einschalten", "--board", board]) }),
  ].filter(Boolean);
}

export async function setUp(ctx, args) {
  const out = outside(ctx);
  const wish = wishOf(args);
  const steps = Object.fromEntries(STEPS.map((id) => [id, skipped()]));
  // Ein Schritt, der scheitert, hält die anderen nicht auf: Am Ende steht bei jedem, was mit ihm ist.
  const attempt = async (id, action) => {
    try { const result = await action(); if (result) steps[id] = result; return true; }
    catch (error) { steps[id] = step("fehler", error.message); return false; }
  };

  let host = null;
  const hostReadable = await attempt("host-datei", () => { host = readHost(ctx.harness, wish.board); });
  const slug = accountFor(ctx.harness, wish.konto, host);
  const place = accountPlace(ctx.harness, slug);
  const env = accountEnvironment(ctx, out, slug);
  const job = { ctx, out, wish, slug, place, env, host, steps, dir: projectOf(ctx.harness, { projekt: wish.repo.name }), github: githubLogin(ctx, place) };

  await attempt("projekt", () => placeProject(job));
  let set = ["neu", "vorhanden"].includes(steps.projekt.status);
  if (set) {
    set = await attempt("projekt", async () => { await registerProject(ctx, wish.repo.name); ctx.reload(); });
    await attempt("profil", () => placeProfile(job));
  }
  // Zuerst handeln, dann nachsehen: Was der Blick danach findet, ist der Stand, der gilt. Was beim Handeln scheiterte, geht vor.
  const failed = {};
  const act = async (id, action) => { try { await action(); } catch (error) { failed[id] = step("fehler", error.message); } };
  if (set && job.github.richtig) await act("pruefung", () => placeAgent(job));
  await act("pruefung", () => placePlugin(job));
  if (set && !missingPrograms(job.dir).length) await act("projekt-programme", () => placeSuperBoard(job));
  const seen = await inspect(ctx, out, { board: wish.board, repo: wish.repo.name, slug });
  for (const [id, found] of Object.entries(seen.steps)) if (set || !NEEDS_PROJECT.has(id)) steps[id] = found;
  Object.assign(steps, failed);

  if (set && hostReadable) await attempt("host-datei", () => placeHost(job));
  let on = false;
  if (out.platform !== "win32") steps.aufgabe = step("nicht-windows", NOT_WINDOWS);
  else if (["neu", "vorhanden", "ergaenzt"].includes(steps["host-datei"].status)) {
    await attempt("aufgabe", async () => {
      if (!seen.config) { on = (await taskState(ctx, out, wish.board)).an; return step("wartet", `Die geplante Aufgabe entsteht, sobald ${path.basename(configFile(job.dir, wish.board))} im Projekt liegt: Darin steht, wie oft der Agent nachsieht.`); }
      const placed = await placeTask(ctx, out, wish.board, seen.config);
      on = placed.an;
      return step(placed.ergebnis, TASK[placed.ergebnis]);
    });
  }
  return report(job, on);
}

function report(job, on) {
  const { ctx, wish, slug, steps, place, dir, out } = job;
  const offen = openPoints({ ...job, on });
  const errors = STEPS.filter((id) => steps[id].status === "fehler").map((id) => steps[id].text);
  const ergebnis = errors.length ? "fehler" : steps.projekt.status === "wartet" ? "nicht_angemeldet" : offen.length ? "offen" : "fertig";
  const daten = {
    ergebnis, board: wish.board, konto: slug,
    aufgabe: out.platform !== "win32" ? "nicht-windows" : on ? "eingeschaltet" : ["neu", "vorhanden", "repariert"].includes(steps.aufgabe.status) ? "ausgeschaltet" : "keine",
    schritte: STEPS.map((id) => ({ id, ...steps[id] })), offen,
    pfade: { harness: ctx.harness, hostDatei: filesOf(ctx.harness, wish.board).host, projekt: dir, lesetokenDatei: place.tokenFile, ghDir: place.gh, claudeDir: place.claude },
  };
  if (errors.length) throw new HarnessError(`Der Agent für das Board ${wish.board} ließ sich nicht fertig einrichten. ${errors.join(" ")}`, "EINRICHTEN", daten);
  const satz = {
    nicht_angemeldet: `Für das Board ${wish.board} ist der Agent noch nicht bei GitHub angemeldet. Danach geht es mit demselben Befehl weiter.`,
    offen: `Für das Board ${wish.board} ist eingerichtet, was ohne dich geht. Noch offen: ${offen.map(({ was }) => was).join("; ")}.`,
    fertig: `Der Agent für das Board ${wish.board} ist eingerichtet und eingeschaltet.`,
  }[ergebnis];
  return { ...done(satz, daten), text: [...daten.schritte.map(({ id, status, text }) => `${id}: ${status}. ${text}`), ...offen.filter(({ befehl }) => befehl).map(({ was, befehl }) => `${was}: ${befehl}`)].join("\n") };
}
