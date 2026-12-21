// Bei jeder Nachricht: der Regelblock (Frage 39).
import { rules } from "./text.mjs";

export function handle() {
  const block = rules("block.md");
  return block ? { context: block } : null;
}
