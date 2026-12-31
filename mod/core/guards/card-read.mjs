// „Karte lesen, bevor etwas geändert wird“: Kam der Inhalt der Karte beim Start oder nach einer Zusammenfassung nicht an (rules/card.mjs), hält diese Sperre die Sitzung einmal an, bevor sie
// eine Datei ändert, etwas festhält oder ausliefert, an eine Karte schreibt oder eine Sitzung startet, und nennt den Befehl. Lesen, Antworten und Nachrichten hält sie nie an.
// Grenze: Was ein eigenes Skript schreibt, sieht sie nicht.
import path from "node:path";
import { effective } from "../lib/settings.mjs";
import * as store from "../sessions/store.mjs";
import { changedFiles, commits } from "./changed-files.mjs";
import { simpleForms } from "./mentions.mjs";
import { deliveries } from "./release.mjs";
import { commands, writtenFiles } from "./shell.mjs";
import { isFree } from "./way.mjs";

const START = /^mcp__ccd_session__(?:start_session|hand_off_to_session)$/u;
const FILES = /^(?:Edit|MultiEdit|Write|NotebookEdit)$/u;
/** Die Kartenbefehle, die nur lesen. */
const READS = new Set(["zeigen", "liste"]);

const writesCard = ({ words }) => {
  const at = words.findIndex((word, index) => word === "karte" && words.slice(0, index).some((before) => /(?:^|[\\/])harness(?:\.mjs|\.cmd|\.exe)?$/iu.test(before)));
  return at >= 0 && Boolean(words[at + 1]) && !READS.has(words[at + 1]) && !words.includes("--hilfe");
};

async function changes(input, ctx) {
  const { command, file_path: file, notebook_path: notebook } = input.tool_input ?? {};
  if (START.test(input.tool_name)) return true;
  if (FILES.test(input.tool_name)) return !isFree(ctx, path.resolve(ctx.cwd, String(file ?? notebook ?? "")));
  if (typeof command === "string") {
    const forms = simpleForms(command, input.tool_name);
    if (commands(forms?.reading ?? command, ctx.cwd).flatMap((entry) => [...writtenFiles(entry), ...changedFiles(entry)]).some((name) => !isFree(ctx, name))) return true;
    const list = commands(forms?.outward ?? command, ctx.cwd);
    if (list.some(writesCard) || (await commits(list)).length) return true;
  }
  return (await deliveries(input, ctx)).length > 0;
}

export async function handle(input, ctx) {
  if (!ctx.session) return null;
  const record = store.read(ctx.harness, ctx.session);
  const open = record?.karteFehlt;
  if (!open || store.ownCard(record)?.nummer !== open.nummer) return null;
  if (effective(ctx.settings, { sitzung: ctx.session, projekt: open.projekt }, "karteLesen").wert !== true || !await changes(input, ctx)) return null;
  // Einmal angehalten ist genug: Ohne Netz ließe sich die Karte sonst nie lesen, und alles stünde still.
  await store.update(ctx.harness, ctx.session, (entry) => { delete entry.karteFehlt; });
  return { block: `Angehalten: Der Inhalt von Karte ${open.nummer} ist bei dir nicht angekommen. Lies sie, bevor du etwas änderst oder eine Sitzung startest: „harness karte zeigen ${open.nummer}${open.projekt ? ` --projekt ${open.projekt}` : ""}“. Führ den Schritt danach noch einmal aus; der Harness hält dafür nur dieses eine Mal an.` };
}
