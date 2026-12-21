// Bereich „projekt“: welche Projekte der Harness kennt. Ein bekanntes Projekt hat einen Eintrag in den Einstellungen, und das Plugin ist in seinem Ordner und in seinen Arbeitskopien eingeschaltet.
import fs from "node:fs";
import path from "node:path";
import { disableFolder, enableFolder, foldersOf, isEnabled, missingFolders } from "../lib/enable.mjs";
import { run } from "../lib/exec.mjs";
import { comparable, isDirectory, isInside } from "../lib/files.mjs";
import { done, HarnessError } from "../lib/result.mjs";
import { projectDir, projectsDir } from "../lib/root.mjs";
import { updateOwn } from "../lib/settings.mjs";

const need = (id) => { if (!id) throw new HarnessError("Es fehlt, um welches Projekt es geht (--projekt <Name>).", "PROJEKT_FEHLT"); return id; };

/** Trägt ein Projekt ein und schaltet das Plugin dort ein; auch der Import benutzt das. `ordner` nur, wenn es nicht unter user-projects/<Name> liegt. */
export async function registerProject(ctx, id, ordner = null) {
  const dir = ordner ? path.resolve(ctx.cwd, ordner) : path.join(projectsDir(ctx.harness), id);
  if (!isDirectory(dir)) throw new HarnessError(`Den Ordner ${dir} gibt es nicht.`, "ORDNER_FEHLT");
  if (path.basename(dir) !== id) throw new HarnessError(`Ein Projekt heißt wie sein Ordner. Der Ordner heißt „${path.basename(dir)}“, nicht „${id}“.`, "NAME_FALSCH");
  const elsewhere = comparable(dir) !== comparable(path.join(projectsDir(ctx.harness), id));
  const settings = await updateOwn(ctx.harness, (own) => {
    own.projekte ??= {};
    own.projekte[id] ??= {};
    if (elsewhere) own.projekte[id].ordner = isInside(dir, ctx.harness) ? path.relative(ctx.harness, dir).split(path.sep).join("/") : dir;
  });
  for (const folder of await missingFolders(ctx.harness, settings)) await enableFolder(ctx.harness, folder);
  return settings;
}

export const commands = {
  liste: {
    async run(ctx) {
      const known = Object.keys(ctx.settings.projekte).map((id) => { const ordner = projectDir(ctx.harness, ctx.settings, id); return { id, ordner, da: isDirectory(ordner), eingeschaltet: isEnabled(ctx.harness, ordner), bekannt: true }; });
      const base = projectsDir(ctx.harness);
      const others = (isDirectory(base) ? fs.readdirSync(base, { withFileTypes: true }) : []).filter((entry) => entry.isDirectory() && !entry.name.startsWith(".") && !ctx.settings.projekte[entry.name])
        .map((entry) => ({ id: entry.name, ordner: path.join(base, entry.name), da: true, eingeschaltet: false, bekannt: false }));
      return { ...done(`${known.length} Projekte sind eingetragen, ${others.length} Ordner sind es nicht.`, { projekte: known, weitere: others }), text: [...known, ...others].map((row) => `${row.id}: ${row.bekannt ? (row.da ? "eingetragen" : "eingetragen, Ordner fehlt") : "nicht eingetragen"}`).join("\n") };
    },
  },
  eintragen: {
    hilfe: "--projekt <Name> [--ordner <Pfad>]",
    async run(ctx, args) {
      const id = need(typeof args.projekt === "string" ? args.projekt : null);
      await registerProject(ctx, id, typeof args.ordner === "string" ? args.ordner : null);
      return done(`Das Projekt ${id} gehört jetzt zum Harness. Neue Sitzungen dort laden das Plugin.`, { projekt: id });
    },
  },
  austragen: {
    hilfe: "--projekt <Name>  (löscht nichts, schaltet nur das Plugin dort aus)",
    async run(ctx, args) {
      const id = need(typeof args.projekt === "string" ? args.projekt : null);
      if (!ctx.settings.projekte[id]) throw new HarnessError(`Das Projekt ${id} ist nicht eingetragen.`, "PROJEKT_UNBEKANNT");
      const before = await foldersOf(ctx.harness, { projekte: { [id]: ctx.settings.projekte[id] } });
      for (const dir of before) if (comparable(dir) !== comparable(ctx.harness)) disableFolder(ctx.harness, dir);
      await updateOwn(ctx.harness, (own) => { delete own.projekte[id]; });
      return done(`Das Projekt ${id} ist ausgetragen. Seine Dateien sind unverändert.`, { projekt: id });
    },
  },
  arbeitskopie: {
    hilfe: "--projekt <Name> --karte <Nummer> [--von <Zweig>]  (eigener Ordner und Zweig für eine Karte)",
    async run(ctx, args) {
      const id = need(ctx.project);
      const number = /^\d+$/u.test(String(args.karte ?? "")) ? Number(args.karte) : null;
      if (!number) throw new HarnessError("Es fehlt die Nummer der Karte (--karte <Nummer>).", "KARTE_FEHLT");
      const repo = projectDir(ctx.harness, ctx.settings, id);
      const branch = `karte-${number}`;
      const dir = path.join(repo, ".claude", "worktrees", branch);
      if (!isDirectory(dir)) {
        const exists = (await run("git", ["-C", repo, "rev-parse", "--verify", "--quiet", `refs/heads/${branch}`])).code === 0;
        const added = await run("git", ["-C", repo, "worktree", "add", dir, ...(exists ? [branch] : ["-b", branch, ...(typeof args.von === "string" ? [args.von] : [])])], { timeoutMs: 120000 });
        if (added.code !== 0) throw new HarnessError(`Die Arbeitskopie für Karte ${number} ließ sich nicht anlegen: ${added.stderr.trim().split("\n").pop()}`, "ARBEITSKOPIE");
      }
      await enableFolder(ctx.harness, dir);
      return done(`Die Arbeitskopie für Karte ${number} liegt in ${dir}.`, { ordner: dir, zweig: branch });
    },
  },
  nachziehen: {
    hilfe: "schaltet das Plugin in allen bekannten Projekten und Arbeitskopien ein, wo es fehlt",
    async run(ctx) {
      const missing = await missingFolders(ctx.harness, ctx.settings);
      for (const dir of missing) await enableFolder(ctx.harness, dir);
      return done(missing.length ? `In ${missing.length} Ordnern eingeschaltet, wo das Plugin fehlte.` : "Das Plugin ist überall eingeschaltet, wo es hingehört.", { ordner: missing });
    },
  },
};
