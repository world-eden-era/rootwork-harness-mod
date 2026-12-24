// Welches Projekt aus welcher Quelle. Name, Ordner und Quelle gehören zusammen; passt etwas nicht, hält der Import an und nennt beide Ordner, statt Karten in das falsche Projekt zu legen.
import fs from "node:fs";
import path from "node:path";
import { comparable, isDirectory, isInside, readJson } from "../lib/files.mjs";
import { HarnessError } from "../lib/result.mjs";
import { projectDir, projectsDir, repoRoot, runtimeDir } from "../lib/root.mjs";

export const folder = (harness) => path.join(runtimeDir(harness), "import");
export const stateFile = (harness, id) => path.join(folder(harness), `${id}.json`);
/** Was frühere Läufe notiert haben, oder null. */
export const stateOf = (harness, id) => readJson(stateFile(harness, id));
/** Ob ein Import dieses Projekts angefangen hat und nicht fertig ist. Eine unlesbare Notiz zählt mit: Dann steht das Projekt mit ihrem Fehler zur Wahl, statt zu verschwinden. */
export function istUnterbrochen(harness, id) {
  try { return Boolean(stateOf(harness, id)?.unterbrochen?.length); } catch { return true; }
}

const gleich = (a, b) => comparable(a) === comparable(b);
const falsch = (satz) => new HarnessError(satz, "ORDNER_FALSCH");

/** Der Name eines Ordners, wie ihn das Dateisystem schreibt: Unter Windows zählt die Schreibweise der Eingabe nicht. */
function echterName(dir) {
  const name = path.basename(dir);
  const echt = path.basename(fs.realpathSync.native(dir));
  return echt.toLowerCase() === name.toLowerCase() ? echt : name;
}

/** Das Projekt, in dessen Ordner `pfad` liegt (eingetragen oder unter user-projects), oder das Git-Repo darum: { name, ordner } oder null. */
function besitzer(ctx, pfad) {
  for (const id of Object.keys(ctx.settings.projekte)) {
    const ordner = projectDir(ctx.harness, ctx.settings, id);
    if (isInside(pfad, ordner)) return { name: id, ordner };
  }
  const base = projectsDir(ctx.harness);
  const name = isInside(pfad, base) ? path.relative(comparable(base), comparable(pfad)).split(path.sep)[0] : "";
  if (name && isDirectory(path.join(base, name))) return { name, ordner: path.join(base, name) };
  const root = repoRoot(pfad, ctx.harness);
  return root && !isInside(ctx.harness, root) ? { name: path.basename(root), ordner: root } : null;
}

