// Bereich „karte“: dieselben Befehle für Sitzungen, das Fenster und Menschen. Die Karte ist eine Nummer (auch „#12“), das Projekt kommt aus --projekt oder dem Ordner.
import fs from "node:fs";
import path from "node:path";
import { done, HarnessError } from "../lib/result.mjs";
import { startCard } from "../sessions/index.mjs";
import { connectBoard } from "./board.mjs";
import { columnName, comment, completeCard, createCard, finish, listColumn, listInWork, move, readCard, report, sendBack, setStatus, tickStep } from "./index.mjs";
import { buildText, checklist, points } from "./text.mjs";

const PROJECT = "[--projekt <Name>]";
const word = (args, at = 0) => args._[at + 2];
const text = (value) => (typeof value === "string" ? value.trim() : "");
const card = (ctx, args) => ({ projekt: ctx.project, nummer: word(args), typ: text(args.typ) || undefined });
const marks = { erledigt: "[x]", laeuft: "[>]", fehlgeschlagen: "[!]", offen: "[ ]" };

const shown = (k) => [
  `#${k.nummer} ${k.titel}${k.spalte ? ` (${k.spalte})` : ""}${k.offen ? "" : ", geschlossen"}`,
  ...k.plan.map((step, index) => `${marks[step.stand]} ${index + 1}. ${step.text}`),
  ...k.kommentare.slice(-5).map((entry) => `— ${entry.sitzung}: ${entry.text}`),
  k.url,
].join("\n");

/** Die Angaben für eine neue Karte: aus --datei oder aus den Schaltern, die Schritte nach „--“. */
function newText(ctx, args) {
  if (args.datei) {
    const body = fs.readFileSync(path.resolve(ctx.cwd, String(args.datei)), "utf8");
    if (!checklist(body).length || !("problem" in points(body))) throw new HarnessError("Der Text braucht den Abschnitt „## Auftrag“ und einen Plan als Checkliste.", "TEXT_FEHLT");
    return body;
  }
  const values = Object.fromEntries(["problem", "intent", "goal", "scope", "zitat", "kontext", "fix", "risiko"].map((name) => [name, text(args[name])]));
  const plan = args.rest.map(text).filter(Boolean);
  const missing = [...["problem", "intent", "goal", "scope"].filter((name) => !values[name]).map((name) => `--${name}`), ...(plan.length ? [] : ["die Schritte nach „--“"])];
  if (missing.length) throw new HarnessError(`Der Karte fehlt: ${missing.join(", ")}. Problem, Intent, Goal und Scope leitest du aus dem Auftrag ab.`, "KARTE_UNVOLLSTAENDIG");
  return buildText({ ...values, plan });
}

const upper = (name) => name[0].toUpperCase() + name.slice(1);

/** Eine Zeile der Spaltenliste: Nummer, Titel, Zuständige und ob Auftrag und Plan da sind. */
const columnRow = (k) => `#${k.nummer} ${k.titel} · zuständig: ${k.zustaendige.join(", ") || "niemand"} · Auftrag: ${k.inSpec ? "in der Spec" : k.fehlt.length ? `es fehlt ${k.fehlt.map(upper).join(", ")}` : "da"} · Plan: ${k.plan ? `${k.plan} ${k.plan === 1 ? "Schritt" : "Schritte"}` : "fehlt"}`;

async function inColumn(ctx, spalte) {
  if (!spalte) throw new HarnessError("Es fehlt die Spalte, zum Beispiel --spalte Ready.", "SPALTE_FEHLT");
  const found = await listColumn(ctx, { projekt: ctx.project, spalte });
  const name = columnName(ctx, found.spalte);
  const count = found.karten.length === 1 ? "1 offene Karte" : `${found.karten.length} offene Karten`;
  const cut = found.abgeschnitten ? " Die Liste ist abgeschnitten: Die Spalte hat mehr Karten, als gelesen wurden." : "";
  return { ...done(`${count} in ${name}.${cut}`, found), text: [...found.karten.map(columnRow), ...(cut ? [cut.trim()] : [])].join("\n") || `Keine offene Karte in ${name}.` };
}

