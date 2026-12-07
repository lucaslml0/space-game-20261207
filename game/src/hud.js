// The HUD: fuel gauge, resource totals, mission clock, objectives, discovery log,
// scan progress and the contextual hint line. All DOM, updated from game state; the
// canvas only draws the world itself.

import { FUEL_MAX } from './ship.js';
import { livePlanets, surveyedCount } from './system.js';

function formatClock(secondsLeft) {
  const total = Math.max(0, Math.ceil(secondsLeft));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/** Grab every HUD element once; the game passes the same object each frame. */
export function createHud() {
  const byId = (id) => document.getElementById(id);
  return {
    root: byId('hud'),
    fuelBar: byId('fuel-bar'),
    fuelNum: byId('fuel-num'),
    ore: byId('res-ore'),
    data: byId('res-data'),
    art: byId('res-art'),
    clock: byId('clock'),
    sitesCount: byId('sites-count'),
    objList: byId('obj-list'),
    logList: byId('log-list'),
    hint: byId('hint'),
    scanBox: byId('scan-progress'),
    scanTarget: byId('scan-target'),
    scanBar: byId('scan-bar'),
    titleScreen: byId('title-screen'),
    completeScreen: byId('complete-screen'),
    completeTally: byId('complete-tally'),
    overScreen: byId('over-screen'),
    overStory: byId('over-story'),
    overTally: byId('over-tally'),
    lastLogLength: -1,
    lastObjSignature: '',
  };
}

export function showHud(hud, visible) {
  hud.root.classList.toggle('hidden', !visible);
}

export function showScreen(hud, name) {
  hud.titleScreen.classList.toggle('hidden', name !== 'title');
  hud.completeScreen.classList.toggle('hidden', name !== 'complete');
  hud.overScreen.classList.toggle('hidden', name !== 'over');
}

/**
 * Refresh every HUD field from the live state. `hint` is the contextual line for the
 * bottom of the screen ('' hides it). Cheap enough to call every frame: text is only
 * rewritten when it changes.
 */
export function updateHud(hud, state) {
  const { ship, scan, system, secondsLeft } = state;

  const fuelPct = Math.round((ship.fuel / FUEL_MAX) * 100);
  hud.fuelBar.style.width = `${fuelPct}%`;
  hud.fuelBar.classList.toggle('low', fuelPct < 40 && fuelPct >= 20);
  hud.fuelBar.classList.toggle('crit', fuelPct < 20);
  const fuelText = String(fuelPct);
  if (hud.fuelNum.textContent !== fuelText) hud.fuelNum.textContent = fuelText;

  const ore = String(scan.resources.ore);
  const data = String(scan.resources.data);
  const art = String(scan.resources.artifacts);
  if (hud.ore.textContent !== ore) hud.ore.textContent = ore;
  if (hud.data.textContent !== data) hud.data.textContent = data;
  if (hud.art.textContent !== art) hud.art.textContent = art;

  const clockText = formatClock(secondsLeft);
  if (hud.clock.textContent !== clockText) hud.clock.textContent = clockText;
  hud.clock.classList.toggle('low', secondsLeft < 60);

  const done = surveyedCount(system);
  const sitesText = `${done} / ${system.planets.length} sites surveyed`;
  if (hud.sitesCount.textContent !== sitesText) hud.sitesCount.textContent = sitesText;

  // Objectives: done sites checked, the revealed next site highlighted, unrevealed
  // ones shown as unknown signals so the chart itself tells the story.
  const signature = livePlanets(system)
    .map((p) => `${p.scanned ? 1 : 0}${p.revealed ? 1 : 0}`)
    .join('');
  if (signature !== hud.lastObjSignature) {
    hud.lastObjSignature = signature;
    const next = system.planets.find((p) => !p.scanned && p.revealed);
    hud.objList.innerHTML = system.planets
      .map((p) => {
        if (p.scanned) return `<li class="done"><span class="mark">&#10003;</span><span>${p.site}</span><span class="kind">${p.name}</span></li>`;
        if (!p.revealed) return `<li class="unknown"><span class="mark">?</span><span>Unknown signal</span><span class="kind">uncharted</span></li>`;
        const cls = p === next ? 'next' : '';
        const mark = p === next ? '&#9656;' : '&#9675;';
        return `<li class="${cls}"><span class="mark">${mark}</span><span>${p.site}</span><span class="kind">${p.name}</span></li>`;
      })
      .join('');
  }

  // Discovery log: newest first, the latest entry highlighted.
  if (scan.log.length !== hud.lastLogLength) {
    hud.lastLogLength = scan.log.length;
    hud.logList.innerHTML = scan.log
      .map((e) => `<li class="${e.fresh ? 'fresh' : ''}"><span class="t">${e.time}</span>${e.text}</li>`)
      .join('');
  }

  if (scan.target) {
    hud.scanBox.classList.add('on');
    hud.scanTarget.textContent = `— ${scan.target.site}`;
    hud.scanBar.style.width = `${Math.round(scan.progress * 100)}%`;
  } else {
    hud.scanBox.classList.remove('on');
  }

  if (hud.hint.textContent !== state.hint) hud.hint.textContent = state.hint;
}

/** Final tally lines for the mission-complete screen. */
export function fillCompleteTally(hud, state) {
  const { scan, secondsLeft, elapsed } = state;
  const minutes = Math.floor(elapsed / 60);
  const seconds = Math.floor(elapsed % 60);
  const left = formatClock(secondsLeft);
  hud.completeTally.innerHTML =
    `Survey time: <b>${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}</b> &nbsp;·&nbsp; Clock left: <b>${left}</b><br>` +
    `Ore hauled: <b>${scan.resources.ore}</b> &nbsp;·&nbsp; Data recovered: <b>${scan.resources.data}</b> &nbsp;·&nbsp; Artifacts: <b>${scan.resources.artifacts}</b><br>` +
    `Fuel remaining: <b>${Math.round(state.ship.fuel)}%</b> &nbsp;·&nbsp; Sites surveyed: <b>7 / 7</b>`;
}

/** Final tally lines for the adrift (game over) screen. */
export function fillOverTally(hud, state) {
  const { scan, system } = state;
  const done = surveyedCount(system);
  hud.overTally.innerHTML =
    `Sites surveyed: <b>${done} / 7</b> &nbsp;·&nbsp; Ore: <b>${scan.resources.ore}</b> &nbsp;·&nbsp; Data: <b>${scan.resources.data}</b> &nbsp;·&nbsp; Artifacts: <b>${scan.resources.artifacts}</b>`;
}
