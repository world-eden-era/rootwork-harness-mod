// Was in ein Textfeld getippt ist, gilt ab dem ersten Zeichen, ohne dass jemand die Eingabetaste drückt (Fehler 91: Ein getippter Pfad wurde sonst übergangen). Es steht hier und nicht in
// $.state: Jeder Wechsel dort zeichnet das Fenster neu, und das Feld bekäme mitten im Tippen einen älteren Text zurück. Wird aus anderem Grund neu gezeichnet, steht der getippte Text wieder da.
const getippt = new Map<string, string>()

export const tippe = (feld: string, text: string): void => {
  getippt.set(feld, text)
}

export const getippterText = (feld: string): string => getippt.get(feld) ?? ''

export const leereFeld = (feld: string): void => {
  getippt.delete(feld)
}

/** Ein getippter Pfad, ohne die Anführungszeichen, die der Dateimanager von Windows beim Kopieren darum setzt. */
export const getippterPfad = (feld: string): string => getippterText(feld).trim().replace(/^"|"$/g, '')