export const commands = {
  anlegen: {
    hilfe: `--titel <Titel> --problem … --intent … --goal … --scope … [--zitat <Wortlaut>] [--spalte Ready] ${PROJECT} -- <Schritt> <Schritt> (oder --datei <Text>)`,
    async run(ctx, args) {
      const titel = text(args.titel);
      if (!titel) throw new HarnessError("Es fehlt der Titel (--titel).", "TITEL_FEHLT");
      const max = ctx.settings.board.titelMax;
      if ([...titel].length > max) throw new HarnessError(`Der Titel ist zu lang (höchstens ${max} Zeichen).`, "TITEL_LANG");
      const body = newText(ctx, args);
      const made = await createCard(ctx, { projekt: ctx.project, titel, text: body });
      // Eine andere Spalte als Backlog läuft über dieselben Regeln wie das Verschieben.
      const spalte = text(args.spalte);
      if (spalte && spalte.toLowerCase() !== columnName(ctx, "Backlog").toLowerCase()) await move(ctx, { projekt: ctx.project, nummer: made.nummer, spalte });
      return done(`Karte ${made.nummer} ist angelegt: ${titel}`, made);
    },
  },
  zeigen: {
    hilfe: `<Nummer> ${PROJECT}`,
    async run(ctx, args) {
      const found = await readCard(ctx, card(ctx, args));
      return { ...done(`Karte ${found.nummer}: ${found.titel}`, { karte: found }), text: shown(found) };
    },
  },
  liste: {
    hilfe: `[--spalte <Spalte> ${PROJECT}]  die Karten in Arbeit aller Projekte, mit --spalte die offenen Karten dieser Spalte eines Projekts`,
    async run(ctx, args) {
      if (args?.spalte !== undefined) return inColumn(ctx, text(args.spalte));
      const found = await listInWork(ctx);
      const rows = found.karten.map((k) => `#${k.nummer} ${k.titel} (${k.projekt}, ${k.spalte ?? "ohne Spalte"}, ${k.plan.filter((step) => step.stand === "erledigt").length}/${k.plan.length})`);
      return { ...done(found.meldungen.join(" ") || `${found.karten.length} Karten in Arbeit.`, found), text: [...found.meldungen, ...rows].join("\n") || "Keine Karte in Arbeit." };
    },
  },
  ergaenzen: {
    hilfe: `<Nummer> [--problem …] [--intent …] [--goal …] [--scope …] [--zitat <Wortlaut>] ${PROJECT} -- <Schritt> <Schritt>  trägt an einer vorhandenen Karte nach, was fehlt`,
    async run(ctx, args) {
      const werte = Object.fromEntries(["problem", "intent", "goal", "scope"].map((name) => [name, text(args[name])]).filter(([, value]) => value));
      const zitat = text(args.zitat);
      const plan = args.rest.map(text).filter(Boolean);
      const given = [...Object.keys(werte).map(upper), ...(zitat ? ["Wortlaut"] : []), ...(plan.length ? ["Plan"] : [])];
      if (!given.length) throw new HarnessError("Es fehlt, was nachgetragen werden soll: --problem, --intent, --goal, --scope, --zitat oder die Schritte nach „--“.", "TEXT_FEHLT");
      const made = await completeCard(ctx, { projekt: ctx.project, nummer: word(args), werte, zitat, plan });
      const added = made.dazu.map((name) => (/Schritte?$/u.test(name) ? "Plan" : name));
      const inSpec = made.fehlt.inSpec && given.some((name) => name !== "Plan");
      const kept = given.filter((name) => !added.includes(name) && !(inSpec && name !== "Plan"));
      const open = [...made.fehlt.punkte.map(upper), ...(made.fehlt.plan ? ["Plan"] : [])];
      return done([
        made.dazu.length ? `Nachgetragen an Karte ${made.nummer}: ${made.dazu.join(", ")}.` : `An Karte ${made.nummer} ist nichts geändert.`,
        ...(kept.length ? [`Schon da und unverändert: ${kept.join(", ")}.`] : []),
        ...(inSpec ? ["Der Auftrag dieser Karte steht in der Spec, dort gehört er hin."] : []),
        ...(open.length ? [`Es fehlt noch: ${open.join(", ")}.`] : []),
      ].join(" "), made);
    },
  },
  beginnen: {
    hilfe: `<Nummer> [--typ bauer|tester|pruefer|planer|orchestrator] ${PROJECT}  die Karte beginnt in dieser Sitzung`,
    async run(ctx, args) {
      const { nummer, typ } = card(ctx, args);
      const started = await startCard(ctx, { card: { projekt: ctx.project, nummer }, type: typ });
      return done(`Du arbeitest jetzt an Karte ${started.nummer} (${started.titel})${started.spalte ? `, Spalte ${started.spalte}` : ""}.`, started);
    },
  },
  haken: {
    hilfe: `<Nummer> <Schritt> [<Schritt> …] | <Schritt> --fehlgeschlagen <Grund> ${PROJECT}  Schritt: Nummer oder Text`,
    async run(ctx, args) {
      const { projekt, nummer, typ } = card(ctx, args);
      const steps = args._.slice(3);
      if (!steps.length) throw new HarnessError("Es fehlt, welcher Schritt erledigt ist: seine Nummer oder sein Text.", "SCHRITT_FEHLT");
      if (args.fehlgeschlagen !== undefined) {
        const found = await readCard(ctx, { projekt, nummer });
        const index = /^\d+$/u.test(steps[0]) ? Number(steps[0]) - 1 : found.plan.findIndex((step) => step.text === steps[0]);
        if (!found.plan[index]) throw new HarnessError(`Diesen Schritt gibt es an Karte ${found.nummer} nicht: „${steps[0]}“.`, "SCHRITT_UNBEKANNT");
        await setStatus(ctx, { projekt, nummer, typ, stand: "fehlgeschlagen", schritt: index + 1, text: text(args.fehlgeschlagen) || found.plan[index].text });
        return done(`An Karte ${found.nummer} steht jetzt: Schritt ${index + 1} ist fehlgeschlagen.`, { nummer: found.nummer, schritt: index + 1 });
      }
      let result;
      for (const schritt of steps) result = await tickStep(ctx, { projekt, nummer, schritt, typ });
      return done(`Abgehakt an Karte ${result.nummer}: ${steps.length === 1 ? result.text : `${steps.length} Schritte`}. ${result.offen ? `Noch offen: ${result.offen} von ${result.gesamt}.` : "Alle Schritte sind erledigt."}`, result);
    },
  },
  notiz: {
    hilfe: `<Nummer> <Text> ${PROJECT}`,
    async run(ctx, args) {
      const made = await comment(ctx, { ...card(ctx, args), text: args._.slice(3).join(" ") });
      return done(`Die Notiz steht an Karte ${made.nummer}.`, made);
    },
  },
  bericht: {
    hilfe: `<Nummer> [--getan <Was>] [--geprueft <Woran und womit>] [--offen <Was fehlt>] ${PROJECT}  mit --geprueft gilt er als Prüfung`,
    async run(ctx, args) {
      const made = await report(ctx, { ...card(ctx, args), getan: args.getan, geprueft: args.geprueft, offen: args.offen });
      return done(`Der Bericht steht an Karte ${made.nummer}${made.pruefung ? " und gilt als Prüfung" : ""}.`, made);
    },
  },
  spalte: {
    hilfe: `<Nummer> <Spalte|aktiv> [--grund <Warum>] ${PROJECT}`,
    async run(ctx, args) {
      const spalte = args._.slice(3).join(" ");
      if (spalte.toLowerCase() === "aktiv") return commands.beginnen.run(ctx, args);
      if (!spalte) throw new HarnessError("Es fehlt die Spalte.", "SPALTE_FEHLT");
      const moved = await move(ctx, { projekt: ctx.project, nummer: word(args), spalte, grund: text(args.grund) });
      return done(moved.spalte ? `Karte ${moved.nummer} steht jetzt in ${columnName(ctx, moved.spalte)}.` : `Ohne Board hat Karte ${moved.nummer} keine Spalte; nichts geändert.`, moved);
    },
  },
  ready: {
    hilfe: `<Nummer> ${PROJECT}  gibt die Karte zur Arbeit frei`,
    async run(ctx, args) {
      const moved = await move(ctx, { projekt: ctx.project, nummer: word(args), spalte: "Ready" });
      return done(moved.spalte ? `Karte ${moved.nummer} ist bereit.` : "Ohne Board gibt es kein Ready; die Karte ist sofort frei.", moved);
    },
  },
  zurueck: {
    hilfe: `<Nummer> --befund <Was ist falsch> [--wo arbeit|test] [--typ tester|pruefer] ${PROJECT}`,
    async run(ctx, args) {
      const back = await sendBack(ctx, { ...card(ctx, args), befund: text(args.befund), wo: text(args.wo) || "arbeit" });
      return done(back.spalte === "Blocked" ? `Karte ${back.nummer} liegt nach Runde ${back.runde} in Blocked: Frag jetzt den Owner.` : `Karte ${back.nummer} ist zurück in ${columnName(ctx, back.spalte)} (Runde ${back.runde}).`, back);
    },
  },
  abschliessen: {
    hilfe: `<Nummer> ${PROJECT}  fertig: alle Schritte abgehakt und eine Prüfung an der Karte`,
    async run(ctx, args) {
      const closed = await finish(ctx, { projekt: ctx.project, nummer: word(args) });
      return done(`Karte ${closed.nummer} ist abgeschlossen.`, closed);
    },
  },
  board: {
    hilfe: `[--nummer <N>] ${PROJECT}  ein Board verbinden oder neu anlegen`,
    person: true,
    async run(ctx, args) {
      const made = await connectBoard(ctx, { projekt: ctx.project, nummer: args.nummer ?? null });
      return done(made.satz, made);
    },
  },
};
