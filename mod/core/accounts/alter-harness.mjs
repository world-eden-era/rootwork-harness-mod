// Anmeldungen aus dem alten Harness: Er legt sie genauso ab wie dieser, unter .accounts/<Konto>/<Programm>, darum steht bei jeder fest, zu welchem Konto sie gehört. Übernommen wird immer als
// Kopie, das Alte bleibt unverändert, und wo hier schon jemand angemeldet ist, bleibt das. Kopiert werden nur die Dateien, die eine Anmeldung tragen, nie der Verlauf eines Programms; ein Wert steht nie in einer Meldung.
import fs from "node:fs";
import path from "node:path";
import { isDirectory, isFile } from "../lib/files.mjs";
import { KONTEN_ORDNER_NAME, kontenEinstellungen, liesKontenRegister, schreibeKontenRegister } from "./einstellungen.mjs";
import { belegPruefen, ghBenutzerLesen, ghOrdnerSichern, globZuAusdruck, KONTO_NAME, standardKonto, textAufloesen, tokenAusDatei } from "./env.mjs";
import { cliOrdner, kontenOrdner, kontenWurzel } from "./paths.mjs";
import { liesRegister } from "./register.mjs";
import { dateienKopieren } from "./uebernehmen.mjs";

// Was neben den Dateien des Belegs zu einer Anmeldung gehört; ein Ordner zählt mit allem darin.
const DAZU = Object.freeze({
  gh: ["config.yml"], claude: [".claude.json"], vercel: ["config.json"], "workspace-mcp": ["client.json"], gcloud: ["access_tokens.db", "active_config", "configurations"], gam: ["client_secrets.json"],
});
// Diese Zugänge gelten nur für den Harness, für den sie erzeugt wurden.
const NIE_KOPIEREN = new Set(["rootwork", "rootwork-ki"]);
// Aus dem Konten-Register kommt mit, wer das Konto ist; Ordner und Ports gehören zum alten Ort.
const ANGABEN = ["name", "art", "git", "benutzt", "herkunft"];

/** Der Satz nach einer Übernahme: Zwei Orte mit derselben Anmeldung vertragen sich bei manchen Programmen nicht. */
export const NUR_NOCH_HIER = "Arbeite ab jetzt nur noch in diesem Harness: Claude und Vercel erneuern ihre Anmeldung laufend, und wer sie danach im alten Harness benutzt, kann sie an einem der beiden Orte verlieren.";

function anmeldedateien(ordner, id, cli) {
  let namen = [];
  try { namen = fs.readdirSync(ordner); } catch { return []; }
  const muster = [...(cli.beleg.dateien ?? [cli.beleg.datei]), cli.tokendatei?.datei, ...(DAZU[id] ?? [])].filter(Boolean).map(globZuAusdruck);
  return namen.filter((name) => muster.some((ausdruck) => ausdruck.test(name))).flatMap((name) => (isDirectory(path.join(ordner, name))
    ? fs.readdirSync(path.join(ordner, name), { recursive: true }).map((unter) => path.join(name, unter)).filter((datei) => isFile(path.join(ordner, datei)))
    : [name]));
}

const angemeldet = (ordner, id, cli, register) => belegPruefen(id, ordner, { register }).angemeldet === true || Boolean(cli.tokendatei && tokenAusDatei(path.join(ordner, cli.tokendatei.datei), cli.tokendatei.variable));

/** Ein Programm eines Kontos: der Berichtseintrag oder null, wenn dort nichts liegt. */
function programmUebernehmen(id, cli, quelle, ziel, { register, dryRun, kontext }) {
  const dateien = anmeldedateien(quelle, id, cli);
  if (!dateien.length) return null;
  const eintrag = { cli: id, status: "offen", quelle: { ordner: quelle, benutzer: id === "gh" ? ghBenutzerLesen(quelle) : null, dateien }, ziel, kopiert: [], vorhanden: [], grund: null, kandidaten: [] };
  if (angemeldet(ziel, id, cli, register)) return { ...eintrag, status: "vorhanden", grund: "hier ist schon jemand angemeldet, das bleibt" };
  if (NIE_KOPIEREN.has(id)) return { ...eintrag, grund: textAufloesen(cli.anmelden.zeilen[0], { ...kontext, ordner: ziel }) };
  const datei = belegPruefen(id, quelle, { register, kopierbar: true });
  if (datei.angemeldet === false && belegPruefen(id, quelle, { register }).angemeldet) return { ...eintrag, grund: `die Anmeldung liegt im Schlüsselbund und lässt sich nicht kopieren; hier neu anmelden: ${textAufloesen(cli.anmelden.zeilen[0], { ...kontext, ordner: ziel })}` };
  if (!angemeldet(quelle, id, cli, register)) return { ...eintrag, grund: `im alten Harness liegt keine gültige Anmeldung (${datei.grund}); hier neu anmelden` };
  const { kopiert, vorhanden, fehler } = dateienKopieren(quelle, ziel, dateien, { dryRun });
  if (id === "gh" && !dryRun) ghOrdnerSichern(ziel, { immer: true });
  return { ...eintrag, kopiert, vorhanden, ...(fehler.length ? { status: "fehler", grund: `nicht kopiert: ${fehler.join("; ")}` } : { status: dryRun ? "geplant" : "uebernommen" }) };
}

