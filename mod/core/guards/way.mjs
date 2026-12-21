// Arbeitsweg-Sperre: Beim Arbeiten sagt sie einmal je Sitzung, was an der Karte fehlt, und hält nie an. Anhalten kann sie nur das Abschließen und
// Ausliefern, und nur auf der Stufe „sperre“. Die Karte ist der einzige Beleg: Gibt es eine, und ist jeder Planpunkt erledigt?
import fs from "node:fs";
import path from "node:path";
import { isFile, isInside, writeText } from "../lib/files.mjs";
import { runtimeDir } from "../lib/root.mjs";
import { branchesOf } from "./approval.mjs";
import { releaseActions } from "./release.mjs";
import { commands, currentBranch } from "./shell.mjs";

const POINTS = ["problem", "intent", "goal", "scope"];
const NAMES = { plan: "der Plan", problem: "Problem", intent: "Intent", goal: "Goal", scope: "Scope" };

const listed = (words) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} und ${words.at(-1)}`);

// Ob ein Aufruf eine Karte fertig setzt oder etwas ausliefert.
function closes({ program, words, cwd }, branches) {
  const has = (...parts) => parts.every((part) => words.includes(part));
  if (program === "gh") return has("pr", "merge") || has("issue", "close");
  if (program === "git") return words.includes("merge") && !words.some((word) => /^--(?:abort|quit)$/u.test(word)) && branches.includes(currentBranch(cwd));
  if (program === "npm" || program === "pnpm" || program === "yarn") return words.includes("publish");
  if (program === "vercel") return words.includes("--prod");
  const cli = words.findIndex((word) => /(?:^|[\\/])(?:cli\.mjs|harness)$/u.test(word));
  if (cli < 0 || words[cli + 1] !== "karte") return false;
  return words[cli + 2] === "abschliessen" || (words[cli + 2] === "spalte" && words.some((word) => /^(?:--\w+=)?Done$/iu.test(word)));
}

async function activeCard(ctx) {
  const { current } = await import("../sessions/index.mjs");
  return (await current(ctx, ctx.session)) ?? null;
}

async function atClosing(line, ctx, level) {
  const branches = branchesOf(ctx.settings);
  const delivers = commands(line, ctx.cwd).some((command) => closes(command, branches)) || (await releaseActions(line, ctx.cwd, ctx.env, ctx.settings)).length > 0;
  if (!delivers) return null;
  const card = await activeCard(ctx);
  const open = card?.plan?.filter((step) => step.stand !== "erledigt").length ?? 0;
  let text = null;
  if (!card) text = "Zum Abschließen und Ausliefern gehört eine Karte, und diese Sitzung arbeitet an keiner: Beginne eine Karte und führe den Befehl danach noch einmal aus.";
  else if (!card.plan?.length) text = `Die Karte ${card.nummer} hat keinen Plan: Trage ihn mit „harness karte ergaenzen ${card.nummer} -- <Schritt> <Schritt>“ nach und führe den Befehl danach noch einmal aus.`;
  else if (open) text = `An der Karte ${card.nummer} ${open === 1 ? "ist noch ein Planpunkt" : `sind noch ${open} Planpunkte`} offen: Erledige und hake ab, dann führe den Befehl noch einmal aus.`;
  if (!text) return null;
  return level === "sperre" ? { block: `Angehalten: ${text}` } : { hint: `Hinweis: ${text}` };
}

async function whileWorking(input, ctx) {
  const file = input.tool_input?.file_path ?? input.tool_input?.notebook_path;
  if (!ctx.session || typeof file !== "string" || !isInside(path.resolve(ctx.cwd, file), ctx.harness)) return null;
  const mark = path.join(runtimeDir(ctx.harness), "arbeitsweg", ctx.session.replace(/[^\w-]/gu, ""));
  if (isFile(mark)) return null;
  const card = await activeCard(ctx);
  let text = null;
  if (!card) text = "Diese Sitzung ändert Dateien, ohne an einer Karte zu arbeiten: Lege eine Karte an oder beginne eine.";
  else {
    // Nur was die Kartenform liefert, kann fehlen: Ohne das Feld sagt die Sperre nichts darüber.
    const missing = [...(card.plan?.length ? [] : ["plan"]), ...POINTS.filter((point) => point in card && !String(card[point] ?? "").trim())];
    if (missing.length) text = `An der Karte ${card.nummer} fehlt noch: ${listed(missing.map((name) => NAMES[name]))}. Trage das mit „harness karte ergaenzen ${card.nummer}“ nach.`;
  }
  // Einmal je Sitzung; der Satz bleibt liegen, damit das Fenster ihn zeigen kann.
  writeText(mark, text ?? "");
  return text ? { hint: `Hinweis: ${text}` } : null;
}

export async function handle(input, ctx) {
  const level = ctx.settings.sperren.arbeitsweg;
  if (level === "aus") return null;
  const line = input.tool_input?.command;
  return typeof line === "string" ? atClosing(line, ctx, level) : whileWorking(input, ctx);
}
