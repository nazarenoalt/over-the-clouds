import { expect, test } from 'vitest';
import { SCENES } from '../src/sim/scenes';
import { chaos, play, walker } from './bots';

// se puede empezar por cualquier escena, y siempre se llega al final
SCENES.forEach((s, i) => test(`desde ${i} · ${s.id}`, () => {
  const { g } = play(walker({ end: i % 2 ? 'botas' : 'lluvia', run: 1 }), { from: i, seed: 40 + i }); expect(g.over).toBe(true); expect(g.ending).toBeTruthy();
  const c = play(chaos(100 + i), { from: i, seed: i }); expect(c.g.over).toBe(true);
}, 60000));
