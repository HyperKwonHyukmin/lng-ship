// Loading and discharging: tank and ballast filling, draughts, still-water shear force and bending moment.
// Units: hours, m, t, m3; moments GN.m, shear MN. T holds the tables of loading.json.
import { G, clamp } from './table.js';

export const INPUTS = {
  loadTime: { min: 0, max: 28, step: 0.25, start: 0 }, unloadTime: { min: 0, max: 16, step: 0.25, start: 0 },
  order: { min: -1, max: 1, step: 0.05, start: 0 }, lag: { min: 0, max: 4, step: 0.25, start: 0 },
  rho: { min: 430, max: 470, step: 5, start: 450 },
};
export const LIGHT = 35000, STORES = 3500, TANK_M3 = [36172, 46426, 46426, 46426], BALLAST_T = [12034, 15208, 15208, 15003]; // t in a full pair of wing and bottom tanks, up to 24.05 m
export const BALLAST_FILL = 0.98, TRIM_LADEN = 4100, TRIM_BALLAST = 2000; // share filled on a ballast voyage; t of trimming water in the bow, laden and in ballast
export const MIN_AFT = 8.9, FORE_AT = 143, AFT_AT = 141.3, ENDS = 149.5, INERTIA = 471, AXIS = 13, MAIN_DECK = 26.5, TRUNK_DECK = 34.5; // m4, and heights in m
export const STATIONS = [-105, -90, -78, -66, -54, -42, -30, -18, -6, 6, 18, 30, 42, 54, 66, 78, 90, 104];
const Q = 10.622 * 274.6 ** 2 * 46.4; // N.m, rule wave bending parameter
export const HOG_MAX = (175 * Q * 1.539 - 190 * Q * 0.839) / 1e9, SAG_MAX = 65 * Q * 1.539 / 1e9; // GN.m
export const COOLING = 12; // hours of cooling down before loading starts

export function loading({ loadTime, unloadTime, order, lag, rho }, T) {
  const pump = T.QF.at(loadTime - COOLING), deball = T.QF.at(loadTime - COOLING - lag);
  const disch = T.QF.at(unloadTime), reball = T.QF.at(unloadTime - lag);
  const skew = Math.abs(order), share = 1 - 0.75 * skew;
  const part = (flow, turn) => clamp((flow - turn) / share, 0, 1);
  const tanks = [0, 1, 2, 3].map((i) => {
    const turn = skew * (order >= 0 ? i : 3 - i) / 4;
    const fill = 0.985 * part(pump, turn) * (1 - 0.98 * part(disch, turn));
    const emptied = part(deball, turn) * (1 - part(reball, turn));
    return { fill, emptied, ballast: BALLAST_FILL * (1 - emptied), volume: TANK_M3[i] * fill };
  });
  const m = [LIGHT + STORES, ...tanks.map((t) => t.volume * rho / 1000), ...tanks.map((t, i) => BALLAST_T[i] * t.ballast),
    TRIM_BALLAST + (TRIM_LADEN - TRIM_BALLAST) * tanks.reduce((s, t) => s + t.emptied, 0) / 4];
  const weight = m.reduce((s, v) => s + v, 0);
  const lcg = m.reduce((s, v, i) => s + v * T.XW.at(i + 1), 0) / weight;
  const draught = T.TM.at(weight, lcg), slope = T.TR.at(weight, lcg);
  const state = {
    tanks, masses: m, weight, lcg, draught, slope, fore: draught - FORE_AT * slope, aft: draught + AFT_AT * slope,
    cargo: tanks.reduce((s, t) => s + t.volume, 0), ballast: m.slice(5).reduce((s, v) => s + v, 0) / 1.025, foreBallast: m[9],
  };
  const bends = STATIONS.map((y) => momentAt(y, state, T));
  state.hog = Math.max(0, ...bends); state.sag = Math.max(0, -Math.min(...bends));
  state.used = Math.max(state.hog / HOG_MAX, state.sag / SAG_MAX);
  // midship rise from the bending line, m
  state.rise = G * 1000 * (m.reduce((s, v, i) => s + v * T.DW.at(i + 1), 0) - weight * T.DB.at(weight, lcg)) / (206000e6 * INERTIA);
  state.trim = state.aft - state.fore;
  return state;
}

/** Bending moment at y, GN.m; + is hogging. */
export function momentAt(y, { masses, weight, lcg }, T) {
  let sum = -weight * T.LB.at(y, weight, lcg);
  for (let i = 0; i < 10; i++) if (masses[i]) sum += masses[i] * T.LW.at(y, i + 1);
  return G * sum / 1e6;
}
/** Shear force at y, MN. */
export function shearAt(y, { masses, weight, lcg }, T) {
  let sum = -weight * T.SB.at(y, weight, lcg);
  for (let i = 0; i < 10; i++) if (masses[i]) sum += masses[i] * T.SW.at(y, i + 1);
  return G * sum / 1e3;
}
/** Bending stress at height z, MPa; + is tension. */
export const stressAt = (y, z, state, T) => momentAt(y, state, T) * 1e9 * (z - AXIS) / INERTIA / 1e6;

/** Heights of the liquids, m above the keel. */
export const cargoLevel = (fill, T) => T.LV.at(fill);
export const ballastLevel = (fill, T) => T.BL.at(fill);
export const cooling = (hours, T) => ({ membrane: T.TC.at(hours), barrier: T.TB.at(hours), used: T.QC.at(hours) });

/** One clock for the whole call: 0-28 h cooling down and loading, 28-44 h discharging. */
export const LOAD_END = 28, CLOCK_END = 44;
export const clockTo = (hour) => ({ loadTime: Math.min(hour, LOAD_END), unloadTime: Math.max(0, hour - LOAD_END) });
