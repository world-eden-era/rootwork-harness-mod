// Bereich „runner“: Auf einem Firmenrechner arbeitet ein Agent ohne offene Sitzung die Karten eines Boards ab. Eine geplante Aufgabe ruft in festen Abständen „lauf“ auf. Ein- und Ausschalten
// ist immer ein eigener Schritt: Einrichten legt die Aufgabe ausgeschaltet an, einschalten darf nur ein Mensch (oder der Installer nach seinem Haken).
import fs from "node:fs";
import { BOARD_WAYS, WAY_NAMES } from "../lib/defaults.mjs";
import { done, HarnessError } from "../lib/result.mjs";
import { terminalCommand } from "../lib/root.mjs";
import { effective, setField } from "../lib/settings.mjs";
import { inspect, unfinished } from "./inspect.mjs";
import { outside } from "./outside.mjs";
import { boardOf, filesOf, knownBoards, requireHost } from "./place.mjs";
import { inWords, readState, runBoard, running } from "./run.mjs";
import { setUp } from "./setup.mjs";
import { NOT_WINDOWS, placeTask, removeTask, switchTask, taskState } from "./task.mjs";
import { setUpTools } from "./tools.mjs";

const slugOf = (host) => Object.values(host.konten)[0];

/** Was am Projekt gelten muss, damit der Agent arbeiten darf. Wer ihn einschaltet, erlaubt es damit; ein ausdrückliches Nein am Projekt bleibt ein Nein. */
async function allow(ctx, repo) {
  const command = (feld, wert) => terminalCommand(["einstellung", "setzen", "--feld", feld, "--wert", wert, "--projekt", repo]);
  const wanted = [
    { feld: "zweigeHochladen", wert: true, good: (now) => now === true, satz: `Im Projekt ${repo} darf er je Karte einen eigenen Zweig hochladen, nie main.`,
      no: () => `„Zweige hochladen“ ist im Projekt ${repo} ausgeschaltet, dann bliebe jede Karte beim Agenten liegen. Erlauben: ${command("zweigeHochladen", "ja")}` },
    { feld: "arbeitsweg", wert: "software", good: (now) => BOARD_WAYS.includes(now), satz: `Im Projekt ${repo} gilt ab jetzt der Software-Weg.`,
      no: (now) => `Im Projekt ${repo} ist der Arbeitsweg „${WAY_NAMES[now]}“ gewählt, auf dem arbeiten keine Agenten ein Board ab. Ändern: ${command("arbeitsweg", "software")}` },
  ];
  wanted.push({ feld: "laufart", wert: "claude-p", good: (now) => now === "claude-p", satz: `Im Projekt ${repo} läuft super-board ab jetzt ohne Sitzung (Laufart claude-p).`,
    no: (now) => `Im Projekt ${repo} ist die Laufart „${now}“ gewählt, der Agent arbeitet aber ohne Sitzung. Ändern: ${command("laufart", "claude-p")}` });
  const open = wanted.filter(({ feld, good }) => !good(effective(ctx.settings, { projekt: repo }, feld).wert));
  for (const { feld, no } of open) if ((ctx.settings.projekte[repo]?.[feld] ?? null) !== null) throw new HarnessError(no(ctx.settings.projekte[repo][feld]), "PROJEKT_ANDERS");
  for (const { feld, wert } of open) await setField(ctx.harness, { ebene: "projekt", id: repo, feld, wert });
  ctx.reload();
  return open.map(({ satz }) => satz);
}

async function switchOn(ctx, args) {
  const out = outside(ctx);
  const board = boardOf(args);
  if (out.platform !== "win32") throw new HarnessError(NOT_WINDOWS, "NUR_WINDOWS");
  const host = requireHost(ctx.harness, board);
  const seen = await inspect(ctx, out, { board, repo: host.projekt, slug: slugOf(host) });
  const missing = unfinished(seen.steps);
  if (missing.length) throw new HarnessError(`Einschalten geht noch nicht. ${missing.join(" ")}`, "NICHT_BEREIT", { board, fehlt: missing });
  const said = await allow(ctx, host.projekt);
  await placeTask(ctx, out, board, seen.config);
  await switchTask(ctx, out, board, true);
  return done([`Der Agent für das Board ${board} ist eingeschaltet und sieht von jetzt an selbst nach Arbeit.`, ...said].join(" "), { board, aufgabe: "eingeschaltet" });
}

async function switchOff(ctx, args) {
  const out = outside(ctx);
  const board = boardOf(args);
  const { da } = await switchTask(ctx, out, board, false);
  if (!da) return done(`Für das Board ${board} gibt es auf diesem Rechner keine geplante Aufgabe; der Agent startet nicht.`, { board, aufgabe: "keine", laeuft: false });
  const still = running(out, filesOf(ctx.harness, board))?.board === board;
  return done(`Der Agent für das Board ${board} ist ausgeschaltet.${still ? " Der Lauf, der gerade arbeitet, endet noch von selbst." : ""}`, { board, aufgabe: "ausgeschaltet", laeuft: still });
}

