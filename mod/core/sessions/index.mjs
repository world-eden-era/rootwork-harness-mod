// Welche Sitzung an welcher Karte arbeitet (Frage 21). Die Sitzung sagt es selbst, wenn sie eine Karte beginnt; hat sie es nicht, raten Zweig und Startauftrag
// (Rückfall nach harness-core/kontext/aktive-karte.mjs). Der Stand selbst steht an der Karte; hier wird er nur für die Dauer eines Takts gemerkt.
import { ROLE_NAMES } from "../lib/defaults.mjs";
import { HarnessError } from "../lib/result.mjs";
import { effective } from "../lib/settings.mjs";
import { account, gh, repoOf } from "../cards/github.mjs";
import { demandRelease, move, readCard, remember, setStatus, typeFor } from "../cards/index.mjs";
import { quality, REPAIR } from "../cards/quality.mjs";
import { onBoard, wayOf } from "../cards/way.mjs";
import { currentBranch } from "../guards/shell.mjs";
import { projectDir, projectOf } from "../lib/root.mjs";
import { gap } from "../software/config.mjs";
import { settle } from "./kind.mjs";
import * as store from "./store.mjs";

export { typeOf } from "./store.mjs";

/**
 * Der Weg einer Sitzung ({ wert, ebene, id }): Das Etikett ihrer Karte geht vor, sonst gilt, was eingestellt ist. Hat der Mensch sie auf „Direkt“ gestellt, erledigt sie die Karte selbst; das
 * Etikett sagt dann nur noch, wie die Karte getestet und geprüft wird. Ohne `labels` zählt, was zuletzt an der Karte stand; ist auch das nicht bekannt, was der Sitzung zuletzt gesagt wurde.
 */
export function sessionWay(ctx, record, { projekt = ctx.project, labels = null } = {}) {
  const id = record?.id ?? ctx.session;
  const set = effective(ctx.settings, { sitzung: id, projekt }, "arbeitsweg");
  const card = store.ownCard(record);
  if (!card || (set.wert === "direkt" && set.ebene === "sitzung")) return set;
  const known = labels ?? (record.stand?.nummer === card.nummer && record.stand.projekt === card.projekt ? record.stand.karte.labels : null);
  const told = record.angesagt;
  if (!known) return told?.wegVon === "karte" && told.karte === card.nummer ? { wert: told.weg, ebene: "karte", id: card.nummer } : set;
  const found = wayOf(ctx, { labels: known, projekt: card.projekt, sitzung: id });
  return found.etikett ? { wert: found.weg, ebene: "karte", id: card.nummer } : set;
}

/** Als was eine Sitzung arbeitet: ihr Agententyp; hat ein Mensch sie geöffnet, ist sie auf den Wegen von super-board der Orchestrator und sonst einfach die Sitzung. */
export function roleOf(ctx, record, projekt = record?.projekt ?? ctx.project) {
  return store.typeOf(record) ?? (onBoard(sessionWay(ctx, record, { projekt }).wert) ? "orchestrator" : "sitzung");
}

