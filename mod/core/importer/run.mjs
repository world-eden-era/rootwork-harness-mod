// Der Import selbst: legt an, was fehlt, und bringt jede Karte in den Zustand, den sie haben soll. Jeder Eintrag durchläuft dieselben Schritte (Text, Spalte, Etikett, Datum, Projektphase,
// Meilenstein, Abschluss); was noch offen ist, steht nach jedem Schritt in der Notiz unter runtime/harness/import/. So macht der nächste Lauf genau dort weiter, wo dieser aufhört.
import fs from "node:fs";
import { setBody } from "../cards/github.mjs";
import { BOARD_WAYS, WAY_NAMES } from "../lib/defaults.mjs";
import { comparable, writeJson } from "../lib/files.mjs";
import { lockPath, withLock } from "../lib/lock.mjs";
import { failed, HarnessError } from "../lib/result.mjs";
import { terminalCommand } from "../lib/root.mjs";
import { effective, updateOwn, value } from "../lib/settings.mjs";
import { registerProject } from "../projects/commands.mjs";
import { commands as software } from "../software/commands.mjs";
import * as github from "./cards.mjs";
import { fuer, hinweiseVon, planen } from "./index.mjs";
import { textSumme } from "./match.mjs";
import { titelNormal } from "./sources.mjs";
import { folder, stateFile } from "./target.mjs";

// Bei diesen Fehlern hat Weitermachen keinen Sinn; der nächste Lauf macht dort weiter.
const STOPP = new Set(["GRENZE", "NICHT_ANGEMELDET", "KEIN_RECHT", "KEIN_NETZ", "GH_FEHLT", "ZEIT"]);
const ARTEN = { karte: ["angelegt", "karten"], projektphase: ["phasen", "phasen"], abnahme: ["abnahmen", "abnahmen"] };

/** Der Befehl, mit dem ein Mensch in seinem Terminal weitermacht; im Fenster ist es der Knopf. */
const weiterBefehl = (target) => terminalCommand(["import", "ausfuehren", "--projekt", target.id, ...(target.eigenerPfad ? ["--pfad", target.quelle.replaceAll("\\", "/")] : [])]);

// Das Fenster beendet einen Befehl nach seiner Frist. Der Lauf hört vorher von selbst auf, damit der Mensch erfährt, was fertig ist und was fehlt.
const fristEnde = (ctx) => (ctx.env.ROOTWORK_HARNESS_FENSTER === "1" ? Date.now() + (value(ctx.settings, "fristen.langSek") ?? 600) * 850 : Infinity);

/**
 * Legt an, was noch fehlt. Nur nach dem Klick eines Menschen (commands.mjs). Die Sperre lebt nur, solange der Lauf lebt: Er frischt sie auf, und die eines abgebrochenen Laufs
 * ist nach Sekunden frei statt erst nach einer Stunde.
 */
export function ausfuehren(ctx, target, { ende = fristEnde(ctx) } = {}) {
  return withLock(folder(ctx.harness), target.id, async () => {
    const lock = lockPath(folder(ctx.harness), target.id);
    const puls = setInterval(() => { try { const jetzt = new Date(); fs.utimesSync(lock, jetzt, jetzt); } catch { /* beim nächsten Mal */ } }, 4000);
    try { return await anlegen(ctx, target, ende); }
    catch (error) {
      // Bis hier kommt ein Fehler nur, bevor die erste Karte entsteht; danach steht er im Ergebnis.
      if (!STOPP.has(error.code)) throw error;
      throw new HarnessError(`${error.message} In diesem Lauf ist keine Karte entstanden. Ist der Grund behoben, starte den Import noch einmal, im Fenster oder in deinem Terminal mit: ${weiterBefehl(target)}`, error.code, error.daten);
    } finally { clearInterval(puls); }
  }, { waitMs: 25000, staleMs: 20000 });
}

