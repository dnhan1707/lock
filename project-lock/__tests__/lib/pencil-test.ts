/** The hand-drawn shapes: same seed same drawing, they wobble, and they stay inside their box. */
import { boxPath, linePath, roundPath, seeded, seedFrom } from '@/lib/pencil';

/** Every x,y point in a path, in order. */
function points(d: string): [number, number][] {
  const nums = (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) out.push([nums[i], nums[i + 1]]);
  return out;
}

describe('seeded', () => {
  it('neighbouring seeds start far apart', () => {
    const firsts = [1, 2, 3, 4, 5].map((s) => seeded(s)());
    const spread = Math.max(...firsts) - Math.min(...firsts);
    expect(spread).toBeGreaterThan(0.2);
  });

  it('gives the same numbers for the same seed, between 0 and 1', () => {
    const a = seeded(42);
    const b = seeded(42);
    const first = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(first);
    for (const n of first) {
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(1);
    }
    expect(seeded(43)()).not.toBe(first[0]);
  });

  it('seedFrom turns the same text into the same seed', () => {
    expect(seedFrom('Save')).toBe(seedFrom('Save'));
    expect(seedFrom('Save')).not.toBe(seedFrom('Cancel'));
  });
});

describe('boxPath', () => {
  it('same seed and size, same drawing; another seed, another drawing', () => {
    expect(boxPath(200, 60, { seed: 1 })).toBe(boxPath(200, 60, { seed: 1 }));
    expect(boxPath(200, 60, { seed: 1 })).not.toBe(boxPath(200, 60, { seed: 2 }));
  });

  it('is a smooth curve that stays close to the box', () => {
    const d = boxPath(300, 80, { seed: 7, wobble: 1.2 });
    expect(d.startsWith('M')).toBe(true);
    expect(d).toContain('Q');
    for (const [x, y] of points(d)) {
      expect(x).toBeGreaterThanOrEqual(-2);
      expect(x).toBeLessThanOrEqual(302);
      expect(y).toBeGreaterThanOrEqual(-2);
      expect(y).toBeLessThanOrEqual(82);
    }
  });

  it('the top edge wobbles instead of being ruler-straight', () => {
    const top = points(boxPath(300, 80, { seed: 3 })).filter(([x, y]) => x > 40 && x < 260 && y < 10);
    expect(top.length).toBeGreaterThan(4);
    const ys = new Set(top.map(([, y]) => y));
    expect(ys.size).toBeGreaterThan(2);
    expect(top.some(([, y]) => Math.abs(y) > 0.2)).toBe(true);
    // Not just a tilted straight line: some points stray from the line between the ends.
    const [x0, y0] = top[0];
    const [x1, y1] = top[top.length - 1];
    const off = top.map(([x, y]) => Math.abs(y - (y0 + ((y1 - y0) * (x - x0)) / (x1 - x0))));
    expect(Math.max(...off)).toBeGreaterThan(0.5);
  });

  it('a straight box with no wobble sits exactly on its edges', () => {
    const top = points(boxPath(300, 80, { seed: 3, wobble: 0 })).filter(([x, y]) => x > 40 && x < 260 && y < 10);
    expect(top.every(([, y]) => y === 0)).toBe(true);
  });

  it('the pencil runs past where it started', () => {
    const p = points(boxPath(200, 60, { seed: 5, overshoot: 6 }));
    const [startX] = p[0];
    const [endX] = p[p.length - 1];
    expect(endX).toBeGreaterThan(startX + 3);
  });

  it('corners are uneven but never bigger than the box allows', () => {
    // A small box asking for huge corners must still stay inside itself.
    for (const [x, y] of points(boxPath(30, 30, { seed: 9, radius: 200 }))) {
      expect(x).toBeGreaterThanOrEqual(-2);
      expect(x).toBeLessThanOrEqual(32);
      expect(y).toBeGreaterThanOrEqual(-2);
      expect(y).toBeLessThanOrEqual(32);
    }
    // Where the top edge starts curving differs from where it stops: the corners aren't all the same.
    const starts = [1, 2, 3, 4, 5].map((seed) => points(boxPath(200, 100, { seed, radius: 20 }))[0][0]);
    expect(new Set(starts).size).toBeGreaterThan(1);
    for (const x of starts) {
      expect(x).toBeGreaterThanOrEqual(12); // 60% of 20
      expect(x).toBeLessThanOrEqual(28); // 140% of 20
    }
  });
});

describe('roundPath', () => {
  it('is almost a circle, and the line overlaps where it began', () => {
    const size = 100;
    const p = points(roundPath(size, { seed: 4, wobble: 0.04 }));
    for (const [x, y] of p) {
      const r = Math.hypot(x - 50, y - 50);
      // Curves bend inward a little between points, so allow for that below.
      expect(r).toBeGreaterThan(40);
      expect(r).toBeLessThanOrEqual(52.1);
    }
    // Not a perfect circle: the distance from the middle varies.
    const radii = p.map(([x, y]) => Math.round(Math.hypot(x - 50, y - 50) * 10));
    expect(new Set(radii).size).toBeGreaterThan(3);
    // Runs past its start: the end isn't back at the first point.
    const [first, last] = [p[0], p[p.length - 1]];
    expect(Math.hypot(first[0] - last[0], first[1] - last[1])).toBeGreaterThan(5);
  });
});

describe('linePath', () => {
  it('runs the full width at about the asked height, wobbling a little', () => {
    const p = points(linePath(300, 32, { seed: 2, wobble: 0.8 }));
    expect(p[0][0]).toBe(0);
    expect(p[p.length - 1][0]).toBe(300);
    // The ends stray up to the wobble, and the middle strays again from the line between them.
    for (const [, y] of p) {
      expect(y).toBeGreaterThanOrEqual(30.4);
      expect(y).toBeLessThanOrEqual(33.6);
    }
    expect(new Set(p.map(([, y]) => y)).size).toBeGreaterThan(2);
  });
});
