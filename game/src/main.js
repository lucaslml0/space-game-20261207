// STARLIGHT DRIFT — bootstrap and the one game loop. Input is read every frame, the
// world advances in fixed 1/60 s steps, and the renderer paints what is there. Screens:
// title, play, paused, mission-complete and adrift (game over).
//
// ?seed=N fixes the star system. ?debug=fast shortens the mission clock to 60 s for
// testing (normal play is untouched). ?auto=1 lets the autopilot fly the live game.
// ?shot=title|flight|scan|complete (with &seed=N) stages that scene instead of running
// the loop, paints it twice and sets window.__shotReady for a screenshot.

import { createInput, ACTION_CONFIRM, ACTION_RESTART, ACTION_PAUSE, ACTION_SCAN } from './input.js';
import { createShip, stepShip, refuelAtStations, nearestStation, REFUEL_RANGE } from './ship.js';
import { createSystem, stepSystem, surveyedCount, planetAt, nearestScannable, stationPosition } from './system.js';
import { createScan, tryStartScan, stepScan, inScanRange, addLog } from './scan.js';
import { createHud, showHud, showScreen, updateHud, fillCompleteTally, fillOverTally } from './hud.js';
import { createRenderer } from './render.js';
import { createAudio } from './audio.js';
import { stageShot, autopilotStep } from './shots.js';

export const STEP = 1 / 60;
const MAX_FRAME = 0.25;
const MISSION_SECONDS = 480;
const DEBUG_MISSION_SECONDS = 60;
const LOSE_DRIFT_SPEED = 30;
const STATION_SAVE_RANGE = 600;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const debugFast = params.get('debug') === 'fast';
const autoPlay = params.get('auto') === '1';
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
canvas.width = 1280;
canvas.height = 720;
const status = document.getElementById('status');
const renderer = createRenderer(canvas);
const hud = createHud();
const audio = createAudio();

