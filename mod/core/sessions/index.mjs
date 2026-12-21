// Welche Sitzung an welcher Karte arbeitet (Frage 21). Die Sitzung sagt es selbst, wenn sie eine Karte beginnt; hat sie es nicht, raten Zweig und Startauftrag
// (Rückfall nach harness-core/kontext/aktive-karte.mjs). Der Stand selbst steht an der Karte; hier wird er nur für die Dauer eines Takts gemerkt.
import { AGENT_NAMES, TYPES } from "../lib/defaults.mjs";
import { run } from "../lib/exec.mjs";
import { HarnessError } from "../lib/result.mjs";
import { account, gh, repoOf } from "../cards/github.mjs";
import { move, readCard, setStatus, typeFor } from "../cards/index.mjs";
import * as store from "./store.mjs";

export { typeOf } from "./store.mjs";

/** Eine Sitzung beginnt eine Karte: Zuständigkeit, Spalte, Statuskommentar, Merker. */
export async function startCard(ctx, { card, type }) {
  if (type && !TYPES.includes(type)) throw new HarnessError(`Den Agententyp „${type}“ gibt es nicht. Es gibt: ${TYPES.join(", ")}.`, "TYP_UNBEKANNT");
  const typ = typeFor(ctx, type);
  const projekt = card.projekt ?? ctx.project;
  const found = await readCard(ctx, { projekt, nummer: card.nummer });
  if (!found.offen) throw new HarnessError(`Karte ${found.nummer} ist geschlossen.`, "KARTE_ZU");
  if (found.spalte === "Blocked" && !ctx.person) throw new HarnessError(`Karte ${found.nummer} liegt in Blocked und wartet auf den Owner. Zieh sie erst nach Ready, wenn das geklärt ist.`, "BLOCKIERT");
  const me = await account(ctx, { projekt });
  if (found.zustaendige.length && !found.zustaendige.includes(me)) {
    throw new HarnessError(`An Karte ${found.nummer} ist schon ${found.zustaendige.join(", ")} zuständig. Stimm dich ab oder nimm eine andere Karte.`, "FREMDE_KARTE");
  }
  const repo = found.repo ?? (await repoOf(ctx, projekt));
  if (!found.zustaendige.length) await gh(ctx, ["issue", "edit", String(found.nummer), "-R", repo, "--add-assignee", "@me"], { projekt });
  let spalte = found.spalte;
  if (["orchestrator", "bauer"].includes(typ) && [null, "Backlog", "Ready"].includes(spalte)) spalte = (await move(ctx, { projekt, nummer: found.nummer, spalte: "Building", intern: true })).spalte;
  const next = found.plan.findIndex((step) => step.stand !== "erledigt");
  const karte = { projekt, repo, nummer: found.nummer, titel: found.titel };
  if (ctx.session) await store.update(ctx.harness, ctx.session, (record) => { record.karte = karte; record.typ = typ; record.projekt ??= projekt; record.ende = null; delete record.stand; });
  await setStatus(ctx, { projekt, nummer: found.nummer, typ, stand: "laeuft", schritt: next < 0 ? null : next + 1, text: next < 0 ? "" : found.plan[next].text });
  return { nummer: found.nummer, titel: found.titel, spalte, typ };
}

/** Die Karte, die der Zweig (issue-12-…, karte-12) oder der Startauftrag nennt. */
async function guess(ctx, record) {
  const branch = await run("git", ["-C", ctx.cwd, "rev-parse", "--abbrev-ref", "HEAD"], { timeoutMs: 10000 });
  const fromBranch = branch.code === 0 ? /^(?:issue|karte)-(\d{1,6})(?:-|$)/u.exec(branch.stdout.trim())?.[1] : null;
  const named = [...new Set([...store.startPrompt(record?.transcript).matchAll(/(?:\b(?:issue|karte)\s*|(?<![\w/])#)(\d{1,6})\b/giu)].map((match) => match[1]))];
  const nummer = Number(fromBranch ?? (named.length === 1 ? named[0] : 0));
  return nummer && ctx.project ? { projekt: ctx.project, nummer } : null;
}

/** Die Karte dieser Sitzung mit ihrem Plan oder null. Höchstens ein Takt alt; dazu `typ` und `karte: { nummer, titel }`. */
export async function current(ctx, session = ctx.session) {
  if (!session) return null;
  const record = store.read(ctx.harness, session);
  const ref = record?.karte ?? (await guess(ctx, record));
  if (!ref) return null;
  const fresh = record?.stand && record.stand.nummer === ref.nummer && Date.now() - record.stand.zeit < ctx.settings.live.taktSekunden * 1000;
  let card = fresh ? record.stand.karte : null;
  if (!card) {
    try {
      card = await readCard(ctx, ref);
    } catch (error) {
      if (record?.stand?.nummer === ref.nummer) card = record.stand.karte;
      else if (error.code === "KEIN_REPO" || error.code === "NICHT_DA") return null;
      else throw error;
    }
    if (record) await store.update(ctx.harness, session, (entry) => { entry.stand = { nummer: ref.nummer, zeit: Date.now(), karte: card }; });
  }
  const typ = store.typeOf(record);
  return { ...card, typ, karte: { nummer: card.nummer, titel: card.titel } };
}

/** Die Sitzungen dieses Harness, die noch laufen. */
export function list(ctx) {
  return store.all(ctx.harness).filter((record) => !record.ende).sort((a, b) => (b.benutzt ?? 0) - (a.benutzt ?? 0)).map((record) => {
    const typ = store.typeOf(record);
    const name = record.karte ? `${AGENT_NAMES[typ]}: #${record.karte.nummer} ${record.karte.titel}` : null;
    return { id: record.id, name, projekt: record.karte?.projekt ?? record.projekt ?? null, typ, agententyp: typ, karte: record.karte ? { nummer: record.karte.nummer, titel: record.karte.titel } : null };
  });
}
