// Vor einem Kartenbefehl eines Agenten. Der Befehl selbst sieht nur die Sitzung, nicht, welcher ihrer Agenten ihn gibt; das weiß nur der Hook (gemessen am 24.12.2026: `agent_id`).
// Darum setzt er es davor. Daran hängt, dass jeder Agent seine eigene Karte hat und keiner seine eigene Arbeit testet oder prüft. Selbst setzen darf es niemand (guards/settings.mjs).
const CARDS = /(?:^|[\s"'/\\&;|(])(?:harness(?:\.cmd)?|cli\.mjs)["']?\s+(?:--\S+\s+(?:[^-\s]\S*\s+)?)*(?:karte|sitzung)\b/iu;
const clean = (value) => String(value).replace(/[^\w:.@-]/gu, "");

/** Was der Harness vor einen Kartenbefehl dieses Agenten setzt; "" bei der Sitzung selbst. */
export function stamp(ctx, tool) {
  if (!ctx.agent) return "";
  const values = [["ROOTWORK_HARNESS_AGENT", clean(ctx.agent)], ...(ctx.agentType ? [["ROOTWORK_HARNESS_AGENT_TYP", clean(ctx.agentType)]] : [])];
  return values.map(([name, value]) => (tool === "PowerShell" ? `$env:${name} = '${value}'; ` : `export ${name}='${value}'; `)).join("");
}

export function handle(input, ctx) {
  const command = input.tool_input?.command;
  if (!ctx.agent || typeof command !== "string" || !CARDS.test(command) || /^\s*(?:using\s|param\s*\()/iu.test(command)) return null;
  const before = stamp(ctx, input.tool_name);
  // Der automatische Modus verlangt den geänderten Befehl manchmal noch einmal, genau so (gemessen am 25.12.2026).
  return command.startsWith(before) ? null : { updatedInput: { ...input.tool_input, command: `${before}${command}` } };
}