/** One full game: system, ship, scan state, clock, screen, and the step functions. */
function createGame(gameSeed, missionSeconds) {
  const game = {
    seed: gameSeed,
    missionSeconds,
    system: null,
    ship: null,
    scan: null,
    screen: 'title',
    elapsed: 0,
    secondsLeft: missionSeconds,
    camera: { x: 0, y: 0 },
    hint: '',
    lowFuelWarned: false,
    lastPingStep: -1,
    overReason: '',

    reset() {
      this.system = createSystem(this.seed);
      const haven = this.system.stations[0];
      const hp = stationPosition(haven);
      const cinder = this.system.planets[0];
      const cp = { x: Math.cos(cinder.angle) * cinder.orbit, y: Math.sin(cinder.angle) * cinder.orbit };
      this.ship = createShip(hp.x + 70, hp.y + 50, Math.atan2(cp.y - (hp.y + 50), cp.x - (hp.x + 70)));
      this.scan = createScan();
      this.screen = 'title';
      this.elapsed = 0;
      this.secondsLeft = this.missionSeconds;
      this.camera = { x: this.ship.x, y: this.ship.y };
      this.hint = '';
      this.lowFuelWarned = false;
      this.lastPingStep = -1;
      this.overReason = '';
      addLog(this.scan, 0, 'SS Driftwood on station at Haven Relay. Seven sites to survey — good hunting, pilot.');
    },

    /** The title backdrop drifts: orbits advance, the ship stays parked. */
    stepAmbient(dt) {
      stepSystem(this.system, dt);
      this.updateBeacon();
    },

    /** Mark the revealed next site so the renderer draws its beacon ring. */
    updateBeacon() {
      const next = this.system.planets.find((p) => !p.scanned && p.revealed);
      for (const planet of this.system.planets) planet.beacon = planet === next;
    },

    /** Advance live play one fixed step. Manual steer/thrust/brake come from input. */
    step(dt, steer, thrust, brake) {
      stepSystem(this.system, dt);
      this.elapsed += dt;
      this.secondsLeft = Math.max(0, this.missionSeconds - this.elapsed);

      const ship = this.ship;
      const wasThrusting = ship.thrusting;
      stepShip(ship, steer, thrust, brake, dt);

      // Station-keeping: while a scan runs, the ship holds position so the scan lands.
      if (this.scan.target) {
        const hold = Math.max(0, 1 - 2.5 * dt);
        ship.vx *= hold;
        ship.vy *= hold;
      }

      // Dead stick: out of fuel, the ship coasts and bleeds speed.
      if (ship.fuel <= 0) {
        const drag = Math.max(0, 1 - 0.45 * dt);
        ship.vx *= drag;
        ship.vy *= drag;
      }

      refuelAtStations(ship, this.liveStations(), dt);

      // Low-fuel warning, once per dip below 20.
      if (ship.fuel < 20 && !this.lowFuelWarned) {
        this.lowFuelWarned = true;
        audio.alarm();
        addLog(this.scan, this.elapsed, 'Warning: fuel below 20%. Find a station — Haven Relay or Farport Anchorage.');
      } else if (ship.fuel > 35) {
        this.lowFuelWarned = false;
      }

      // Scan progress, pings as it advances, discovery on completion.
      const event = stepScan(this.scan, this.system, ship, this.elapsed, dt);
      if (this.scan.target) {
        const stepMark = Math.floor(this.scan.progress * 4);
        if (stepMark !== this.lastPingStep) {
          this.lastPingStep = stepMark;
          audio.ping(this.scan.progress);
        }
      }
      if (event && event.type === 'discovered') {
        audio.chime();
        this.announce(`Surveyed ${event.planet.site}. ${surveyedCount(this.system)} of 7 sites done.`);
      }

      this.updateBeacon();
      this.updateHint();
      this.updateCamera(dt);
      audio.setThrust(ship.thrusting && this.screen === 'play');
      if (wasThrusting !== ship.thrusting && ship.thrusting) audio.unlock();

      // Win: every site surveyed before the clock runs out.
      if (surveyedCount(this.system) === this.system.planets.length) {
        this.finish('complete');
        return;
      }
      // Lose: the clock ran out with sites left.
      if (this.secondsLeft <= 0) {
        this.finish('over', 'time');
        return;
      }
      // Lose: out of fuel, drifting to a stop far from any station.
      if (ship.fuel <= 0) {
        const speed = Math.hypot(ship.vx, ship.vy);
        const station = nearestStation(ship, this.liveStations(), Infinity);
        const stationDist = station ? Math.hypot(ship.x - station.x, ship.y - station.y) : Infinity;
        if (speed < LOSE_DRIFT_SPEED && stationDist > REFUEL_RANGE + (station ? station.radius : 0)) {
          this.finish('over', 'fuel');
        }
      }
    },

    liveStations() {
      return this.system.stations.map((s) => ({ ...s, ...stationPosition(s) }));
    },

    updateCamera(dt) {
      const rate = Math.min(1, dt * 4);
      this.camera.x += (this.ship.x - this.camera.x) * rate;
      this.camera.y += (this.ship.y - this.camera.y) * rate;
    },

    updateHint() {
      const ship = this.ship;
      const scan = this.scan;
      if (scan.target) {
        this.hint = `Scanning ${scan.target.site} — hold position…`;
        return;
      }
      const near = nearestScannable(this.system, ship.x, ship.y, 175);
      if (near) {
        this.hint = `In range of ${near.site} on ${near.name} — press E or click the planet to scan`;
        return;
      }
      if (ship.fuel < 25) {
        this.hint = 'LOW FUEL — fly to a station to refuel (follow the green arrow)';
        return;
      }
      if (ship.navTarget) {
        this.hint = 'Autopilot engaged — steer or thrust to take the helm';
        return;
      }
      this.hint = 'Click space to set a nav target, or thrust with W and steer with A / D';
    },

    start() {
      this.screen = 'play';
      this.announce('Survey under way. Scan all seven sites before the clock runs out.');
    },

    finish(kind, reason) {
      if (kind === 'complete') {
        this.screen = 'complete';
        fillCompleteTally(hud, { scan: this.scan, secondsLeft: this.secondsLeft, elapsed: this.elapsed, ship: this.ship });
        this.announce('Mission complete. All seven sites surveyed.');
      } else {
        this.screen = 'over';
        this.overReason = reason || 'fuel';
        const done = surveyedCount(this.system);
        const story = this.overReason === 'time'
          ? `The mission window closed with ${7 - done} site${7 - done === 1 ? '' : 's'} still unsurveyed. The Driftwood turns for home with an unfinished chart.`
          : 'The tanks ran dry far from any station. The Driftwood drifts on, cold and quiet, waiting for a rescue that may never come.';
        hud.overStory.textContent = story;
        fillOverTally(hud, { scan: this.scan, system: this.system });
        this.announce('Adrift. Mission over.');
      }
      audio.setThrust(false);
      showScreen(hud, this.screen);
    },

    announce(message) {
      status.textContent = message;
    },
  };
  game.reset();
  return game;
}

