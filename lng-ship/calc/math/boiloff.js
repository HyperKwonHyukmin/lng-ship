// Boil-off gas: steady heat conduction through the insulation, and who uses the gas.
// Units: temperatures degC, lengths m, heat W, gas kg/h unless a name says otherwise.

export const INPUTS = {
  speed: { min: 10, max: 20, step: 0.5, start: 16 },        // knots
  outside: { min: 0, max: 45, step: 1, start: 35 },         // degC
  route: { min: 1000, max: 12000, step: 100, start: 6200 }, // nautical miles
  foam: { min: 70, max: 130, step: 5, start: 100 },         // conductivity of the insulation, % of the assumed value
};

export const FIXED = {
  tc: -163, film: 2.5, rho: 450, latent: 510e3, capacity: 174000, filled: 0.985, coffer: 5,
  outer: 13.0435, inner: 4.3478, // thermal resistance of the two insulation layers at 100 %, m2.K/W (assumed)
  enginePower: 21000, engineSpeed: 19.5, engineUse: 0.140, hotelPower: 2000, hotelUse: 0.160,
  reliqPower: 0.7, plant: 1500, areas: [[4378, 2085], [5614, 2085], [5614, 2085], [5614, 2085]], // m2 that the heat passes in each hold: the walls round the tank, its two ends
};

export function boilOff({ speed, outside, route, foam }) {
  const F = FIXED, k = foam / 100;
  const wall = 1 / F.film + (F.outer + F.inner) / k;           // m2.K/W
  const flux = (outside - F.tc) / wall, fluxC = (F.coffer - F.tc) / wall; // W/m2
  const hullT = outside - flux / F.film, barrierT = hullT - flux * F.outer / k, bulkT = F.coffer - fluxC / F.film;
  const tanks = F.areas.map(([sideArea, endArea]) => {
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

/** Temperature in a wall towards the sea ('hull') or towards a cofferdam ('coffer'). `at` runs from 0 (inner hull) over 1 (secondary barrier) to 2 (cargo). */
export function wallTemperature(at, result, foam, side = 'hull') {
  const [start, flux] = side === 'hull' ? [result.hullT, result.flux] : [result.bulkT, result.fluxC];
  return start - flux * 100 / foam * (FIXED.outer * Math.min(at, 1) + FIXED.inner * Math.max(at - 1, 0));
}
