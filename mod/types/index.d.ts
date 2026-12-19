// Vertrag des Mods „rootwork-harness-mod“: die Typen der Daten und die Werte in $.state.
// Der Mod hält keine zweite Wahrheit. Im Prototyp sind die Daten Beispieldaten (hooks/beispieldaten.ts) in der Form der echten Daten;
// später liest das Backend sie aus den Quellen, die docs/liste-anzeigen-und-knoepfe.md je Anzeige nennt.

/** Die drei Ebenen der Einstellungen: leer auf einer Ebene heißt „von der Ebene darüber“ (Entscheidung 16, 19 und 29). */
export type Ebene = 'harness' | 'projekt' | 'sitzung'

/** Die drei Arbeitswege (Entscheidung 25): Direkter Weg, allgemeiner super-board-Weg, spezialisierte Wege (zuerst der Software-Weg). */
export type Weg = 'direkt' | 'allgemein' | 'software'

/** Die fünf Agententypen (Entscheidung 17 und 20). */
export type Agententyp = 'orchestrator' | 'planer' | 'bauer' | 'pruefer' | 'tester'

export type Aufwand = 'low' | 'medium' | 'high' | 'xhigh' | 'max'

/** Stufen einer Sperre (Entscheidung 28): aus, Hinweis, Sperre. */
export type Stufe = 'aus' | 'hinweis' | 'sperre'

/** Die Sperren des Neubaus: die vier aus Entscheidung 14 und die Arbeitsweg-Sperre aus Entscheidung 28. */
export type SperrenName = 'loeschschutz' | 'zugangsdaten' | 'datenschutz' | 'freigabe' | 'arbeitsweg'

/**
 * Ein Zugang eines Zugangs-Profils, genannt nach seiner Kennung im Katalog (hooks/beispieldaten.ts, `ZUGAENGE`). Der Katalog ist offen: Owner 16.12.2026 nannte GitHub, Supabase,
 * Claude und APIs als Beispiel („und allem davon“), Owner 19.12.2026: „was weiß ich jetzt zum Beispiel Canva oder Versal, wenn ich Lust habe, oder da gibt es ja zig Sachen, oder nicht?“
 * (Sprachdiktat; „Versal“ ist Vercel).
 */
export type Dienst = string
export type DienstZustand = 'angemeldet' | 'fehlt' | 'laeuftAb'

/** Ein Zugang im Katalog: was ein Profil enthalten kann, samt den Konten, aus denen ein Profil wählt (nur Namen, nie ein Wert). */
export type Zugang = { id: Dienst; name: string; konten: readonly string[] }

/** Zustand eines Schritts im Plan einer Karte: grün erledigt, blau blinkend läuft, rot fehlgeschlagen, grau offen. */
export type SchrittStand = 'erledigt' | 'laeuft' | 'fehlgeschlagen' | 'offen'

export type Aktualisierung = 'automatisch' | 'handarbeit'

export type Schritt = { text: string; stand: SchrittStand }
export type Kommentar = { sitzung: string; zeit: string; text: string }

/** Eine Karte in Arbeit: das Issue auf GitHub samt Plan (Beschluss zum Kartenmodell). */
export type Karte = {
  nummer: number
  titel: string
  projekt: string
  weg: Weg
  /** Der Agententyp, der gerade daran arbeitet; null: die Sitzung selbst (Direkter Weg). */
  agententyp: Agententyp | null
  plan: Schritt[]
  kommentare: Kommentar[]
  /** Wo die Karte zu öffnen ist: in Rootwork, wenn Rootwork verbunden ist, sonst in der Roadmap des Harness (Owner 19.12.2026: „Deshalb ist das entweder oder“). */
  adresse: { rootwork: string; roadmap: string }
}

export type Projekt = { id: string; name: string }
/** Eine Sitzung des Harness mit dem Agententyp, als der sie arbeitet (Sitzungstyp: Orchestrator, Planer, Bauer, Prüfer oder Tester, Entscheidungen 17 und 20). */
export type Sitzung = { id: string; name: string; projekt: string; agententyp: Agententyp }

