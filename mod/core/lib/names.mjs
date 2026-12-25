/** „a, b, c und 97 weitere“: Bei hundert Projekten nennt ein Satz die ersten beim Namen und zählt den Rest. */
export function someOf(names, limit = 5) {
  // Einen einzigen Rest nennt er lieber auch, statt „und 1 weitere“ zu schreiben.
  const shown = names.length <= limit + 1 ? names : names.slice(0, limit);
  return `${shown.join(", ")}${names.length > shown.length ? ` und ${names.length - shown.length} weitere` : ""}`;
}
