// The eight-sided cargo tank inside its membrane, metres above the keel. All four tanks share this section.
export const TANK = {
  bottom: 3.61, top: 31.99, half: 19.19, bottomHalf: 15.03, topHalf: 11.03, lower: 7.77, upper: 23.83,
  floor: 3.2, // steel tank floor that the 3D scene measures levels from
};
export const TANKS = [
  { name: '1번', y0: -98.2, y1: -61.4 }, { name: '2번', y0: -58.6, y1: -11.6 },
  { name: '3번', y0: -8.8, y1: 38.2 }, { name: '4번', y0: 41, y1: 88 },
];

/** Half breadth at height z. */
export function tankHalf(z) {
  if (z < TANK.bottom || z > TANK.top) return 0;
  return Math.min(TANK.half, TANK.bottomHalf + (z - TANK.bottom), TANK.topHalf + (TANK.top - z));
}

/** Section area under height z, m2. */
export function areaUnder(z) {
  const h = Math.min(TANK.top, Math.max(TANK.bottom, z)) - TANK.bottom;
  const a = TANK.lower - TANK.bottom, b = TANK.upper - TANK.bottom;
  const low = Math.min(h, a), mid = Math.max(0, Math.min(h, b) - a), up = Math.max(0, h - b);
  return 2 * (TANK.bottomHalf * low + low * low / 2 + TANK.half * mid + TANK.half * up - up * up / 2);
}
const FULL = areaUnder(TANK.top);

/** Height of the liquid for a share of the tank's volume (0 to 1). */
export function levelOf(share) {
  const want = Math.min(1, Math.max(0, share)) * FULL;
  let lo = TANK.bottom, hi = TANK.top;
  for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (areaUnder(mid) < want) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

/** Outline of the section as [x, z], anticlockwise from the lower starboard corner. */
export const tankOutline = () => [
  [-TANK.bottomHalf, TANK.bottom], [TANK.bottomHalf, TANK.bottom], [TANK.half, TANK.lower], [TANK.half, TANK.upper],
  [TANK.topHalf, TANK.top], [-TANK.topHalf, TANK.top], [-TANK.half, TANK.upper], [-TANK.half, TANK.lower],
];