export type ProfilDienst = { konto: string | null; zustand: DienstZustand }
export type Profil = { id: string; name: string; dienste: Record<Dienst, ProfilDienst> }

export type Modell = { wert: string; name: string; mitAufwand: boolean }

/** Modell und Aufwand eines Agententyps auf einer Ebene; null: von der Ebene darüber. */
export type AgentenWahl = { modell: string | null; aufwand: Aufwand | null }

/** Was auf einer Ebene eingestellt ist; null: von der Ebene darüber. Auf der Ebene Harness steht immer ein Wert. */
export type Ebenenwerte = {
  arbeitsweg: Weg | null
  profil: string | null
  agenten: Record<Agententyp, AgentenWahl>
}

export type Werte = {
  harness: Ebenenwerte
  projekte: Record<string, Ebenenwerte>
  sitzungen: Record<string, Ebenenwerte>
  profile: Profil[]
  /** Untergrenze des freien Arbeitsspeichers in GB (Vorgabe 4, wählbar von 2 bis 4). */
  untergrenzeGb: number
  sperren: Record<SperrenName, Stufe>
  aktualisierung: Aktualisierung
}

/** Welche Ebene die Einstellungen im Fenster zeigen und für welches Projekt und welche Sitzung (Vorauswahl: die des offenen Fensters). */
export type Wahl = { ebene: Ebene; projekt: string; sitzung: string }

/** Die Reiter des Seitenfensters; immer ist genau einer sichtbar. */
export type Reiter = 'live' | 'einstellungen' | 'profile' | 'harness'

/** Was im Abschnitt „Zugangs-Profile“ gerade bearbeitet wird. */
export type ProfilArbeit = { modus: 'keiner' | 'aendern' | 'umbenennen' | 'loeschen'; id: string | null }

/** Eine Karte, die ein Import aus einem Projekt anlegen würde (Vorschau nach dem Muster der Vorschau des alten Importers `harness-core/importer`). */
export type ImportStatus = 'neu' | 'schonDa' | 'fehler'
export type ImportKarte = {
  titel: string
  /** Die Projektphase der Karte; null: sie hat keine und wird einsortiert (Vorschlag). */
  phase: string | null
  vorschlag: string | null
  planpunkte: number
  status: ImportStatus
  /** Bei einem Fehler der Grund. */
  hinweis: string | null
}
/** Ein Projekt, das im Harness noch nicht eingelesen ist. */
export type ImportQuelle = { id: string; name: string; phasen: readonly string[]; karten: readonly ImportKarte[] }
/** Wo das Importieren steht: ein Projekt wählen, die Vorschau ansehen, das Ergebnis lesen. */
export type ImportArbeit = { schritt: 'wahl' | 'vorschau' | 'fertig'; quelle: string }

declare module 'claude-code' {
  interface PluginState {
    'rootwork-harness-mod': {
      /** Alle einstellbaren Werte; im Prototyp die Beispielwerte, die die Person ändern kann. */
      werte: Shaped<Werte>
      wahl: Shaped<Wahl>
      /** Der sichtbare Reiter des Fensters. */
      reiter: Reiter
      /** Offen (true) oder zu (false) je Karte der Live-Anzeige; was fehlt, ist zu. */
      aufgeklappt: Shaped<Record<string, boolean>>
      /** Wechsel des Blinkens: true = Farbe des Zustands, false = grau. Nur der Takt schreibt ihn. */
      puls: boolean
      /** Der Satz zur letzten Aktion ohne Wirkung im Prototyp; null: keiner. */
      meldung: Shaped<string | null>
      profilArbeit: Shaped<ProfilArbeit>
      /** Wo das Importieren eines Projekts steht. */
      importArbeit: Shaped<ImportArbeit>
    }
  }
}