/** --projekt, --pfad oder beides → { id, ordner, quelle, eigenerPfad }. */
export function ziel(ctx, { projekt, pfad } = {}) {
  const quelle = pfad ? path.resolve(ctx.cwd, pfad) : null;
  if (quelle && !fs.existsSync(quelle)) throw new HarnessError(`Den Pfad ${quelle} gibt es nicht.`, "QUELLE_FEHLT");
  const alsOrdner = quelle !== null && isDirectory(quelle);
  if (!projekt && !alsOrdner) throw new HarnessError(pfad ? "Für eine einzelne Datei braucht der Import das Projekt, in das die Karten gehören (--projekt <Name>)." : "Es fehlt, um welches Projekt es geht (--projekt <Name>).", "PROJEKT_FEHLT");

  const id = projekt ?? echterName(quelle);
  const eigener = projectDir(ctx.harness, ctx.settings, id);
  const bekannt = Boolean(ctx.settings.projekte[id]) || isDirectory(eigener);
  if (alsOrdner && !(bekannt && isInside(quelle, eigener))) {
    if (projekt && bekannt) throw falsch(`Der Ordner ${quelle} gehört nicht zum Projekt ${id}; dessen Ordner ist ${eigener}. Ist es ein eigenes Projekt, lass --projekt weg; gehören die Aufgaben zu ${id}, leg sie in dessen Ordner oder nenne die Dateien einzeln.`);
    if (projekt && echterName(quelle) !== projekt) throw falsch(`Das Projekt ${projekt} kennt der Harness nicht (gesucht in ${eigener}), und der Ordner ${quelle} heißt anders. Ein Projekt heißt wie sein Ordner.`);
    if (bekannt) throw falsch(`Ein Projekt ${id} gibt es schon im Ordner ${eigener}; der genannte Ordner ist ${quelle}. Ist es umgezogen, trag den neuen Ordner ein (harness projekt eintragen --projekt ${id} --ordner "${quelle}"); ist es ein anderes, gib seinem Ordner einen anderen Namen.`);
    const drumherum = besitzer(ctx, quelle);
    if (drumherum && !gleich(drumherum.ordner, quelle)) throw falsch(`Der Ordner ${quelle} liegt im Projekt ${drumherum.name} (${drumherum.ordner}). Nenne das Projekt dazu: --projekt ${drumherum.name}.`);
  }
  const ordner = alsOrdner && !bekannt ? quelle : eigener;
  if (!isDirectory(ordner)) throw new HarnessError(`Den Ordner ${ordner} gibt es nicht.`, "ORDNER_FEHLT");
  if (quelle && !alsOrdner && !isInside(quelle, ordner)) {
    const anderer = besitzer(ctx, quelle);
    if (anderer) throw falsch(`Die Datei ${quelle} liegt im Projekt ${anderer.name} (${anderer.ordner}), die Karten kämen aber nach ${id} (${ordner}). Nimm --projekt ${anderer.name}, oder leg eine Kopie der Datei in den Ordner von ${id}.`);
  }
  return { id, ordner, quelle: quelle ?? ordner, eigenerPfad: Boolean(quelle) };
}

/**
 * Ohne genannten Pfad geht ein unterbrochener Import dort weiter, wo er aufgehört hat: mit der Quelle aus seiner Notiz (`unterbrochen`, der jüngste zuerst). Sonst läse er nur den Ordner des
 * Projekts, fände dort nichts und hielte sich für fertig. Gibt es die Quelle nicht mehr, hält er an.
 */
export function fortsetzen(target, unterbrochen) {
  const [halb] = target.eigenerPfad ? [] : unterbrochen;
  if (!halb?.pfad) return { ...target, fortgesetzt: Boolean(halb) };
  // Aufgabenlisten erkennt der Import an ihrem Platz wieder; an einem neuen Platz kämen ihre Karten doppelt.
  if (!fs.existsSync(halb.pfad)) throw new HarnessError(`Der Import von ${target.id} ist noch nicht fertig, und seine Quelle fehlt: ${halb.pfad}. Leg sie wieder dorthin${/\.md$/iu.test(halb.pfad) ? "" : " oder nenne den Pfad, unter dem sie jetzt liegt"}; dann macht der Import weiter.`, "QUELLE_FEHLT");
  return { ...target, quelle: halb.pfad, eigenerPfad: true, fortgesetzt: true };
}

/** Hält an, wenn diese Karten schon aus derselben Quelle in ein anderes Projekt gekommen sind. */
export function demandEigeneQuelle(ctx, target, karten) {
  if (gleich(target.quelle, target.ordner) || !isDirectory(folder(ctx.harness))) return;
  for (const name of fs.readdirSync(folder(ctx.harness)).filter((entry) => entry.endsWith(".json"))) {
    const id = name.slice(0, -5);
    if (id === target.id || !ctx.settings.projekte[id]) continue;
    const notiert = stateOf(ctx.harness, id);
    const selbeDatei = (notiert?.quellen ?? []).includes(comparable(target.quelle));
    const doppelt = karten.filter((karte) => notiert?.angelegt?.[karte.kennung] && (selbeDatei || karte.kennung.startsWith("trello:")));
    if (doppelt.length) throw falsch(`${doppelt.length} Karten aus ${target.quelle} sind schon im Projekt ${id} (${projectDir(ctx.harness, ctx.settings, id)}); jetzt kämen sie noch einmal nach ${target.id} (${target.ordner}). Nenne für ${target.id} seine eigene Quelle.`);
  }
}
