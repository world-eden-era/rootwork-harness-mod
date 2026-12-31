// Bereich „karte“: dieselben Befehle für Sitzungen, das Fenster und Menschen. Die Karte ist eine Nummer (auch „#12“), das Projekt kommt aus --projekt oder dem Ordner.
import fs from "node:fs";
import path from "node:path";
import { done, HarnessError } from "../lib/result.mjs";
import { cardWay, noNewCard, startCard } from "../sessions/index.mjs";
import * as sessions from "../sessions/store.mjs";
import { connectBoard } from "./board.mjs";
import { WAY_NAMES, WAYS } from "../lib/defaults.mjs";
import { addSubSteps, columnName, comment, completeCard, createCard, demandColumn, demandSelf, findStep, finish, listColumn, listInWork, move, moveSteps, readCard, report, sendBack, setStatus, setWay, tickStep } from "./index.mjs";
import { KINDS } from "./github.mjs";
import { howToQuote, saidByOwner } from "./owner.mjs";
import { quality } from "./quality.mjs";
import { ADDED, buildText, checklist, fromOwner, ownerWords, points, proofsAt, section, unproven } from "./text.mjs";
import { onBoard, wayOf } from "./way.mjs";

const PROJECT = "[--projekt <Name>]";
const TYPE = "[--typ bauer|tester|pruefer|planer|orchestrator]";
const WAY = WAYS.join("|");
// `args._` sind die Angaben nach Bereich und Befehl; die erste ist die Nummer der Karte.
const word = (args, at = 0) => args._[at];
const text = (value) => (typeof value === "string" ? value.trim() : "");
const ANSWER = "[--frage <Die Frage> --moeglichkeiten <Was zur Wahl stand> --antwort <Deine Antwort> --grund <Warum> [--wort <Worte des Owners> --datum <Tag>]]";
/** Die Schalter einer selbst gegebenen Antwort, oder null. „--grund“ allein ist keine: Damit nennt „spalte“, warum eine Karte nach Blocked geht. */
const answerOf = (args) => {
  const names = ["frage", "moeglichkeiten", "antwort", "wort", "datum"];
  return names.some((name) => args[name] !== undefined) ? Object.fromEntries([...names, "grund"].map((name) => [name, text(args[name])])) : null;
};
const card = (ctx, args) => ({ projekt: ctx.project, nummer: word(args), typ: text(args.typ) || undefined });
const marks = { erledigt: "[x]", laeuft: "[>]", fehlgeschlagen: "[!]", offen: "[ ]" };

/** Der Plan, unter jedem Schritt seine Belege. */
const planRows = (k) => {
  const found = checklist(k.text);
  return k.plan.flatMap((step, index) => [`${marks[step.stand]} ${index + 1}. ${step.text}`, ...proofsAt(k.text, found[index].zeile).map((line) => `    ${line}`)]);
};

const shown = (k, notizen) => [
  `#${k.nummer} ${k.titel}${k.spalte ? ` (${k.spalte})` : ""}${k.offen ? "" : ", geschlossen"}`,
  `Weg: ${WAY_NAMES[k.weg]}${k.danach === k.weg ? "" : `, getestet und geprüft nach: ${WAY_NAMES[k.danach]}`}`,
  ...(k.eltern ? [`Unterkarte von #${k.eltern.nummer} ${k.eltern.titel}`] : []),
  ...(k.unterkarten.gesamt ? [`Unterkarten: ${k.unterkarten.fertig} von ${k.unterkarten.gesamt} fertig`] : []),
  ...planRows(k),
  ...k.kommentare.slice(-notizen).map((entry) => `— ${entry.sitzung}: ${entry.text}`),
  k.url,
].join("\n");

/** Die Sitzung hat ihre Karte gelesen: Die Sperre „Karte lesen“ (guards/card-read.mjs) hat dann nichts mehr anzuhalten. */
async function wasRead(ctx, nummer) {
  const open = ctx.session ? sessions.read(ctx.harness, ctx.session)?.karteFehlt : null;
  if (open?.nummer === nummer && (open.projekt ?? null) === (ctx.project ?? null)) await sessions.update(ctx.harness, ctx.session, (record) => { delete record.karteFehlt; });
}

