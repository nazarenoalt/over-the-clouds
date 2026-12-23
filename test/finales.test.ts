import { expect, test } from 'vitest';
import { SCENES } from '../src/sim/scenes';
import { NOTHING, type Game } from '../src/sim/game';
import { play, walker, type Bot } from './bots';

/** nadie espera más de lo que dice cada tramo, y nadie cae sin fin */
const vigila = () => { let id = '', peor = 0; return { each(g: Game) { const k = g.scene.id + '/' + g.beat.id; if (k !== id) { id = k; } if (!g.leaving) peor = Math.max(peor, g.bt - g.beat.max); if (Math.abs(g.p.y) > 400) throw new Error('caída sin fin en ' + k); }, get peor() { return peor; } }; };
const finales: [string, string, Bot, [number, number]][] = [
  ['se pone las botas y vuelve', 'botas', walker({ end: 'botas', slow: 0.12 }), [14, 26]],
  ['se queda junto al fuego', 'fuego', walker({ end: 'fuego', suelta: true, slow: 0.12 }), [14, 26]],
  ['sigue a la lluvia por el túnel', 'lluvia', walker({ end: 'lluvia', tunel: true, slow: 0.12 }), [14, 26]],
  ['corre todo el tiempo', 'fuego', walker({ end: 'fuego', run: 1 }), [8, 20]],
];
for (const [n, end, bot, [a, b]] of finales) test(`final: ${n}`, () => {
  const v = vigila(), { g, times } = play(bot, { each: v.each }); expect(g.over).toBe(true); expect(g.ending).toBe(end); expect(Object.keys(times)).toHaveLength(SCENES.length); expect(v.peor).toBeLessThan(0.2);
  expect(g.total / 60).toBeGreaterThan(a); expect(g.total / 60).toBeLessThan(b); expect(g.falls).toBeLessThan(8);
}, 60000);
test('alguien curioso, que se detiene la mitad del tiempo, tampoco se pierde', () => {
  const { g } = play(walker({ end: 'botas', slow: 0.5 })); expect(g.over).toBe(true); expect(g.total / 60).toBeGreaterThan(18); expect(g.total / 60).toBeLessThan(34);
}, 60000);
test('no toca nada y el cuento pasa igual', () => {
  const v = vigila(), { g, times } = play(() => ({ ...NOTHING }), { each: v.each }); expect(g.over).toBe(true); expect(g.ending).toBeTruthy(); expect(Object.keys(times)).toHaveLength(SCENES.length); expect(v.peor).toBeLessThan(0.2); expect(g.total / 60).toBeLessThan(30);
}, 60000);
