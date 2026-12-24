// Eine Anmeldung, auf die niemand wartet: Der Befehl startet diesen Prozess, liest aus der Standdatei (anmeldestand.mjs) Adresse und Code und endet.
// Hier wird weiter auf die Zustimmung im Browser gewartet. In der Standdatei steht nie ein Token.
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { HarnessError } from "../lib/result.mjs";
import { assignAccount } from "../profiles/assign.mjs";
import { connectLogin } from "../system/connect.mjs";
import { ablaufMerken } from "./ablauf.mjs";
import { lebt, profilVormerken, standLesen, standSchreiben, wartetNoch } from "./anmeldestand.mjs";
import { kontenEinstellungen, kontoEintragSichern, liesKontenRegister, schreibeKontenRegister } from "./einstellungen.mjs";
import { ghBenutzerLesen, ghOrdnerSichern, standardBeimAnlegen } from "./env.mjs";
import { AnmeldeFehler, githubAnmelden } from "./github-geraetecode.mjs";
import { googleAnmelden } from "./google-anmeldung.mjs";
import { kontenWurzel } from "./paths.mjs";
import { googleHerkunftSetzen } from "./uebernehmen.mjs";

export { anmeldungen, standDatei } from "./anmeldestand.mjs";

// So lange darf das Anschließen nach der Zustimmung dauern; es fragt gh nach dem Namen des Kontos.
const ANSCHLIESSEN_SEK = 120;

/** Das Konto, das diese Anmeldung bringen muss (Google-Adresse oder Name bei GitHub), oder null, wenn jedes recht ist. */
const verlangtVon = (auftrag) => auftrag.adresse ?? auftrag.erwartetLogin ?? null;

const satzAus = (text) => `${String(text).charAt(0).toUpperCase()}${String(text).slice(1)}`.replace(/([^.!?])$/u, "$1.");

/** GitHub mit einem Gerätecode. Gibt den Namen des Kontos bei GitHub zurück. */
async function mitGithub(auftrag, { kontenDir, standard, melde, bis, jetzt, deps }) {
  const { konto, ordner } = auftrag;
  const vorhanden = ghBenutzerLesen(ordner);
  const verlangt = auftrag.erwartetLogin ?? liesKontenRegister(kontenDir).konten?.[konto]?.erwartet?.gh ?? null;
  const gleich = (a, b) => a.toLowerCase() === b.toLowerCase();
  const ergebnis = await githubAnmelden({
    ordner, githubUrl: auftrag.githubUrl, apiUrl: auftrag.apiUrl, fetch: deps.fetch, schlafen: deps.schlafen, jetzt: deps.jetzt,
    melde: (e) => melde({ stand: "wartet", adresse: e.adresse, code: e.benutzercode, bis: bis(e.laeuftAbIn) }),
    vorSchreiben: (name) => {
      if (verlangt && !gleich(verlangt, name)) throw new AnmeldeFehler(`im Browser ist ${name} angemeldet, erwartet wird ${verlangt}; nichts wurde gespeichert. Melde dich in einem privaten Browserfenster als ${verlangt} an`, "konto_abweichend");
      if (vorhanden && !gleich(vorhanden, name) && !auftrag.ersetzen && !auftrag.erwartetLogin) throw new AnmeldeFehler(`unter diesem Konto ist schon ${vorhanden} angemeldet, im Browser aber ${name}; für ein zweites GitHub-Konto nimm einen anderen Kontonamen`, "konto_abweichend");
    },
  });
  ghOrdnerSichern(ordner, { immer: true });
  const register = kontoEintragSichern(liesKontenRegister(kontenDir), konto, standard);
  register.konten[konto].erwartet = { ...register.konten[konto].erwartet, gh: register.konten[konto].erwartet?.gh ?? ergebnis.login };
  ablaufMerken(register, konto, "gh", { name: ergebnis.login, sekunden: ergebnis.laeuftAbIn, seit: new Date(jetzt()).toISOString() });
  schreibeKontenRegister(kontenDir, register);
  return ergebnis.login;
}

/** Google mit der Zustimmung im Browser. Gibt die Adresse des Google-Kontos zurück. */
async function mitGoogle(auftrag, { kontenDir, standard, fristMin, melde, bis, jetzt, deps }) {
  const { konto, ordner } = auftrag;
  const ergebnis = await googleAnmelden({
    ordner, projektdatei: auftrag.google.projektdatei, rechte: auftrag.google.rechte, adresse: auftrag.adresse ?? null, erlaubt: auftrag.erlaubt ?? [],
    teilrechte: auftrag.teilrechte, fetch: deps.fetch, oeffnen: deps.oeffnen, zeitlimitMs: fristMin * 60_000,
    melde: ({ adresse }) => melde({ stand: "wartet", adresse, bis: bis(fristMin * 60) }),
  });
  const zeit = new Date(jetzt()).toISOString();
  const register = googleHerkunftSetzen(kontoEintragSichern(liesKontenRegister(kontenDir), konto, standard), konto, [{ adresse: ergebnis.adresse, art: "angemeldet", ort: null, zeit }]);
  schreibeKontenRegister(kontenDir, ablaufMerken(register, konto, "workspace-mcp", { name: ergebnis.adresse, sekunden: ergebnis.laeuftAbIn, seit: zeit }));
  return ergebnis.adresse;
}

