// Vor dem Start eines Ablaufs (Werkzeug „Workflow“): Auch seine Agenten laufen mit dem Modell und dem Aufwand, die für ihren Agententyp eingestellt sind. Dazu legt der Harness eine dünne Hülle
// um das Skript; das Skript selbst bleibt Wort für Wort, wie es ist, auch die Datei von super-board im Projekt. Darum gilt eine spätere Wahl schon beim nächsten Lauf.
// Gemessen am 24.12.2026 mit claude -p: Claude nimmt das geänderte Skript an, und die Agenten laufen mit den Werten der Hülle.
import path from "node:path";
import { AGENT_NAMES, TYPES } from "../lib/defaults.mjs";
import { invisible } from "../guards/visible.mjs";
import { isFile, readText } from "../lib/files.mjs";
import { PLUGIN_NAME, projectDir, projectOf } from "../lib/root.mjs";
import { choiceFor } from "./catalog.mjs";
import { switchHint } from "./pre-tool.mjs";
import { router } from "./router.mjs";
import { CLUES, GENERAL } from "./types.mjs";

const MARK = "/* rootwork-harness: Modell und Aufwand je Agententyp */ return await (async (agent) => {";
const END = "\n/* rootwork-harness: Ende */ })";
/** Längere Skripte nimmt das Werkzeug nicht an. */
const LIMIT = 524288;

