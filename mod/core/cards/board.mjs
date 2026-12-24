// Ein Board mit dem Projekt verbinden oder ein neues mit den sieben Spalten anlegen (Frage 44: nur auf Klick eines Menschen; ein Repo legt der Harness nie an).
// Die Schritte folgen super-board (references/onboard.md, „gh project create“, und board_migrate): anlegen, mit dem Repo verbinden, Spalten setzen.
// An einem vorhandenen Board ändert der Harness keine Spalten: GitHub vergibt dabei alle Kennungen neu, und Karten verlören ihre Spalte.
import { COLUMNS } from "../lib/defaults.mjs";
import { HarnessError } from "../lib/result.mjs";
import { updateOwn } from "../lib/settings.mjs";
import { boardOf, boardsOf, gh, graphql, repoOf, statusField } from "./github.mjs";
import { columnName } from "./index.mjs";

const COLORS = { Backlog: "GRAY", Ready: "BLUE", Building: "YELLOW", QA: "ORANGE", Review: "PURPLE", Blocked: "RED", Done: "GREEN" };
const missingIn = (ctx, board) => COLUMNS.filter((column) => !board?.field?.options?.some((option) => option.name.toLowerCase() === columnName(ctx, column).toLowerCase()));

function answer(ctx, board, neu) {
  const fehlt = missingIn(ctx, board);
  return {
    nummer: board.number, url: board.url, neu, fehlt: fehlt.map((column) => columnName(ctx, column)),
    satz: `${neu ? `Das Board „${board.title}“ ist angelegt und mit dem Projekt verbunden` : `Das Projekt ist mit dem Board „${board.title}“ verbunden`}.${fehlt.length ? ` Ihm fehlen die Spalten ${fehlt.map((column) => columnName(ctx, column)).join(", ")}: Lege sie auf GitHub an oder trage eigene Namen unter board.spalten ein.` : ""}`,
  };
}

/** Merkt das gewählte Board zum Repo: Karten landen danach nie auf einem anderen. */
async function choose(ctx, repo, nummer) {
  await updateOwn(ctx.harness, (own) => { own.board ??= {}; own.board.gewaehlt = { ...own.board.gewaehlt, [repo]: nummer }; });
  ctx.reload?.();
}

export async function connectBoard(ctx, { projekt = ctx.project, nummer = null } = {}) {
  const repo = await repoOf(ctx, projekt);
  const [owner, name] = repo.split("/");
  const before = await boardsOf(ctx, repo, { projekt });
  if (nummer === null && before.length > 1) {
    const known = await boardOf(ctx, repo, { projekt }).catch(() => null);
    if (!known || known.unklar) throw new HarnessError(`Das Repo ${repo} hat mehrere Boards: ${before.map((board) => `${board.number} („${board.title}“)`).join(", ")}. Wähle eins mit --nummer <N>.`, "BOARD_UNKLAR", { boards: before.map((board) => ({ nummer: board.number, titel: board.title })) });
    return answer(ctx, before.find((board) => board.number === known.nummer), false);
  }
  const wanted = nummer === null ? before[0] : before.find((board) => board.number === Number(nummer));
  if (wanted) { await choose(ctx, repo, wanted.number); return answer(ctx, wanted, false); }
  const made = nummer === null
    ? JSON.parse(await gh(ctx, ["project", "create", "--owner", owner, "--title", projekt ?? name, "--format", "json"], { projekt }))
    : { number: Number(nummer) };
  // gh nimmt beim Repo nur den Namen; der Eigentümer ist der des Boards.
  await gh(ctx, ["project", "link", String(made.number), "--owner", owner, "--repo", name], { projekt });
  const board = (await boardsOf(ctx, repo, { projekt })).find((entry) => entry.number === made.number);
  if (!board) throw new HarnessError(`Das Board ${made.number} ist nicht mit ${repo} verbunden. Prüfe, ob dein GitHub-Konto Boards ändern darf.`, "BOARD_FEHLT");
  if (nummer === null) {
    if (!board.field?.id) throw new HarnessError(`Dem neuen Board fehlt das Feld „${statusField(ctx)}“.`, "BOARD_FEHLT");
    const singleSelectOptions = COLUMNS.map((column) => ({ name: columnName(ctx, column), color: COLORS[column], description: "" }));
    const data = await graphql(ctx, "mutation($i:UpdateProjectV2FieldInput!){updateProjectV2Field(input:$i){projectV2Field{... on ProjectV2SingleSelectField{id options{id name}}}}}",
      { i: { fieldId: board.field.id, singleSelectOptions } }, { projekt });
    board.field = data.updateProjectV2Field.projectV2Field;
  }
  await choose(ctx, repo, board.number);
  return answer(ctx, board, nummer === null);
}
