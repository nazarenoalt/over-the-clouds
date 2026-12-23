import { expect, test } from 'vitest';
import { chaos, play } from './bots';
/** partidas de dedos al azar: ninguna puede quedar trabada */
export function azar(a: number, b: number) {
  for (let i = a; i < b; i++) test(`al azar ${i}`, () => { const { g, times } = play(chaos(i), { seed: i }); expect(g.over).toBe(true); expect(g.ending).toBeTruthy(); expect(Object.keys(times)).toHaveLength(10); expect(g.total / 60).toBeLessThan(44); }, 60000);
}
