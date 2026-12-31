// Ob auf diesem Rechner alles da ist, damit der Agent arbeiten kann. Ändert nichts; Einrichten, Einschalten, Stand und Lauf fragen dieselben Prüfungen, damit sie sich nie widersprechen.
import path from "node:path";
import { belegPruefen, ghBenutzerLesen } from "../accounts/env.mjs";
import { isDirectory, isFile } from "../lib/files.mjs";
import { projectsDir, terminalCommand } from "../lib/root.mjs";
import { effective, value } from "../lib/settings.mjs";
import { profileFor } from "../profiles/index.mjs";
import { bashProgram } from "../software/super-board.mjs";
import { checkBoard, missingPrograms as missingSuperBoard } from "./board.mjs";
import { boardValues } from "../software/local.mjs";
import { accountPlace } from "./place.mjs";
import { freshEnvironment, missingPrograms } from "./tools.mjs";

const SKIPPED = "nicht geprüft, ein Schritt davor ist noch nicht fertig";
export const step = (status, text) => ({ status, text });
export const skipped = () => step("uebersprungen", SKIPPED);

export const namesOther = (profile, slug) => Object.values(profile?.dienste ?? {}).some((service) => service?.konto && service.konto !== slug);
/**
 * Das Zugangs-Profil, das in den Sitzungen dieses Projekts ein fremdes Konto gelten ließe, oder null. Ein Profil setzt beim Start jeder Sitzung seine Konten, auch bei den Arbeitern von
 * super-board: Der Agent schriebe dann unter dem Namen eines Menschen.
 */
export function foreignProfile(ctx, repo, slug) {
  const profile = profileFor(ctx, { projekt: repo });
  return namesOther(profile, slug) ? profile : null;
}

/** Was einem Lauf im Weg steht, soweit es sich ohne Netz sagen lässt, als Sätze. */
export function obstacles(ctx, { repo, slug }) {
  const found = [];
  if (!bashProgram(ctx.env)) found.push("Auf diesem Rechner fehlt Git für Windows.");
  if (!value(ctx.settings, "board.agentenkonto")) found.push(`Es steht nicht fest, wie der Agent auf GitHub heißt: ${terminalCommand(["einstellung", "setzen", "--feld", "board.agentenkonto", "--wert", "<GitHub-Name>"])}`);
  const profile = foreignProfile(ctx, repo, slug);
  if (profile) found.push(`Im Projekt ${repo} gilt das Zugangs-Profil „${profile.name}“, und das nennt ein anderes Konto als ${slug}. Wähle für das Projekt ein Profil, das nur dieses Konto nennt.`);
  return found;
}

/** Ob der Agent in diesem Projekt seine Zweige hochladen darf; ohne das bliebe jede Karte bei ihm liegen. */
export const mayUpload = (ctx, repo) => effective(ctx.settings, { projekt: repo }, "zweigeHochladen").wert === true;

const logged = (cli, folder) => belegPruefen(cli, folder).angemeldet === true;

/** Wer im Konto bei GitHub angemeldet ist: { da, name, richtig }. Richtig ist nur das eingestellte Agentenkonto; steht noch keins fest, wird es das angemeldete. */
export function githubLogin(ctx, place) {
  const da = logged("gh", place.gh);
  const name = da ? ghBenutzerLesen(place.gh) : null;
  const agent = value(ctx.settings, "board.agentenkonto");
  return { da, name, richtig: da && (!name || !agent || name.toLowerCase() === agent.toLowerCase()) };
}

/** Die Schritte, die sich ansehen lassen: { "projekt-programme": { status, text }, … }. */
export async function inspect(ctx, out, { board, repo, slug }) {
  const dir = path.join(projectsDir(ctx.harness), repo);
  const place = accountPlace(ctx.harness, slug);
  const there = isDirectory(path.join(dir, ".git"));
  const steps = {};

  const missing = there ? missingSuperBoard(dir) : [];
  steps["projekt-programme"] = !there ? skipped() : missing.length ? step("offen", `Im Repo ${repo} ist super-board nicht vollständig eingecheckt; es fehlt ${missing.join(", ")}.`) : step("ok", "super-board liegt im Projekt.");

  const file = `.claude/super-board/configs/${board}.json`;
  const found = there ? checkBoard(dir, board, { direkt: effective(ctx.settings, { projekt: repo }, "nachMain").wert === true, werte: boardValues(ctx.settings, { projekt: repo }) }) : null;
  steps["board-konfig"] = !there ? skipped() : found.fehlt ? step("offen", `Im Repo ${repo} fehlt die Board-Datei ${file}.`)
    : found.probleme.length ? step("fehler", `Die Board-Datei ${file} passt nicht. ${found.probleme.join(" ")}`) : step("ok", ["Die Board-Datei passt.", ...found.hinweise].join(" "));

  const programs = out.platform === "win32" ? await missingPrograms(ctx, out, await freshEnvironment(ctx, out)) : [];
  steps.voraussetzungen = out.platform !== "win32" ? step("nicht-windows", "Geprüft wird das nur unter Windows; hier kommen python3, jq und pgrep aus der Paketverwaltung.")
    : programs.length ? step("offen", `Es fehlt: ${programs.join(", ")}.`) : step("ok", "python3, jq und pgrep laufen.");

  const github = githubLogin(ctx, place);
  const inTheWay = there && github.richtig ? obstacles(ctx, { repo, slug }) : null;
  steps.pruefung = !inTheWay ? skipped() : inTheWay.length ? step("fehler", inTheWay.join(" ")) : step("ok", `Der Agent arbeitet als ${value(ctx.settings, "board.agentenkonto")}, nur mit den Zugängen des Kontos ${slug}.`);

  steps["anmeldung-gh"] = github.richtig ? step("angemeldet", `${github.name ?? "Ein Konto"} ist bei GitHub angemeldet.`)
    : step("offen", github.da ? `Im Konto ${slug} ist bei GitHub ${github.name} angemeldet, der Agent heißt aber ${value(ctx.settings, "board.agentenkonto")}.` : `Im Konto ${slug} ist niemand bei GitHub angemeldet.`);
  steps["anmeldung-claude"] = logged("claude", place.claude) ? step("angemeldet", "Bei Claude ist jemand angemeldet; ob es das richtige Abo ist, prüft jeder Lauf.") : step("offen", `Im Konto ${slug} ist niemand bei Claude angemeldet.`);
  steps.lesetoken = isFile(place.tokenFile) ? step("vorhanden", "Das Lesetoken von Rootwork liegt bereit.") : step("offen", `Das Lesetoken von Rootwork fehlt noch (${place.tokenFile}).`);
  return { steps, config: found?.config ?? null, place, dir };
}

const GOOD = new Set(["ok", "angemeldet", "vorhanden"]);
/** Warum der Agent noch nicht starten kann, als Sätze. */
export const unfinished = (steps) => Object.values(steps).filter(({ status }) => !GOOD.has(status)).map(({ text }) => text);