/** Die Stelle hinter `export const meta = {…}`, mit dem jedes Skript beginnt, oder null. Zeichenketten und Kommentare darin zählen nicht als Klammern. */
function endOfMeta(script) {
  const head = /^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*export\s+const\s+meta\s*=\s*(?=\{)/u.exec(script);
  if (!head) return null;
  const token = /(["'`])(?:\\[\s\S]|(?!\1)[^\\])*\1|\/\/[^\n]*|\/\*[\s\S]*?\*\/|[{}]/gu;
  token.lastIndex = head[0].length;
  let depth = 0;
  for (let found = token.exec(script); found; found = token.exec(script)) {
    if (found[0] === "{") depth += 1;
    else if (found[0] === "}" && (depth -= 1) === 0) return token.lastIndex;
  }
  return null;
}

/** Läuft im Ablauf selbst und kennt darum nur, was in `plan` steht. Jeder Aufruf geht sofort weiter, damit ein fortgesetzter Lauf seine fertigen Agenten wiederfindet. */
function dress(agent, plan) {
  const weight = {};
  const first = (text) => {
    const found = Object.entries(plan.clues).map(([typ, words]) => [new RegExp(`(?<!\\p{L})(?:${words})`, "iu").exec(text)?.index ?? Infinity, typ]).sort((a, b) => a[0] - b[0])[0];
    return found[0] < Infinity ? found[1] : null;
  };
  return (prompt, options = {}) => {
    const text = String(prompt ?? "");
    const [, lane, card] = (plan.board && /^(classify|preflight|build|qa|review):#(\d+)/u.exec(options.label ?? "")) || [];
    const role = { build: "bauer", qa: "tester", review: "pruefer" }[lane];
    const start = (more, note = "") => {
      // Die erste Zeile liest sessions/alive.mjs aus dem Protokoll des Agenten.
      const folder = lane ? `${role ? `Karte #${card}, Rolle ${role}.\n` : ""}` + `Ordner des Projekts: ${plan.folder} (dort liegen .claude/ und das Git; wechsle vor dem ersten Befehl dorthin).\n` : "";
      // Die Vorprüfung sieht mehrere Karten auf einmal; ihr Zusatz nennt, für welche er gilt.
      const plain = lane === "preflight" ? [...options.label.matchAll(/#(\d+)/gu)].map((found) => found[1]).filter((number) => plan.extra[number]?.vorpruefung) : [];
      const extra = plain.length ? `Die Karten ${plain.map((number) => `#${number}`).join(", ")} ${plan.extra[plain[0]].vorpruefung}` : plan.extra[card]?.[role] ?? "";
      const after = [extra, note].filter(Boolean).join("\n\n");
      return agent(folder || after ? `${folder}${text}${after ? `\n\n${after}` : ""}` : prompt, { ...options, ...more });
    };
    const kind = options.agentType ?? "";
    const own = kind.startsWith(`${plan.plugin}:`) ? kind.slice(plan.plugin.length + 1) : null;
    if (kind && !plan.general.includes(kind) && !plan.values?.[own]) return start({});
    if (lane === "classify") {
      if (plan.router) return start({}).then((found) => { weight[card] = found?.complexity; return found; });
      // Model Router aus: Der Helfer läuft weiter, denn er setzt auch fehlende Art-Etiketten und darf den Lauf anhalten. Nach der Schwere wird er nicht gefragt, und eine genannte verfällt.
      const { complexity, ...properties } = options.schema?.properties ?? {};
      const schema = options.schema && { ...options.schema, properties, required: (options.schema.required ?? []).filter((name) => name !== "complexity") };
      return start(schema ? { schema } : {}, "Die Schwere der Karte stufst du nicht ein: Der Model Router ist aus.").then((found) => found && { ...found, complexity: undefined });
    }
    if (lane === "preflight") return start({});
    const line = /^[ \t>*-]*Agententyp:[ \t*]*(\p{L}+)[ \t*]*(?:\(([^)\n]*)\))?/imu.exec(text);
    const said = own ?? role ?? plan.names[line?.[1].toLowerCase()];
    const guess = first(options.label ?? "") ?? first(options.phase ?? "") ?? first(text.slice(0, 300));
    const typ = said ?? (plan.values?.[guess] ? guess : "bauer");
    const heavy = typ !== "bauer" ? null : { low: "leicht", high: "schwer" }[weight[card]] ?? /leicht|schwer/iu.exec(line?.[2] ?? "")?.[0].toLowerCase();
    return start({ ...(said && plan.names[said] !== undefined ? { agentType: `${plan.plugin}:${said}` } : {}), ...(plan.values?.[heavy] ?? plan.values?.[typ]) });
  };
}

/** Legt die Hülle um das Skript (eine vorhandene wird ersetzt), ohne eine Zeile zu verschieben; null, wenn das Skript nicht wie verlangt beginnt. */
export function wrap(script, plan) {
  const at = script.indexOf(MARK);
  const plain = at < 0 ? script : script.slice(0, at) + script.slice(at + MARK.length, script.lastIndexOf(END));
  const end = endOfMeta(plain);
  if (end === null) return null;
  return `${plain.slice(0, end)}; ${MARK}${plain.slice(end).replace(/^[ \t]*;[ \t]?/u, "")}${END}((${dress.toString()})(agent, ${JSON.stringify(plan)}))\n`;
}

/** Modell und Aufwand je Agententyp, mit Model Router dazu das Modell des Bauers nach Schwere. Ein Ablauf kann kein lokales Modell benutzen; dann springt Claude ein. */
function valuesFor(ctx, projekt, routed) {
  const value = (type, schwere) => { const { model, effort } = choiceFor(ctx, type, { projekt, schwere }); return { model, effort }; };
  return { ...Object.fromEntries(TYPES.map((type) => [type, value(type)])), ...(routed ? { leicht: value("bauer", "leicht"), schwer: value("bauer", "schwer") } : {}) };
}

const told = ({ bauer, leicht, schwer, ...others }) => [
  `Bauer ${bauer.model} mit Aufwand ${bauer.effort}${leicht ? ` (Model Router an: leichte Karten ${leicht.model}, schwere ${schwer.model})` : ""}`,
  ...["planer", "tester", "pruefer"].map((type) => `${AGENT_NAMES[type]} ${others[type].model} mit Aufwand ${others[type].effort}`),
].join(", ");

/** Das Skript des Aufrufs: { text, folder } oder null. Eine Datei geht vor, wie beim Werkzeug selbst. */
function sourceOf(given, ctx, base) {
  const user = ctx.env?.CLAUDE_CONFIG_DIR || path.join(ctx.env?.USERPROFILE || ctx.env?.HOME || "", ".claude");
  const saved = (name) => [ctx.cwd, base, ctx.harness].map((dir) => path.join(dir, ".claude", "workflows", `${name}.js`)).concat(path.join(user, "workflows", `${name}.js`));
  const files = typeof given.scriptPath === "string" ? [ctx.cwd, base].map((dir) => path.resolve(dir, given.scriptPath)) : typeof given.name === "string" ? saved(given.name) : [];
  const file = files.find(isFile);
  if (file) return { text: readText(file), file };
  return typeof given.script === "string" && typeof given.scriptPath !== "string" ? { text: given.script, file: null } : null;
}

export async function handle(input, ctx, { check = null } = {}) {
  const given = input.tool_input ?? {};
  if (ctx.env?.ROOTWORK_HARNESS_LOKAL) return null;
  const base = ctx.project ? projectDir(ctx.harness, ctx.settings, ctx.project) : ctx.cwd;
  const found = sourceOf(given, ctx, base);
  const off = ctx.settings.modellEinsetzen === "aus";
  if (!found) return off ? null : { hint: `Den Ablauf „${given.name ?? given.scriptPath}“ findet der Harness nicht im Projekt; seine Agenten laufen darum nicht mit den Modellen aus den Einstellungen.` };
  const board = /name:\s*(["'])super-board-wave\1/u.test(found.text.slice(0, 2000));
  const root = board && found.file ? /^(.*)[\\/]\.claude[\\/]workflows[\\/][^\\/]+$/u.exec(found.file)?.[1] ?? base : base;
  const projekt = projectOf(ctx.harness, root) ?? ctx.project;
  const stop = board ? invisible(ctx, projekt) : null;
  if (stop) return { block: stop };
  // Welche Board-Datei die Agenten eines Laufs von super-board benutzen, richtet sich nach dem Schalter für den Hauptzweig.
  const merging = async () => board ? (await import("../software/launch.mjs")).mergeRule({ ...ctx, project: projekt }, { projekt, dir: root, args: given.args }) : null;
  // Ein fortgesetzter Lauf behält, womit er begonnen hat; sonst fingen seine fertigen Agenten neu an. Die Board-Datei behält ihren Namen, ihr Inhalt folgt dem Schalter von jetzt.
  if (given.resumeFromRunId && found.text.includes(MARK)) {
    const kept = await merging();
    return kept ? { updatedInput: { ...given, args: kept.args } } : null;
  }
  const launch = board ? await (check ?? (await import("../software/launch.mjs")).check)({ ...ctx, project: projekt }, { args: given.args, dir: root }) : null;
  if (launch?.block) return { block: launch.block };
  if (off && !board) return null;

  const routed = router(ctx, { projekt, board }).an;
  const values = off ? null : valuesFor(ctx, projekt, routed);
  const names = Object.fromEntries(TYPES.flatMap((type) => [[type, type], [AGENT_NAMES[type].toLowerCase(), type]]));
  const next = wrap(found.text, { plugin: PLUGIN_NAME, general: GENERAL, clues: CLUES, names, values, router: routed, board, folder: root.replaceAll("\\", "/"), extra: launch?.extra ?? {} });
  if (!next || next.length > LIMIT) return { hint: "Der Harness kann in diesem Ablauf keine Modelle einsetzen, weil das Skript anders aufgebaut oder zu lang ist; seine Agenten laufen mit den Werten dieser Sitzung." };
  const merge = await merging();
  const { scriptPath, name, ...rest } = given;
  const hints = [...(launch?.hints ?? []), ...(merge ? [merge.hint] : []), ...(values ? [`In diesem Ablauf gelten die eingestellten Werte: ${told(values)}. Will der Mensch für diese Sitzung andere, stellst du sie vorher um, zum Beispiel: ${switchHint(ctx, "pruefer", "opus")}`] : [])];
  return { updatedInput: { ...rest, ...(merge ? { args: merge.args } : {}), ...(found.file ? {} : name ? { name } : {}), script: next }, ...(hints.length ? { hint: hints.join("\n") } : {}) };
}