/**
 * Übernimmt die Anmeldungen des alten Harness im Ordner `alt`; `konto` und `clis` grenzen ein. Rückgabe je Konto, in dem dort etwas liegt, ein Bericht wie bei `uebernehmen`
 * ({ konto, ordner, dryRun, ergebnisse, ok }), das Standardkonto von dort zuerst. Das Konten-Register bekommt dazu, wer die Konten sind.
 */
export function ausAltemHarness(wurzel, alt, { konto = null, clis = [], dryRun = false } = {}) {
  const register = liesRegister({ wurzel });
  const einstellungen = kontenEinstellungen(wurzel);
  const kontenDir = kontenWurzel(wurzel, einstellungen);
  const hier = liesKontenRegister(kontenDir);
  const dortDir = path.join(alt, KONTEN_ORDNER_NAME);
  const dort = liesKontenRegister(dortDir);
  // Vorher gefragt: Danach hätten auch die übernommenen Konten eine Anmeldung.
  const vorher = standardKonto(wurzel, { einstellungen, kontenRegister: hier, register });

  let ordner = [];
  try { ordner = fs.readdirSync(dortDir, { withFileTypes: true }).filter((eintrag) => eintrag.isDirectory() && KONTO_NAME.test(eintrag.name)).map((eintrag) => eintrag.name); } catch { /* der alte Harness hat keine Konten */ }
  const namen = [...new Set([...ordner, ...Object.keys(dort.konten)])].filter((name) => !konto || name === konto).sort((a, b) => (b === dort.standard) - (a === dort.standard) || a.localeCompare(b, "en"));
  const programme = Object.entries(register.clis).filter(([id, cli]) => id !== "git" && cli.beleg.art !== "keine" && (!clis.length || clis.includes(id)));
  const berichte = namen.map((slug) => {
    const quelle = kontenOrdner(alt, slug, { einstellungen: { dir: KONTEN_ORDNER_NAME }, register: dort });
    const ziel = kontenOrdner(wurzel, slug, { einstellungen, register: hier });
    const kontext = { konto: ziel, slug, wurzel };
    const ergebnisse = programme.map(([id, cli]) => programmUebernehmen(id, cli, cliOrdner(quelle, cli), cliOrdner(ziel, cli), { register, dryRun, kontext })).filter(Boolean);
    return { konto: slug, ordner: ziel, dryRun, ergebnisse, ok: ergebnisse.every((eintrag) => eintrag.status !== "fehler") };
  }).filter((bericht) => bericht.ergebnisse.length);

  const neu = eingetragen(hier, dort, berichte, vorher);
  if (neu) schreibeKontenRegister(kontenDir, neu);
  return berichte;
}

export const uebernommen = (bericht) => bericht.ergebnisse.filter((eintrag) => eintrag.status === "uebernommen").map((eintrag) => eintrag.cli);

/** Das Konten-Register mit den übernommenen Konten oder null. Eine Angabe von hier geht vor; ein erwarteter Anmeldename kommt nur mit der Anmeldung, zu der er gehört. */
function eingetragen(hier, dort, berichte, vorher) {
  const neue = berichte.filter((bericht) => uebernommen(bericht).length);
  if (!neue.length) return null;
  const konten = { ...hier.konten };
  for (const bericht of neue) {
    const alt = dort.konten[bericht.konto] ?? {}; const eigen = konten[bericht.konto] ?? {};
    const erwartet = { ...Object.fromEntries(uebernommen(bericht).filter((id) => alt.erwartet?.[id]).map((id) => [id, alt.erwartet[id]])), ...eigen.erwartet };
    konten[bericht.konto] = { ...Object.fromEntries(ANGABEN.filter((name) => alt[name] !== undefined).map((name) => [name, alt[name]])), ...eigen, ...(Object.keys(erwartet).length ? { erwartet } : {}) };
  }
  // Ein weiteres Konto stellt keine Sitzung um: Gilt hier schon eines, bleibt es das Standardkonto.
  const erstes = neue.some((bericht) => bericht.konto === dort.standard) ? dort.standard : null;
  return { ...hier, standard: hier.standard ?? (vorher.vorgabe ? erstes : vorher.slug), konten };
}

/** Was mitkam, in Worten: „person (GitHub, Claude), agent (GitHub)“; leer, wenn nichts mitkam. */
export function uebernommenText(wurzel, berichte) {
  const { dienste } = liesRegister({ wurzel });
  return berichte.filter((bericht) => uebernommen(bericht).length)
    .map((bericht) => `${bericht.konto} (${dienste.filter((dienst) => dienst.clis.some((id) => uebernommen(bericht).includes(id))).map((dienst) => dienst.name).join(", ")})`).join(", ");
}
