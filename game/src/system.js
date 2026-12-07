// The Vela star system: one star, seven survey sites on orbits, two refuel stations,
// and the starfield the camera flies through. Planet angles advance with time, so the
// map is alive and a route planned a minute ago is not the route flown now.

/** Deterministic PRNG (mulberry32) so a seed always builds the same system. */
export function createRandom(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const WORLD_RADIUS = 3600;
export const STAR_RADIUS = 150;

/**
 * Each site is one survey objective: a place with a name, a kind, a palette, and the
 * resources its scan yields. `revealed` sites show on the chart; a scan of any site
 * reveals the next unrevealed one, so discoveries change the next move.
 */
const SITE_DEFS = [
  {
    name: 'Cinder', kind: 'Scorched rock', orbit: 720, radius: 46, speed: 0.021, angle: 0.4,
    palette: ['#8a4a2a', '#c97a45', '#5a2e1a'], atmosphere: null, rings: false,
    site: 'Derelict Relay', blurb: 'a dead relay station, its logs still warm',
    ore: 8, data: 22, artifacts: 1,
  },
  {
    name: 'Thessa', kind: 'Ice moon', orbit: 1060, radius: 38, speed: 0.016, angle: 2.4,
    palette: ['#bfe3f2', '#7fb8d8', '#5a8fb0'], atmosphere: '#9fd8f2', rings: false,
    site: 'Frozen Signal', blurb: 'a beacon frozen in blue ice, still pinging',
    ore: 4, data: 26, artifacts: 0,
  },
  {
    name: 'The Shattered Belt', kind: 'Asteroid field', orbit: 1420, radius: 30, speed: 0.011, angle: 4.2,
    palette: ['#9a8f7a', '#6f6552', '#4c4436'], atmosphere: null, rings: false,
    site: 'Ore Claim', blurb: 'a rich lode in the tumbling rocks',
    ore: 30, data: 6, artifacts: 0,
  },
  {
    name: 'Aurelia', kind: 'Gas giant', orbit: 1880, radius: 92, speed: 0.008, angle: 5.6,
    palette: ['#e8c07a', '#c98f4e', '#9a6a35'], atmosphere: '#f2d49a', rings: true,
    site: 'Storm Harvest', blurb: 'lightning in the cloud bands, worth bottling',
    ore: 10, data: 20, artifacts: 1,
  },
  {
    name: 'Kharos', kind: 'Desert world', orbit: 2340, radius: 56, speed: 0.006, angle: 1.2,
    palette: ['#d8a05a', '#a8743a', '#7a5226'], atmosphere: '#e8c88a', rings: false,
    site: 'Buried Vault', blurb: 'a vault door under the dunes, half open',
    ore: 6, data: 10, artifacts: 2,
  },
  {
    name: 'Nereid', kind: 'Ocean world', orbit: 2800, radius: 62, speed: 0.005, angle: 3.4,
    palette: ['#3f7fc9', '#2a5a9a', '#1c3f6e'], atmosphere: '#7fb8e8', rings: false,
    site: 'Abyssal Beacon', blurb: 'a light on the ocean floor, answering back',
    ore: 5, data: 18, artifacts: 2,
  },
  {
    name: 'Pyre', kind: 'Volcanic moon', orbit: 3240, radius: 40, speed: 0.004, angle: 0.9,
    palette: ['#5a2a2a', '#c95a2a', '#2a1212'], atmosphere: '#ff9a5a', rings: false,
    site: 'Magma Vents', blurb: 'vents glowing with rare-earth steam',
    ore: 24, data: 8, artifacts: 1,
  },
];

const STATION_DEFS = [
  { name: 'Haven Relay', orbit: 760, angle: 1.15, radius: 26 },
  { name: 'Farport Anchorage', orbit: 2960, angle: 3.4, radius: 30 },
];

/** Build the system from a seed: planets, stations, and three starfield layers. */
export function createSystem(seed) {
  const random = createRandom(seed);
  const planets = SITE_DEFS.map((def, index) => ({
    ...def,
    index,
    scanned: false,
    revealed: index < 3,
    angle: def.angle,
    // A few craters / surface marks, fixed per planet.
    marks: Array.from({ length: 7 }, () => ({
      a: random() * Math.PI * 2,
      r: random() * 0.62,
      s: 2 + random() * 5,
    })),
  }));
  const stations = STATION_DEFS.map((def) => ({ ...def, blink: random() * Math.PI * 2 }));
  // Starfield layers: screen-space stars with a parallax factor per layer.
  const stars = [0.15, 0.35, 0.6].map((parallax, layer) => ({
    parallax,
    points: Array.from({ length: 90 + layer * 40 }, () => ({
      x: random() * 1600,
      y: random() * 1000,
      r: 0.5 + random() * (layer + 1) * 0.7,
      tw: random() * Math.PI * 2,
      warm: random() < 0.25,
    })),
  }));
  // Belt rocks: positions along the belt orbit, drawn as small tumbling stones.
  const beltRocks = Array.from({ length: 90 }, (_, i) => ({
    angle: (i / 90) * Math.PI * 2 + random() * 0.06,
    off: (random() - 0.5) * 90,
    size: 2 + random() * 5,
    spin: random() * Math.PI * 2,
  }));
  return { seed, planets, stations, stars, beltRocks, time: 0 };
}

/** Advance orbit angles and station blink phases. */
export function stepSystem(system, dt) {
  system.time += dt;
  for (const planet of system.planets) planet.angle += planet.speed * dt;
  for (const station of system.stations) station.blink += dt * 2;
}

/** Current world position of a planet on its orbit. */
export function planetPosition(planet) {
  return { x: Math.cos(planet.angle) * planet.orbit, y: Math.sin(planet.angle) * planet.orbit };
}

/** Current world position of a station (stations ride their orbit too). */
export function stationPosition(station) {
  return { x: Math.cos(station.angle) * station.orbit, y: Math.sin(station.angle) * station.orbit };
}

/** Every station with its live position attached. */
export function liveStations(system) {
  return system.stations.map((station) => ({ ...station, ...stationPosition(station) }));
}

/** Planets with their live positions attached, in orbit order. */
export function livePlanets(system) {
  return system.planets.map((planet) => ({ ...planet, ...planetPosition(planet) }));
}

/** The nearest unscanned planet within `range` of a point, or null. */
export function nearestScannable(system, x, y, range) {
  let best = null;
  let bestDist = range;
  for (const planet of system.planets) {
    if (planet.scanned) continue;
    const pos = planetPosition(planet);
    const dist = Math.hypot(x - pos.x, y - pos.y) - planet.radius;
    if (dist < bestDist) {
      bestDist = dist;
      best = planet;
    }
  }
  return best;
}

/** The planet whose disc contains a world point (for click-to-scan), or null. */
export function planetAt(system, x, y) {
  for (const planet of system.planets) {
    const pos = planetPosition(planet);
    if (Math.hypot(x - pos.x, y - pos.y) < planet.radius + 14) return planet;
  }
  return null;
}

/** How many sites have been surveyed. */
export function surveyedCount(system) {
  return system.planets.filter((p) => p.scanned).length;
}

/** Reveal the nearest unrevealed, unscanned site: a scan's lead on the next find. */
export function revealNextSite(system) {
  const next = system.planets.find((p) => !p.scanned && !p.revealed);
  if (next) {
    next.revealed = true;
    return next;
  }
  return null;
}
