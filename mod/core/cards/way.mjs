// Der Arbeitsweg einer Karte, an einer einzigen Stelle. Das Etikett an der Karte gewinnt (weg:direkt, weg:einfach, weg:erweitert, weg:software); ohne Etikett gilt, was für die
// Sitzung, das Projekt oder das Zugangs-Profil eingestellt ist.
// `weg` sagt, wie die Karte erledigt wird. `danach` sagt, nach welchem Weg freigegeben, getestet, geprüft und abgeschlossen wird: Der direkte Weg hat dafür nichts Eigenes, und bei
// einer Unterkarte bestimmt die Auftragskarte darüber mit.
import { BOARD_WAYS, WAY_NAMES, WAYS } from "../lib/defaults.mjs";
import { HarnessError } from "../lib/result.mjs";
import { effective } from "../lib/settings.mjs";
import { choseDirect, lastWay } from "./owner.mjs";

/** Von wenig zu viel Prüfung. */
const STRICT = ["einfach", "erweitert", "software"];
const COLORS = { direkt: "c5def5", einfach: "0e8a16", erweitert: "fbca04", software: "5319e7" };
const ABOUT = {
  direkt: "Arbeit an dieser Karte selbst, Test und Prüfung nach dem Weg der Auftragskarte",
  einfach: "Eine Sitzung mit dem Owner: Sie arbeitet, testet und prüft an dieser Karte",
  erweitert: "super-board: Bauer, Tester und Prüfer sind verschiedene Agenten",
  software: "super-board mit Code: Zweig, Pull Request, Tests und Prüfgate",
};

export const wayLabel = (weg) => `weg:${weg}`;
export const labelLook = (weg) => ({ color: COLORS[weg], description: ABOUT[weg] });
/** Die Wege, die an der Karte stehen. */
export const waysOn = (labels = []) => labels.map((label) => /^weg:\s*([a-z]+)$/iu.exec(label)?.[1].toLowerCase()).filter((name) => WAYS.includes(name));
export const strictest = (ways) => STRICT.findLast((name) => ways.includes(name)) ?? null;
export const onBoard = (weg) => BOARD_WAYS.includes(weg);

/** `labels`: die Etiketten der Karte, `eltern`: die der Auftragskarte darüber. */
export function wayOf(ctx, { labels = [], eltern = [], projekt = ctx.project, sitzung = ctx.session } = {}) {
  const own = waysOn(labels);
  const set = effective(ctx.settings, { sitzung, projekt }, "arbeitsweg").wert;
  const weg = own.includes("direkt") ? "direkt" : strictest(own) ?? set;
  // „Direkt“ gilt nur der Sitzung: Darunter zählt, was Projekt und Profil sagen, mit dem Profil, das diese Sitzung benutzt.
  const below = set === "direkt" ? effective(ctx.settings, { projekt, profil: effective(ctx.settings, { sitzung, projekt }, "profil").wert }, "arbeitsweg").wert : set;
  return { weg, danach: strictest([...own, ...waysOn(eltern)]) ?? (weg === "direkt" ? below : weg), etikett: own.length > 0 };
}

/** Ob eine Sitzung diesen Weg an eine Karte schreiben darf: Weniger Prüfung als eingestellt wählt nur der Mensch, im Chat oder selbst. `teil`: Unterkarten schneidet der Planer selbst für den direkten Weg. */
export function mayLabel(ctx, { weg, projekt, bisher = [], teil = false }) {
  if (!WAYS.includes(weg)) throw new HarnessError(`Den Arbeitsweg „${weg}“ gibt es nicht. Es gibt: ${WAYS.join(", ")}.`, "WEG_UNBEKANNT");
  if (ctx.person) return;
  const { danach } = wayOf(ctx, { labels: bisher, projekt });
  if (weg === "direkt") {
    if (teil || waysOn(bisher).includes(weg) || choseDirect(ctx)) return;
    throw new HarnessError("„Direkt“ wählt nur der Mensch: Frag ihn im Chat, ob diese Sitzung die Karte selbst erledigen soll, und versuch es nach seiner Antwort noch einmal.", "WEG_NICHT_GEWAEHLT");
  }
  if (STRICT.indexOf(weg) >= STRICT.indexOf(danach) || lastWay(ctx) === weg) return;
  throw new HarnessError(`Hier gilt der Weg „${WAY_NAMES[danach]}“. Einen Weg mit weniger Prüfung wählt nur der Mensch: Frag ihn im Chat, und versuch es nach seiner Antwort noch einmal.`, "WEG_NICHT_GEWAEHLT");
}
