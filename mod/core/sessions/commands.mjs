// Bereich „sitzung“: wofür diese Sitzung da ist, welche Sitzungen laufen und an welcher Karte diese hier arbeitet. Eine Karte beginnt man mit „harness karte beginnen“.
import { nudges } from "./clock.mjs";
import { KINDS, ROLE_NAMES } from "../lib/defaults.mjs";
import { done, HarnessError } from "../lib/result.mjs";
import { projectOf } from "../lib/root.mjs";
import { news } from "../rules/news.mjs";
import { RESUMED, STOPPED } from "./halt.mjs";
import { current, list, sessionName, startCard } from "./index.mjs";
import { NEXT, setKind } from "./kind.mjs";
import { read, update } from "./store.mjs";

/** Beginnt die genannte Karte. Die Art gilt dann schon: Erst mit ihr steht fest, nach welchem Weg die Karte begonnen wird. */
async function beginCard(ctx, projekt, nummer) {
  try { return await startCard(ctx, { card: { projekt, nummer } }); }
  catch (error) {
    if (error instanceof HarnessError) error.message = `Gespeichert ist „Direkt: ${projekt}“, die Karte ist aber nicht begonnen. ${error.message}`;
    throw error;
  }
}

/** Wer in einem Projektordner ein anderes Projekt wählt, muss auch dorthin wechseln: Im Ordner gelten immer dessen eigene Einstellungen. */
const elsewhere = (ctx, projekt) => {
  const here = projectOf(ctx.harness, ctx.cwd);
  return here && projekt && here !== projekt ? ` Diese Sitzung liegt aber im Ordner von ${here}, und dort gelten dessen Einstellungen: Wechsle in den Ordner von ${projekt}.` : "";
};

/** Eine Zeile der Liste. Arbeiten zwei Sitzungen an derselben Karte, unterscheidet sie nur der Titel in der App. */
function line(ctx, row) {
  const which = row.id === ctx.session ? "diese Sitzung" : sessionName(read(ctx.harness, row.id));
  const about = `(${ROLE_NAMES[row.typ]}${row.projekt ? `, ${row.projekt}` : ""})`;
  return row.name ? `${row.name} ${about}, ${which}` : `${which} ${about}`;
}

/** „Alles anhalten“ und zurück, je an der Sitzung gemerkt; `auftrag` reicht das Fenster an sie weiter. */
async function halt(ctx, on) {
  if (!ctx.session) throw new HarnessError("Diesen Befehl gibt es nur in einer Sitzung.", "KEINE_SITZUNG");
  await update(ctx.harness, ctx.session, (record) => { record.angehalten = on ? Date.now() : null; }, { selbst: !ctx.person });
  const auftrag = on ? STOPPED : RESUMED;
  return { ...done(on ? "Angehalten: Es gehen keine neuen Aufträge mehr hinaus." : "Es läuft weiter.", { auftrag }), text: auftrag };
}

export const commands = {
  anhalten: { hilfe: "  „Alles anhalten“: keine neuen Aufträge und Weckrufe, bis ein Mensch weiterlaufen lässt", run: (ctx) => halt(ctx, true) },
  weiter: { hilfe: "  nach „Alles anhalten“ weiterlaufen lassen (nur ein Mensch)", person: true, run: (ctx) => halt(ctx, false) },
  wecken: {
    hilfe: "  welche Orchestratoren einen Weckruf verpasst haben und jetzt anzustoßen sind (ruft der Mod)",
    async run(ctx) {
      const faellig = await nudges(ctx);
      return done(faellig.length ? `Ausgefallene Weckrufe: ${faellig.length}.` : "Kein Weckruf ist ausgefallen.", { faellig });
    },
  },
  art: {
    hilfe: "<neu|bestehend|recherche|direkt> [--projekt <Name>] [--karte <Nummer>]  wofür diese Sitzung da ist; danach gelten hier die Einstellungen dieses Projekts. --karte beginnt bei „direkt“ gleich die Karte",
    async run(ctx, args) {
      if (args.karte !== undefined && args._[0] !== "direkt") throw new HarnessError("Eine Karte (--karte) gibt es nur bei „direkt“. Sonst beginnst du sie mit „harness karte beginnen <Nummer>“.", "KARTE_NUR_DIREKT");
      const { art, projekt } = await setKind(ctx, { art: args._[0], projekt: typeof args.projekt === "string" ? args.projekt : null });
      ctx.reload();
      // Ab hier zählt der richtige Name des Projekts, nicht, wie er getippt war.
      ctx.project = projekt ?? ctx.project;
      const card = args.karte === undefined ? null : await beginCard(ctx, projekt, args.karte);
      // Claude arbeitet gleich weiter und erfährt hier, was jetzt gilt; wählt der Mensch im Fenster, erfährt es die Sitzung mit der nächsten Nachricht.
      const text = [ctx.person || ctx.agent ? null : await news(ctx), card?.mehr].filter(Boolean).join("\n\n");
      // Ein Orchestrator erledigt die Karte auch auf „Direkt“ nicht selbst.
      const next = art === "direkt" && card?.typ === "orchestrator" ? "" : ` ${NEXT[art](projekt, card)}`;
      return { ...done(`${KINDS[art]}${projekt ? `: ${projekt}` : ""}.${next}${elsewhere(ctx, projekt)}`, { art, projekt, karte: card && { nummer: card.nummer, titel: card.titel } }), ...(text ? { text } : {}) };
    },
  },
  liste: {
    hilfe: "die laufenden Sitzungen dieses Harness",
    run(ctx) {
      const rows = list(ctx);
      return { ...done(`${rows.length === 1 ? "Eine Sitzung läuft" : `${rows.length} Sitzungen laufen`}.`, { sitzungen: rows }), text: rows.map((row) => line(ctx, row)).join("\n") || "Keine Sitzung läuft." };
    },
  },
  aktiv: {
    hilfe: "die Karte dieser Sitzung mit ihrem Plan",
    async run(ctx) {
      if (!ctx.session) throw new HarnessError("Diesen Befehl gibt es nur in einer Sitzung.", "KEINE_SITZUNG");
      const card = await current(ctx);
      if (!card) return done("Diese Sitzung arbeitet an keiner Karte. Beginne eine mit „harness karte beginnen <Nummer>“.", { karte: null });
      const open = card.plan.filter((step) => step.stand !== "erledigt").length;
      return done(`Karte ${card.nummer}: ${card.titel}. ${open ? `Noch ${open} von ${card.plan.length} Schritten offen.` : "Alle Schritte sind erledigt."}`, { karte: card });
    },
  },
};
