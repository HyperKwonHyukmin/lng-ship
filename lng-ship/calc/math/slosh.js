// Sloshing in tank 2: free surface, run-up on the walls, room left under the roof, natural periods.
// Lengths m, periods s, angles deg, fill % of the tank's height. T holds the tables of slosh.json and slosh-waves.json.
import { RAD, G } from './table.js';

export const INPUTS = {
  fill: { min: 7, max: 95, step: 1, start: 30 },
  period: { min: 5, max: 16, step: 0.5, start: 9 },
  roll: { min: 0, max: 9, step: 0.5, start: 6 },
  pitch: { min: 0, max: 3, step: 0.25, start: 1 },
};
export const BOTTOM = 3.61, TOP = 31.99, HALF = 19.2, AFT = -12.01, FORE = -58.19, MIDDLE = -35.1;
// % of the height that membrane ships usually keep out of at sea: from 10 % of the tank's LENGTH (4.6 of 46.18 m, 16 % of the height 28.38 m) to 70 % of its height
export const AVOID = [16, 70];
export const NEAR = 0.12;      // share of the natural period that counts as close

export const levelFor = (fill) => BOTTOM + (TOP - BOTTOM) * fill / 100;
export const halfAt = (z) => Math.min(HALF, 15.03 + (z - BOTTOM), 11.03 + (TOP - z));

export function slosh({ fill, period, roll, pitch }, T) {
  const level = levelFor(fill), h = level - BOTTOM, up = Math.max(0, level - 23.82), low = Math.min(h, 4.17);
  const sideRise = T.roll_rise.at(fill, period, roll), endRise = T.pitch_rise.at(fill, period, pitch);
  const ownAcross = T.period_across.at(fill), ownAlong = T.period_along.at(fill);
  const nearAcross = NEAR - Math.abs(period / ownAcross - 1), nearAlong = NEAR - Math.abs(period / ownAlong - 1);
  return {
    level, wide: halfAt(level), sideRise, endRise, worst: Math.max(sideRise, endRise),
    gap: Math.max(0, Math.min(T.roll_gap.at(fill, period, roll), T.pitch_gap.at(fill, period, pitch))),
    ownAcross, ownAlong, nearAcross, nearAlong,
    volume: 46.18 * (2 * (15.03 * low + low * low / 2) + 2 * HALF * Math.max(0, Math.min(level, 23.82) - 7.78) + 2 * (HALF * up - up * up / 2)),
    avoided: fill > AVOID[0] && fill < AVOID[1],
  };
}

/** Rolling and pitching at a moment `beat` (0 to 1) of the wave period. */
export const motion = (beat, { roll, pitch }) => {
  const swing = Math.sin(2 * Math.PI * beat);
  return { roll: roll * swing, pitch: -pitch * swing }; // turns about y and x; roll + is port side down, pitch + is stern up
};

/** Height of the liquid's surface at x (from the centreline) and y (ship's length). */
export function surface(x, y, beat, input, T) {
  const { fill, period, roll, pitch } = input;
  return Math.min(levelFor(fill) + T.roll_wave.at(x, beat, fill, period, roll) + T.pitch_wave.at(y, beat, fill, period, pitch), TOP, 43.02 - Math.abs(x));
}
export const acrossWave = (x, beat, { fill, period, roll }, T) => T.roll_wave.at(x, beat, fill, period, roll);
export const alongWave = (y, beat, { fill, period, pitch }, T) => T.pitch_wave.at(y, beat, fill, period, pitch);

/** Weight of a still column of LNG as high as the run-up, kPa. Not an impact pressure. */
export const columnPressure = (rise, rho = 450) => rho * G * rise / 1000;
