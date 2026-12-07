// Screenshot scenes and the autopilot behind them. Each scene plays the real rules
// forward from a fresh game for a fixed number of steps, steered by a simple pilot
// (fly to the nearest revealed site, scan it, move on), so every frame is what a real
// game looks like and the same seed always gives the same frame. The same autopilot
// also powers ?auto=1, which plays the live game hands-free for testing the win path.
//
// Scenes: title (title screen over the drifting system), flight (mid-flight near a
// planet, two sites already surveyed, HUD and log full), scan (a scan ring mid-sweep
// with a fresh log entry), complete (all sites surveyed, mission-complete screen).

import { planetPosition, surveyedCount } from './system.js';
import { tryStartScan } from './scan.js';

/** Fixed step, kept in sync with main.js's STEP (the loop's 1/60 s step). */
const STEP = 1 / 60;

/** One autopilot decision: refuel when low, else fly to the nearest revealed site and scan it. */
export function autopilot(game) {
  const { ship, system, scan } = game;
  if (scan.target) return;
  // Low fuel: fly to the nearest station and hover there until topped up. The latch
  // keeps the ship at the station until the tanks are nearly full, not just above 55.
  if (ship.fuel < 65) ship.refuelling = true;
  if (ship.fuel > 90) ship.refuelling = false;
  if (ship.refuelling) {
    let best = null;
    let bestDist = Infinity;
    for (const station of game.liveStations()) {
      const dist = Math.hypot(ship.x - station.x, ship.y - station.y);
      if (dist < bestDist) {
        bestDist = dist;
        best = station;
      }
    }
    if (best) {
      ship.navTarget = { x: best.x, y: best.y };
      ship.navArrive = 60;
      ship.autoPilot = true;
      return;
    }
  }
  // Nearest revealed, unscanned site.
  let target = null;
  let bestDist = Infinity;
  for (const planet of system.planets) {
    if (planet.scanned || !planet.revealed) continue;
    const pos = planetPosition(planet);
    const dist = Math.hypot(ship.x - pos.x, ship.y - pos.y);
    if (dist < bestDist) {
      bestDist = dist;
      target = planet;
    }
  }
  if (!target) return;
  const pos = planetPosition(target);
  const dist = Math.hypot(ship.x - pos.x, ship.y - pos.y);
  if (dist - target.radius < 120) {
    // Well inside scan range: stop and start the scan.
    ship.autoPilot = false;
    ship.navTarget = null;
    tryStartScan(scan, system, ship, target);
  } else {
    ship.navTarget = { x: pos.x, y: pos.y };
    ship.navArrive = target.radius + 50;
    ship.autoPilot = true;
  }
}

/** Drive one fixed step with the autopilot steering (used by staging and ?auto=1). */
export function autopilotStep(game, dt) {
  autopilot(game);
  game.step(dt, 0, false, false);
}

/**
 * Set `game` to the named scene and return the screen to show over it.
 * `game` is the object main.js builds (createGame): it holds system, ship, scan,
 * step(), start() and finish() helpers.
 */
export function stageShot(name, game) {
  if (name === 'title') {
    game.reset();
    // Let the system drift a little so the title frame is alive.
    for (let i = 0; i < Math.round(6 / STEP); i += 1) game.stepAmbient(STEP);
    return 'title';
  }
  if (name === 'scan') {
    game.reset();
    game.start();
    // Fly until a scan is actually running, then freeze it mid-sweep.
    for (let i = 0; i < Math.round(120 / STEP) && !game.scan.target && game.screen === 'play'; i += 1) {
      autopilotStep(game, STEP);
    }
    if (game.scan.target) game.scan.progress = 0.55;
    return 'play';
  }
  if (name === 'complete') {
    game.reset();
    game.start();
    // Play the whole mission out: the pilot surveys every site.
    for (let i = 0; i < Math.round(600 / STEP) && game.screen === 'play'; i += 1) {
      autopilotStep(game, STEP);
    }
    return game.screen;
  }
  // Default: flight. Two sites surveyed, en route to the third, HUD and log full.
  // Stop once the ship is closing on its next planet, so the frame has a world in it.
  game.reset();
  game.start();
  for (let i = 0; i < Math.round(180 / STEP) && game.screen === 'play'; i += 1) {
    autopilotStep(game, STEP);
    if (surveyedCount(game.system) >= 2 && game.ship.navTarget) {
      const dist = Math.hypot(game.ship.x - game.ship.navTarget.x, game.ship.y - game.ship.navTarget.y);
      if (dist < 480) break;
    }
  }
  return 'play';
}
