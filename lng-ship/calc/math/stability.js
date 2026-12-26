// Stability: righting lever, IMO criteria, flooding, rolling in beam waves.
// Lengths m, angles deg, periods s, weights t, fill and ballast %. T holds the tables of stability.json and stability-roll.json.
import { RAD, G } from './table.js';

export const INPUTS = {
  heel: { min: 0, max: 60, step: 1, start: 0 }, wave: { min: 0, max: 3, start: 0 }, zone: { min: 0, max: 7, step: 1, start: 0 },
  fill: { min: 0, max: 98.5, step: 0.5, start: 98.5 }, ballast: { min: 0, max: 98, step: 1, start: 0 },
  height: { min: 0, max: 10, step: 0.5, start: 6 }, period: { min: 6, max: 20, step: 0.5, start: 12 },
};
export const SECTION_AT = [-35, -138, -80, -35, 15, 65, -35, 110];
export const PIVOT = 15, BREADTH = 46.4, LBP = 284.3;

/** What stays the same while she rolls: loading condition, flooding and the figures the rules look at. */
export function stability({ zone, fill, ballast, height, period }, T) {
  const c = [zone, fill, ballast];
  const phi0 = T.eqt.at(...c), gm = T.gmt.at(...c);
  const kg = T.kgt.at(fill, ballast), km = T.kmt.at(fill, ballast), fs = T.fst.at(fill, ballast);
  const length = G * period ** 2 / (2 * Math.PI);
  const s = {
    phi0, gm, kg, km, freeSurface: fs, weight: T.wt.at(fill, ballast), ownPeriod: T.t0t.at(fill, ballast),
    draught: T.levt.at(...c, phi0) / Math.cos(phi0 * Math.PI / 180), trim: LBP * T.trt.at(...c, phi0),
    waveLength: length, waveHeight: Math.min(height, length / 7), amp: T.ampt.at(...c, period, height), phase: T.pht.at(...c, period, height),
    a30: T.a30t.at(...c), a40: T.a40t.at(...c), a34: T.a34t.at(...c), g30: T.g30t.at(...c), peakAt: T.phmt.at(...c),
    range: T.rgt.at(...c), rest: T.rst.at(...c), restArea: T.art.at(...c),
  };
  s.criteria = criteria(zone, s);
  s.fails = s.criteria.filter((q) => !q.met).length;
  return s;
}

/** Intact: 2008 IS Code part A 2.2. Flooded: the figures of IGC Code 2.7, but for a smaller damage than the Code assumes. `margin` is the room left, as a share of the limit. */
export function criteria(zone, s) {
  const least = (id, name, value, limit, unit, digits) => ({ id, name, value, limit, unit, digits, way: 'min', met: !(value < limit), margin: value / limit - 1 });
  if (zone < 0.5) return [
    least('gm', '초기 GM', s.gm, 0.15, 'm', 2),
    least('a30', '0~30° 면적', s.a30, 0.055, 'm·rad', 3),
    least('a40', '0~40° 면적', s.a40, 0.09, 'm·rad', 3),
    least('a34', '30~40° 면적', s.a34, 0.03, 'm·rad', 3),
    least('g30', '30° 이상에서 GZ', s.g30, 0.2, 'm', 2),
    least('peak', '최대 GZ 각도', s.peakAt, 25, '°', 1),
  ];
  const lean = Math.abs(s.phi0);
  return [
    { id: 'lean', name: '침수 후 기울기', value: lean, limit: 30, unit: '°', digits: 1, way: 'max', met: !(lean > 30), margin: 1 - lean / 30 },
    least('range', '복원 범위', s.range, 20, '°', 0),
    least('rest', '잔존 GZ', s.rest, 0.1, 'm', 2),
    least('restArea', '잔존 면적', s.restArea, 0.0175, 'm·rad', 3),
  ];
}

export const leverAt = (angle, { zone, fill, ballast }, T) => T.gzt.at(zone, fill, ballast, angle);
export const leverFixed = (angle, { zone, fill, ballast }, T) => T.gzn.at(zone, fill, ballast, angle); // with the liquids held still
export const gmWith = (fill, ballast, T) => T.kmt.at(fill, ballast) - T.kgt.at(fill, ballast) - T.fst.at(fill, ballast);
export const gmWithout = (fill, ballast, T) => T.kmt.at(fill, ballast) - T.kgt.at(fill, ballast);

export const rampOf = (wave) => Math.min(1, 4 * wave, 4 * (3 - wave)); // waves build up and die down over three of them

/** Where she is at a moment: `heel` is the angle she is forced to (below the equilibrium it has no effect), `wave` counts waves. */
export function attitude({ zone, fill, ballast, heel }, wave, s, T, ramp = rampOf(wave)) {
  const c = [zone, fill, ballast];
  const lean = Math.max(heel, s.phi0), turn = 360 * wave;
  const phi = lean + ramp * s.amp * Math.sin((turn + s.phase) * RAD);
  const q = Math.PI * BREADTH / s.waveLength;
  const heave = ramp * s.waveHeight / 2 * Math.sin(q) / q * Math.cos(turn * RAD);
  const at = SECTION_AT[Math.round(zone)], keel = T.levt.at(...c, phi), slope = T.trt.at(...c, phi);
  const gz = T.gzt.at(...c, phi), xG = T.xgt.at(...c, phi), up = keel + at * slope;
  return {
    phi, heave, ramp, at, gz, slope,
    keel,                                     // depth of the keel point (0,0,0) under the still water
    depth: up,                                // the same at the section shown
    xG, zG: T.sgt.at(...c, phi) - up + heave, // from the keel point, upright axes, z from the still water
    xB: xG + gz, zB: T.sbt.at(...c, phi) - up + heave,
    lngt: T.lngt.at(fill, phi),               // height of the LNG surface over the keel point, upright axes
  };
}
/** Wave surface over still water at x. */
export const seaAt = (x, wave, s, ramp = rampOf(wave)) => ramp * s.waveHeight / 2 * Math.cos((x / s.waveLength * 360 + wave * 360) * RAD);

export const shellHalf = (zone, z, T) => (z < 26.5 ? T.hbt.at(zone, z) : 19.646 - (z - 26.5));
export const holdHalf = (z) => (z < 3.08 || z > 32.52 ? -1 : Math.min(19.72, 15.25 + z - 3.08, 11.25 + 32.52 - z));
export const cargoHalf = (z) => (z < 3.61 || z > 31.99 ? -1 : Math.min(19.19, 15.03 + z - 3.61, 11.03 + 31.99 - z));