/** Die Angaben für eine neue Karte: aus --datei oder aus den Schaltern, die Schritte nach „--“. */
function newText(ctx, args) {
  if (args.datei) {
    const body = fs.readFileSync(path.resolve(ctx.cwd, String(args.datei)), "utf8");
    const found = points(body);
    const lacking = [...["problem", "intent", "goal", "scope"].filter((name) => !found[name]).map(upper), ...(checklist(body).length ? [] : ["der Plan als Checkliste"])];
    if (lacking.length) throw new HarnessError(`Dem Text fehlt: ${lacking.join(", ")}. Problem, Intent, Goal und Scope stehen als Zeilen oder Unterabschnitte unter „## Auftrag“.`, "TEXT_FEHLT");
    // Ein Wortlaut gibt eine Karte frei; darum zählt er auch aus einer Datei nur, wenn der Mensch ihn wirklich geschrieben hat.
    return ctx.person || !fromOwner(body) || ownerWords(body).every((part) => saidByOwner(ctx, part)) ? body : unproven(body);
  }
  const values = Object.fromEntries(["problem", "intent", "goal", "scope", "zitat", "kontext", "fix", "risiko"].map((name) => [name, text(args[name])]));
  const plan = args.rest.map(text).filter(Boolean);
  const missing = [...["problem", "intent", "goal", "scope"].filter((name) => !values[name]).map((name) => `--${name}`), ...(plan.length ? [] : ["die Schritte nach „--“"])];
  if (missing.length) throw new HarnessError(`Der Karte fehlt: ${missing.join(", ")}. Problem, Intent, Goal und Scope leitest du aus dem Auftrag ab.`, "KARTE_UNVOLLSTAENDIG");
  const spec = specText(ctx, args.spec);
  const body = buildText({ ...values, spec, plan, nach: before(args.nach) ?? [], belegt: ctx.person || saidByOwner(ctx, values.zitat) });
  if (checklist(body).length !== plan.length) throw new HarnessError("In der Spec ist ein Codeblock nicht geschlossen; die Kriterien der Karte stünden sonst darin.", "SPEC_UNKLAR");
  return body;
}

/** „--spec <Datei>“: der Text aus /to-spec. Auftrag, Kriterien, Risiko und Reihenfolge schreibt immer der Befehl selbst. */
function specText(ctx, given) {
  if (given === undefined) return "";
  const text = fs.readFileSync(path.resolve(ctx.cwd, String(given)), "utf8");
  const own = ["Auftrag", "Acceptance Criteria", "Checkliste", "Plan", "Risk", "Blocked by"].filter((name) => section(text, name) !== null);
  if (own.length) throw new HarnessError(`Diese Abschnitte schreibt der Befehl selbst, nimm sie aus der Spec: ${own.join(", ")}.`, "SPEC_UNKLAR");
  return text;
}

