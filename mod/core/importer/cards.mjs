// Die Schnittstelle zum Schreiben: Karten legt Teil „karte“ an (core/cards); was eine Roadmap dazu braucht (Etikett, Unterkarte, Datum, Meilenstein, Board-Text),
// schreibt der Import selbst. Die Mutationen folgen dem alten Harness (harness-core/karten/github-felder.mjs). Tests ersetzen `ctx.karten` und `ctx.gh`.
import path from "node:path";
import { pathToFileURL } from "node:url";
import { isFile } from "../lib/files.mjs";
import { HarnessError } from "../lib/result.mjs";
import { pluginRoot } from "../lib/root.mjs";
import { value } from "../lib/settings.mjs";
import { gh, graphql } from "../roadmap/github.mjs";

async function modul(relative) {
  const file = path.join(pluginRoot, "core", relative);
  return isFile(file) ? import(pathToFileURL(file).href) : null;
}

/** { createCard({ projekt, titel, text, spalte }) → Nummer, board(projekt) oder null } */
export async function kartenTeil(ctx) {
  const own = ctx.karten ?? await (async () => {
    const [index, commands] = [await modul("cards/index.mjs"), await modul("cards/commands.mjs")];
    if (!index?.createCard) throw new HarnessError("In dieser Fassung des Harness fehlt der Teil, der Karten anlegt. Es wurde nichts angelegt.", "KARTEN_FEHLEN");
    const board = commands?.commands?.board;
    return { createCard: (input) => index.createCard(ctx, input), board: board ? (projekt) => board.run(ctx, { projekt, _: [], rest: [] }) : null };
  })();
  return {
    board: own.board ? async (projekt) => {
      const answer = await own.board(projekt);
      if (answer?.ok === false) throw new HarnessError(answer.satz, "BOARD_FEHLT");
    } : null,
    createCard: async (input) => {
      const made = await own.createCard(input);
      const nummer = made?.nummer ?? made?.number ?? made?.daten?.nummer;
      if (!nummer) throw new HarnessError(`Die Karte „${input.titel}“ wurde angelegt, aber ihre Nummer fehlt.`, "KARTE_OHNE_NUMMER");
      return Number(nummer);
    },
  };
}

export async function issueId(ctx, repo, nummer) {
  const [o, n] = repo.split("/");
  const id = (await graphql(ctx, "query($o:String!,$n:String!,$i:Int!){repository(owner:$o,name:$n){issue(number:$i){id}}}", { o, n, i: nummer }))?.repository?.issue?.id;
  if (!id) throw new HarnessError(`Karte ${nummer} in ${repo} ist nicht lesbar.`, "NICHT_DA");
  return id;
}

/** Die Datumsfelder der Organisation ({ beginn, ende }); ein persönliches Konto hat keine. */
export async function datumsFelder(ctx, repo) {
  const names = value(ctx.settings, "board.felder") ?? {};
  try {
    const data = await graphql(ctx, "query($o:String!){organization(login:$o){issueFields(first:50){nodes{... on IssueFieldDate{id name}}}}}", { o: repo.split("/")[0] });
    const fields = data?.organization?.issueFields?.nodes ?? [];
    const find = (name) => fields.find((field) => field?.name === name)?.id ?? null;
    return { beginn: find(names.beginn ?? "Start date"), ende: find(names.frist ?? "Target date") };
  } catch (error) {
    if (["NICHT_DA", "GH_FEHLER"].includes(error.code)) return { beginn: null, ende: null };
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
export const schliessen = (ctx, repo, nummer) => gh(ctx, ["issue", "close", String(nummer), "-R", repo, "--reason", "completed"]);

/** Problem, Intent, Goal, Scope und Name des Projekts an das Board; die Roadmap liest sie von dort. */
export const boardText = (ctx, id, { titel, beschreibung }) => graphql(ctx, "mutation($i:UpdateProjectV2Input!){updateProjectV2(input:$i){clientMutationId}}", {
  i: { projectId: id, ...(titel ? { title: titel } : {}), readme: beschreibung.map((punkt) => `## ${punkt.titel}\n\n${punkt.text}`).join("\n\n") },
});
