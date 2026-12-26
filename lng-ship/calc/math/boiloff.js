// Boil-off gas: steady heat conduction through the insulation, and who uses the gas.
// Units: temperatures degC, lengths m, heat W, gas kg/h unless a name says otherwise.

export const INPUTS = {
  speed: { min: 10, max: 20, step: 0.5, start: 16 },        // knots
  outside: { min: 0, max: 45, step: 1, start: 35 },         // degC
  route: { min: 1000, max: 12000, step: 100, start: 6200 }, // nautical miles
  foam: { min: 16, max: 30, step: 1, start: 23 },           // mW/m.K
};

export const FIXED = {
  tc: -163, film: 2.5, rho: 450, latent: 510e3, capacity: 174000, filled: 0.985, coffer: 5,
  t2: 0.300, tb: 0.001, t1: 0.100, mastic: 0.020,  // secondary foam, barrier, primary foam, mastic ropes (Mark III Flex)
  enginePower: 21000, engineSpeed: 19.5, engineUse: 0.140, hotelPower: 2000, hotelUse: 0.160,
  reliqPower: 0.7, plant: 1500, lengths: [36.8, 47, 47, 47],
};

/** Area that the heat passes in a hold of length `len`, m2, taken in the middle of the insulation: the walls round the tank and its two ends. */
export function wallArea(len) {
  const into = FIXED.mastic + (FIXED.t2 + FIXED.tb + FIXED.t1) / 2; // from the steel of the hold: half breadth 19.72, z 3.08 to 32.52, corners cut at 45 degrees
  const half = 19.72 - into, floor = 15.25 - into * (Math.SQRT2 - 1), roof = 11.25 - into * (Math.SQRT2 - 1), high = 29.44 - 2 * into, low = half - floor, up = half - roof;
  const round = 2 * (floor + roof + (high - low - up) + Math.SQRT2 * (low + up));
  return { side: round * (len - 2 * into) - 4.8 * 4.8 - Math.PI, end: 2 * half * high - low * low - up * up }; // less the two dome openings
}

export function boilOff({ speed, outside, route, foam }) {
  const F = FIXED, k = foam / 1000;
  const wall = 1 / F.film + F.t2 / k + F.t1 / k;            // m2.K/W
  const flux = (outside - F.tc) / wall, fluxC = (F.coffer - F.tc) / wall; // W/m2
  const hullT = outside - flux / F.film, barrierT = hullT - flux * F.t2 / k, bulkT = F.coffer - fluxC / F.film;
  const tanks = F.lengths.map((len) => {
    const { side: sideArea, end } = wallArea(len), endArea = 2 * end;
    const side = flux * sideArea, ends = fluxC * endArea;
    return { sideArea, endArea, side, ends, heat: side + ends, bog: (side + ends) / F.latent * 3600 };
  });
  const heat = tanks.reduce((s, t) => s + t.heat, 0);
  const bog = heat / F.latent * 3600;
  const cargo = F.capacity * F.filled * F.rho;              // kg
  const engine = F.enginePower * (speed / F.engineSpeed) ** 3 * F.engineUse;
  const hotel = F.hotelPower * F.hotelUse, extra = F.reliqPower * F.hotelUse;
  const left = bog - engine - hotel;
  const reliq = Math.max(0, Math.min(F.plant, left / (1 + extra)));
  const generator = hotel + extra * reliq;
  const burnt = Math.max(0, left - (1 + extra) * reliq), short = Math.max(0, -left);
  const days = route * 1.852 / (speed * 1.852) / 24;
  const used = (engine + generator + burnt) * days * 24;    // kg
  const total = Math.max(bog, engine + generator);
  return {
    wall, flux, fluxC, hullT, barrierT, bulkT, tanks, heat, bog, cargo, engine, hotel, extra, left, reliq, generator, burnt, short,
    days, used, total, engineShare: engine / total, generatorShare: generator / total, reliqShare: reliq / total,
    rate: bog * 24 / cargo * 100, usedShare: used / cargo * 100, returned: reliq * days * 24,
    enginePower: F.enginePower * (speed / F.engineSpeed) ** 3,
    // speed at which natural boil-off just feeds the engines and the ship's own power
    balance: bog > hotel ? F.engineSpeed * Math.cbrt((bog - hotel) / (F.enginePower * F.engineUse)) : 0,
  };
}

/** Temperature `into` metres from the inner hull, in a wall towards the sea ('hull') or towards a cofferdam ('coffer'). */
export function wallTemperature(into, result, foam, side = 'hull') {
  const { mastic, t2, tb, t1 } = FIXED, k = foam / 1000;
  const [start, flux] = side === 'hull' ? [result.hullT, result.flux] : [result.bulkT, result.fluxC];
  const inFoam = Math.min(Math.max(into - mastic, 0), t2) + Math.min(Math.max(into - mastic - t2 - tb, 0), t1);
  return start - flux / k * inFoam;
}