/** Trägt das Konto in die Profile ein, für die diese Anmeldung gestartet wurde. Rückgabe: was dem Satz anzufügen ist, wenn das nicht ging. */
async function insProfil({ harness, dienst, konto, seit, profilErsetzen }) {
  try {
    const stand = standLesen(harness, dienst, konto);
    // Steht dort schon eine neuere Anmeldung, warten deren Profile auf deren Konto.
    for (const profil of stand?.seit === seit ? stand?.profile ?? [] : []) await assignAccount(harness, { profile: profil, service: dienst, account: konto, onlyEmpty: !profilErsetzen });
    return "";
  } catch (fehler) { return ` Im Zugangs-Profil ließ sich das Konto nicht eintragen: ${satzAus(fehler.message)}`; }
}

/** Führt eine Anmeldung zu Ende und schreibt ihren Stand. `deps` ersetzt in Tests Netz, Wartezeit und Browser. */
export async function anmelden(auftrag, deps = {}) {
  const { harness, dienst, konto, art } = auftrag;
  const verlangt = verlangtVon(auftrag);
  let wartend = null;
  const melde = (stand) => {
    if (stand.stand === "wartet") wartend = stand;
    standSchreiben(harness, { dienst, konto, seit: auftrag.seit, pid: process.pid, profile: auftrag.profil ? [auftrag.profil] : [], ...(verlangt ? { verlangt } : {}), ...stand });
  };
  const jetzt = deps.jetzt ?? Date.now;
  const bis = (sekunden) => new Date(jetzt() + sekunden * 1000).toISOString();
  try {
    const einstellungen = kontenEinstellungen(harness);
    // Welches Konto das Standardkonto bleibt, zählt vor der Anmeldung: Danach hätte auch das neue Konto eine.
    const weg = { kontenDir: kontenWurzel(harness, einstellungen), standard: standardBeimAnlegen(harness, konto), fristMin: einstellungen.anmeldefristMin, melde, bis, jetzt, deps };
    const name = await (art === "geraetecode" ? mitGithub : mitGoogle)(auftrag, weg);
    // Ab hier ist das Konto angemeldet: Mit der alten Frist gälte es kurz vor ihrem Ende noch als nicht bestätigt.
    if (wartend) melde({ ...wartend, bis: bis(ANSCHLIESSEN_SEK) });
    const imProfil = await insProfil(auftrag);
    melde({ stand: "fertig", name, satz: `Angemeldet als ${name}.${imProfil}${await connectLogin({ harness, env: process.env, person: auftrag.person })}` });
  } catch (fehler) {
    melde({ stand: "fehler", satz: satzAus(fehler.message) });
  }
}

/** Startet die Anmeldung im Hintergrund (oder nimmt die, die schon für dasselbe verlangte Konto wartet) und gibt ihren ersten Stand zurück; `lief` heißt, sie wartete schon. */
export async function anmeldungStarten(auftrag, { wartenMs = 20_000 } = {}) {
  const { harness, dienst, konto, profil } = auftrag;
  const alt = standLesen(harness, dienst, konto);
  const verlangt = verlangtVon(auftrag);
  if (wartetNoch(alt) && (!verlangt || alt.verlangt?.toLowerCase() === verlangt.toLowerCase())) {
    if (profil) profilVormerken(harness, alt, profil);
    return { ...alt, lief: true };
  }
  const seit = new Date().toISOString();
  // Arbeitsordner ist der Harness: Sonst ließe sich der Projektordner, aus dem der Befehl kam, unter Windows so lange nicht löschen oder umbenennen.
  const kind = spawn(process.execPath, [fileURLToPath(import.meta.url), JSON.stringify({ ...auftrag, seit })], { cwd: harness, detached: true, stdio: "ignore", windowsHide: true });
  kind.unref();
  for (let gewartet = 0; gewartet < wartenMs; gewartet += 100) {
    await new Promise((weiter) => setTimeout(weiter, 100));
    const stand = standLesen(harness, dienst, konto);
    if (stand?.seit !== seit) continue; // noch der Stand der vorigen Anmeldung
    if (stand.stand === "fehler") throw new HarnessError(stand.satz, "ANMELDUNG");
    return stand;
  }
  const satz = "Die Anmeldung hat nicht geantwortet. Versuche es noch einmal.";
  if (!lebt(kind.pid)) standSchreiben(harness, { dienst, konto, seit, profile: profil ? [profil] : [], stand: "fehler", satz });
  throw new HarnessError(satz, "ANMELDUNG");
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) await anmelden(JSON.parse(process.argv[2]));
