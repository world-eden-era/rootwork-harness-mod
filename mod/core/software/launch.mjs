// Vor jedem Lauf von super-board (Werkzeug „Workflow“ mit super-board-wave.js): Was sonst nur als Bitte in einem Text stünde, hält hier den Start an. Danach arbeitet super-board allein.
import path from "node:path";
import { githubRepo } from "../cards/github.mjs";
import { readCard } from "../cards/index.mjs";
import { quality, REPAIR } from "../cards/quality.mjs";
import { onBoard } from "../cards/way.mjs";
import { filled } from "../rules/text.mjs";
import { readText } from "../lib/files.mjs";
import { withLock } from "../lib/lock.mjs";
import { runtimeDir, terminalCommand } from "../lib/root.mjs";
import { effective, value } from "../lib/settings.mjs";
import { busyCards, clearDone } from "../sessions/index.mjs";
import { runsOf, update } from "../sessions/store.mjs";
import { freeGb } from "../system/memory.mjs";
import { refresh } from "./commands.mjs";
import { gap } from "./config.mjs";
import { agentAccount, localLogin, sharedAccount } from "./identity.mjs";
import { boardFile, boardValues, orderBranch, runCopy } from "./local.mjs";

const de = (number) => number.toLocaleString("de-DE", { maximumFractionDigits: 1 });
const names = (cards) => cards.map((card) => `#${card.number}`).join(", ");
const LANES = ["bauer", "tester", "pruefer", "vorpruefung"];

/** Wie viele Karten jetzt dazukommen dürfen, und warum nicht mehr. */
function room(ctx, { repo, cards }, free) {
  const gleichzeitig = value(ctx.settings, "board.gleichzeitig");
  const own = cards.map((card) => `${repo}#${card.number}`.toLowerCase());
  const others = [...busyCards(ctx)].filter((key) => !own.includes(key));
  const byNumber = Math.max(0, gleichzeitig - others.length);
  const perCard = value(ctx.settings, "speicher.sitzungGb");
  const floor = ctx.settings.untergrenzeGb;
  const byMemory = perCard > 0 ? Math.max(0, Math.floor((free - floor) / perCard + 1e-6)) : cards.length;
  const fits = Math.min(byNumber, byMemory);
  if (cards.length <= fits) return null;
  const why = byMemory < byNumber
    ? `Frei sind ${de(free)} GB Arbeitsspeicher, je Karte rechnet der Harness mit ${de(perCard)} GB, und ${de(floor)} GB sollen frei bleiben.`
    : `Mehr als ${gleichzeitig} Karten gleichzeitig sind nicht erlaubt (Einstellung „board.gleichzeitig“)${others.length ? `, und ${others.length === 1 ? "eine läuft" : `${others.length} laufen`} schon (${others.sort().join(", ")})` : ""}.`;
  return `Dieser Lauf hat ${cards.length === 1 ? "eine Karte" : `${cards.length} Karten`}. ${why} ${fits ? `Starte jetzt nur ${names(cards.slice(0, fits))}, den Rest danach.` : `Warte, bis eine Karte fertig ist, und versuch es dann noch einmal.${others.length ? ` Ein abgebrochener Lauf zählt höchstens ${effective(ctx.settings, { sitzung: ctx.session }, "stillMinuten").wert} Minuten mit.` : ""}`}`;
}

/** Was gegen eine einzelne Karte spricht, oder null. */
function against(card, found) {
  const nummer = `Karte ${card.number}`;
  if (found.unterkarten.gesamt) return `${nummer} ist die Auftragskarte: Gebaut werden ihre Unterkarten, sie selbst schließt du am Ende ab. Lass sie aus dem Lauf.`;
  if (!onBoard(found.danach)) return `${nummer} trägt den einfachen Weg: Die erledigt eine Sitzung mit dem Menschen, nicht super-board. Lass sie aus dem Lauf.`;
  if (card.status !== "Ready") return null;
  if ([null, "Backlog"].includes(found.spalte)) return `${nummer} liegt nicht in Ready: Freigegeben ist sie erst, wenn der Mensch sie dorthin zieht.`;
  const { fehler } = quality(found.text, { board: true });
  return fehler.length ? `Nach ${nummer} kann noch niemand arbeiten: ${fehler.join(" ")}` : null;
}

/** Der kurze Zusatz zu den Skills von super-board, je Agententyp und für die Vorprüfung; nur, was ein Testlauf als nötig gezeigt hat (docs/testlauf-ohne-code.md). */
const addition = (type) => readText(path.join(import.meta.dirname, "zusatz", `${type}.md`))?.replaceAll("\r", "").trim() || null;

const KEPT_RUNS = 50;
/**
 * Ab hier gehören die Karten dieser Sitzung: Ihre Agenten dürfen sie beginnen und abhaken (sessions/store.mjs), und sie zählen für jeden weiteren Start mit. Gezählt und gemerkt wird in einem
 * Zug, sonst kämen zwei Läufe, die im selben Augenblick starten, beide durch. Liefert den Satz, warum es nicht geht, oder null.
 */
