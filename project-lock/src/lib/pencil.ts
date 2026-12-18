/**
 * Hand-drawn shapes for the Sketchbook look: SVG paths that wobble a little, like a line drawn with a pencil
 * instead of a ruler.
 *
 * Every shape takes a seed. The same seed and size always give the same path, so a box doesn't shimmer
 * each time the screen redraws; different seeds make neighbours look drawn separately.
 */

type Point = [number, number];

/** A tiny random-number maker that always gives the same numbers for the same seed. */
export function seeded(seed: number): () => number {
  // Mix the seed first, so neighbouring seeds (1, 2, 3…) don't start with nearly the same numbers.
  let s = Math.imul((seed >>> 0) ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
  s = Math.imul(s ^ (s >>> 13), 0xc2b2ae35) >>> 0;
  s = (s ^ (s >>> 16)) >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Turns any text (a button title, an id) into a seed. */
export function seedFrom(text: string): number {
  let h = 7;
  for (const ch of text) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0;
  return h;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/**
 * A smooth line through the points: each corner of the point list becomes a gentle curve (the path goes
 * through the midpoints and bends toward each point).
 */
function smooth(points: Point[]): string {
  const [first, ...rest] = points;
  let d = `M${r1(first[0])} ${r1(first[1])}`;
  for (let i = 0; i < rest.length - 1; i++) {
    const [x, y] = rest[i];
    const [nx, ny] = rest[i + 1];
    d += ` Q${r1(x)} ${r1(y)} ${r1((x + nx) / 2)} ${r1((y + ny) / 2)}`;
  }
  const last = rest[rest.length - 1];
  d += ` L${r1(last[0])} ${r1(last[1])}`;
  return d;
}

/** Points along a straight edge from a to b, every `step` or so, each nudged sideways by up to `wobble`. */
function edge(a: Point, b: Point, wobble: number, rand: () => number, step = 38): Point[] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = Math.hypot(dx, dy);
  const count = Math.max(1, Math.round(length / step));
  // The sideways direction (perpendicular to the edge).
  const nx = length ? -dy / length : 0;
  const ny = length ? dx / length : 0;
  const points: Point[] = [];
  for (let i = 1; i < count; i++) {
    const t = i / count;
    const off = (rand() * 2 - 1) * wobble;
    points.push([a[0] + dx * t + nx * off, a[1] + dy * t + ny * off]);
  }
  return points;
}

export type BoxOptions = {
  seed: number;
  /** Roughly how round the corners are. Each corner gets its own size around this. */
  radius?: number;
  /** How far the line strays from straight, in points. */
  wobble?: number;
  /** How far the pencil runs past where it started, so the ends overlap like a real drawn box. */
  overshoot?: number;
};

/**
 * A hand-drawn box w wide and h tall, starting at (0, 0). Its edges wobble, its corners are uneven and
 * the line runs a little past its start. Works as an outline and as a fill (a fill closes it by itself).
 */
export function boxPath(w: number, h: number, { seed, radius = 14, wobble = 1.7, overshoot = 6 }: BoxOptions): string {
  const rand = seeded(seed);
  const max = Math.min(w, h) / 2;
  // Each corner a different size: 60%–140% of the asked radius.
  const [tl, tr, br, bl] = [0, 1, 2, 3].map(() => Math.min(max, radius * (0.6 + rand() * 0.8)));
  // The corners themselves wander a touch too.
  const j = () => (rand() * 2 - 1) * wobble * 0.8;

  // Corner-by-corner: the point where the edge starts curving, the corner (the curve bends toward it), and
  // the point where the curve ends on the next edge.
  const topStart: Point = [tl, j()];
  const topEnd: Point = [w - tr, j()];
  const rightStart: Point = [w + j(), tr];
  const rightEnd: Point = [w + j(), h - br];
  const bottomStart: Point = [w - br, h + j()];
  const bottomEnd: Point = [bl, h + j()];
  const leftStart: Point = [j(), h - bl];
  const leftEnd: Point = [j(), tl];

  const points: Point[] = [
    topStart,
    ...edge(topStart, topEnd, wobble, rand),
    topEnd,
    [w, 0],
    rightStart,
    ...edge(rightStart, rightEnd, wobble, rand),
    rightEnd,
    [w, h],
    bottomStart,
    ...edge(bottomStart, bottomEnd, wobble, rand),
    bottomEnd,
    [0, h],
    leftStart,
    ...edge(leftStart, leftEnd, wobble, rand),
    leftEnd,
    [0, 0],
    // Back past the start, slightly off the first line.
    [topStart[0], topStart[1] + wobble * 0.6],
    [Math.min(topStart[0] + overshoot, w / 2), topStart[1] + wobble],
  ];
  return smooth(points);
}

/** A hand-drawn circle filling a size × size square: not quite round, and the line overlaps where it began. */
export function roundPath(size: number, { seed, wobble = 0.04 }: { seed: number; wobble?: number }): string {
  const rand = seeded(seed);
  const c = size / 2;
  const steps = 12;
  const start = rand() * Math.PI * 2;
  const points: Point[] = [];
  // A little more than one full turn, so the end runs past the start.
  for (let i = 0; i <= steps + 1; i++) {
    const angle = start + (i / steps) * Math.PI * 2;
    const r = c * (1 + (rand() * 2 - 1) * wobble);
    points.push([c + Math.cos(angle) * r, c + Math.sin(angle) * r]);
  }
  return smooth(points);
}

/** A hand-drawn line across, w long, at height y: a ruled line or an underline that isn't ruler-straight. */
export function linePath(w: number, y: number, { seed, wobble = 0.8 }: { seed: number; wobble?: number }): string {
  const rand = seeded(seed);
  const a: Point = [0, y + (rand() * 2 - 1) * wobble];
  const b: Point = [w, y + (rand() * 2 - 1) * wobble];
  return smooth([a, ...edge(a, b, wobble, rand, 40), b]);
}
