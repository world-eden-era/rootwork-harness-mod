// Eine Anmeldung, auf die niemand wartet: Der Befehl startet diesen Prozess, liest aus der Standdatei Adresse und Code und endet.
// Hier wird weiter auf die Zustimmung im Browser gewartet. In der Standdatei steht nie ein Token.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isFile, readJson, writeJson } from "../lib/files.mjs";
import { HarnessError } from "../lib/result.mjs";
import { runtimeDir } from "../lib/root.mjs";
import { kontenEinstellungen, kontoEintragSichern, liesKontenRegister, schreibeKontenRegister } from "./einstellungen.mjs";
import { ghBenutzerLesen, ghOrdnerSichern } from "./env.mjs";
import { AnmeldeFehler, githubAnmelden } from "./github-geraetecode.mjs";
import { googleAnmelden } from "./google-anmeldung.mjs";
import { kontenWurzel } from "./paths.mjs";
import { googleHerkunftSetzen } from "./uebernehmen.mjs";

const standOrdner = (harness) => path.join(runtimeDir(harness), "anmeldungen");
export const standDatei = (harness, dienst, konto) => path.join(standOrdner(harness), `${dienst}-${konto}.json`);
const lesen = (datei) => { try { return readJson(datei); } catch { return null; } };
const lebt = (pid) => { try { process.kill(pid, 0); return true; } catch (fehler) { return fehler.code === "EPERM"; } };
const wartetNoch = (stand) => stand?.stand === "wartet" && Date.parse(stand.bis) > Date.now() && lebt(stand.pid);
const satzAus = (text) => `${String(text).charAt(0).toUpperCase()}${String(text).slice(1)}`.replace(/([^.!?])$/u, "$1.");

/** Alle Anmeldungen, von denen es einen Stand gibt; eine abgebrochene zählt als fehlgeschlagen. */
export function anmeldungen(harness) {
  let namen = [];
  try { namen = fs.readdirSync(standOrdner(harness)).filter((name) => name.endsWith(".json")).sort(); } catch { return []; }
  return namen.map((name) => lesen(path.join(standOrdner(harness), name))).filter(Boolean)
    .map(({ pid, ...stand }) => (stand.stand === "wartet" && !wartetNoch({ ...stand, pid }) ? { dienst: stand.dienst, konto: stand.konto, stand: "fehler", satz: "Die Anmeldung wurde nicht bestätigt." } : stand));
}

/** Führt eine Anmeldung zu Ende und schreibt ihren Stand. `deps` ersetzt in Tests Netz, Wartezeit und Browser. */
export async function anmelden(auftrag, deps = {}) {
  const { harness, dienst, konto, ordner, art } = auftrag;
  const melde = (stand) => writeJson(standDatei(harness, dienst, konto), { dienst, konto, seit: auftrag.seit, pid: process.pid, ...stand });
  const jetzt = deps.jetzt ?? Date.now;
  const bis = (sekunden) => new Date(jetzt() + sekunden * 1000).toISOString();
  const kontenDir = kontenWurzel(harness, kontenEinstellungen(harness));
  try {
    if (art === "geraetecode") {
      const vorhanden = ghBenutzerLesen(ordner);
      const erwartet = liesKontenRegister(kontenDir).konten?.[konto]?.erwartet?.gh ?? null;
      const gleich = (a, b) => a.toLowerCase() === b.toLowerCase();
      const ergebnis = await githubAnmelden({
        ordner, githubUrl: auftrag.githubUrl, apiUrl: auftrag.apiUrl, fetch: deps.fetch, schlafen: deps.schlafen, jetzt: deps.jetzt,
        melde: (e) => melde({ stand: "wartet", adresse: e.adresse, code: e.benutzercode, bis: bis(e.laeuftAbIn) }),
        vorSchreiben: (name) => {
          const verlangt = auftrag.erwartetLogin ?? erwartet;
          if (verlangt && !gleich(verlangt, name)) throw new AnmeldeFehler(`im Browser ist ${name} angemeldet, erwartet wird ${verlangt}; nichts wurde gespeichert. Melde dich in einem privaten Browserfenster als ${verlangt} an`, "konto_abweichend");
          if (vorhanden && !gleich(vorhanden, name) && !auftrag.ersetzen && !auftrag.erwartetLogin) throw new AnmeldeFehler(`unter diesem Konto ist schon ${vorhanden} angemeldet, im Browser aber ${name}; für ein zweites GitHub-Konto nimm einen anderen Kontonamen`, "konto_abweichend");
        },
      });
      ghOrdnerSichern(ordner, { immer: true });
      const register = kontoEintragSichern(liesKontenRegister(kontenDir), konto);
      register.konten[konto].erwartet = { ...register.konten[konto].erwartet, gh: register.konten[konto].erwartet?.gh ?? ergebnis.login };
      schreibeKontenRegister(kontenDir, register);
      melde({ stand: "fertig", name: ergebnis.login, satz: `Angemeldet als ${ergebnis.login}.` });
    } else {
      const ergebnis = await googleAnmelden({
        ordner, projektdatei: auftrag.google.projektdatei, rechte: auftrag.google.rechte, adresse: auftrag.adresse ?? null, erlaubt: auftrag.erlaubt ?? [],
        teilrechte: auftrag.teilrechte, fetch: deps.fetch, oeffnen: deps.oeffnen,
        melde: ({ adresse }) => melde({ stand: "wartet", adresse, bis: bis(300) }),
      });
      const register = liesKontenRegister(kontenDir);
      const zeit = new Date(jetzt()).toISOString();
      schreibeKontenRegister(kontenDir, googleHerkunftSetzen(kontoEintragSichern(register, konto), konto, [{ adresse: ergebnis.adresse, art: "angemeldet", ort: null, zeit }]));
      melde({ stand: "fertig", name: ergebnis.adresse, satz: `Angemeldet als ${ergebnis.adresse}.` });
    }
  } catch (fehler) {
    melde({ stand: "fehler", satz: satzAus(fehler.message) });
  }
}

/** Startet die Anmeldung im Hintergrund (oder nimmt die, die schon wartet) und gibt ihren ersten Stand zurück. */
export async function anmeldungStarten(auftrag, { wartenMs = 20_000 } = {}) {
  const datei = standDatei(auftrag.harness, auftrag.dienst, auftrag.konto);
  const alt = lesen(datei);
  if (wartetNoch(alt)) return alt;
  fs.rmSync(datei, { force: true });
  const kind = spawn(process.execPath, [fileURLToPath(import.meta.url), JSON.stringify({ ...auftrag, seit: new Date().toISOString() })], { detached: true, stdio: "ignore", windowsHide: true });
  kind.unref();
  for (let gewartet = 0; gewartet < wartenMs; gewartet += 100) {
    await new Promise((weiter) => setTimeout(weiter, 100));
    const stand = isFile(datei) ? lesen(datei) : null;
    if (stand) {
      if (stand.stand === "fehler") throw new HarnessError(stand.satz, "ANMELDUNG");
      return stand;
    }
  }
  throw new HarnessError("Die Anmeldung hat nicht geantwortet. Versuche es noch einmal.", "ANMELDUNG");
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) await anmelden(JSON.parse(process.argv[2]));
