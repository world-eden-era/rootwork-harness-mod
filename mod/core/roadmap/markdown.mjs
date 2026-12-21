// Kartentexte und Markdown-Dateien lesen, ohne Codeblöcke als Überschrift oder Haken zu zählen.
// Übernommen aus dem alten Harness (harness-core/importer/quelle.mjs: normal, zeilenMitZaun, abschnitteVon).

/** Text mit \n als Zeilenende und ohne Byte-Order-Mark. */
export const normal = (text) => String(text ?? "").replace(/^\uFEFF/u, "").replace(/\r\n?/gu, "\n");

const FENCE = /^( {0,3})(`{3,}|~{3,})/u;

/** Die Zeilen mit dem Merkmal, ob sie in einem Codeblock stehen. */
export function zeilenMitZaun(text) {
  const result = [];
  let fence = null;
  for (const line of normal(text).split("\n")) {
    const open = FENCE.exec(line);
    if (fence) {
      result.push({ line, inFence: true });
      if (open && open[2][0] === fence[0] && open[2].length >= fence.length && /^\s*(`+|~+)\s*$/u.test(line)) fence = null;
      continue;
    }
    if (open) { fence = open[2]; result.push({ line, inFence: true }); continue; }
    result.push({ line, inFence: false });
  }
  return result;
}

/** Die `## `-Abschnitte: Name -> Text. */
export function abschnitteVon(text) {
  const sections = new Map();
  let current = null;
  for (const { line, inFence } of zeilenMitZaun(text)) {
    const head = !inFence && /^## (\S.*?)\s*$/u.exec(line);
    if (head) { current = head[1]; if (!sections.has(current)) sections.set(current, []); continue; }
    if (current) sections.get(current).push(line);
  }
  return new Map([...sections].map(([name, lines]) => [name, lines.join("\n").trim()]));
}

/** Alle Haken `- [ ] Text` außerhalb von Codeblöcken, in Reihenfolge, mit ihrer Einrückung. */
export function haken(text) {
  return zeilenMitZaun(text).filter((l) => !l.inFence).map(({ line }) => /^(\s*)[-*] \[([ xX])\]\s+(\S.*)$/u.exec(line))
    .filter(Boolean).map((m) => ({ title: m[3].trim(), done: m[2] !== " ", indent: m[1].length }));
}

/** „**Beginn:** 2026-01-31“ im Kartentext; null ohne. */
export const datumAus = (text, name) => new RegExp(`^\\*\\*${name}:\\*\\*\\s*(\\d{4}-\\d{2}-\\d{2})`, "mu").exec(normal(text))?.[1] ?? null;