const claim = (ctx, { projekt, repo, cards }, free) => withLock(path.join(runtimeDir(ctx.harness), "locks"), "laufstart", async () => {
  const full = room(ctx, { repo, cards }, free);
  if (full || !ctx.session) return full;
  await update(ctx.harness, ctx.session, (record) => {
    const karten = cards.map(({ number }) => Number(number));
    const before = runsOf(record);
    // Eine Karte, die neu startet, gehört ab jetzt nur diesem Lauf. Ein früherer bleibt, solange noch eine seiner Karten läuft; die Agenten eines abgelösten sind bekannt und zählen nicht als neue.
    for (const lauf of before.filter((one) => one.projekt === projekt)) lauf.vorbei = [...new Set([...(lauf.vorbei ?? []), ...lauf.karten.filter((nummer) => karten.includes(nummer))])];
    const runs = (lauf) => lauf.karten.some((nummer) => !lauf.vorbei?.includes(nummer));
    record.laeufe = before.filter(runs).slice(0, KEPT_RUNS);
    record.lauf = { projekt, karten, titel: Object.fromEntries(cards.map(({ number, title }) => [number, title])), repo, zeit: Date.now(), gesehen: [...new Set(before.filter((lauf) => lauf.projekt === projekt && !runs(lauf)).flatMap((lauf) => lauf.gesehen))] };
  });
  return null;
}).catch((error) => error.message);

/** Was der Mensch seit dem letzten Lauf umgestellt hat, gilt ab jetzt auch für super-board; der Satz dazu, wenn sich etwas geändert hat. */
async function freshen(ctx, { projekt, dir }) {
  try {
    const { vorher, jetzt } = await refresh(ctx, { id: projekt, dir });
    const who = vorher && vorher.agent.toLowerCase() !== jetzt.agent.toLowerCase();
    return [
      ...(who ? [`super-board nimmt seine Karten jetzt als ${jetzt.agent || "niemand"} statt als ${vorher.agent || "niemand"}.${vorher.agent ? ` Karten, die noch für ${vorher.agent} eingetragen sind, gibst du nach dem Lauf selbst frei.` : ""}`] : []),
      ...(vorher && vorher.gleichzeitig !== jetzt.gleichzeitig ? [`Es laufen jetzt höchstens ${jetzt.gleichzeitig} Karten gleichzeitig statt ${vorher.gleichzeitig}.`] : []),
    ];
  } catch (error) { return [`Agentenkonto und Zahl gleichzeitiger Karten kamen nicht in die Datei von super-board: ${error.message} Dieser Lauf rechnet mit dem alten Stand.`]; }
}

/** Der Schalter „nachMain“, wie er für diese Sitzung und dieses Projekt gilt. */
const mainSwitch = (ctx, projekt) => effective(ctx.settings, { projekt, sitzung: ctx.session }, "nachMain").wert === true;

/** Gibt dem Lauf die Board-Datei mit der Regel zum Zusammenführen und den Werten, die hier gerade gelten: { args, hint }, sonst null. */
export async function mergeRule(ctx, { projekt, dir, args }) {
  let input = args;
  if (typeof args === "string") try { input = JSON.parse(args); } catch { return null; }
  if (!projekt || typeof input?.configPath !== "string") return null;
  const direkt = mainSwitch(ctx, projekt);
  const configPath = await runCopy(dir, { configPath: input.configPath, session: ctx.session, direkt, werte: boardValues(ctx.settings, { projekt, sitzung: ctx.session }) });
  if (!configPath) return null;
  const next = { ...input, configPath };
  const zweig = await orderBranch(dir);
  return { args: typeof args === "string" ? JSON.stringify(next) : next, hint: zweig
    ? `Der Ordner steht auf ${zweig}: Die Karten dieses Laufs bauen von dort, und der Prüfer führt ihre Pull Requests ohne Rückfrage in diesen Auftragszweig zusammen. Nach main geht danach nur der ganze Auftrag, nach dem Schalter für den Hauptzweig.`
    : direkt
    ? "Der Schalter für den Hauptzweig steht an: Was in diesem Lauf getestet und geprüft ist, führt der Prüfer ohne Rückfrage zusammen. Änderungen an einer Datenbank und Schritte von Hand warten weiter."
    : "Der Schalter für den Hauptzweig steht aus: Jede Zusammenführung wartet auf den Menschen." };
}

