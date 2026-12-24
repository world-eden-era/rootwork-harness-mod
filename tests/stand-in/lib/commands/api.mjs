// gh api: Felder wie bei gh (-f, -F, --input), GraphQL oder REST, Blättern, --jq.
import * as git from "../git.mjs";
import { graphql, isMutation } from "../graphql.mjs";
import { mutations } from "../mutations.mjs";
import { resolvers } from "../resolvers.mjs";
import { rest, writesAt } from "../rest.mjs";
import { buildSchema, known } from "../schema.mjs";
import { jq } from "../output.mjs";
import { GhError } from "../store.mjs";
import { repoName } from "./common.mjs";

let built = null;
const engine = () => (built ??= { schema: buildSchema(), resolvers: { ...resolvers, Mutation: mutations }, known });

const SPEC = { method: "s:X", "raw-field": "v:f", field: "v:F", header: "v:H", input: "s", jq: "s:q", template: "s:t", paginate: "b", slurp: "b", include: "b:i", silent: "b", hostname: "s", cache: "s", preview: "l:p", verbose: "b" };

/** {owner}, {repo} und {branch} aus dem Repo des Ordners. */
function placeholders(ctx, text) {
  if (!/\{(owner|repo|branch)\}/u.test(text)) return text;
  const [owner, name] = repoName(ctx).split("/");
  return text.replace(/\{owner\}/gu, owner).replace(/\{repo\}/gu, name).replace(/\{branch\}/gu, () => git.currentBranch(ctx.cwd) ?? "");
}

/** key[sub]=v, key[]=v und key[][sub]=v wie bei gh. */
function assign(target, key, value) {
  const head = key.replace(/\[.*$/u, "");
  const parts = [head, ...[...key.matchAll(/\[([^\]]*)\]/gu)].map((match) => match[1])];
  let node = target;
  for (let index = 0; index < parts.length - 1; index += 1) {
    const part = parts[index];
    const next = parts[index + 1];
    if (next === "") {
      node[part] ??= [];
      if (index + 2 >= parts.length) { if (value !== undefined) node[part].push(value); return; }
      const field = parts[index + 2];
      let last = node[part].at(-1);
      if (!last || Object.hasOwn(last, field)) node[part].push((last = {}));
      node = last;
      index += 1;
      continue;
    }
    node = node[part] ??= {};
  }
  node[parts.at(-1)] = value;
}

