/** Ein Tor, durch das höchstens `limit` Arbeiten zugleich gehen; die übrigen warten der Reihe nach. */
export function gate(limit) {
  let free = limit;
  const waiting = [];
  return async (work) => {
    if (free > 0) free -= 1;
    else await new Promise((resolve) => waiting.push(resolve));
    try { return await work(); }
    finally { const next = waiting.shift(); if (next) next(); else free += 1; }
  };
}

/** Wie `Promise.all(list.map(work))`, aber höchstens `limit` zugleich: Bei hundert Projekten starteten sonst hundert Prozesse auf einmal (gemessen am 25.12.2026). */
export async function pool(list, limit, work) {
  const results = new Array(list.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, list.length) }, async () => {
    while (next < list.length) { const index = next++; results[index] = await work(list[index], index); }
  }));
  return results;
}
