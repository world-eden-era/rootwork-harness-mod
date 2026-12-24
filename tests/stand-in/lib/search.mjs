// Die Suchsprache von GitHub, so weit sie für Karten und Pull Requests gebraucht wird. Alles Unbekannte zählt als Suchwort.
import * as m from "./model.mjs";

/** Teilt eine Suche in Ausdrücke; Anführungszeichen halten Leerzeichen und Kommas zusammen. */
export function terms(query) {
  return String(query ?? "").match(/-?(?:[\w-]+:)?(?:"[^"]*"|[^\s",]+)(?:,(?:"[^"]*"|[^\s",]+))*|"[^"]*"|\S+/gu) ?? [];
}
export function parseTerm(term) {
  const negate = term.startsWith("-") && term.length > 1;
  const text = negate ? term.slice(1) : term;
  const match = /^([\w-]+):(.+)$/su.exec(text);
  const values = (match ? match[2] : text).match(/"[^"]*"|[^,]+/gu)?.map((value) => value.replace(/^"|"$/gu, "")) ?? [];
  return { negate, key: match?.[1].toLowerCase() ?? null, values: match ? values : [text.replace(/^"|"$/gu, "")] };
}

const lower = (value) => String(value ?? "").toLowerCase();
function inRange(date, expression) {
  if (!date) return false;
  const day = date.slice(0, expression.length > 12 ? undefined : 10);
  const range = /^(.*?)\.\.(.*)$/u.exec(expression);
  if (range) return (range[1] === "*" || day >= range[1]) && (range[2] === "*" || day <= range[2]);
  const [, operator = "=", value] = /^(>=|<=|>|<)?(.*)$/u.exec(expression);
  return { ">": day > value, "<": day < value, ">=": day >= value, "<=": day <= value, "=": day === value }[operator];
}

const me = (env, value) => (value === "@me" ? env.viewer : value);

/** Ob eine Karte oder ein Pull Request auf einen Ausdruck passt. */
function matchesOne(env, repo, item, key, value) {
  const pr = item.pr;
  const branch = (name, wanted) => { const pattern = wanted.replace(/[.+?^${}()|[\]\\]/gu, "\\$&").replace(/\*/gu, ".*"); return new RegExp(`^(?:[^:]*:)?${pattern}`, "iu").test(name); };
  switch (key) {
    case "repo": return lower(m.fullName(repo)) === lower(value);
    case "org": case "user": case "owner": return lower(repo.owner) === lower(value);
    case "is": case "type": {
      const wanted = lower(value);
      return { issue: !pr, pr: Boolean(pr), "pull-request": Boolean(pr), open: item.state === "OPEN", closed: item.state === "CLOSED", merged: Boolean(pr?.merged), unmerged: Boolean(pr && !pr.merged), draft: Boolean(pr?.isDraft), public: !repo.private, private: repo.private }[wanted] ?? false;
    }
    case "state": return lower(item.state) === lower(value);
    case "draft": return Boolean(pr?.isDraft) === (value === "true");
    case "label": return m.labelsOf(repo, item).some((label) => lower(label.name) === lower(value));
    case "assignee": return item.assignees.some((login) => lower(login) === lower(me(env, value)));
    case "author": return lower(item.author) === lower(me(env, value));
    case "milestone": return lower(repo.milestones.find((one) => one.id === item.milestone)?.title) === lower(value);
    case "head": return Boolean(pr) && branch(pr.headRefName, value);
    case "base": return Boolean(pr) && lower(pr.baseRefName) === lower(value);
    case "number": return String(item.number) === value;
    case "reason": return lower(item.stateReason).replace(/_/gu, " ") === lower(value).replace(/_/gu, " ");
    case "created": return inRange(item.createdAt, value);
    case "updated": return inRange(item.updatedAt, value);
    case "closed": return inRange(item.closedAt, value);
    case "merged": return inRange(pr?.mergedAt, value);
    case "no": return { label: !item.labels.length, assignee: !item.assignees.length, milestone: !item.milestone }[lower(value)] ?? false;
    default: return null;
  }
}

/** `key` null oder unbekannt: Suchwort in Titel und Text. */
export function matches(env, repo, item, query) {
  let fields = ["title", "body", "comments"];
  const parsed = terms(query).map(parseTerm);
  for (const term of parsed) if (term.key === "in") fields = term.values.map(lower);
  const text = () => [fields.includes("title") ? item.title : "", fields.includes("body") ? item.body : "", fields.includes("comments") ? item.comments.map((comment) => comment.body).join("\n") : ""].join("\n").toLowerCase();
  return parsed.every(({ negate, key, values }) => {
    if (key === "in" || key === "sort") return true;
    const hit = values.some((value) => {
      const known = key ? matchesOne(env, repo, item, key, value) : null;
      return known ?? text().includes(lower(key ? `${key}:${value}` : value));
    });
    return hit !== negate;
  });
}

/** Sortierung wie in der Suche: sort:updated-asc; ohne Angabe die neuesten zuerst. */
export function sortItems(list, query) {
  const wanted = terms(query).map(parseTerm).find((term) => term.key === "sort")?.values[0] ?? "created-desc";
  const [field, direction = "desc"] = wanted.split("-");
  const key = (item) => ({ updated: item.updatedAt, comments: String(item.comments.length).padStart(6, "0") })[field] ?? `${item.createdAt}${String(item.number).padStart(8, "0")}`;
  return list.sort((a, b) => key(a.item).localeCompare(key(b.item)) * (direction === "asc" ? 1 : -1));
}

/** Alle Treffer in allen Repos, die das Konto sehen darf. */
export function search(env, query) {
  const found = [];
  for (const repo of Object.values(env.state.repos)) {
    if (m.permissionOf(repo, env.viewer) === "none") continue;
    for (const item of m.itemsOf(repo)) if (matches(env, repo, item, query)) found.push({ repo, item });
  }
  return sortItems(found, query);
}