/** Nimmt nur weg, was der Runner selbst angelegt hat; die Protokolle bleiben zum Nachlesen. */
async function remove(ctx, args) {
  const out = outside(ctx);
  const board = boardOf(args);
  const files = filesOf(ctx.harness, board);
  const busy = running(out, files);
  if (busy?.board === board) throw new HarnessError(`Der Agent arbeitet gerade am Board ${board}. Schalte ihn aus und warte, bis der Lauf fertig ist; dann lässt er sich entfernen.`, "LAEUFT");
  const there = [await removeTask(ctx, out, board), ...[files.host, files.state].map((file) => fs.existsSync(file))].some(Boolean);
  for (const file of [files.host, files.state, ...(busy ? [] : [files.lock])]) fs.rmSync(file, { force: true });
  return done(there ? `Der Agent für das Board ${board} ist von diesem Rechner entfernt. Projekt, Anmeldungen und Protokolle sind geblieben.` : `Für das Board ${board} war auf diesem Rechner nichts eingerichtet.`, { board, entfernt: there });
}

/** Vor dem Entfernen des ganzen Harness: nimmt jeden Agenten von diesem Rechner. Arbeitet gerade einer, wirft es, bevor etwas weg ist. Gibt die Sätze zurück. */
export async function removeAll(ctx) {
  const boards = knownBoards(ctx.harness);
  if (!boards.length) return [];
  // Die Sperre teilen sich alle Boards. Das arbeitende kommt zuerst dran: Bei ihm hält das Entfernen an.
  const busy = running(outside(ctx), filesOf(ctx.harness, boards[0]))?.board;
  const said = [];
  for (const board of new Set([busy, ...boards].filter(Boolean))) said.push((await remove(ctx, { board })).satz);
  return said;
}

async function status(ctx, args) {
  const boards = knownBoards(ctx.harness);
  if (args.board === undefined) return done(boards.length ? `Auf diesem Rechner ist der Agent eingerichtet für: ${boards.join(", ")}.` : "Auf diesem Rechner ist kein Agent eingerichtet.", { boards });
  const out = outside(ctx);
  const board = boardOf(args);
  const host = requireHost(ctx.harness, board);
  const { steps } = await inspect(ctx, out, { board, repo: host.projekt, slug: slugOf(host) });
  const task = out.platform === "win32" ? await taskState(ctx, out, board) : null;
  const files = filesOf(ctx.harness, board);
  const { letzterVersuch, letzterLauf, halt } = readState(files);
  const works = running(out, files)?.board === board;
  const missing = unfinished(steps);
  const aufgabe = !task ? "nicht-windows" : !task.da ? "keine" : task.an ? "eingeschaltet" : "ausgeschaltet";
  const satz = [
    works ? `Der Agent arbeitet gerade am Board ${board}.` : { eingeschaltet: `Der Agent für das Board ${board} ist eingeschaltet.`, ausgeschaltet: `Der Agent für das Board ${board} ist ausgeschaltet.`, keine: `Für das Board ${board} fehlt die geplante Aufgabe; richte den Agenten noch einmal ein.`, "nicht-windows": NOT_WINDOWS }[aufgabe],
    ...missing,
    ...(letzterVersuch && !works ? [`Zuletzt nachgesehen am ${inWords(letzterVersuch.um)}: ${letzterVersuch.satz}`] : []),
  ].join(" ");
  return done(satz, { board, aufgabe, laeuft: works, bereit: !missing.length, schritte: Object.entries(steps).map(([id, step]) => ({ id, ...step })), naechsterStart: task?.naechsterStart ?? null, letzterVersuch: letzterVersuch ?? null, letzterLauf: letzterLauf ?? null, halt: halt ?? null });
}

export const commands = {
  einrichten: {
    hilfe: "--board <Slug> --projekt-repo <Organisation/Repo> --konto <Konto> --grenzen-url <Adresse> --zweig <Zweig>  (richtet den Agenten auf diesem Rechner ein, ausgeschaltet; nennt, was noch fehlt)",
    run: setUp,
  },
  werkzeuge: { hilfe: "legt unter Windows die Programme an, die super-board braucht: python3, jq und pgrep", run: setUpTools },
  einschalten: { hilfe: "--board <Slug>  (ab dann startet der Agent von selbst)", person: true, run: switchOn },
  ausschalten: { hilfe: "--board <Slug>", run: switchOff },
  entfernen: { hilfe: "--board <Slug>  (Projekt, Anmeldungen und Protokolle bleiben)", run: remove },
  stand: { hilfe: "[--board <Slug>]  (ohne Board: für welche Boards er hier eingerichtet ist)", run: status },
  // Sonst könnte eine Sitzung den Agenten am Einschalten vorbei starten.
  lauf: { hilfe: "--board <Slug>  (ein Lauf; das ruft nur die geplante Aufgabe auf)", person: true, run: runBoard },
};