const game = createGame(seed, debugFast ? DEBUG_MISSION_SECONDS : MISSION_SECONDS);
// Test/debug handle: drives the win/lose checks and staged scenes from Playwright.
window.__game = game;
window.__seed = seed;

/** World point under a canvas pixel, through the camera. */
function screenToWorld(px, py) {
  return {
    x: px - 1280 / 2 + game.camera.x,
    y: py - 720 / 2 + game.camera.y,
  };
}

function handleClick(point) {
  audio.unlock();
  if (game.screen !== 'play') return;
  const world = screenToWorld(point.x, point.y);
  const planet = planetAt(game.system, world.x, world.y);
  if (planet) {
    const pos = { x: Math.cos(planet.angle) * planet.orbit, y: Math.sin(planet.angle) * planet.orbit };
    if (inScanRange(game.scan, game.system, game.ship, planet)) {
      if (tryStartScan(game.scan, game.system, game.ship, planet)) audio.ping(0);
    } else {
      game.ship.navTarget = pos;
      game.ship.autoPilot = true;
    }
    return;
  }
  game.ship.navTarget = world;
  game.ship.autoPilot = true;
}

function runShot(name) {
  const screen = stageShot(name, game);
  game.screen = screen;
  showHud(hud, screen !== 'title');
  showScreen(hud, screen);
  updateHud(hud, {
    ship: game.ship, scan: game.scan, system: game.system,
    secondsLeft: game.secondsLeft, hint: game.hint,
  });
  let painted = 0;
  function paint() {
    renderer.draw({
      system: game.system, ship: game.ship, scan: game.scan,
      camera: game.camera, time: game.system.time, screen: game.screen,
    });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, handleClick);
  let accumulator = 0;
  let last = performance.now();

  function startGame() {
    game.reset();
    game.start();
    accumulator = 0;
    showHud(hud, true);
    showScreen(hud, '');
    audio.unlock();
    audio.click();
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM) {
      audio.unlock();
      if (game.screen === 'title' || game.screen === 'complete' || game.screen === 'over') startGame();
    }
    if (actions & ACTION_RESTART) {
      if (game.screen !== 'title') startGame();
    }
    if (actions & ACTION_PAUSE) {
      if (game.screen === 'play') {
        game.screen = 'paused';
        game.announce('Paused.');
        audio.setThrust(false);
      } else if (game.screen === 'paused') {
        game.screen = 'play';
        game.announce('Playing.');
      }
    }
    if (actions & ACTION_SCAN) {
      if (game.screen === 'play') {
        const near = nearestScannable(game.system, game.ship.x, game.ship.y, 175);
        if (near && tryStartScan(game.scan, game.system, game.ship, near)) audio.ping(0);
      }
    }
  }

  function step() {
    if (game.screen === 'title') {
      game.stepAmbient(STEP);
      return;
    }
    if (game.screen !== 'play') return;
    if (autoPlay) {
      autopilotStep(game, STEP);
      return;
    }
    game.step(STEP, input.steer(), input.thrusting(), input.braking());
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    while (accumulator >= STEP && (game.screen === 'title' || game.screen === 'play')) {
      step();
      accumulator -= STEP;
      if (game.screen !== 'title' && game.screen !== 'play') {
        accumulator = 0;
        break;
      }
    }
    if (game.screen === 'paused') {
      accumulator = 0;
      game.hint = 'PAUSED — press P to resume';
    }
    updateHud(hud, {
      ship: game.ship, scan: game.scan, system: game.system,
      secondsLeft: game.secondsLeft, hint: game.hint,
    });
    renderer.draw({
      system: game.system, ship: game.ship, scan: game.scan,
      camera: game.camera, time: game.system.time, screen: game.screen,
    });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.screen === 'play') {
      game.screen = 'paused';
      game.announce('Paused.');
      audio.setThrust(false);
    }
  });

  // The M key mutes; it is not an action, so it is watched separately.
  window.addEventListener('keydown', (event) => {
    if (event.code === 'KeyM') audio.toggleMute();
  });

  game.announce('STARLIGHT DRIFT. Click or press Enter to launch.');
  showScreen(hud, 'title');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
