// Ein Projekt gehört zum Harness, wenn es in den Einstellungen steht. Mit dem Eintragen kommen das Plugin und die beiden Git-Hooks (guards/git-hooks.mjs) in seinen Ordner und in seine
// Arbeitskopien, mit dem Austragen gehen sie wieder. Was schon einmal eingetragen war, hält install.json fest (projekte): So kommt ein ausgetragenes Projekt nicht von selbst zurück.
import fs from "node:fs";
import path from "node:path";
import { disableFolder, enableFolder, isEnabled, missingFolders, repoFolders } from "../lib/enable.mjs";
import { comparable, isDirectory, isFile, isInside, readText } from "../lib/files.mjs";
import { HarnessError } from "../lib/result.mjs";
import { pluginRoot, projectDir, projectsDir, repoRoot } from "../lib/root.mjs";
import { readSettings, updateOwn } from "../lib/settings.mjs";
import { installFile, pluginDir } from "../update/place.mjs";
import { readRecord, remember, union } from "../update/record.mjs";
import { gitHooks, reposOf } from "../update/repos.mjs";

const HOOKS = ["post-checkout", "pre-push"];
const same = (left, right) => comparable(left) === comparable(right);

/** Ob hier ein Repo liegt oder eine Arbeitskopie, deren Repo es noch gibt. */
function hasGit(dir) {
  const git = path.join(dir, ".git");
  if (!isFile(git)) return isDirectory(git);
  const pointer = /^gitdir:\s*(.+)$/mu.exec(readText(git) ?? "")?.[1]?.trim();
  return Boolean(pointer) && isDirectory(path.resolve(dir, pointer));
}

/** Setzt die Git-Hooks in diesen Ordnern ein oder nimmt sie weg. Sie zeigen immer auf das eingerichtete Plugin; beim Entwickeln gibt es keins, dann auf dieses. */
function protect(ctx, action, folders) {
  const own = pluginDir(ctx.harness);
  const root = isFile(path.join(own, "core", "guards", "git-hooks.mjs")) ? own : ctx.pluginRoot ?? pluginRoot;
  return gitHooks({ harness: ctx.harness, env: ctx.env, pluginRoot: root }, action, folders.filter(hasGit));
}
const hooked = (results) => results.filter((entry) => entry.installed?.length).map((entry) => entry.repo);

/** Was der Mensch über den Git-Schutz wissen muss: wo er nicht eingerichtet werden konnte und wo eigene Hooks bleiben. */
const notes = (results) => union(results.map((entry) => entry.problem ?? (entry.foreign?.length
  ? `Dort gibt es schon eigene Git-Hooks (${entry.foreign.join(" und ")}); sie bleiben, und diese Prüfungen des Harness laufen dort nicht.` : null)).filter(Boolean));

/** Schaltet das Plugin in einem Ordner und seinen Arbeitskopien ein und setzt dort die Git-Hooks ein. Gibt die Antworten je Repo zurück. */
async function equip(ctx, dir) {
  const folders = await repoFolders(dir);
  for (const folder of folders) await enableFolder(ctx.harness, folder);
  return protect(ctx, "install", folders);
}

/** Trägt ein Projekt ein, mit Plugin und Git-Schutz; auch Einrichten und Import benutzen das. `ordner` nur, wenn es nicht unter user-projects/<Name> liegt. Gibt { hinweise } zurück. */
export async function registerProject(ctx, id, ordner = null) {
  const { harness } = ctx;
  const usual = path.join(projectsDir(harness), id);
  const dir = ordner ? path.resolve(ctx.cwd, ordner) : usual;
  if (!isDirectory(dir)) throw new HarnessError(`Den Ordner ${dir} gibt es nicht.`, "ORDNER_FEHLT");
  if (path.basename(dir) !== id) throw new HarnessError(`Ein Projekt heißt wie sein Ordner. Der Ordner heißt „${path.basename(dir)}“, nicht „${id}“.`, "NAME_FALSCH");
  // Der Eintrag kommt zuletzt: Scheitert etwas davor, steht kein halb geschütztes Projekt in den Einstellungen.
  const results = await equip(ctx, dir);
  await updateOwn(harness, (own) => {
    own.projekte ??= {};
    own.projekte[id] ??= {};
    if (!same(dir, usual)) own.projekte[id].ordner = isInside(dir, harness) ? path.relative(harness, dir).split(path.sep).join("/") : dir;
  });
  await remember(harness, (record) => { record.projekte = union(record.projekte, [id]); record.hooks = union(record.hooks, hooked(results)); });
  return { hinweise: notes(results) };
}

/** Nimmt die Git-Hooks aus diesen Ordnern; wirft, wenn sich einer nicht wegnehmen ließ. */
async function unprotect(ctx, folders) {
  const left = (await protect(ctx, "remove", folders)).filter((entry) => entry.problem);
  if (left.length) throw new HarnessError(`Die Git-Prüfungen des Harness ließen sich nicht wegnehmen: ${left.map((entry) => entry.problem).join(" ")}`, "GIT_HOOKS");
  await remember(ctx.harness, (record) => { if (record.hooks) record.hooks = record.hooks.filter((repo) => !folders.some((folder) => same(folder, repo))); });
}

