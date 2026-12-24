// Die Schnittstelle zum Schreiben: Karten legt Teil „karte“ an (core/cards); was eine Roadmap dazu braucht (Etikett, Unterkarte, Datum, Meilenstein, Board-Text),
// schreibt der Import selbst. Die Mutationen folgen dem alten Harness (harness-core/karten/github-felder.mjs). Tests ersetzen `ctx.gh`.
import { connectBoard } from "../cards/board.mjs";
import { addItem, setOption } from "../cards/github.mjs";
import { columnName, createCard } from "../cards/index.mjs";
import { HarnessError } from "../lib/result.mjs";
import { value } from "../lib/settings.mjs";
import { gh, graphql } from "../roadmap/github.mjs";
import { ohneRuf } from "./text.mjs";

/** { createCard({ projekt, titel, text, spalte }) → Nummer, board(projekt) }. Ist die Karte da und nur nicht auf dem Board, steht ihre Nummer in `error.daten.nummer`. */
export async function kartenTeil(ctx) {
  return { board: (projekt) => connectBoard(ctx, { projekt }), createCard: async (input) => (await createCard(ctx, input)).nummer };
}

/** Setzt eine Karte in eine Spalte; liegt sie noch nicht auf dem Board, kommt sie dazu. */
export async function platzieren(ctx, board, issueId, spalte) {
  const name = columnName(ctx, spalte);
  const option = board.feld.options.find((entry) => entry.name.toLowerCase() === name.toLowerCase());
  if (!option) throw new HarnessError(`Dem Board fehlt die Spalte „${name}“. Lege sie auf GitHub an oder trage ihren Namen unter board.spalten ein.`, "SPALTE_FEHLT");
  await setOption(ctx, { boardId: board.id, itemId: await addItem(ctx, board.id, issueId), fieldId: board.feld.id, optionId: option.id });
}

export async function issueId(ctx, repo, nummer) {
  const [o, n] = repo.split("/");
  const id = (await graphql(ctx, "query($o:String!,$n:String!,$i:Int!){repository(owner:$o,name:$n){issue(number:$i){id}}}", { o, n, i: nummer }))?.repository?.issue?.id;
  if (!id) throw new HarnessError(`Karte ${nummer} in ${repo} ist nicht lesbar.`, "NICHT_DA");
  return id;
}

/** Die Datumsfelder der Organisation: { beginn, ende } mit ihren Kennungen, `namen` mit ihren Namen; ein persönliches Konto hat keine. */
export async function datumsFelder(ctx, repo) {
  const own = value(ctx.settings, "board.felder") ?? {};
  const namen = { beginn: own.beginn ?? "Start date", ende: own.frist ?? "Target date" };
  try {
    const data = await graphql(ctx, "query($o:String!){organization(login:$o){issueFields(first:50){nodes{... on IssueFieldDate{id name}}}}}", { o: repo.split("/")[0] });
    const fields = data?.organization?.issueFields?.nodes ?? [];
    const find = (name) => fields.find((field) => field?.name === name)?.id ?? null;
    return { beginn: find(namen.beginn), ende: find(namen.ende), namen };
  } catch (error) {
    if (["NICHT_DA", "GH_FEHLER"].includes(error.code)) return { beginn: null, ende: null, namen };
    throw error;
  }
}

export async function datumSetzen(ctx, id, felder, { beginn, ende }) {
  const issueFields = [[felder.beginn, beginn], [felder.ende, ende]].filter(([field, date]) => field && date).map(([fieldId, dateValue]) => ({ fieldId, dateValue }));
  if (issueFields.length) await graphql(ctx, "mutation($i:SetIssueFieldValueInput!){setIssueFieldValue(input:$i){issue{id}}}", { i: { issueId: id, issueFields } });
}

export const unterkarte = (ctx, eltern, kind) => graphql(ctx, "mutation($i:AddSubIssueInput!){addSubIssue(input:$i){clientMutationId}}", { i: { issueId: eltern, subIssueId: kind, replaceParent: true } });
export const nachUnten = (ctx, eltern, kind, nach) => graphql(ctx, "mutation($i:ReprioritizeSubIssueInput!){reprioritizeSubIssue(input:$i){clientMutationId}}", { i: { issueId: eltern, subIssueId: kind, afterId: nach } });

export async function etikett(ctx, repo, nummer, name) {
  await gh(ctx, ["label", "create", name, "--force", "-R", repo]);
  await gh(ctx, ["issue", "edit", String(nummer), "-R", repo, "--add-label", name]);
}

export const meilensteinAnlegen = (ctx, repo, { name, datum }) => gh(ctx, ["api", `repos/${repo}/milestones`, "-f", `title=${name}`, ...(datum ? ["-f", `due_on=${datum}T12:00:00Z`] : [])]);
export const meilensteinAn = (ctx, repo, nummer, name) => gh(ctx, ["issue", "edit", String(nummer), "-R", repo, "--milestone", name]);
/** `grund`: „completed“ oder „not planned“ (verworfen; die Roadmap zeigt solche Karten nicht). */
export const schliessen = (ctx, repo, nummer, grund = "completed") => gh(ctx, ["issue", "close", String(nummer), "-R", repo, "--reason", grund]);

/** Problem, Intent, Goal, Scope und Name des Projekts an das Board; die Roadmap liest sie von dort. */
export const boardText = (ctx, id, { titel, beschreibung }) => graphql(ctx, "mutation($i:UpdateProjectV2Input!){updateProjectV2(input:$i){clientMutationId}}", {
  i: { projectId: id, ...(titel ? { title: titel } : {}), readme: beschreibung.map((punkt) => `## ${punkt.titel}\n\n${ohneRuf(punkt.text)}`).join("\n\n") },
});
