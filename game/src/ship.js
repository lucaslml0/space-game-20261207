// The survey ship: inertia physics, thrust, fuel burn, and refuelling at stations.
// The ship has no brakes in space beyond a small retro burn; velocity persists, so a
// route is a decision: thrust early, coast, and arrive slow enough to scan.

export const SHIP_RADIUS = 14;
export const FUEL_MAX = 100;
export const FUEL_BURN_PER_SECOND = 6;
export const FUEL_SALVAGE_PER_SCAN = 12;
export const THRUST_ACCEL = 150;
export const BRAKE_ACCEL = 110;
export const TURN_RATE = 3.4;
export const MAX_SPEED = 330;
export const DRAG_PER_SECOND = 0.05;
export const REFUEL_PER_SECOND = 30;
export const REFUEL_RANGE = 150;

/** Fresh ship parked beside Haven Relay, nose pointing at Cinder. */
export function createShip(x, y, angle) {
  return {
    x, y,
    vx: 0, vy: 0,
    angle,
    fuel: FUEL_MAX,
    thrusting: false,
    braking: false,
    /** World point the autopilot steers toward, or null. */
    navTarget: null,
    /** True while the autopilot is driving (set by a mouse click). */
    autoPilot: false,
  };
}

/** Smallest signed turn from `from` to `to`, in (-PI, PI]. */
export function angleDifference(from, to) {
  let diff = to - from;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff <= -Math.PI) diff += Math.PI * 2;
  return diff;
}

/**
 * Steer toward a point: turn the nose toward it and thrust when roughly aligned.
 * Returns true when the ship has arrived (within `arriveRange`).
 */
/** Cruise speed: the autopilot coasts at this speed instead of burning to max. */
const CRUISE_SPEED = 190;

function autopilotToward(ship, tx, ty, dt, arriveRange) {
  const dx = tx - ship.x;
  const dy = ty - ship.y;
  const dist = Math.hypot(dx, dy);
  ship.braking = false;
  ship.thrusting = false;
  if (dist < arriveRange) return true;
  const speed = Math.hypot(ship.vx, ship.vy);
  // Turn the nose toward the target first, whatever comes next.
  const want = Math.atan2(dy, dx);
  const diff = angleDifference(ship.angle, want);
  const turn = Math.max(-TURN_RATE * dt, Math.min(TURN_RATE * dt, diff));
  ship.angle += turn;
  // If the velocity points away from the target, kill it first: thrusting on while
  // coasting the wrong way flies a wide, fuel-hungry arc instead of a straight line.
  if (speed > 60) {
    const velDiff = Math.abs(angleDifference(Math.atan2(ship.vy, ship.vx), want));
    if (velDiff > 1.2) {
      ship.braking = true;
      return false;
    }
  }
  // Brake on final approach so the ship arrives slow enough to scan or dock.
  if (dist < arriveRange + 380 && speed > 70) {
    ship.braking = true;
    return false;
  }
  // Bleed excess speed back toward cruise instead of coasting at max forever.
  if (speed > CRUISE_SPEED + 40) {
    ship.braking = true;
    return false;
  }
  // Thrust only when roughly aligned and below cruise speed; otherwise coast.
  if (speed < CRUISE_SPEED && Math.abs(diff) < 0.9 && ship.fuel > 0) ship.thrusting = true;
  return false;
}

/**
 * Advance the ship one fixed step. `steer` is -1/0/+1, `thrust`/`brake` are held keys.
 * Manual input cancels the autopilot; with no manual input and a nav target set, the
 * autopilot flies the ship there. Returns 'out-of-fuel' the moment fuel hits zero.
 */
export function stepShip(ship, steer, thrust, brake, dt) {
  if (steer !== 0 || thrust || brake) {
    ship.autoPilot = false;
    ship.navTarget = null;
  }
  ship.thrusting = false;
  ship.braking = false;

  if (ship.autoPilot && ship.navTarget) {
    autopilotToward(ship, ship.navTarget.x, ship.navTarget.y, dt, ship.navArrive ?? 46);
  } else {
    ship.angle += steer * TURN_RATE * dt;
    if (thrust && ship.fuel > 0) ship.thrusting = true;
    if (brake) ship.braking = true;
  }

  if (ship.thrusting) {
    ship.vx += Math.cos(ship.angle) * THRUST_ACCEL * dt;
    ship.vy += Math.sin(ship.angle) * THRUST_ACCEL * dt;
    ship.fuel = Math.max(0, ship.fuel - FUEL_BURN_PER_SECOND * dt);
  }
  if (ship.braking) {
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > 1) {
      const nx = ship.vx / speed;
      const ny = ship.vy / speed;
      const slow = Math.min(speed, BRAKE_ACCEL * dt);
      ship.vx -= nx * slow;
      ship.vy -= ny * slow;
      ship.fuel = Math.max(0, ship.fuel - FUEL_BURN_PER_SECOND * 0.5 * dt);
    }
  }

  const drag = Math.max(0, 1 - DRAG_PER_SECOND * dt);
  ship.vx *= drag;
  ship.vy *= drag;
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > MAX_SPEED) {
    ship.vx = (ship.vx / speed) * MAX_SPEED;
    ship.vy = (ship.vy / speed) * MAX_SPEED;
  }
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;

  if (ship.fuel <= 0 && ship.thrusting) return 'out-of-fuel';
  return null;
}

/** Refuel while the ship sits inside a station's range; returns fuel gained this step. */
export function refuelAtStations(ship, stations, dt) {
  if (ship.fuel >= FUEL_MAX) return 0;
  for (const station of stations) {
    const dist = Math.hypot(ship.x - station.x, ship.y - station.y);
    if (dist < REFUEL_RANGE + station.radius) {
      const gained = Math.min(FUEL_MAX - ship.fuel, REFUEL_PER_SECOND * dt);
      ship.fuel += gained;
      return gained;
    }
  }
  return 0;
}

/** The station nearest the ship, or null when none is within `range`. */
export function nearestStation(ship, stations, range) {
  let best = null;
  let bestDist = range;
  for (const station of stations) {
    const dist = Math.hypot(ship.x - station.x, ship.y - station.y);
    if (dist < bestDist) {
      bestDist = dist;
      best = station;
    }
  }
  return best;
}
