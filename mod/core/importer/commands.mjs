// Bereich „import“: ein Projekt mit Roadmap, Arbeitspaketen und Aufgaben nach GitHub übernehmen. Angelegt wird nur nach dem Klick eines Menschen.
import { comparable } from "../lib/files.mjs";
import { done, HarnessError } from "../lib/result.mjs";
import { alsQuelle, einsortieren, mitQuelle, planen, quellen, stand, ziel } from "./index.mjs";
import { ausfuehren } from "./run.mjs";

const text = (args, name) => typeof args[name] === "string" ? args[name] : null;
const zielAus = (ctx, args) => ziel(ctx, { projekt: text(args, "projekt"), pfad: text(args, "pfad") });
const stueck = (zahl, eins, viele) => `${zahl} ${zahl === 1 ? eins : viele}`;
const zahlen = (karten, status) => karten.filter((k) => k.status === status).length;
const punkte = (rows) => rows.map((row) => `- ${row}`);
const gruende = (rows) => rows.map((row) => `- ${row.titel}: ${row.grund}`);
const hinweisSatz = (hinweise) => (hinweise.length ? ` ${hinweise.length === 1 ? "Ein Hinweis sagt" : `${hinweise.length} Hinweise sagen`}, was nicht oder nicht sicher mitkommt.` : "");

/** Was fertig ist, als Satzteil: „4 von 6 Karten, 2 von 2 Projektphasen“. */
const fertigText = ({ karten, phasen, abnahmen }) => [[karten, "Karten"], [phasen, "Projektphasen"], [abnahmen, "Abnahmen"]].filter(([[, alle]]) => alle).map(([[ist, alle], was]) => `${ist} von ${alle} ${was}`).join(", ") || "nichts";

const SCHRITTE = { karte: "die Karte selbst", text: "Text", spalte: "Spalte", etikett: "Etikett", datum: "Datum", eltern: "Projektphase", meilenstein: "Meilenstein", zustand: "Abschluss" };