/** Trägt ein Projekt aus: Plugin und Git-Schutz gehen aus seinem Ordner und seinen Arbeitskopien, alles andere bleibt. */
export async function removeProject(ctx, id) {
  const { harness } = ctx;
  const dir = projectDir(harness, ctx.settings, id);
  const folders = isDirectory(dir) ? await repoFolders(dir) : [];
  // Der Eintrag geht zuletzt: Scheitert etwas davor, lässt sich das Austragen wiederholen.
  await unprotect(ctx, folders);
  for (const folder of folders) disableFolder(harness, folder);
  await remember(harness, (record) => { record.projekte = union(record.projekte, [id]); });
  await updateOwn(harness, (own) => { delete own.projekte?.[id]; });
}

/** Holt überall nach, was fehlt: das Plugin je Ordner und der Git-Schutz je Repo und Arbeitskopie. Gibt die Ordner zurück, in denen das Plugin fehlte, und was nicht ging. */
export async function catchUp(ctx) {
  const { harness, settings } = ctx;
  const folders = await missingFolders(harness, settings);
  for (const folder of folders) await enableFolder(harness, folder);
  const repos = (await Promise.all(reposOf(harness, settings).map(repoFolders))).flat();
  const results = await protect(ctx, "install", repos);
  await remember(harness, (record) => { record.hooks = union(record.hooks, hooked(results)); });
  return { ordner: folders, hinweise: union(results.flatMap((entry) => notes([entry]).map((note) => `${path.basename(entry.repo)}: ${note}`))) };
}

// Ohne git zu starten: Nur die üblichen Hook-Ordner werden angesehen. Liegen sie woanders, sieht das Einsetzen selbst nach.
const complete = (harness, dir) => isEnabled(harness, dir) && (!hasGit(dir) || HOOKS.every((name) => readText(path.join(dir, ".git", "hooks", name))?.includes("# rootwork-harness")));

/** Die Repos unter user-projects, die noch nie eingetragen waren. Eine Arbeitskopie eines anderen Repos ist kein eigenes Projekt. */
function newRepos(harness, settings, record) {
  const base = projectsDir(harness);
  return (isDirectory(base) ? fs.readdirSync(base, { withFileTypes: true }) : [])
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith(".") && !settings.projekte[entry.name] && !record.projekte?.includes(entry.name))
    .map((entry) => path.join(base, entry.name))
    .filter((dir) => hasGit(dir) && same(repoRoot(dir), dir)).map((dir) => path.basename(dir));
}

/** Beim Start einer Sitzung: neue Repos eintragen, neu geklonte wieder schützen, Reste ausgetragener wegnehmen. Gibt Sätze für den Menschen zurück; meist keinen. */
export async function onSessionStart(ctx) {
  const { harness } = ctx;
  if (!isFile(installFile(harness))) return [];
  const record = readRecord(harness);
  const settings = readSettings(harness);
  const sentences = [];
  const attempt = async (what, action) => { try { await action(); } catch (error) { sentences.push(`${what}: ${error.message}`); } };

  const known = [harness, ...Object.keys(settings.projekte).map((id) => projectDir(harness, settings, id))];
  const leftover = (record.hooks ?? []).filter((repo) => isDirectory(repo) && !known.some((dir) => same(dir, repoRoot(repo) ?? repo)));
  if (leftover.length) await attempt("Bei einem ausgetragenen Projekt blieb der Git-Schutz liegen", () => unprotect(ctx, leftover));

  for (const [id, dir] of Object.keys(settings.projekte).map((name) => [name, projectDir(harness, settings, name)])) {
    if (!isDirectory(dir) || complete(harness, dir)) continue;
    await attempt(`Im Projekt „${id}“ ließen sich Plugin und Git-Schutz nicht einrichten`, async () => {
      const results = await equip(ctx, dir);
      await remember(harness, (next) => { next.hooks = union(next.hooks, hooked(results)); });
    });
  }

  const added = [];
  for (const id of newRepos(harness, settings, record)) {
    await attempt(`Das neue Projekt „${id}“ ließ sich nicht eintragen`, async () => {
      const { hinweise } = await registerProject(ctx, id);
      added.push(id);
      sentences.push(...hinweise.map((note) => `Im Projekt „${id}“: ${note}`));
    });
  }
  if (added.length) {
    const names = added.map((id) => `„${id}“`).join(", ");
    sentences.unshift(`Unter user-projects ${added.length === 1 ? `liegt ein neues Projekt (${names}). Es ist` : `liegen neue Projekte (${names}). Sie sind`} jetzt eingetragen, mit Plugin und Git-Schutz; Sitzungen dort laden den Harness. Soll es nicht dazugehören, nimmt ${added.map((id) => `„harness projekt austragen --projekt ${id}“`).join(" oder ")} es wieder heraus. Sag das dem Menschen.`);
  }
  return sentences;
}
