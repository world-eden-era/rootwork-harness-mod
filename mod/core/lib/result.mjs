// Das Ergebnis eines Befehls: ein Satz für Menschen und die Daten für Programme. Der Satz steht im Fenster und in der Antwort an Claude.
export class HarnessError extends Error {
  /** `satz` sagt einem Menschen, was nicht ging und was er tun kann; `code` ist für Programme und Tests. */
  constructor(satz, code = "FEHLER", daten = undefined) {
    super(satz);
    this.name = "HarnessError";
    this.code = code;
    this.daten = daten;
  }
}
/** Ein Satz, dem noch einer folgt: Fehlt ihm der Punkt, wie bei Meldungen von Windows, bekommt er einen. */
export const ended = (satz) => String(satz).trim().replace(/(?<![.!?:][“")]?)$/u, ".");
export const done = (satz, daten = undefined) => ({ ok: true, satz, ...(daten === undefined ? {} : { daten }) });
export const failed = (error) => ({
  ok: false,
  satz: error instanceof HarnessError ? error.message : `Das hat nicht geklappt: ${error?.message ?? error}`,
  code: error?.code ?? "FEHLER",
  ...(error?.daten === undefined ? {} : { daten: error.daten }),
});
