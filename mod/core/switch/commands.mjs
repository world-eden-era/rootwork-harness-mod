// Bereich „umstellung“: in diesem Harness-Ordner vom alten Harness auf das Plugin wechseln und zurück. Ein- und Zurückschalten nur ein Mensch.
import { done } from "../lib/result.mjs";
import { terminalCommand } from "../lib/root.mjs";
import { checkAfter, selfCheck } from "../system/check.mjs";
import { connect, oldOf } from "../system/connect.mjs";
import { uninstallCommand } from "../system/words.mjs";
import { ownFiles } from "../update/place.mjs";
import { compareHere, compareLines } from "./compare.mjs";
import { onlyHere, onlyHereSentence } from "./only-here.mjs";
import { isOldHarness, placesOf, readOld, readyWords } from "./old.mjs";
import { takeRules } from "./rules.mjs";
import { NO_PLACE, status, steering, steeringWords, switchBack, switchOn } from "./switch.mjs";

const PLACE = { hier: "im selben Ordner", sicherung: "in der Sicherung", daneben: "im Nachbarordner", genannt: "in einem genannten Ordner" };

/** Was der alte Harness hatte und der neue nicht, und welche Arbeit es nur dort gibt: { alterHarness, nurDort, fehltImNeuen, nichtUebernommen, ready }. */
async function compared(ctx, old) {
  if (!old) return { alterHarness: null, nurDort: [], fehltImNeuen: { anders: [], bleibt: [], weg: [] }, nichtUebernommen: [], ready: "" };
  const values = readOld(old, ctx.harness);
  return { alterHarness: old, nurDort: await onlyHere(old), fehltImNeuen: await compareHere(old, ctx), nichtUebernommen: values.fremd.map((feld) => ({ feld, grund: NO_PLACE })), ready: readyWords(ctx.harness, values) };
}
const comparedLines = (ctx, found) => [
  onlyHereSentence(found.nurDort),
  ...compareLines(found.fehltImNeuen, ctx.harness, found.alterHarness?.ort === "hier"),
  found.nichtUebernommen.length ? `Einstellungen des alten Harness, für die es hier keinen Platz gibt: ${found.nichtUebernommen.map((entry) => entry.feld).join(", ")}.` : null,
  found.ready,
].filter(Boolean);

const NO_RECORD = "Die Aufzeichnung der Umstellung fehlt.";

