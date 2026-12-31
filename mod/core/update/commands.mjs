// Bereich „aktualisierung“: welche Fassung hier liegt und die neueste holen. Ob beim Start einer Sitzung von selbst aktualisiert wird, ist die Einstellung „aktualisierung“.
import { done, HarnessError } from "../lib/result.mjs";
import { openInstaller, WAYS } from "./installer.mjs";
import { status, update } from "./latest.mjs";

const when = (iso) => { const time = new Date(iso); return `${time.toLocaleDateString("de-DE")} um ${time.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr`; };

export const commands = {
  stand: {
    hilfe: "welche Fassung installiert ist, wann zuletzt nachgesehen wurde und ob eine neuere da war",
    run(ctx) {
      const found = status(ctx.harness, ctx.settings);
      const parts = [found.installiert ? `Installiert ist Version ${found.installiert}.` : "Hier ist keine Fassung eingerichtet."];
      if (found.neuer) parts.push(`Es gibt eine neuere (${found.neuester}).`);
      else if (found.geprueft) parts.push(`Du hast die neueste Version (nachgesehen am ${when(found.geprueft)}).`);
      else if (!found.fehler) parts.push("Ob es eine neuere gibt, wurde noch nicht nachgesehen.");
      if (found.fehler) parts.push(`Beim letzten Versuch ging etwas nicht: ${found.fehler}`);
      return done(parts.join(" "), found);
    },
  },
  jetzt: {
    hilfe: "holt die neueste Fassung, setzt sie ein und fragt nach, ob Claude sie übernommen hat",
    async run(ctx) {
      const result = await update(ctx, { apply: true });
      const sentence = result.aktualisiert
        ? `Der Harness ist jetzt auf Version ${result.fassung}${result.vorher && result.vorher !== result.fassung ? ` (vorher ${result.vorher})` : ""}. Neue Sitzungen laden sie.`
        : result.aelter ? `Hier liegt Version ${result.vorher}, sie ist neuer als die in der Quelle (${result.fassung}). Geändert wurde nichts.` : `Du hast die neueste Version (${result.vorher}).`;
      return done(sentence, result);
    },
  },
  installer: {
    hilfe: `<${Object.keys(WAYS).join("|")}>: öffnet dafür den mitgelieferten Installer für Windows`,
    async run(ctx, args) {
      const weg = args._[0];
      if (!Object.hasOwn(WAYS, weg ?? "")) throw new HarnessError(`Sag, was der Installer tun soll: ${Object.keys(WAYS).join(", ")}.`, "WEG_FEHLT");
      if (await openInstaller(ctx, weg)) return done(`Der Installer geht ${WAYS[weg]} auf.`, { weg });
      // Ohne Installer-Fenster (kein Windows oder noch nicht beiliegend) aktualisiert der Harness wie bisher selbst.
      if (weg === "aktualisieren") return commands.jetzt.run(ctx, args);
      throw new HarnessError(`Hier geht kein Installer ${WAYS[weg]} auf: Er liegt nur für Windows bei, und in diesem Harness fehlt er.`, "INSTALLER_FEHLT");
    },
  },
};