async function anlegen(ctx, target, ende) {
  const pctx = fuer(ctx, target.id);
  let plan = await planen(ctx, target);
  const { repo } = plan;
  if (!repo) throw new HarnessError(`Das Projekt ${target.id} hat noch kein Repo auf GitHub. Der Harness legt keins an; lege es an und starte den Import dann noch einmal.`, "REPO_FEHLT");
  if (plan.hindernisse.length) throw plan.hindernisse[0];
  const teil = await github.kartenTeil(pctx);
  await registerProject(ctx, target.id, target.ordner);
  ctx.reload();
  if (!plan.board) {
    await teil.board(target.id);
    plan = await planen(ctx, target);
    if (plan.hindernisse.length) throw plan.hindernisse[0];
  }

  const { stand, board } = plan;
  const save = () => writeJson(stateFile(ctx.harness, target.id), { ...stand, am: new Date().toISOString() });
  if (target.eigenerPfad) stand.quellen = [...new Set([...stand.quellen, comparable(target.quelle)])];
  stand.ergebnis = { fertig: false, grund: "Der Import läuft noch oder ist abgebrochen worden, ohne sich zu melden.", weiter: weiterBefehl(target) };
  save();

  const result = {
    projekt: target.id, repo, angelegt: { karten: 0, phasen: 0, abnahmen: 0 }, ergaenzt: 0, schonDa: plan.nurGithub.length, fehler: [], ausgelassen: plan.ausgelassen, hinweise: hinweiseVon(plan),
    ohnePhase: [], unterbrochen: null, fertig: {}, fehlt: [], weiter: null, softwareWeg: null,
  };
  const liste = plan.eintraege;
  const ids = new Map(plan.daten.issues.map((i) => [i.nummer, i.id]));
  const idOf = async (nummer) => ids.get(nummer) ?? ids.set(nummer, await github.issueId(pctx, repo, nummer)).get(nummer);
  const phaseNummer = (name) => stand.phasen[titelNormal(name)] ?? null;
  const einzeln = async (titel, fn) => {
    try { await fn(); return true; } catch (error) {
      if (STOPP.has(error.code) || !(error instanceof HarnessError)) throw error;
      // Fehlt die Projektphase, steht ihr eigener Fehler schon da; die Karte wartet nur auf sie.
      if (error.code !== "PHASE_FEHLT") result.fehler.push({ titel, grund: error.message });
      return false;
    }
  };

  const SCHRITTE = {
    text: async (e) => { await setBody(pctx, repo, e.nummer, e.soll.text); stand.texte[e.kennung] = textSumme(e.soll.text); },
    spalte: async (e) => github.platzieren(pctx, board, await idOf(e.nummer), e.soll.spalte),
    etikett: (e) => github.etikett(pctx, repo, e.nummer, e.soll.etikett),
    datum: async (e) => github.datumSetzen(pctx, await idOf(e.nummer), plan.felder, e.soll.datum),
    eltern: async (e) => {
      const phase = phaseNummer(e.soll.eltern);
      if (!phase) throw new HarnessError(`Die Projektphase „${e.soll.eltern}“ ist noch nicht angelegt.`, "PHASE_FEHLT");
      await github.unterkarte(pctx, await idOf(phase), await idOf(e.nummer));
      // Eine schon vorhandene Abnahme bleibt in ihrer Phase unten.
      const abnahme = e.art === "karte" && plan.daten.issues.find((i) => i.art === "abnahme" && i.eltern === phase);
      if (abnahme) await github.nachUnten(pctx, await idOf(phase), abnahme.id, await idOf(e.nummer));
    },
    meilenstein: (e) => github.meilensteinAn(pctx, repo, e.nummer, e.soll.meilenstein),
    zustand: (e) => github.schliessen(pctx, repo, e.nummer, e.soll.grund),
  };

  /** Legt die Karte an und gibt die Schritte zurück, die danach noch fehlen. */
  const neu = async (e) => {
    const rest = [...(e.soll.etikett ? ["etikett"] : []), ...(e.soll.datum ? ["datum"] : []), ...(e.soll.eltern ? ["eltern"] : []), ...(e.soll.meilenstein ? ["meilenstein"] : []), ...(e.soll.zu ? ["zustand"] : [])];
    try { e.nummer = await teil.createCard({ projekt: target.id, titel: e.titel, text: e.soll.text, spalte: e.soll.spalte }); }
    catch (error) {
      // Die Karte gibt es schon, nur auf dem Board steht sie nicht: Ihre Nummer zählt, und die Spalte wird nachgeholt.
      if (error.code !== "BOARD_FEHLER" || !error.daten?.nummer) throw error;
      e.nummer = error.daten.nummer;
      rest.unshift("spalte");
    }
    result.angelegt[ARTEN[e.art][1]] += 1;
    return rest;
  };

  const herstellen = async (e) => {
    const [ort] = ARTEN[e.art];
    const key = e.art === "karte" ? e.kennung : titelNormal(e.art === "abnahme" ? e.soll.eltern : e.name);
    e.nummer = e.vorhanden?.nummer ?? null;
    let schritte = e.nummer ? e.schritte : await neu(e);
    if (e.art === "karte" && e.vorhanden && !e.eigen) stand.erkannt[key] = e.nummer;
    else stand[ort][key] = e.nummer;
    const merken = () => { stand.offen[e.kennung] = schritte; save(); };
    merken();
    if (e.vorhanden && schritte.length) result.ergaenzt += 1;
    for (const schritt of schritte) {
      const klappt = await einzeln(e.name, () => SCHRITTE[schritt](e));
      if (klappt) { schritte = schritte.filter((offen) => offen !== schritt); merken(); }
    }
    return !e.vorhanden || e.schritte.length > 0;
  };

  try {
    if (plan.beschreibung && !String(plan.daten.boards.find((b) => b.id === board.id)?.readme ?? "").trim()) {
      await einzeln("Beschreibung des Projekts", () => github.boardText(pctx, board.id, { titel: plan.titel, beschreibung: plan.beschreibung }));
    }
    const meilensteine = new Set(plan.daten.milestones.map((m) => titelNormal(m.titel)));
    for (const stein of plan.meilensteine) {
      if (!meilensteine.has(titelNormal(stein.name))) await einzeln(stein.name, () => github.meilensteinAnlegen(pctx, repo, stein));
    }
    for (const e of liste) {
      if (Date.now() > ende) throw new HarnessError("Die Zeit, die das Fenster einem Befehl gibt, reicht nicht für alles auf einmal.", "ZEIT");
      let geschrieben = false;
      await einzeln(e.name, async () => { geschrieben = await herstellen(e); });
      if (geschrieben) await new Promise((resolve) => setTimeout(resolve, (value(ctx.settings, "import.pauseSek") ?? 1) * 1000));
    }
  } catch (error) {
    // Auch ein unerwarteter Fehler endet mit dem, was schon fertig ist; verschwiegen wird er nicht.
    result.unterbrochen = failed(error).satz;
  }

  const vollstaendig = (e) => Boolean(e.nummer) && !stand.offen[e.kennung]?.length;
  for (const [art, [, name]] of Object.entries(ARTEN)) { const alle = liste.filter((e) => e.art === art); result.fertig[name] = [alle.filter(vollstaendig).length, alle.length]; }
  result.fehlt = liste.filter((e) => !vollstaendig(e)).map((e) => ({ titel: e.name, fehlt: e.nummer ? stand.offen[e.kennung] : ["karte"] }));
  result.schonDa += liste.filter((e) => e.art === "karte" && e.vorhanden).length;
  result.ohnePhase = liste.filter((e) => e.art === "karte" && !e.soll.eltern && !e.soll.zu && e.nummer && (e.vorhanden ? e.eigen && e.vorhanden.offen && !e.vorhanden.eltern : true)).map((e) => ({ nummer: e.nummer, titel: e.name }));

  const ganz = !result.unterbrochen && !result.fehler.length && !result.fehlt.length;
  if (!ganz) result.weiter = weiterBefehl(target);
  stand.ergebnis = { fertig: ganz, ...(ganz ? {} : { grund: result.unterbrochen ?? result.fehler.map((f) => `${f.titel}: ${f.grund}`).slice(0, 3).join(" "), fertigeKarten: result.fertig.karten, weiter: result.weiter }) };
  save();
  if (ganz) {
    await updateOwn(ctx.harness, (own) => { own.projekte[target.id].importiert = new Date().toISOString().slice(0, 10); });
    ctx.reload();
    result.softwareWeg = await softwareWeg(ctx, target.id);
  }
  return result;
}

