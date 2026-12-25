/** Wie `Promise.all(list.map(work))`, aber höchstens `limit` zugleich: Bei hundert Projekten starteten sonst hundert Prozesse auf einmal (gemessen am 25.12.2026). */
export async function pool(list, limit, work) {
  const results = new Array(list.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, list.length) }, async () => {
    while (next < list.length) { const index = next++; results[index] = await work(list[index], index); }
  }));
  return results;
}
