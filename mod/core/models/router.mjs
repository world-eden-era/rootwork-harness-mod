// Der Model Router: Ob hier die Schwere einer Karte das Modell des Bauers bestimmt. Ohne eigene Wahl gilt der mitgelieferte Wert des Arbeitswegs (lib/settings.mjs, routerOn).
import { routerOn } from "../lib/settings.mjs";
import { sessionWay } from "../sessions/index.mjs";
import * as store from "../sessions/store.mjs";

/**
 * { an, weg } für diese Sitzung in einem Projekt; das Etikett an ihrer Karte geht vor. `board`: ein Lauf von super-board – er ist selbst ein Weg von super-board, auch wenn für die Sitzung ein anderer
 * eingestellt ist.
 */
export function router(ctx, { projekt = ctx.project, board = false } = {}) {
  const weg = sessionWay(ctx, ctx.session && ctx.harness ? store.read(ctx.harness, ctx.session) : null, { projekt }).wert;
  return { an: routerOn(ctx.settings, { sitzung: ctx.session, projekt }, board ? "erweitert" : weg), weg };
}
