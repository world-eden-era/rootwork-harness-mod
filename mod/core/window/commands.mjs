// Bereich „fenster“: alles, was das Fenster des Harness zeigt, in zwei Aufrufen. „lokal“ liest ohne Netz beim Öffnen und nach jeder Änderung, „karten“ liest die Karten von GitHub im Takt.
// Die Angaben kommen aus den Befehlen und Funktionen der anderen Bereiche; jeder wird erst hier geladen (cli.mjs selbst nie: es wartet gerade auf diesen Befehl).
// Fehlt ein Teil oder geht er schief, steht an seiner Stelle ein Satz in `meldungen`, und alles andere kommt trotzdem.
import { spawn } from "node:child_process";
import path from "node:path";
import { HARNESS_FIELDS } from "../lib/defaults.mjs";
import { harnessFelder } from "../lib/felder.mjs";
import { readOwn } from "../lib/settings.mjs";
import { done, HarnessError } from "../lib/result.mjs";

const load = (folder, file) => import(new URL(`../${folder}/${file}`, import.meta.url).href);
const missing = (error) => error?.code === "ERR_MODULE_NOT_FOUND";

async function ask(ctx, folder, command) {
  const answer = await (await load(folder, "commands.mjs")).commands[command].run(ctx, { _: [], rest: [] });
  if (!answer.ok) throw new HarnessError(answer.satz);
  return answer.daten;
}

/** Die Karte dieser Sitzung mit dem Weg, der hier gilt: Ein Weg nur für diese Sitzung steht nicht beim Projekt. */
async function ownCard(ctx, sessions) {
  const own = ctx.session ? await sessions.current(ctx, ctx.session) : null;
  if (!own) return null;
  return { ...own, weg: sessions.cardWay(ctx, { labels: own.labels, eltern: own.eltern?.labels, projekt: own.projekt }).weg };
}

/**
 * Die Karten, an denen diese Sitzung und ihre Agenten gearbeitet haben, je mit Titel und Adresse, ohne Netz. Wo nur das Repo bekannt ist, gehört die Karte zu dem Projekt, das so heißt oder dessen
 * Board dort liegt. Gibt es keins, steht sie nur da, wenn Rootwork sie öffnet: Die Roadmap kann es nicht, und unter einem anderen Projekt ginge eine fremde Karte mit derselben Nummer auf.
 * Jede Karte steht einmal da, auch wenn ihr Repo inzwischen bei jemand anderem liegt.
 */
async function workedCards(ctx, record) {
  const [{ workedOn }, { bekannteTitel }, { address }, { projectWith }] = [await load("sessions", "store.mjs"), await load("roadmap", "index.mjs"), await load("cards", "index.mjs"), await load("cards", "cache.mjs")];
  const cards = workedOn(record);
  const projects = [...new Set([...Object.keys(ctx.settings.projekte), record?.projekt, ctx.project, ...cards.map((card) => card.projekt)].filter(Boolean))];
  const named = (repo) => projects.find((id) => id.toLowerCase() === repo?.split("/")[1]?.toLowerCase());
  const titles = new Map();
  const found = cards.map(({ projekt, repo, nummer, titel, laeuft }) => {
    const home = projekt ?? named(repo) ?? projectWith(ctx.harness, projects, repo);
    return { nummer, titel, projekt: home, laeuft, adresse: address(ctx, home, repo, nummer) };
  }).filter((card) => card.projekt || card.adresse.rootwork);
  return found.filter((card, index) => found.findIndex((other) => other.nummer === card.nummer && (card.projekt ? other.projekt === card.projekt : other.adresse.rootwork === card.adresse.rootwork)) === index).map((card) => {
    const { projekt } = card;
    if (!card.titel && projekt && !titles.has(projekt)) titles.set(projekt, bekannteTitel(ctx.harness, projekt));
    return { ...card, titel: card.titel ?? titles.get(projekt)?.get(card.nummer) ?? null };
  });
}

/** Der erlaubte Bereich jeder Zahl, die man im Fenster einstellt: { "hinweise.dateien": { von, bis } }. Er steht nur bei den Vorgaben. */
const LIMITS = Object.fromEntries(Object.entries(HARNESS_FIELDS).filter(([, field]) => field.art === "zahl").map(([id, { min, max }]) => [id, { von: min, bis: max }]));