/** Eine Sitzung beginnt eine Karte: Zuständigkeit, Spalte, Statuskommentar, Merker. */
export async function startCard(ctx, { card, type }) {
  const typ = typeFor(ctx, type);
  const projekt = card.projekt ?? ctx.project;
  const found = await readCard(ctx, { projekt, nummer: card.nummer });
  if (!found.offen) throw new HarnessError(`Karte ${found.nummer} ist geschlossen.`, "KARTE_ZU");
  if (found.spalte === "Blocked" && !ctx.person) throw new HarnessError(`Karte ${found.nummer} liegt in Blocked und wartet auf den Owner. Zieh sie erst nach Ready, wenn das geklärt ist.`, "BLOCKIERT");
  const builds = ["orchestrator", "bauer", "sitzung"].includes(typ);
  // Aus dem Backlog beginnt ein Agent nur, was er auch nach Ready ziehen dürfte.
  if (builds && [null, "Backlog"].includes(found.spalte)) demandRelease(ctx, { projekt, card: found, column: found.spalte });
  if (builds && onBoard(found.danach)) roomFor(ctx, found);
  // Im Lauf merkt sich der Harness nur, wer woran arbeitet; Spalten und Kommentare schreibt super-board selbst.
  if (ctx.agent && store.inRun(store.read(ctx.harness, ctx.session), { projekt, nummer: found.nummer })) {
    const repo = found.repo ?? (await repoOf(ctx, projekt));
    await store.update(ctx.harness, ctx.session, (record) => store.openCard(record, { projekt, repo, nummer: found.nummer, titel: found.titel, agent: ctx.agent, typ, seit: Date.now() }));
    return { nummer: found.nummer, titel: found.titel, spalte: found.spalte, typ, weg: found.weg, danach: found.danach, hinweise: [] };
  }
  const me = await account(ctx, { projekt });
  if (found.zustaendige.length && !found.zustaendige.includes(me)) {
    throw new HarnessError(`An Karte ${found.nummer} ist schon ${found.zustaendige.join(", ")} zuständig. Stimm dich ab oder nimm eine andere Karte.`, "FREMDE_KARTE");
  }
  // Eine Karte, die schon in Arbeit ist, läuft weiter.
  const hinweise = builds && [null, "Backlog", "Ready"].includes(found.spalte) ? demandPlan(ctx, projekt, found) : [];
  const repo = found.repo ?? (await repoOf(ctx, projekt));
  if (!found.zustaendige.length) await gh(ctx, ["issue", "edit", String(found.nummer), "-R", repo, "--add-assignee", "@me"], { projekt });
  let spalte = found.spalte;
  if (builds && [null, "Backlog", "Ready"].includes(spalte)) spalte = (await move(ctx, { projekt, nummer: found.nummer, spalte: "Building", intern: true })).spalte;
  const next = found.plan.findIndex((step) => step.stand !== "erledigt");
  if (ctx.session) {
    const record = await store.update(ctx.harness, ctx.session, (record) => {
      store.openCard(record, { projekt, repo, nummer: found.nummer, titel: found.titel, agent: ctx.agent ?? null, typ, seit: Date.now() });
      // Der Typ eines Agenten gilt für ihn, nicht für die Sitzung, die ihn gestartet hat.
      if (!ctx.agent && typ !== "sitzung") record.typ = typ;
      record.projekt ??= projekt;
      record.ende = null;
    });
    if (!ctx.agent) await settle(ctx, record);
    if (builds) await remember(ctx, `${repo}#${found.nummer}`);
  }
  await setStatus(ctx, { projekt, nummer: found.nummer, typ, stand: "laeuft", schritt: next < 0 ? null : next + 1, text: next < 0 ? "" : found.plan[next].text });
  return { nummer: found.nummer, titel: found.titel, spalte, typ, weg: found.weg, danach: found.danach, hinweise };
}

/** Auf den Wegen von super-board beginnt keine Karte, nach der niemand arbeiten kann, und keine Code-Karte ohne super-board. Sonst steht im Ergebnis, was besser ginge. */
function demandPlan(ctx, projekt, card) {
  const board = onBoard(card.danach);
  // Eine Auftragskarte wird nicht selbst gebaut; geprüft werden ihre Unterkarten.
  const { fehler, hinweise } = card.unterkarten.gesamt ? { fehler: [], hinweise: [] } : quality(card.text, { board });
  if (!board) return [...fehler, ...hinweise];
  if (fehler.length) throw new HarnessError(`Nach Karte ${card.nummer} kann noch niemand arbeiten: ${fehler.join(" ")} ${REPAIR}`, "PLAN_SCHWACH");
  const lack = projekt ? gap(projectDir(ctx.harness, ctx.settings, projekt), projekt) : null;
  if (lack && card.weg === "software") throw new HarnessError(`Auf dem Software-Weg baut super-board. ${lack}`, "SUPER_BOARD_FEHLT");
  return [...hinweise, ...(lack ? [lack] : [])];
}

/**
 * Die Karten, an denen auf diesem Rechner gerade gebaut wird, als „repo#nummer“. Die Karten eines Laufs von super-board zählen ab seinem Start (software/launch.mjs), nicht erst, wenn sich ihre
 * Agenten melden. Sein Ende meldet niemand; darum zählt danach nur, woran noch ein Agent arbeitet: nach `live.stillMinuten` hat jede Karte ihren gehabt.
 * `abgeloest`: das Projekt, in dem diese Sitzung gerade die nächste Runde startet; ihre vorige dort ist vorbei.
 */
export function busyCards(ctx, { abgeloest = null } = {}) {
  const since = Date.now() - ctx.settings.live.stillMinuten * 60000;
  const same = (a, b) => a?.toLowerCase() === b?.toLowerCase();
  const ofRun = (record, { repo, karten, zeit }) => karten.filter((nummer) => !(record.fertig ?? []).some((card) => card.nummer === nummer && same(card.repo, repo) && card.zeit >= zeit)).map((nummer) => ({ repo, nummer }));
  const running = store.all(ctx.harness).filter((record) => !record.ende).flatMap((record) => [
    ...store.cardsOf(record).filter((entry) => ["bauer", "tester", "pruefer"].includes(entry.typ)),
    ...[record.lauf, ...(record.laeufe ?? [])].filter((lauf) => lauf?.zeit >= since && !(record.id === ctx.session && lauf.projekt === abgeloest)).flatMap((lauf) => ofRun(record, lauf)),
  ]);
  return new Set(running.map(({ repo, nummer }) => `${repo}#${nummer}`.toLowerCase()));
}