export const commands = {
  quellen: {
    hilfe: "welche Projekte sich importieren lassen, mit Vorschau aus den Dateien",
    async run(ctx) {
      const result = await quellen(ctx);
      return { ...done(`${stueck(result.length, "Projekt steht", "Projekte stehen")} zum Importieren bereit.`, { quellen: result }), text: result.map((q) => [`${q.id}: ${stueck(q.karten.length, "Karte", "Karten")}, ${stueck(q.phasen.length, "Projektphase", "Projektphasen")}`, ...q.hinweise.map((h) => `  - ${h}`)].join("\n")).join("\n") };
    },
  },
  vorschau: {
    hilfe: "--projekt <Name> | --pfad <Ordner oder Datei>  (legt nichts an)",
    async run(ctx, args) {
      const target = await mitQuelle(ctx, zielAus(ctx, args));
      const plan = await planen(ctx, target);
      const quelle = alsQuelle(ctx, plan);
      // Liegt die Quelle nicht im Ordner des Projekts, nennt der Satz beide: Ein falsches Ziel fällt so vor dem Anlegen auf.
      const woher = comparable(target.quelle) === comparable(target.ordner) ? "" : ` Gelesen aus ${target.quelle}, die Karten kommen in das Projekt im Ordner ${target.ordner}.`;
      const fehlt = plan.repo ? "" : " Das Projekt hat noch kein Repo auf GitHub; ohne Repo lässt sich nichts anlegen.";
      const satz = `${plan.id}: ${stueck(quelle.karten.length, "Karte", "Karten")}, davon ${zahlen(quelle.karten, "neu")} neu und ${zahlen(quelle.karten, "schonDa")} schon da, in ${stueck(quelle.phasen.length, "Projektphase", "Projektphasen")}.${target.fortgesetzt ? " Ein früherer Import ist nicht fertig geworden; hier geht er weiter." : ""}${woher}${fehlt}${hinweisSatz(quelle.hinweise)}`;
      const lines = quelle.karten.map((k) => `${k.status === "neu" ? "+" : "="} ${k.titel} (${[k.quelle, k.phase ?? "ohne Projektphase", `${k.planpunkte} Planpunkte`].filter(Boolean).join(", ")})${k.hinweis ? `: ${k.hinweis}` : ""}`);
      return { ...done(satz, { ...quelle, ausgelassen: plan.ausgelassen, gelesen: plan.quellen, repo: plan.repo, pfad: target.eigenerPfad ? target.quelle : null }), text: [...lines, ...(quelle.hinweise.length ? ["Hinweise:", ...punkte(quelle.hinweise)] : [])].join("\n") };
    },
  },
  ausfuehren: {
    hilfe: "--projekt <Name> | --pfad <Ordner oder Datei>  (legt Karten, Projektphasen und Abnahmen an)",
    person: true,
    async run(ctx, args) {
      const target = await mitQuelle(ctx, zielAus(ctx, args));
      const result = await ausfuehren(ctx, target);
      const { karten, phasen, abnahmen } = result.angelegt;
      const getan = `${stueck(karten, "Karte", "Karten")}, ${stueck(phasen, "Projektphase", "Projektphasen")} und ${stueck(abnahmen, "Abnahme", "Abnahmen")} angelegt, ${stueck(result.schonDa, "Karte war", "Karten waren")} schon da${result.ergaenzt ? `, ${stueck(result.ergaenzt, "Eintrag ist", "Einträge sind")} ergänzt` : ""}.`;
      // Einsortieren lässt sie nur das Fenster von selbst, mit einem Auftrag an seine Sitzung. Das Terminal druckt auch `lines`; dort steht, wie es hier geht.
      const ohne = result.ohnePhase.length;
      const phaseFehlt = !ohne ? "" : result.phasen ? ` ${stueck(ohne, "Karte hat", "Karten haben")} noch keine Projektphase.`
        : ` ${stueck(ohne, "Karte hat", "Karten haben")} keine Projektphase, denn das Projekt hat noch keine. Auf der Roadmap ${ohne === 1 ? "steht sie" : "stehen sie"} unter „Ohne Projektphase“.`;
      const lines = [
        ...(ohne && result.phasen && !result.weiter ? [`Einsortieren kann sie Claude: Sag in einer Sitzung „Sortiere die Karten von ${result.projekt} ein.“`] : []),
        ...(result.fehler.length ? ["Fehler:", ...gruende(result.fehler)] : []),
        ...(result.fehlt.length ? ["Es fehlt noch:", ...punkte(result.fehlt.map((f) => `${f.titel}: ${f.fehlt.map((schritt) => SCHRITTE[schritt]).join(", ")}`))] : []),
        ...(result.hinweise.length ? ["Hinweise:", ...punkte(result.hinweise)] : []),
      ];
      const mehr = lines.length ? { text: lines.join("\n") } : {};
      if (!result.weiter) return { ...done(`${getan}${target.fortgesetzt ? ` Damit ist der unterbrochene Import aus ${target.quelle} fertig.` : ""}${phaseFehlt}${hinweisSatz(result.hinweise)}${result.softwareWeg ? ` ${result.softwareWeg.satz}` : ""}`, result), ...mehr };
      const grund = result.unterbrochen ?? (result.fehler.length ? `Bei „${result.fehler[0].titel}“ ging etwas schief: ${result.fehler[0].grund}${result.fehler.length > 1 ? ` Außerdem gab es ${stueck(result.fehler.length - 1, "weiteren Fehler", "weitere Fehler")}.` : ""}` : "Es sind noch nicht alle Schritte getan.");
      const satz = `Der Import von ${result.projekt} ist noch nicht fertig. Fertig sind ${fertigText(result.fertig)}${result.fehlt.length ? `; ${stueck(result.fehlt.length, "Eintrag fehlt noch oder ist", "Einträge fehlen noch oder sind")} unvollständig` : ""}. Der Grund: ${grund} Mach weiter mit dem Knopf im Fenster oder in deinem Terminal mit: ${result.weiter} (nichts wird doppelt angelegt).`;
      return { ok: false, satz, code: "IMPORT_UNVOLLSTAENDIG", daten: result, ...mehr };
    },
  },
  stand: {
    hilfe: "--projekt <Name>  (ob der Import fertig ist, was angelegt ist und was noch ohne Projektphase ist)",
    async run(ctx, args) {
      const { id } = zielAus(ctx, args);
      const result = await stand(ctx, id);
      const halb = result.unterbrochen;
      const fertig = halb ? `der Import ist unterbrochen und noch nicht fertig${halb.fertigeKarten ? ` (${halb.fertigeKarten[0]} von ${halb.fertigeKarten[1]} Karten)` : ""}. Der Grund: ${halb.grund} Weitermachen kann nur der Mensch, im Fenster oder mit: ${halb.weiter} Bisher` : `${result.importiert ? `importiert am ${result.importiert}` : "noch nicht importiert"},`;
      return { ...done(`${id}: ${fertig} ${stueck(result.ohnePhase.length, "offene Karte", "offene Karten")} ohne Projektphase.`, result), text: [`Projektphasen: ${result.phasen.join(", ") || "keine"}`, ...result.ohnePhase.map((k) => `${k.nummer}: ${k.titel}`)].join("\n") };
    },
  },
  einsortieren: {
    hilfe: "--projekt <Name> --karte <Nummer,…> --phase <Name>",
    async run(ctx, args) {
      const { id } = zielAus(ctx, args);
      const nummern = String(text(args, "karte") ?? "").split(",").map((n) => Number(n.trim())).filter((n) => Number.isInteger(n) && n > 0);
      if (!nummern.length || !text(args, "phase")) throw new HarnessError("Es fehlen die Karte (--karte <Nummer>) und die Projektphase (--phase <Name>).", "ANGABE_FEHLT");
      const result = await einsortieren(ctx, id, nummern, text(args, "phase"));
      return done(`${stueck(result.karten.length, "Karte hängt", "Karten hängen")} jetzt unter „${result.phase}“.`, result);
    },
  },
};