/** Je Angabe ihr Name für den Satz, wenn sie nicht geht, und woher sie kommt. Die Tests setzen hier eigene Quellen ein. */
export const PARTS = {
  fassung: ["Version", (ctx) => ask(ctx, "update", "stand")],
  speicher: ["Arbeitsspeicher", async () => { const memory = await load("system", "memory.mjs"); return { freeGb: await memory.freeGb(), totalGb: await memory.totalGb() }; }],
  repo: ["Git-Stand", (ctx) => ask(ctx, "repo", "stand")],
  hinweise: ["Hinweise", (ctx) => ask(ctx, "repo", "hinweise")],
  profile: ["Zugangs-Profile", async (ctx) => { const profiles = await load("profiles", "index.mjs"); return { ...profiles.state(ctx), angemeldet: profiles.loggedIn(ctx, { wem: true }) }; }],
  sitzungen: ["Sitzungen", async (ctx) => {
    const sessions = await load("sessions", "index.mjs");
    const store = await load("sessions", "store.mjs");
    const kind = await load("sessions", "kind.mjs");
    const { describe } = await load("window", "names.mjs");
    const { clockOf } = await load("sessions", "clock.mjs");
    const record = ctx.session ? store.read(ctx.harness, ctx.session) ?? { id: ctx.session } : null;
    return {
      alle: (await sessions.list(ctx)).map((row) => ({ ...row, ...describe(store.read(ctx.harness, row.id)) })), eigene: await ownCard(ctx, sessions), karten: await workedCards(ctx, record), hinweis: record?.kartenSatz ?? null,
      anhalten: record && !record.orchestrator ? { an: Boolean(record.angehalten) } : null,
      uhr: record ? clockOf(ctx, record) : null,
      rolle: record ? sessions.roleOf(ctx, record) : null, start: { fragen: Boolean(record) && kind.asks(ctx, record), ...kind.kindOf(ctx), projekte: kind.recentProjects(ctx) },
    };
  }],
  ordner: ["Projektordner", (ctx) => ask(ctx, "projects", "liste")],
  modelle: ["Modelle", (ctx) => ask(ctx, "models", "liste")],
  selbstpruefung: ["Selbstprüfung", async (ctx) => (await load("system", "check.mjs")).lastCheck(ctx.harness)],
  import: ["Import", (ctx) => ask(ctx, "importer", "quellen")],
  roadmap: ["Roadmap", (ctx) => ask(ctx, "roadmap", "stand")],
  umstellung: ["Umstellung vom alten Harness", (ctx) => ask(ctx, "switch", "stand")],
};

/** Eine andere Sitzung so, dass man sie in der Auswahl erkennt: ihr Titel, sonst ihre Karte; die Kennung nur, wenn es beides nicht gibt. */
const sessionRow = (row) => {
  const id = row.id ?? row.sitzung;
  const name = row.titel ?? (row.karte ? `#${row.karte.nummer} ${row.karte.titel}` : `Sitzung ${String(id).slice(0, 8)}`);
  return { id, name, projekt: row.projekt ?? null, agententyp: row.typ ?? row.agententyp ?? "orchestrator", karte: row.karte?.nummer ?? null, seit: row.seit ?? null };
};

/** Die vorhandenen Anmeldungen je Konto, auch die, die noch kein Profil benutzt: [{ konto, dienste: [{ id, text }] }]. */
const logins = ({ angemeldet = [], zugaenge = [] } = {}) => angemeldet.map(({ slug, dienste }) => ({
  konto: slug,
  dienste: dienste.map((text) => ({ id: zugaenge.find(({ name }) => text === name || text.startsWith(`${name} (`))?.id ?? null, text })),
}));

