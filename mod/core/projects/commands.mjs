// Bereich „projekt“: welche Projekte der Harness kennt. Ein bekanntes Projekt hat einen Eintrag in den Einstellungen; Plugin und Git-Schutz sind in seinem Ordner und in seinen Arbeitskopien
// eingerichtet (index.mjs).
import fs from "node:fs";
import path from "node:path";
import { enableFolder, isEnabled } from "../lib/enable.mjs";
import { run } from "../lib/exec.mjs";
import { isDirectory } from "../lib/files.mjs";
import { done, HarnessError } from "../lib/result.mjs";
import { projectDir, projectsDir } from "../lib/root.mjs";
import { catchUp, registerProject, removeProject } from "./index.mjs";

export { registerProject };
const need = (id) => { if (!id) throw new HarnessError("Es fehlt, um welches Projekt es geht (--projekt <Name>).", "PROJEKT_FEHLT"); return id; };
const withNotes = (sentence, notes) => [sentence, ...notes].join(" ");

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
    hilfe: "--projekt <Name> [--ordner <Pfad>]  (mit Plugin und Git-Schutz, auch in den Arbeitskopien)",
    async run(ctx, args) {
      const id = need(typeof args.projekt === "string" ? args.projekt : null);
      const { hinweise } = await registerProject(ctx, id, typeof args.ordner === "string" ? args.ordner : null);
      return done(withNotes(`Das Projekt ${id} gehört jetzt zum Harness. Neue Sitzungen dort laden das Plugin.`, hinweise), { projekt: id, hinweise });
    },
  },
  austragen: {
    hilfe: "--projekt <Name>  (löscht nichts; nimmt Plugin und Git-Schutz des Harness dort weg, bis es jemand wieder einträgt)",
    async run(ctx, args) {
      const id = need(typeof args.projekt === "string" ? args.projekt : null);
      if (!ctx.settings.projekte[id]) throw new HarnessError(`Das Projekt ${id} ist nicht eingetragen.`, "PROJEKT_UNBEKANNT");
      await removeProject(ctx, id);
      return done(`Das Projekt ${id} ist ausgetragen, Plugin und Git-Schutz des Harness sind dort weg. Seine Dateien sind unverändert. Von selbst kommt es nicht zurück.`, { projekt: id });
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
    hilfe: "holt in allen bekannten Projekten und Arbeitskopien nach, was fehlt: das Plugin, den Git-Schutz und die Angaben, mit denen Git kein Anmeldefenster öffnet",
    async run(ctx) {
      const { ordner, hinweise } = await catchUp(ctx);
      const sentence = ordner.length ? `In ${ordner.length} ${ordner.length === 1 ? "Ordner" : "Ordnern"} ist nachgeholt, was fehlte.` : "Das Plugin ist überall eingeschaltet, wo es hingehört.";
      return done(withNotes(`${sentence} Der Git-Schutz ist eingerichtet.`, hinweise), { ordner, hinweise });
    },
  },
};