/**
 * Was dem Weg des Projekts noch fehlt, wenn er super-board braucht; null, wenn er es nicht braucht. Der Import richtet nichts davon ein, er sagt es nur:
 * { weg, fassung, board, fehlt: [Satzteil], befehl, satz }.
 */
async function softwareWeg(ctx, id) {
  const weg = effective(ctx.settings, { projekt: id }, "arbeitsweg").wert;
  if (!BOARD_WAYS.includes(weg)) return null;
  const befehl = `harness software einrichten --projekt ${id}`;
  let stand;
  try { stand = (await software.stand.run(fuer(ctx, id), { projekt: id })).daten; }
  catch (error) { return { weg, fassung: null, board: null, fehlt: ["super-board"], befehl, satz: `Für ${id} gilt „${WAY_NAMES[weg]}“, und der braucht super-board. Ob es eingerichtet ist, ließ sich nicht prüfen: ${error.message} Einrichten geht mit: ${befehl}` }; }
  const fehlt = [
    ...(stand.fassung ? [] : ["super-board im Projekt"]), ...(stand.fassung && stand.korrekturen.some((step) => step.art !== "schon") ? ["Einträge des Harness in super-board"] : []),
    ...(stand.board ? [] : ["die Board-Datei von super-board (einmal /super-board onboard im Projekt tippen, danach noch einmal einrichten)"]),
  ];
  const satz = fehlt.length ? `Für ${id} gilt „${WAY_NAMES[weg]}“, und der braucht super-board. Es fehlt noch: ${fehlt.join("; ")}. Einrichten geht mit: ${befehl}` : `Für ${id} gilt „${WAY_NAMES[weg]}“; super-board ist dafür eingerichtet.`;
  return { weg, fassung: stand.fassung, board: stand.board, fehlt, befehl, satz };
}