export async function local(ctx, parts = PARTS) {
  const read = await Promise.all(Object.entries(parts).map(async ([key, [name, source]]) => {
    try { return { key, name, value: await source(ctx) }; }
    catch (error) { return { key, name, error }; }
  }));
  const got = Object.fromEntries(read.filter((entry) => !entry.error).map((entry) => [entry.key, entry.value]));
  const gone = read.filter((entry) => missing(entry.error)).map((entry) => entry.name);
  const meldungen = [
    ...(gone.length ? [`In dieser Fassung des Harness fehlt noch: ${gone.join(", ")}.`] : []),
    ...read.filter((entry) => entry.error && !missing(entry.error)).map((entry) => `${entry.name} ließ sich nicht lesen: ${entry.error.message}`),
  ];
  const settings = ctx.settings;
  const eigen = ctx.harness ? readOwn(ctx.harness) : {};
  const own = got.sitzungen?.eigene ?? null;
  const others = (got.sitzungen?.alle ?? []).map(sessionRow).filter((row) => row.id !== ctx.session);
  const mine = ctx.session ? [{ id: ctx.session, name: "Diese Sitzung", projekt: ctx.project, agententyp: own?.typ ?? own?.agententyp ?? got.sitzungen?.rolle ?? "orchestrator" }] : [];
  return {
    projekt: ctx.project,
    sitzung: ctx.session,
    werte: settings,
    grenzen: LIMITS,
    // Jede Einstellung für alle Profile mit Art, Erklärsatz, Wert und dem mitgelieferten Wert.
    felder: harnessFelder(settings, eigen),
    profile: got.profile?.profile ?? [],
    zugaenge: got.profile?.zugaenge ?? [],
    nichtWaehlbar: got.profile?.nichtWaehlbar ?? [],
    anmeldungen: logins(got.profile),
    projekte: [...new Set([ctx.project, ...Object.keys(settings.projekte)].filter(Boolean))].map((id) => ({ id, name: id })),
    // Ordner unter user-projects, die noch nicht zum Harness gehören.
    nichtEingetragen: (got.ordner?.weitere ?? []).map(({ id, ordner }) => ({ id, ordner })),
    sitzungen: [...mine, ...others],
    karte: own?.karte ? { nummer: own.karte.nummer, titel: own.karte.titel, projekt: own.projekt ?? ctx.project, weg: own.weg ?? null, adresse: own.adresse ?? null } : null,
    // „Alles anhalten“ steht beim Orchestrator, nicht in einer Sitzung, die selbst beauftragt wurde.
    anhalten: got.sitzungen?.anhalten ?? null,
    // Beim Orchestrator: für wann der nächste Weckruf gestellt ist; null in weckruf: keiner.
    uhr: got.sitzungen?.uhr ?? null,
    start: got.sitzungen?.start ?? { fragen: false, art: null, projekt: null, projekte: [] },
    kartenDerSitzung: got.sitzungen?.karten ?? [],
    // Hat die Sitzung etwas ohne Karte geändert oder fehlt an ihrer Karte etwas, steht hier der Satz dazu für den Menschen.
    kartenHinweis: got.sitzungen?.hinweis ?? null,
    fassung: got.fassung ?? null,
    selbstpruefung: got.selbstpruefung ?? null,
    speicher: got.speicher ?? null,
    repo: got.repo ?? null,
    hinweise: got.hinweise?.hinweise ?? [],
    modelle: got.modelle?.modelle ?? [],
    gesperrt: got.modelle?.gesperrt ?? {},
    quellen: got.import?.quellen ?? null,
    roadmap: got.roadmap?.adresse ?? settings.roadmap.adresse,
    alterHarness: Boolean(got.umstellung?.alterHarnessAktiv),
    umstellen: got.umstellung?.befehl ?? "",
    meldungen,
  };
}

const listInWork = async (ctx) => (await load("cards", "index.mjs")).listInWork(ctx, { gemerkt: true });
/** Was das Fenster von einer Karte zeigt. Von den Kommentaren zählt es nur, wie viele es sind; ihre Texte machten vorher den größten Teil der Antwort aus. */
const shownCard = ({ nummer, titel, projekt, weg, danach, spalte, agententyp, plan, kommentare, zuletzt, adresse, url }) =>
  ({ nummer, titel, projekt, weg, danach, spalte, agententyp, plan, kommentare: kommentare.map(({ sitzung, zeit }) => ({ sitzung, zeit, text: "" })), zuletzt, adresse, url });

/** Arbeitet hier eine Sitzung an der Karte, gilt deren Weg: Eine Wahl nur für die Sitzung steht nicht beim Projekt. Ein Etikett an der Karte geht weiter vor. */
async function withSessionWay(ctx, karten) {
  const [{ all, cardsOf }, { cardRef, cardWay }] = [await load("sessions", "store.mjs"), await load("sessions", "index.mjs")];
  const mine = ctx.session ? cardRef(ctx) : null;
  const working = [...(mine ? [[ctx.session, mine]] : []), ...all(ctx.harness).filter((record) => !record.ende).flatMap((record) => cardsOf(record).map((entry) => [record.id, entry]))];
  const same = (card, entry) => entry.nummer === card.nummer && (entry.repo && card.repo ? entry.repo.toLowerCase() === card.repo.toLowerCase() : entry.projekt === card.projekt);
  return karten.map((card) => {
    const sitzung = working.find(([, entry]) => same(card, entry))?.[0];
    if (!sitzung) return card;
    const { weg, danach } = cardWay(ctx, { labels: card.labels, eltern: card.eltern?.labels, projekt: card.projekt, sitzung });
    return { ...card, weg, danach };
  });
}

