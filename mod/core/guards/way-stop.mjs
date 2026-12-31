// Am Ende einer Antwort: Meldet Claude die Arbeit als fertig, während die Karte noch offen ist, geht die Antwort einmal zurück. Sagt sie selbst, was offen ist, bleibt sie stehen.
// Ohne Karte steht hier, was sich während der Antwort geändert hat, ohne dass eine Karte davon weiß (unseen.mjs).
import fs from "node:fs";
import * as store from "../sessions/store.mjs";
import { answer } from "./shell.mjs";
import { after } from "./unseen.mjs";

const DONE = /(?<!\p{L})(?:fertig|erledigt|abgeschlossen|umgesetzt)(?!\p{L})/iu;
const NOT = /(?<!\p{L})(?:nicht|noch|nie|kein\p{L}*|sobald|wenn|falls|bevor|bis|ob|fast|halb|teilweise|wird|werden)(?!\p{L})/iu;
const REPORT = /^[\s>*_-]*gepr(?:ü|ue)ft gegen:/imu;
const LEFT = /^[\s>*_-]*offen:[ \t*_]*(?!\**\s*(?:nichts|nein|keine?)\b)(?:\S|\n\s*(?:[-*]|\d+\.)\s*\S)/imu;

/** Ob eine Antwort die Arbeit als fertig meldet, ohne selbst etwas Offenes zu nennen. */
export function claimsDone(text) {
  if (LEFT.test(text)) return false;
  return REPORT.test(text) || text.split(/(?<=[.!?:])\s|\n/u).some((sentence) => DONE.test(sentence) && !NOT.test(sentence) && !sentence.trim().endsWith("?"));
}

/** Die letzte Antwort; ältere Fassungen von Claude nennen sie nicht, dann steht sie am Ende des Protokolls. */
function lastAnswer(input) {
  if (typeof input.last_assistant_message === "string") return input.last_assistant_message;
  try {
    const { size } = fs.statSync(input.transcript_path);
    const handle = fs.openSync(input.transcript_path, "r");
    const buffer = Buffer.alloc(Math.min(size, 256 * 1024));
    fs.readSync(handle, buffer, 0, buffer.length, size - buffer.length);
    fs.closeSync(handle);
    for (const line of buffer.toString("utf8").split("\n").reverse()) {
      try {
        const entry = JSON.parse(line);
        const text = entry.type === "assistant" && !entry.isSidechain ? entry.message.content.filter((part) => part.type === "text").map((part) => part.text).join("\n") : "";
        if (text) return text;
      } catch { /* eine abgeschnittene Zeile */ }
    }
  } catch { /* ohne Protokoll keine Aussage */ }
  return "";
}

export async function handle(input, ctx) {
  const level = ctx.settings.sperren.arbeitsweg;
  const record = ctx.session ? store.read(ctx.harness, ctx.session) : null;
  const ref = store.cardOf(record, null);
  if (level === "aus" || !record) return null;
  if (!ref) return after(ctx, (await import("./way.mjs")).isFree);
  // Wer angehalten ist, wird nicht zum Weitermachen gemahnt.
  if (store.halted(ctx.harness, record)) return null;
  if (input.stop_hook_active || !claimsDone(lastAnswer(input))) return null;
  const { current } = await import("../sessions/index.mjs");
  const card = await current(ctx, ctx.session, null).catch(() => null);
  if (!card?.offen) return null;
  const open = card.plan.filter((step) => step.stand !== "erledigt");
  const text = open.length
    ? `An Karte ${card.nummer} ${open.length === 1 ? "ist noch ein Schritt" : `sind noch ${open.length} Schritte`} offen: ${open.slice(0, 5).map((step) => step.text).join("; ")}${open.length > 5 ? " und weitere" : ""}. Hake ab, was erledigt ist, mach den Rest fertig, oder sag dem Menschen, was offen bleibt.`
    : `Karte ${card.nummer} ist noch nicht abgeschlossen. Teste und prüfe sie nach ihrem Weg und schließ sie mit „harness karte abschliessen ${card.nummer}“ ab, oder sag dem Menschen, was noch fehlt.`;
  // Derselbe Stand wird nur einmal zurückgegeben; danach entscheidet der Mensch, der es liest.
  const state = `${card.repo}#${card.nummer}:${open.length}`;
  if (record.gemahnt === state) return null;
  await store.update(ctx.harness, ctx.session, (entry) => { entry.gemahnt = state; });
  return answer(level, text);
}
