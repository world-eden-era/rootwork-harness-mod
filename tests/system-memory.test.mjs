// Arbeitsspeicher messen und die Regel „nach dem Start bleibt die Untergrenze frei“.
import assert from "node:assert/strict";
import { test } from "node:test";
import { freeGb, hasRoomFor, macFreeBytes, totalGb } from "../mod/core/system/memory.mjs";
import { makeHarness } from "./helpers.mjs";

test("Gemessen wird in GB, frei ist nie mehr als insgesamt", () => {
  assert.ok(totalGb() > 0.5);
  assert.ok(freeGb() > 0 && freeGb() <= totalGb());
});

test("Platz ist, wenn nach dem Start die Untergrenze frei bleibt", () => {
  assert.equal(hasRoomFor({ needGb: 9.8, floorGb: 4, free: 13.8 }), true);
  assert.equal(hasRoomFor({ needGb: 9.8, floorGb: 4, free: 13.7 }), false);
  assert.equal(hasRoomFor({ floorGb: 4, free: 3.9 }), false);
});

test("Mac: was sofort wieder verwendbar ist, zählt als frei", () => {
  const out = "Mach Virtual Memory Statistics: (page size of 16384 bytes)\nPages free:                               65536.\nPages active:                            100000.\nPages inactive:                          131072.\nPages speculative:                        65536.\n";
  assert.equal(macFreeBytes(out), 16384 * (65536 + 131072 + 65536));
  assert.equal(freeGb({ platform: "darwin", exec: () => out }), 4);
});

test("Befehl: freier und gesamter Speicher mit der eingestellten Untergrenze", (t) => {
  const h = makeHarness(t, { settings: { untergrenzeGb: 64 } });
  const answer = h.cli(["rechner", "speicher"]);
  assert.equal(answer.daten.untergrenzeGb, 64);
  assert.equal(answer.daten.genug, answer.daten.freeGb >= 64);
  assert.match(answer.satz, /^Vom Arbeitsspeicher sind [\d,.]+ GB von [\d,.]+ GB frei/u);
});