/** Liest alles, was von außen kommt, bevor die Sperre genommen wird. */
function prepare(ctx, io, { flags, positionals }) {
  if (positionals.length !== 1) throw new GhError(`accepts 1 arg(s), received ${positionals.length}`);
  if (flags.hostname && flags.hostname !== "github.com") throw new GhError(`The stand-in only knows github.com, not ${flags.hostname}.`);
  if (flags.template !== undefined) throw new GhError("The stand-in does not support --template; use --jq.");
  if (flags.slurp && !flags.paginate) throw new GhError("`--paginate` required when passing `--slurp`");
  if (flags.slurp && flags.jq !== undefined) throw new GhError("the `--slurp` option is not supported with `--jq` or `--template`");
  const fields = {};
  const pairs = [...(flags["raw-field"] ?? []).map((field) => [field, false]), ...(flags.field ?? []).map((field) => [field, true])];
  for (const [field, typed] of pairs) {
    const at = field.indexOf("=");
    if (at < 0 && !field.endsWith("[]")) throw new GhError(`field "${field}" requires a value separated by an '=' sign`);
    const key = at < 0 ? field : field.slice(0, at);
    let value = at < 0 ? undefined : field.slice(at + 1);
    if (typed && value !== undefined) {
      if (value.startsWith("@")) value = io.read(value.slice(1));
      else if (value === "true" || value === "false") value = value === "true";
      else if (value === "null") value = null;
      else if (/^-?\d+$/u.test(value)) value = Number(value);
      else value = placeholders(ctx, value);
    }
    assign(fields, key, value);
  }
  const input = flags.input !== undefined ? io.read(flags.input) : null;
  const headers = Object.fromEntries((flags.header ?? []).map((header) => [header.slice(0, header.indexOf(":")).trim().toLowerCase(), header.slice(header.indexOf(":") + 1).trim()]));
  const endpoint = placeholders(ctx, positionals[0]).replace(/^https:\/\/api\.github\.com\/?/u, "").replace(/^\//u, "");
  const method = (flags.method ?? (pairs.length || input !== null ? "POST" : "GET")).toUpperCase();
  return { flags, fields, input, headers, endpoint, method };
}

function parsed(text) {
  try { return JSON.parse(text); }
  catch { throw new GhError("gh: Problems parsing JSON (HTTP 400)", { output: '{"message":"Problems parsing JSON","documentation_url":"https://docs.github.com/rest","status":"400"}' }); }
}

/** Sucht das erste pageInfo der Antwort, wie gh beim Blättern. */
function pageInfoOf(value) {
  if (!value || typeof value !== "object") return null;
  if (typeof value.hasNextPage === "boolean" && "endCursor" in value) return value;
  for (const child of Object.values(value)) {
    const found = pageInfoOf(child);
    if (found) return found;
  }
  return null;
}

const printer = (ctx, flags) => (value) => {
  if (flags.silent) return "";
  return flags.jq !== undefined ? jq(flags.jq, value, ctx) : JSON.stringify(value);
};
const head = (flags, status) => (flags.include && !flags.silent ? `HTTP/2.0 ${status}\nContent-Type: application/json; charset=utf-8\n\n` : "");

function runGraphql(ctx, request) {
  const { flags, fields, input } = request;
  const body = input !== null ? parsed(input) : { query: fields.query, operationName: fields.operationName, variables: Object.fromEntries(Object.entries(fields).filter(([key]) => key !== "query" && key !== "operationName")) };
  const print = printer(ctx, flags);
  const pages = [];
  let output = head(flags, "200 OK");
  let variables = body.variables ?? {};
  for (;;) {
    const answer = graphql({ ...body, variables }, ctx, engine());
    if (answer.errors) {
      const messages = answer.errors.map((error) => error.message).join("\n");
      throw new GhError(`gh: ${messages}`, { output: output + (pages.length ? JSON.stringify(pages) : "") + (flags.silent ? "" : JSON.stringify(answer)) });
    }
    if (flags.slurp) pages.push(answer);
    else output += print(answer);
    const page = flags.paginate ? pageInfoOf(answer.data) : null;
    if (!page?.hasNextPage || !page.endCursor || page.endCursor === variables.endCursor) break;
    variables = { ...variables, endCursor: page.endCursor };
  }
  return flags.slurp ? output + print(pages) : output;
}

function runRest(ctx, request) {
  const { flags, fields, input, headers, endpoint, method } = request;
  const [path, search = ""] = endpoint.split("?");
  const query = Object.fromEntries(new URLSearchParams(search));
  let body = null;
  if (method === "GET" || method === "HEAD") for (const [key, value] of Object.entries(fields)) query[key] = String(value);
  else body = input !== null ? parsed(input) : fields;
  const answer = rest(ctx, { method, path, query, body, accept: headers.accept ?? "" });
  const print = printer(ctx, flags);
  if (answer.raw !== undefined) return flags.silent ? "" : answer.raw;
  if (answer.status >= 400) throw new GhError(`gh: ${answer.body.message} (HTTP ${answer.status})`, { output: flags.silent ? "" : JSON.stringify(answer.body) });
  if (answer.status === 204) return head(flags, "204 No Content");
  const before = head(flags, `${answer.status} ${answer.status === 201 ? "Created" : "OK"}`);
  if (!answer.list) return before + print(answer.body);

  const size = Math.min(Math.max(Number(query.per_page) || 30, 1), 100);
  const first = Math.max(Number(query.page) || 1, 1);
  const last = flags.paginate ? Math.max(Math.ceil(answer.list.length / size), first) : first;
  const pages = [];
  for (let page = first; page <= last; page += 1) {
    const items = answer.list.slice((page - 1) * size, page * size);
    pages.push(answer.wrap ? answer.wrap(items) : items);
  }
  if (flags.slurp) return before + print(pages);
  // Listen fügt gh zu einer zusammen; Objekte und --jq gibt es je Seite aus.
  if (!answer.wrap && flags.jq === undefined) return before + print(pages.flat());
  return before + pages.map(print).join("");
}

export const apiCommand = {
  usage: "gh api <endpoint> [flags]", spec: SPEC, prepare,
  writes: (request) => (request.endpoint === "graphql" ? isMutation(request.input !== null ? safeJson(request.input) : request.fields) : writesAt(request.method)),
  run: (ctx, request) => (request.endpoint === "graphql" ? runGraphql(ctx, request) : runRest(ctx, request)),
};
const safeJson = (text) => { try { return JSON.parse(text) ?? {}; } catch { return {}; } };
