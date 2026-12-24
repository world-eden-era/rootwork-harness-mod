// Einstellungen des neuen Harness als Felder lesen und setzen; Umstellen und Anschließen benutzen dasselbe.
import { LEVEL_FIELDS } from "../lib/defaults.mjs";

export { readOwn, readSettings, setField } from "../lib/settings.mjs";

/** Was jemand für dieses Feld gesetzt hat, oder undefined. Die Felder je Ebene stehen in settings.json unter `harness`. */
export const stored = (own, feld) => (LEVEL_FIELDS[feld] ? `harness.${feld}` : feld).split(".").reduce((at, key) => at?.[key], own);
