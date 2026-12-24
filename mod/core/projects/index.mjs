// Ein Projekt gehört zum Harness, wenn es in den Einstellungen steht. Mit dem Eintragen kommen das Plugin und die beiden Git-Hooks (guards/git-hooks.mjs) in seinen Ordner und in seine
// Arbeitskopien, mit dem Austragen gehen sie wieder. Was schon einmal eingetragen war, hält install.json fest (projekte): So kommt ein ausgetragenes Projekt nicht von selbst zurück.
import path from "node:path";
import { disableFolder, enableFolder, isEnabled, missingFolders, repoFolders } from "../lib/enable.mjs";
import { comparable, isDirectory, isFile, isInside, readText } from "../lib/files.mjs";
import { HarnessError } from "../lib/result.mjs";
import { pluginRoot, projectDir, projectsDir, repoRoot } from "../lib/root.mjs";
import { readSettings, updateOwn } from "../lib/settings.mjs";
import { installFile, pluginDir } from "../update/place.mjs";
import { readRecord, remember, union } from "../update/record.mjs";
import { gitHooks, hasGit, repoFolders as repoNames, reposOf } from "../update/repos.mjs";

const HOOKS = ["post-checkout", "pre-push"];
const same = (left, right) => comparable(left) === comparable(right);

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
  const folders = await repoFolders(ctx.harness, dir);
  for (const folder of folders) await enableFolder(ctx.harness, folder);
  return protect(ctx, "install", folders);
}

/** Trägt ein Projekt ein, mit Plugin und Git-Schutz; auch der Import und der Runner benutzen das. `ordner` nur, wenn es nicht unter user-projects/<Name> liegt. Gibt { hinweise } zurück. */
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
    // Liegt es am üblichen Platz, gilt kein früher gemerkter Ordner mehr: Sonst arbeiteten alle Befehle am alten.
    if (same(dir, usual)) delete own.projekte[id].ordner;
    else own.projekte[id].ordner = isInside(dir, harness) ? path.relative(harness, dir).split(path.sep).join("/") : dir;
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
  const folders = isDirectory(dir) ? await repoFolders(harness, dir) : [];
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
  const repos = (await Promise.all(reposOf(harness, settings).map((repo) => repoFolders(harness, repo)))).flat();
  const results = await protect(ctx, "install", repos);
  await remember(harness, (record) => { record.hooks = union(record.hooks, hooked(results)); });
  return { ordner: folders, hinweise: union(results.flatMap((entry) => notes([entry]).map((note) => `${path.basename(entry.repo)}: ${note}`))) };
}

// Ohne git zu starten: Nur die üblichen Hook-Ordner werden angesehen. Liegen sie woanders, sieht das Einsetzen selbst nach.
const complete = (harness, dir) => isEnabled(harness, dir) && (!hasGit(dir) || HOOKS.every((name) => readText(path.join(dir, ".git", "hooks", name))?.includes("# rootwork-harness")));

/** Die Repos unter user-projects, die noch nie eingetragen waren; ein absichtlich ausgetragenes gehört nicht dazu. */
export const newRepos = (harness, settings, record) => repoNames(harness).filter((name) => !settings.projekte[name] && !record.projekte?.includes(name));

/** Führt `action` aus; scheitert es, steht der Grund in `sentences`, und es geht weiter. */
const attempt = async (sentences, what, action) => { try { await action(); } catch (error) { sentences.push(`${what}: ${error.message}`); } };

/** Trägt neue Repos ein und richtet eingetragene nach, die nicht mehr `ready` sind (neu geklont). Gibt Sätze für den Menschen zurück. */
async function takeIn(ctx, settings, record, ready) {
  const { harness } = ctx;
  const sentences = [];
  for (const [id, dir] of Object.keys(settings.projekte).map((name) => [name, projectDir(harness, settings, name)])) {
    if (!isDirectory(dir) || ready(harness, dir)) continue;
    await attempt(sentences, `Im Projekt „${id}“ ließen sich Plugin und Git-Schutz nicht einrichten`, async () => {
      const results = await equip(ctx, dir);
      await remember(harness, (next) => { next.hooks = union(next.hooks, hooked(results)); });
    });
  }

  const added = [];
  for (const id of newRepos(harness, settings, record)) {
    await attempt(sentences, `Das neue Projekt „${id}“ ließ sich nicht eintragen`, async () => {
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

/** Beim Start einer Sitzung: neue Repos eintragen, neu geklonte wieder schützen, Reste ausgetragener wegnehmen. Gibt Sätze für den Menschen zurück; meist keinen. */
export async function onSessionStart(ctx) {
  const { harness } = ctx;
  if (!isFile(installFile(harness))) return [];
  const record = readRecord(harness);
  const settings = readSettings(harness);
  const sentences = [];
  const known = [harness, ...Object.keys(settings.projekte).map((id) => projectDir(harness, settings, id))];
  const leftover = (record.hooks ?? []).filter((repo) => isDirectory(repo) && !known.some((dir) => same(dir, repoRoot(repo) ?? repo)));
  if (leftover.length) await attempt(sentences, "Bei einem ausgetragenen Projekt blieb der Git-Schutz liegen", () => unprotect(ctx, leftover));
  return [...sentences, ...await takeIn(ctx, settings, record, complete)];
}

/** Nach einem Befehl in einer Sitzung: was er eben geklont oder angelegt hat. Sieht nur auf das Plugin im Ordner, damit der Hook ohne Neues kein git startet. */
export const afterCommand = (ctx) => (isFile(installFile(ctx.harness)) ? takeIn(ctx, ctx.settings, readRecord(ctx.harness), isEnabled) : []);
