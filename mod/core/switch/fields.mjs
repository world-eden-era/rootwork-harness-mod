// Einstellungen des neuen Harness als Felder lesen und setzen; Umstellen und Anschließen benutzen dasselbe.
import { LEVEL_FIELDS } from "../lib/defaults.mjs";

export { readOwn, readSettings, setField } from "../lib/settings.mjs";

const lookup = (value, dotted) => dotted.split(".").reduce((at, key) => at?.[key], value);
/**
 * Was jemand für dieses Feld gesetzt hat, oder undefined. Ein Feld je Ebene zählt an der obersten: am gewählten Zugangs-Profil, ohne eines unter `harness`; welches gewählt ist, steht immer dort.
 */
export function stored(own, feld) {
  if (!LEVEL_FIELDS[feld]) return lookup(own, feld);
  const chosen = feld === "profil" ? null : own.profile?.find((profile) => profile.id === own.harness?.profil);
  return lookup(chosen ? chosen.werte : own.harness, feld);
}