/** Was der Prüfer einer Code-Karte nach seinem Ja tut, je nach Schalter; steht in zusatz/pruefer-code.md an der Stelle von {zusammenfuehren}. */
const MERGE_WORDS = {
  an: "Der Schalter für den Hauptzweig steht an: Ist deine Prüfung bestanden, führst du ohne Rückfrage zusammen, nach dem „Merge protocol“ von super-review und nur über super-board-merge-gate.sh; danach schließt du die Karte mit „harness karte abschliessen <Nummer>“. Ohne bestandene Prüfung führst du nichts zusammen. Hält das Gate an, gilt sein Ausgang.",
  zweig: "Der Pull Request dieser Karte geht in den Auftragszweig, nicht nach main: Ist deine Prüfung bestanden, führst du ihn ohne Rückfrage zusammen, nach dem „Merge protocol“ von super-review und nur über super-board-merge-gate.sh; danach schließt du die Karte mit „harness karte abschliessen <Nummer>“. Ohne bestandene Prüfung führst du nichts zusammen. Hält das Gate an, gilt sein Ausgang.",
  aus: "Du führst nicht zusammen: Deine Arbeit endet mit dem Bericht, und die Karte bleibt offen in Review; nach dem Zusammenführen schließt sie „harness karte abschliessen <Nummer>“.",
};

/** `{ block }`, wenn der Lauf nicht beginnen darf, sonst `{ hints, extra }`; `extra` nennt je Karte, was ihre Agenten zusätzlich gesagt bekommen. */
export async function check(ctx, { args, dir }, { free = freeGb } = {}) {
  const projekt = ctx.project;
  if (!projekt) return { block: "Angehalten: Dieser Ordner gehört zu keinem Projekt des Harness. Trag ihn zuerst ein: harness projekt eintragen --projekt <Name>" };
  const board = boardFile(dir);
  const stop = gap(dir, projekt) ?? sharedAccount(ctx, localLogin(ctx, projekt), agentAccount(ctx, board));
  if (stop) return { block: `Angehalten: ${stop}` };
  const fresh = await freshen(ctx, { projekt, dir });
  if (effective(ctx.settings, { projekt, sitzung: ctx.session }, "laufart").wert === "claude-p") {
    return { block: "Angehalten: Die Laufart steht hier auf claude-p (Einstellung „laufart“), super-board läuft also ohne diese Sitzung. Gib beanspruchte Karten wieder frei, nimm .claude/super-board/inflight/workflow-wave.lock weg und starte mit: bash .claude/bin/super-board-run.sh" };
  }
  let input = args;
  if (typeof args === "string") try { input = JSON.parse(args); } catch { return null; }
  // Ohne Karten bricht das Skript von super-board selbst mit einer Erklärung ab.
  const cards = Array.isArray(input?.cards) ? input.cards.filter((card) => Number(card?.number)) : [];
  if (!cards.length) return null;
  const run = { projekt, repo: await githubRepo(dir), cards };
  await clearDone(ctx, projekt);

  let found;
  try { found = await Promise.all(cards.map((card) => readCard(ctx, { projekt, nummer: card.number }))); }
  catch (error) {
    const full = await claim(ctx, run, await free());
    return full ? { block: `Angehalten: ${full}` } : { hints: [...fresh, `Der Harness konnte die Karten vor dem Lauf nicht prüfen: ${error.message}`] };
  }
  const withCode = cards.filter((card, index) => found[index].danach === "software" || found[index].weg === "software");
  const reasons = cards.map((card, index) => against(card, found[index])).filter(Boolean);
  // Ohne die Erlaubnis hält release.mjs jeden Zweig an, und jede Karte landet gebaut in Blocked (docs/testlauf-ohne-code.md).
  if (withCode.length && effective(ctx.settings, { projekt, sitzung: ctx.session }, "zweigeHochladen").wert !== true) {
    reasons.push(`${withCode.length === 1 ? `Karte ${withCode[0].number} läuft` : `Die Karten ${names(withCode)} laufen`} auf dem Software-Weg, und dort lädt jede Karte ihren eigenen Zweig hoch (nie main). Das ist im Projekt ${projekt} nicht erlaubt. Erlauben kann es nur der Mensch, im Fenster unter Einstellungen oder im Terminal: ${terminalCommand(["einstellung", "setzen", "--feld", "zweigeHochladen", "--wert", "ja", "--projekt", projekt])}`);
  }
  if (reasons.length) return { block: `Angehalten: ${reasons.join(" ")}${reasons.some((text) => text.includes("kann noch niemand arbeiten")) ? ` ${REPAIR}` : ""}` };

  const full = await claim(ctx, { ...run, repo: found[0].repo ?? run.repo, cards: cards.map((card, index) => ({ ...card, title: found[index].titel })) }, await free());
  if (full) return { block: `Angehalten: ${full}` };
  const rule = (await orderBranch(dir)) ? "zweig" : mainSwitch(ctx, projekt) ? "an" : "aus";
  const load = (types) => Object.fromEntries(Object.entries(types).map(([type, name]) => [type, addition(name)]).filter(([, text]) => text).map(([type, text]) => [type, filled(text, ctx).replace("{zusammenfuehren}", MERGE_WORDS[rule])]));
  const [plain, code] = [load(Object.fromEntries(LANES.map((type) => [type, type]))), load({ pruefer: "pruefer-code" })];
  return { ...(fresh.length ? { hints: fresh } : {}), extra: Object.fromEntries(cards.map((card) => [card.number, withCode.includes(card) ? code : plain]).filter(([, texts]) => Object.keys(texts).length)) };
}