/** „--nach 12,13“ oder „--nach keine“: die Karten, die vorher fertig sein müssen; null ohne Angabe. */
function before(value) {
  const given = text(value);
  if (!given) return null;
  const nach = /^keine?$/iu.test(given) ? [] : given.split(/[\s,]+/u).map((part) => part.replace(/^#/u, "")).filter(Boolean);
  if (nach.some((part) => !/^[1-9]\d*$/u.test(part))) throw new HarnessError("--nach nennt die Nummern der Karten, die vorher fertig sein müssen, zum Beispiel --nach 12,13, oder „keine“.", "NACH_UNKLAR");
  return nach;
}

/** Warum der Wortlaut an einer Karte sie nicht freigibt. */
const noOrder = (belegt) => `Der Wortlaut ${belegt ? "ist kein Auftrag, nur ein Gruß, ein Dank, eine Frage oder eine Absage" : "steht in keiner Sitzung dieses Harness"}; darum gilt die Karte noch nicht als Auftrag des Menschen.`;
/** Damit hält „nach Ready“ nur an, weil dafür jemand anderes zuständig ist oder etwas nachkommt: Die Karte selbst ist in Ordnung. */
const WAITS = ["NUR_PERSON", "HERKUNFT", "READY_AUS"];

const upper = (name) => name[0].toUpperCase() + name.slice(1);

/** Was an der Karte nicht reicht, ohne das, was in der Zeile schon steht (Auftrag und Plan). */
const worth = ({ fehler, hinweise }) => [...fehler, ...hinweise].filter((entry) => !/^(?:Der Auftrag fehlt|Im Auftrag fehlt|An der Karte steht kein Plan)/u.test(entry)).join(" ") || (fehler.length ? "reicht nicht" : "reicht");

/** Eine Zeile der Spaltenliste: Nummer, Titel, Zuständige, ob Auftrag und Plan da sind und ob sie zum Arbeiten reichen. */
const columnRow = (k) => k.unterkarten.gesamt ? `#${k.nummer} ${k.titel} · Auftragskarte: ${k.unterkarten.fertig} von ${k.unterkarten.gesamt} Unterkarten fertig` : `#${k.nummer} ${k.titel} · Weg: ${k.weg} · zuständig: ${k.zustaendige.join(", ") || "niemand"} · Auftrag: ${k.inSpec ? "in der Spec" : k.fehlt.length ? `es fehlt ${k.fehlt.map(upper).join(", ")}` : k.beauftragt ? "da" : "ohne Wortlaut des Menschen"} · Plan: ${k.plan ? `${k.plan} ${k.plan === 1 ? "Schritt" : "Schritte"}` : "fehlt"} · Güte: ${worth(k.guete)}`;

async function inColumn(ctx, spalte) {
  if (!spalte) throw new HarnessError("Es fehlt die Spalte, zum Beispiel --spalte Ready.", "SPALTE_FEHLT");
  const found = await listColumn(ctx, { projekt: ctx.project, spalte });
  const name = columnName(ctx, found.spalte);
  const count = found.karten.length === 1 ? "1 offene Karte" : `${found.karten.length} offene Karten`;
  const cut = found.abgeschnitten ? " Die Liste ist abgeschnitten: Die Spalte hat mehr Karten, als gelesen wurden." : "";
  return { ...done(`${count} in ${name}.${cut}${found.hinweis ? ` ${found.hinweis}` : ""}`, found), text: [...found.karten.map(columnRow), ...(cut ? [cut.trim()] : []), ...(found.hinweis ? [found.hinweis] : [])].join("\n") || `Keine offene Karte in ${name}.` };
}

export const commands = {
  anlegen: {
    hilfe: `--titel <Titel> --problem … --intent … --goal … --scope … [--zitat <Wortlaut>] [--kontext …] [--fix …] [--spec <Datei mit dem Text aus /to-spec>] [--risiko …] [--weg ${WAY}] [--unter <Nummer der Auftragskarte>] [--nach <Nummern, die vorher fertig sein müssen>] [--art bug|feature|qa] [--spalte Ready] ${PROJECT} (oder --datei <Text>) -- <Schritt> <Schritt>`,
    async run(ctx, args) {
      demandSelf(ctx);
      const no = noNewCard(ctx);
      if (no) throw new HarnessError(no, "NEUE_KARTE");
      const titel = text(args.titel);
      if (!titel) throw new HarnessError("Es fehlt der Titel (--titel).", "TITEL_FEHLT");
      const max = ctx.settings.board.titelMax;
      if ([...titel].length > max) throw new HarnessError(`Der Titel ist zu lang (höchstens ${max} Zeichen).`, "TITEL_LANG");
      const body = newText(ctx, args);
      const unter = text(args.unter) || null;
      const art = text(args.art).toLowerCase() || null;
      if (art && !KINDS[art]) throw new HarnessError(`Die Art „${art}“ gibt es nicht. Es gibt: ${Object.keys(KINDS).join(", ")}.`, "ART_UNBEKANNT");
      const spalte = text(args.spalte) ? demandColumn(ctx, text(args.spalte)) : "Backlog";
      // Der Weg hängt an der Karte: Eine spätere Änderung der Einstellung ändert vorhandene Karten nicht.
      const made = await createCard(ctx, { projekt: ctx.project, titel, text: body, unter, art, weg: text(args.weg).toLowerCase() || wayOf(ctx).weg });
      // Eine andere Spalte als Backlog läuft über dieselben Regeln wie das Verschieben. Die Karte gibt es dann schon: Darf sie noch nicht dorthin, ist das kein Fehler, sie wartet.
      const lies = made.spalte ? `liegt im ${columnName(ctx, "Backlog")}` : "liegt in keiner Spalte, weil das Projekt kein Board hat";
      let waits = null;
      if (spalte !== "Backlog") {
        try { made.spalte = (await move(ctx, { projekt: ctx.project, nummer: made.nummer, spalte })).spalte; }
        catch (error) {
          if (!WAITS.includes(error.code)) throw new HarnessError(`Karte ${made.nummer} ist angelegt und ${lies}, aber nicht in ${columnName(ctx, spalte)}: ${error.message}`, error.code ?? "SPALTE_FEHLER", { nummer: made.nummer, url: made.url });
          waits = error;
        }
      }
      const unclear = !ctx.person && !fromOwner(body) && ownerWords(body).length ? ` ${noOrder(!body.includes(ADDED))}${waits?.code === "HERKUNFT" ? "" : ` ${howToQuote(ctx, made.nummer)}`}` : "";
      const quoted = `${waits ? ` Sie ${lies}. ${waits.message}` : ""}${unclear}`;
      const weak = quality(body, { board: onBoard(made.danach) });
      const improve = [...weak.fehler, ...weak.hinweise];
      return done(`Karte ${made.nummer} ist angelegt (${WAY_NAMES[made.weg]}): ${titel}${quoted}${improve.length ? ` Bessere sie nach: ${improve.join(" ")}` : ""}`, { ...made, guete: weak });
    },
  },
  zeigen: {
    hilfe: `<Nummer> ${PROJECT}`,
    async run(ctx, args) {
      const found = await readCard(ctx, card(ctx, args));
      await wasRead(ctx, found.nummer);
      // In einer Sitzung auf „Direkt“ gilt für jede Karte der direkte Weg; das Etikett sagt nur, wie getestet und geprüft wird.
      const { weg } = cardWay(ctx, { labels: found.labels, eltern: found.eltern?.labels, projekt: ctx.project });
      return { ...done(`Karte ${found.nummer}: ${found.titel}`, { karte: found }), text: shown({ ...found, weg }, ctx.settings.board.notizen) };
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
    hilfe: `<Nummer> [--problem …] [--intent …] [--goal …] [--scope …] [--zitat <Wortlaut>] [--nach <Nummern|keine>] ${PROJECT} -- <Schritt> <Schritt>  trägt an einer vorhandenen Karte nach, was fehlt`,
    async run(ctx, args) {
      const werte = Object.fromEntries(["problem", "intent", "goal", "scope"].map((name) => [name, text(args[name])]).filter(([, value]) => value));
      const zitat = text(args.zitat);
      const plan = args.rest.map(text).filter(Boolean);
      const nach = before(args.nach);
      const given = [...Object.keys(werte).map(upper), ...(zitat ? ["Wortlaut"] : []), ...(plan.length ? ["Plan"] : []), ...(nach ? ["Reihenfolge"] : [])];
      if (!given.length) throw new HarnessError("Es fehlt, was nachgetragen werden soll: --problem, --intent, --goal, --scope, --zitat, --nach oder die Schritte nach „--“.", "TEXT_FEHLT");
      const made = await completeCard(ctx, { projekt: ctx.project, nummer: word(args), werte, zitat, plan, nach });
      const added = made.dazu.map((name) => (/Schritte?$/u.test(name) ? "Plan" : name));
      const own = ["Plan", "Reihenfolge"];
      const inSpec = made.fehlt.inSpec && given.some((name) => !own.includes(name));
      // Der Wortlaut steht da oder nicht: Gibt er die Karte nicht frei, ist das kein „Schon da“.
      const unclear = zitat && !inSpec && !made.auftrag;
      const short = Object.entries(werte).filter(([name]) => made.knapp.includes(name));
      const kept = given.filter((name) => !added.includes(name) && !short.some(([other]) => upper(other) === name) && !(inSpec && !own.includes(name)) && !(unclear && name === "Wortlaut"));
      const open = [...made.fehlt.punkte.map(upper), ...(made.fehlt.plan ? ["Plan"] : [])];
      return done([
        made.dazu.length ? `Nachgetragen an Karte ${made.nummer}: ${made.dazu.join(", ")}.` : `An Karte ${made.nummer} ist nichts geändert.`,
        ...(kept.length ? [`Schon da und unverändert: ${kept.join(", ")}.`] : []),
        ...short.map(([name, value]) => `„${value}“ sagt zu wenig für ${upper(name)}: Schreib einen Satz, nach dem jemand arbeiten kann.`),
        ...(inSpec ? ["Der Auftrag dieser Karte steht in der Spec, dort gehört er hin."] : []),
        ...(open.length ? [`Es fehlt noch: ${open.join(", ")}.`] : []),
        ...(unclear ? [noOrder(made.belegt), howToQuote(ctx, made.nummer)] : []),
      ].join(" "), made);
    },
  },
  weg: {
    hilfe: `<Nummer> ${WAY} ${PROJECT}  schreibt den Arbeitsweg als Etikett an die Karte; er geht jeder Einstellung vor`,
    async run(ctx, args) {
      const made = await setWay(ctx, { projekt: ctx.project, nummer: word(args), weg: text(word(args, 1)).toLowerCase() });
      return done(`An Karte ${made.nummer} steht jetzt: ${WAY_NAMES[made.weg]}.`, made);
    },
  },
  unterpunkte: {
    hilfe: `<Nummer> [--unter <Schritt>] ${PROJECT} -- <Unterpunkt> <Unterpunkt>  schreibt Unterpunkte an dieselbe Karte, statt neue Karten anzulegen`,
    async run(ctx, args) {
      const schritte = args.rest.map(text).filter(Boolean);
      if (!schritte.length) throw new HarnessError("Es fehlen die Unterpunkte nach „--“.", "TEXT_FEHLT");
      const made = await addSubSteps(ctx, { projekt: ctx.project, nummer: word(args), unter: text(args.unter) || null, schritte });
      return done(`An Karte ${made.nummer} stehen jetzt ${made.gesamt} Schritte, davon ${made.offen} offen.`, made);
    },
  },
  auslagern: {
    hilfe: `<Nummer> --titel <Titel der neuen Karte> ${PROJECT} -- <Schritt> <Schritt>  zieht offene Schritte (Nummer oder Wortlaut) auf eine neue Karte um, damit das Fertige hochgehen kann`,
    async run(ctx, args) {
      demandSelf(ctx);
      const no = noNewCard(ctx, { umzug: true });
      if (no) throw new HarnessError(no, "NEUE_KARTE");
      const titel = text(args.titel);
      if (!titel) throw new HarnessError("Es fehlt der Titel der neuen Karte (--titel).", "TITEL_FEHLT");
      const max = ctx.settings.board.titelMax;
      if ([...titel].length > max) throw new HarnessError(`Der Titel ist zu lang (höchstens ${max} Zeichen).`, "TITEL_LANG");
      const schritte = args.rest.map(text).filter(Boolean);
      if (!schritte.length) throw new HarnessError("Es fehlen die Schritte nach „--“.", "TEXT_FEHLT");
      const made = await moveSteps(ctx, { projekt: ctx.project, nummer: word(args), titel, schritte });
      const left = made.offen ? `An Karte ${made.nummer} ${made.offen === 1 ? "ist noch 1 Schritt" : `sind noch ${made.offen} Schritte`} offen.` : `An Karte ${made.nummer} ist nichts mehr offen; für main gilt jetzt nur noch der Schalter „nachMain“.`;
      return done(`Karte ${made.neu} ist angelegt, ${made.umgezogen === 1 ? "1 offener Schritt" : `${made.umgezogen} offene Schritte`} aus Karte ${made.nummer} ${made.umgezogen === 1 ? "steht" : "stehen"} jetzt dort. ${left}`, made);
    },
  },
  stand: {
    hilfe: `<Nummer> <laeuft|wartet|fehlgeschlagen|fertig> [--schritt <Nummer>] [--text <Was>] ${TYPE} ${PROJECT}  der Statuskommentar dieser Sitzung an der Karte`,
    async run(ctx, args) {
      const stand = text(word(args, 1)).toLowerCase();
      if (!["laeuft", "wartet", "fehlgeschlagen", "fertig"].includes(stand)) throw new HarnessError("Es fehlt der Stand: laeuft, wartet, fehlgeschlagen oder fertig.", "STAND_FEHLT");
      const { projekt, nummer, typ } = card(ctx, args);
      await setStatus(ctx, { projekt, nummer, typ, stand, schritt: /^\d+$/u.test(text(args.schritt)) ? Number(args.schritt) : null, text: text(args.text) });
      return done(`Der Stand an Karte ${String(nummer).replace("#", "")} ist gesetzt.`, { nummer });
    },
  },
  beginnen: {
    hilfe: `<Nummer> ${TYPE} ${PROJECT}  die Karte beginnt in dieser Sitzung; die Antwort nennt, wer noch daran arbeitet und welche Notizen schon daran stehen`,
    async run(ctx, args) {
      const { nummer, typ } = card(ctx, args);
      const started = await startCard(ctx, { card: { projekt: ctx.project, nummer }, type: typ });
      return { ...done(`Du arbeitest jetzt an Karte ${started.nummer} (${started.titel})${started.spalte ? `, Spalte ${started.spalte}` : ""}. ${WAY_NAMES[started.weg]}${started.danach === started.weg ? "" : `, getestet und geprüft nach: ${WAY_NAMES[started.danach]}`}.${started.hinweise.length ? ` Beachte: ${started.hinweise.join(" ")}` : ""}`, started), ...(started.mehr ? { text: started.mehr } : {}) };
    },
  },
  haken: {
    hilfe: `<Nummer> <Schritt> [<Schritt> …] ${TYPE} ${PROJECT} -- <Was gesehen> <Wo> | <Nummer> <Schritt> --fehlgeschlagen [<Grund>]  Schritt: Nummer oder Text; nach „--“ der Beleg, je Schritt was du gesehen hast und wo, beides in Anführungszeichen`,
    async run(ctx, args) {
      const { projekt, nummer, typ } = card(ctx, args);
      const steps = args._.slice(1);
      if (!steps.length) throw new HarnessError("Es fehlt, welcher Schritt erledigt ist: seine Nummer oder sein Text.", "SCHRITT_FEHLT");
      if (args.fehlgeschlagen !== undefined) {
        const found = await readCard(ctx, { projekt, nummer });
        const index = findStep(found.plan, steps[0]);
        await setStatus(ctx, { projekt, nummer, typ, stand: "fehlgeschlagen", schritt: index + 1, text: text(args.fehlgeschlagen) || found.plan[index].text });
        return done(`An Karte ${found.nummer} steht jetzt: Schritt ${index + 1} ist fehlgeschlagen.`, { nummer: found.nummer, schritt: index + 1 });
      }
      // Mehr Angaben, als zu den Schritten gehören, heißt meist: ohne Anführungszeichen geschrieben. Dann stünde nur ein Bruchstück als Beleg an der Karte.
      if (args.rest.length > 2 * steps.length) throw new HarnessError(`Nichts abgehakt: Nach „--“ stehen ${args.rest.length} Angaben, zu ${steps.length === 1 ? "einem Schritt" : `${steps.length} Schritten`} gehören ${2 * steps.length}: je Schritt was du gesehen hast und wo, jedes in Anführungszeichen. --typ und --projekt stehen vor „--“.`, "BELEG_UNKLAR");
      const belege = steps.map((_, at) => ({ was: args.rest[2 * at], wo: args.rest[2 * at + 1] }));
      const result = await tickStep(ctx, { projekt, nummer, schritt: steps, belege, typ });
      const stand = result.offen ? `Noch offen: ${result.offen} von ${result.gesamt}.` : "Alle Schritte sind erledigt.";
      const kept = result.schon.length ? ` Schon abgehakt war ${result.schon.map((text) => `„${text}“`).join(", ")}: Daran ist nichts geändert, der Beleg dazu steht nicht an der Karte.` : "";
      if (result.schon.length === steps.length) return done(`An Karte ${result.nummer} ist nichts geändert.${kept} ${stand}`, result);
      const ticked = steps.length - result.schon.length;
      return done(`Abgehakt an Karte ${result.nummer}: ${steps.length === 1 ? result.text : `${ticked} ${ticked === 1 ? "Schritt" : "Schritte"}`}. ${stand}${kept}`, result);
    },
  },
  notiz: {
    hilfe: `<Nummer> <Text> ${TYPE} ${PROJECT}`,
    async run(ctx, args) {
      const made = await comment(ctx, { ...card(ctx, args), text: args._.slice(1).join(" ") });
      return done(`Die Notiz steht an Karte ${made.nummer}.`, made);
    },
  },
  bericht: {
    hilfe: `<Nummer> [--getan <Was>] [--getestet <Je Punkt: getan, gesehen>] [--geprueft <Woran und womit>] [--offen <Was fehlt>] ${TYPE} ${PROJECT}  mit --getestet gilt er als Test, danach ein zweiter mit --geprueft als Prüfung`,
    async run(ctx, args) {
      const made = await report(ctx, { ...card(ctx, args), getan: args.getan, getestet: args.getestet, geprueft: args.geprueft, offen: args.offen });
      return done(`Der Bericht steht an Karte ${made.nummer}${made.test ? " und gilt als Test" : made.pruefung ? " und gilt als Prüfung" : ""}.${made.offen ? " Weil darin noch etwas offen ist, schließt die Karte erst nach einem neuen Bericht ohne Offenes." : ""}`, made);
    },
  },
  spalte: {
    hilfe: `<Nummer> <Spalte|aktiv> [--grund <Warum>] ${ANSWER} ${TYPE} ${PROJECT}`,
    async run(ctx, args) {
      const spalte = args._.slice(1).join(" ");
      if (spalte.toLowerCase() === "aktiv") return commands.beginnen.run(ctx, args);
      if (!spalte) throw new HarnessError("Es fehlt die Spalte.", "SPALTE_FEHLT");
      const moved = await move(ctx, { projekt: ctx.project, nummer: word(args), spalte, grund: text(args.grund), antwort: answerOf(args) });
      return done(moved.spalte ? `Karte ${moved.nummer} steht jetzt in ${columnName(ctx, moved.spalte)}.` : `Ohne Board hat Karte ${moved.nummer} keine Spalte; nichts geändert.`, moved);
    },
  },
  ready: {
    hilfe: `<Nummer> ${ANSWER} ${PROJECT}  gibt die Karte zur Arbeit frei; aus Blocked mit der Antwort, die an die Karte kommt`,
    async run(ctx, args) {
      const moved = await move(ctx, { projekt: ctx.project, nummer: word(args), spalte: "Ready", antwort: answerOf(args) });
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
    hilfe: `<Nummer> ${PROJECT}  fertig: alle Schritte abgehakt, danach getestet und geprüft`,
    async run(ctx, args) {
      const closed = await finish(ctx, { projekt: ctx.project, nummer: word(args) });
      const parent = closed.auftragskarte ? closed.unterkartenOffen ? ` Unter Auftragskarte ${closed.auftragskarte} sind noch ${closed.unterkartenOffen} Karten offen.` : ` Alle Unterkarten der Auftragskarte ${closed.auftragskarte} sind fertig; schließ sie jetzt ab.` : "";
      return done(`Karte ${closed.nummer} ist abgeschlossen.${parent}`, closed);
    },
  },
  board: {
    hilfe: `[--nummer <N>] ${PROJECT}  ein Board verbinden (bei mehreren mit --nummer wählen) oder neu anlegen`,
    person: true,
    async run(ctx, args) {
      const made = await connectBoard(ctx, { projekt: ctx.project, nummer: args.nummer ?? null });
      return done(made.satz, made);
    },
  },
};
