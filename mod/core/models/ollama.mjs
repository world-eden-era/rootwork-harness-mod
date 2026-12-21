// Die installierten Ollama-Modelle, ohne Ollama zu starten: `ollama list` startet die Ollama-App, wenn sie nicht läuft (gemessen am 21.12.2026), und das Fenster
// fragt die Liste oft ab. Läuft Ollama, antwortet seine Schnittstelle /api/tags (wie in harness-core/lokal/ollama.mjs); läuft es nicht, stehen die Modelle in
// seinem Modellordner: manifests/<Ablage>/<Gruppe>/<Modell>/<Fassung>.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Die Adresse aus OLLAMA_HOST, wie Ollama sie liest; ohne Angabe der Standard. null bei einer unlesbaren Angabe.
function address(env) {
  try {
    const raw = String(env.OLLAMA_HOST ?? "").trim() || "127.0.0.1";
    const url = new URL(raw.includes("://") ? raw : `http://${raw.startsWith(":") ? "127.0.0.1" : ""}${raw}`);
    if (url.hostname === "0.0.0.0") url.hostname = "127.0.0.1";
    if (!url.port) url.port = "11434";
    return url;
  } catch { return null; }
}

/** Die Adresse, wenn sie auf diesen Rechner zeigt (aus harness-core/lokal/ollama.mjs), sonst null: Ein Auftrag geht nie an einen anderen Rechner. */
export function localEndpoint(env = process.env) {
  const url = address(env);
  const host = url?.hostname.replace(/^\[|\]$/gu, "").replace(/\.$/u, "").toLowerCase();
  const here = host === "localhost" || host?.endsWith(".localhost") || host === "::1" || /^127(\.\d{1,3}){3}$/u.test(host ?? "");
  return here ? url.origin : null;
}

/** Die Modelle, die das laufende Ollama nennt, oder null, wenn es nicht läuft. */
export async function serverModels(env = process.env) {
  try {
    const answer = await fetch(`${address(env).origin}/api/tags`, { signal: AbortSignal.timeout(1000), redirect: "error" });
    if (!answer.ok) return null;
    return ((await answer.json()).models ?? []).map((model) => ({ name: model.name, bytes: model.size ?? 0 }));
  } catch { return null; }
}

function sizeOf(manifest) {
  try {
    const { config, layers = [] } = JSON.parse(fs.readFileSync(manifest, "utf8"));
    return [config, ...layers].reduce((sum, part) => sum + (part?.size ?? 0), 0);
  } catch { return 0; }
}

function fromFolder(env) {
  const root = path.join(env.OLLAMA_MODELS || path.join(env.USERPROFILE ?? env.HOME ?? os.homedir(), ".ollama", "models"), "manifests");
  const found = [];
  const walk = (dir, parts) => {
    let list = [];
    try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of list) {
      const next = path.join(dir, entry.name);
      if (entry.isDirectory()) { walk(next, [...parts, entry.name]); continue; }
      if (parts.length !== 3) continue;
      const [registry, group, model] = parts;
      const short = registry === "registry.ollama.ai" ? (group === "library" ? model : `${group}/${model}`) : `${registry}/${group}/${model}`;
      found.push({ name: `${short}:${entry.name}`, bytes: sizeOf(next) });
    }
  };
  walk(root, []);
  return found;
}

/** [{ name, bytes }] nach Namen sortiert; leer, wenn kein Modell installiert ist. */
export async function installedModels(env = process.env) {
  return ((await serverModels(env)) ?? fromFolder(env)).sort((a, b) => a.name.localeCompare(b.name));
}