export const commands = {
  stand: {
    hilfe: "ob hier noch der alte Harness läuft, wo er liegt, was dort nur einmal da ist und was es im neuen nicht gibt",
    async run(ctx) {
      const found = status(ctx.harness);
      const old = oldOf(ctx.harness);
      const extra = await compared(ctx, old);
      const words = found.alterHarnessAktiv ? steeringWords(steering(ctx.harness)) : "";
      const sentence = found.halb ? `Die Umstellung ist nur halb fertig: Ein Teil des alten Harness liegt in diesem Ordner, der Rest in der Sicherung. Verloren ist nichts. Fertig umstellen: ${terminalCommand(["umstellung", "einschalten"])} Ganz zurück zum alten: ${terminalCommand(["umstellung", "zurueck"])}`
        : found.alterHarnessAktiv
        ? words ? `In diesem Ordner läuft noch der alte Harness (${words}). Solange halten sich Sperren und Regeln des neuen zurück.` : "In diesem Ordner liegt noch der alte Harness; er steuert nichts mehr."
        : found.umgestellt ? "Dieser Ordner ist auf den neuen Harness umgestellt." : "Hier läuft kein alter Harness.";
      const place = old && old.ort !== "hier" ? ` Der alte Harness liegt ${PLACE[old.ort]}: ${placesOf(old).join(" und ")}.` : "";
      const lost = found.aufzeichnungFehlt ? ` ${NO_RECORD} Neu anlegen: ${terminalCommand(["umstellung", "einschalten"])} Zurück zum alten: ${terminalCommand(["umstellung", "zurueck"])}` : "";
      return { ...done(`${sentence}${place}${lost}`, { ...found, ...extra, befehl: terminalCommand(["umstellung", "einschalten"]) }), text: comparedLines(ctx, extra).join("\n") };
    },
  },
  einschalten: {
    hilfe: "ersetzt den alten Harness in diesem Ordner: Was zu ihm gehört, zieht in eine Sicherung um; seine Einstellungen werden übernommen. Gelöscht wird nichts",
    person: true,
    async run(ctx) {
      const result = await switchOn(ctx);
      ctx.reload();
      const joined = await connect(ctx);
      ctx.reload();
      const points = await checkAfter(ctx, joined.punkte);
      const old = oldOf(ctx.harness);
      const extra = await compared(ctx, old);
      const data = { ...result, geaendert: result.geaendert || joined.geaendert, schritte: joined.schritte, fehlt: points, ...extra, nichtUebernommen: result.nichtUebernommen };
      const lines = [...result.hinweise ?? [], ...joined.hinweise, ...comparedLines(ctx, extra)];
      if (!result.geaendert) {
        const did = [...(result.aufzeichnung ? [`Die Aufzeichnung der Umstellung fehlte; sie ist aus der Sicherung neu angelegt (${placesOf(old).join(" und ")})`] : []), ...joined.schritte];
        return { ...done(`Hier läuft kein alter Harness. ${did.length ? `${did.join(". ")}.` : "Es war nichts zu tun."}`, data), text: old ? lines.join("\n") : "" };
      }
      const parts = [`Umgestellt: ${result.aufrufe} Aufrufe des alten Harness sind abgeschaltet und gesichert.`];
      if (result.sicherungen.length) parts.push(`Alles, was zu ihm gehört, liegt jetzt in ${result.sicherungen.join(" und ")}. Gelöscht wurde nichts.`);
      if (result.einstellungen.length) parts.push(`Übernommene Einstellungen: ${result.einstellungen.join(", ")}.`);
      if (result.nichtUebernommen.length) parts.push(`Nicht übernommen: ${result.nichtUebernommen.map((entry) => entry.feld).join(", ")}.`);
      if (result.geblieben.length) parts.push(`Stehen geblieben, weil es nicht zum alten Harness gehört: ${result.geblieben.join(", ")}.`);
      parts.push(`Neue Sitzungen arbeiten mit dem neuen Harness. Rückgängig: ${terminalCommand(["umstellung", "zurueck"])}`);
      return { ...done(parts.join(" "), data), text: lines.join("\n") };
    },
  },
  regeln: {
    hilfe: "holt die eigenen Regeldateien des alten Harness und seine Rollentabelle als Kopie; der alte bleibt, wie er ist, und überschrieben wird nichts",
    person: true,
    run(ctx) {
      const old = oldOf(ctx.harness);
      const files = old ? takeRules(ctx, old) : [];
      if (!files.length) return done(old ? `Im alten Harness (${old.ordner}) liegen keine eigenen Regeln, die hier fehlen.` : "Zu diesem Ordner gibt es keinen alten Harness.", { uebernommen: files });
      return done(`Übernommen aus ${old.ordner}: ${files.join(", ")}. Neue Sitzungen lesen sie mit. Sieh sie durch und streich, was der neue Harness schon regelt; sie können auch Befehle nennen, die es hier nicht gibt.`, { uebernommen: files });
    },
  },
  zurueck: {
    hilfe: "stellt den alten Harness mit allem, was beim Umstellen umgezogen ist, wieder her",
    person: true,
    async run(ctx) {
      const result = await switchBack(ctx);
      if (!result.geaendert) return done("Hier ist nichts umgestellt.", result);
      ctx.reload();
      await selfCheck(ctx);
      // Der alte Harness prüft seinen Ordner selbst und kennt die Dateien des neuen nicht.
      const strange = isOldHarness(ctx.harness) ? ownFiles(ctx.harness) : [];
      const check = strange.length ? ` Der neue Harness bleibt daneben eingerichtet. Prüft sich der alte selbst (doctor), meldet er darum unbekannte Einträge in .rootwork-harness: ${strange.join(", ")}. Sie gehören dem neuen, dem alten fehlt nichts. Ganz weg nimmt den neuen: ${uninstallCommand(ctx.harness)}` : "";
      const kept = result.neuGebaut ? ` ${NO_RECORD.replace("fehlt", "fehlte")} Der Harness hat die Sicherung neu zugeordnet; Einstellungen, die er beim Umstellen übernommen hatte, sind darum geblieben.` : "";
      const aside = result.beiseite.length ? ` Was seither an derselben Stelle neu entstanden ist, liegt jetzt daneben: ${result.beiseite.join(", ")}.` : "";
      return done(`Zurückgestellt: Der alte Harness läuft in diesem Ordner wieder. Neue Sitzungen arbeiten mit ihm.${aside}${kept}${check}`, result);
    },
  },
};