export async function cards(ctx, source = listInWork) {
  try {
    const found = await source(ctx);
    return { ...found, karten: (await withSessionWay(ctx, found.karten)).map(shownCard) };
  } catch (error) {
    if (missing(error)) throw new HarnessError("Die Karten lassen sich noch nicht lesen: Dieser Teil fehlt in dieser Fassung des Harness.", "BEREICH_FEHLT");
    throw error;
  }
}

/** Zeigt einen Ordner im Dateimanager und wartet nur, bis dieser gestartet ist. */
export const openFolder = (folder) => new Promise((resolve, reject) => {
  const child = spawn({ win32: "explorer.exe", darwin: "open" }[process.platform] ?? "xdg-open", [folder], { detached: true, stdio: "ignore" });
  child.once("error", reject);
  child.once("spawn", () => { child.unref(); resolve(); });
});

// Ein Fenster, nicht eines je Fund: liegen die Funde in mehreren Ordnern, wird der Ordner darüber gezeigt. Gelöscht wird nichts.
export async function showForeign(ctx, hints = async (c) => (await ask(c, "repo", "hinweise")).hinweise, open = openFolder) {
  const found = (await hints(ctx)).find((entry) => entry.art === "fremdmaterial")?.funde ?? [];
  if (!found.length) return done("Im Benutzerordner liegt kein Fremdmaterial.");
  const folders = [...new Set(found.map((entry) => entry.ordner))];
  const target = folders.length === 1 ? folders[0] : path.dirname(folders[0]);
  await open(target);
  return done(`Ordner geöffnet: ${target}`);
}

// Ob ein Projekt schon ein Board hat, kostet einen Gang zu GitHub; darum fragt das Fenster nur, wenn der Abschnitt „Board“ zu sehen ist. Ohne Repo gibt es auch kein Board.
export async function hasBoard(ctx, parts = () => load("cards", "github.mjs")) {
  let github;
  try { github = await parts(); }
  catch (error) { throw missing(error) ? new HarnessError("Ob es ein Board gibt, lässt sich nicht lesen: Dieser Teil fehlt in dieser Fassung des Harness.", "BEREICH_FEHLT") : error; }
  try { return Boolean(await github.boardOf(ctx, await github.repoOf(ctx, ctx.project), { projekt: ctx.project })); }
  catch (error) { if (error.code === "KEIN_REPO") return false; throw error; }
}

// Vor dem Ja zu „Zweige hochladen“ steht da, ob das Prüfläufe auf GitHub startet. Aus „software stand“ nur dieser Satz; findet er sich nicht, steht alles da, nie nichts.
const PRUEFLAEUFE = /Beim Hochladen [^(]*?(?:\([^)]*\))?\./u;
const softwareStand = async (ctx) => (await load("software", "commands.mjs")).commands.stand.run(ctx, { _: [], rest: [] });

export async function uploadSentence(ctx, stand = softwareStand) {
  const { satz } = await stand(ctx);
  return PRUEFLAEUFE.exec(satz)?.[0] ?? satz;
}

export const commands = {
  ordner: {
    hilfe: "zeigt den Ordner mit dem Fremdmaterial im Dateimanager (für das Fenster)",
    person: true,
    run: (ctx) => showForeign(ctx),
  },
  zweige: {
    hilfe: "[--projekt <Name>]  ob beim Hochladen eines Zweigs Prüfläufe auf GitHub starten (für das Fenster)",
    async run(ctx) {
      return done(await uploadSentence(ctx));
    },
  },
  board: {
    hilfe: "[--projekt <Name>]  ob das Projekt ein Board hat (für das Fenster)",
    async run(ctx) {
      const hatBoard = await hasBoard(ctx);
      return done(hatBoard ? "Das Projekt hat ein Board." : "Das Projekt hat noch kein Board.", { hatBoard });
    },
  },
  lokal: {
    hilfe: "[--mit-import]  alles, was das Fenster ohne GitHub zeigt (für das Fenster)",
    async run(ctx, args) {
      // Die Import-Liste liest jeden Projektordner und dauert Sekunden; das Fenster holt sie nur, wenn sie zu sehen ist.
      const { import: quellen, ...rest } = PARTS;
      const daten = await local(ctx, args["mit-import"] ? PARTS : rest);
      return done(daten.meldungen.join(" ") || "Der Stand ist gelesen.", daten);
    },
  },
  karten: {
    hilfe: "die Karten in Arbeit von GitHub (für das Fenster)",
    async run(ctx) {
      const daten = await cards(ctx);
      return done(daten.meldungen.join(" ") || `${daten.karten.length} Karten in Arbeit.`, daten);
    },
  },
};
