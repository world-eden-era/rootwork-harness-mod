// Die Einstellungen, die für alle Profile gelten, so wie das Fenster sie zeichnet: aus derselben Liste, nach der der Befehl prüft (defaults.mjs). Ein neues Feld dort steht damit
// ohne weiteres Zutun in der Seitenleiste.
import { HARNESS_FIELDS, defaults } from "./defaults.mjs";

/** Fällt mit einem späteren Auftrag ganz weg und kommt darum nicht mehr ins Fenster. */
const OHNE_FENSTER = ["regeln.konzept"];

const at = (object, dotted) => dotted.split(".").reduce((value, key) => value?.[key], object);

/** Ein Wert in der Schreibweise, die `einstellung setzen --wert` wieder liest: ja oder nein als an/aus, Listen mit Komma, Zuordnungen und Daten als JSON. */
function alsText(art, value) {
  if (art === "jaNein") return value === true ? "an" : "aus";
  if (art === "texte" || art === "liste") return value.join(", ");
  if (art === "zuordnung" || art === "daten") return JSON.stringify(value);
  return String(value);
}

/** `settings`: die Einstellungen mit Vorgaben; `own`: nur was in der Datei steht. */
export function harnessFelder(settings, own = {}) {
  const standard = defaults();
  return Object.entries(HARNESS_FIELDS)
    .filter(([feld]) => !OHNE_FENSTER.includes(feld))
    .map(([feld, field]) => {
      const { werte, min, max, text } = field;
      // Ein Feld mit fester Auswahl trägt in der Liste nur seine Werte, keine Art.
      const art = werte && field.art !== "liste" ? "werte" : field.art;
      return {
        feld,
        art,
        text,
        ...(werte ? { werte } : {}),
        ...(art === "zahl" ? { von: min, bis: max } : {}),
        wert: alsText(art, at(settings, feld)),
        mitgeliefert: alsText(art, at(standard, feld)),
        eingestellt: at(own, feld) !== undefined,
      };
    });
}