/** Auf den Wegen von super-board laufen höchstens `board.gleichzeitig` Karten zugleich; gezählt werden die Bauten der Sitzungen, die noch laufen. */
function roomFor(ctx, card) {
  const { settings } = ctx;
  const count = [...busyCards(ctx)].filter((key) => key !== `${card.repo}#${card.nummer}`.toLowerCase()).length;
  if (count >= settings.board.gleichzeitig) throw new HarnessError(`Es laufen schon ${count} Karten gleichzeitig, mehr sind nicht erlaubt (Einstellung „board.gleichzeitig“). Warte, bis eine davon weiter ist.`, "VOLL");
}

/** Die Karte, die der Zweig eines Ordners nennt (loop/issue-12 bei super-board, issue-12-…, karte-12), oder null. */
function branchCard(ctx, folder) {
  const nummer = Number(/(?:^|\/)(?:issue|karte)-(\d{1,6})(?:-|$)/u.exec(currentBranch(folder) ?? "")?.[1] ?? 0);
  const projekt = nummer ? projectOf(ctx.harness, folder) : null;
  return projekt ? { projekt, nummer } : null;
}

/** Die Karte, an der gerade gearbeitet wird: die der Agent begonnen hat, sonst die des Zweigs, sonst die der Sitzung. Ohne Netz. */
export function cardRef(ctx, { session = ctx.session, agent = ctx.agent, folder = ctx.cwd } = {}) {
  const record = session ? store.read(ctx.harness, session) : null;
  return store.cardsOf(record).find((entry) => entry.agent === (agent ?? null)) ?? branchCard(ctx, folder) ?? store.cardOf(record, agent);
}

/** Die eine Kartennummer, die der Startauftrag nennt, oder null. Begonnen ist sie damit nicht. */
export function promptCard(ctx, session = ctx.session) {
  const record = session ? store.read(ctx.harness, session) : null;
  const named = [...new Set([...store.startPrompt(record?.transcript).matchAll(/(?:\b(?:issue|karte)\s*|(?<![\w/])#)(\d{1,6})\b/giu)].map((match) => match[1]))];
  return named.length === 1 ? Number(named[0]) : null;
}

/** Die Karte dieser Sitzung mit ihrem Plan oder null. Höchstens ein Takt alt; dazu `typ` und `karte: { nummer, titel }`. */
export async function current(ctx, session = ctx.session, agent = ctx.agent, folder = ctx.cwd, given = null) {
  if (!session) return null;
  const record = store.read(ctx.harness, session);
  const named = promptCard(ctx, session);
  const ref = given ?? cardRef(ctx, { session, agent, folder }) ?? (named && ctx.project ? { projekt: ctx.project, nummer: named } : null);
  if (!ref) return null;
  const known = record?.stand?.nummer === ref.nummer && record.stand.projekt === ref.projekt;
  const fresh = known && Date.now() - record.stand.zeit < ctx.settings.live.taktSekunden * 1000;
  let card = fresh ? record.stand.karte : null;
  if (!card) {
    try {
      card = await readCard(ctx, ref);
    } catch (error) {
      if (known) card = record.stand.karte;
      else if (error.code === "KEIN_REPO" || error.code === "NICHT_DA") return null;
      else throw error;
    }
    if (record) await store.update(ctx.harness, session, (entry) => { entry.stand = { projekt: ref.projekt, nummer: ref.nummer, zeit: Date.now(), karte: card }; });
  }
  const typ = (agent ? ref.typ : null) ?? roleOf(ctx, record, ref.projekt);
  return { ...card, typ, karte: { nummer: card.nummer, titel: card.titel } };
}

/** Die Sitzungen dieses Harness, die noch laufen (store.all: eine abgestürzte zählt nicht). */
export function list(ctx) {
  return store.all(ctx.harness).filter((record) => !record.ende).sort((a, b) => (b.benutzt ?? 0) - (a.benutzt ?? 0)).map((record) => {
    const card = store.cardOf(record);
    const typ = roleOf(ctx, record, card?.projekt ?? record.projekt);
    const name = card ? `${ROLE_NAMES[typ]}: #${card.nummer} ${card.titel}` : null;
    return { id: record.id, name, projekt: card?.projekt ?? record.projekt ?? null, typ, agententyp: typ, karte: card ? { nummer: card.nummer, titel: card.titel } : null };
  });
}
