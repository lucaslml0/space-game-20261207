// Scanning: fly close to a site, hold the scan, and the discovery lands in the log
// with its resources. A scan takes time and breaks if the ship drifts out of range,
// so arriving slow and steady matters.

import { FUEL_SALVAGE_PER_SCAN } from './ship.js';
import { planetPosition, revealNextSite } from './system.js';

export const SCAN_RANGE = 175;
export const SCAN_SECONDS = 1.6;
export const LOG_MAX = 7;

export function createScan() {
  return {
    /** The planet being scanned, or null. */
    target: null,
    /** 0..1 progress on the current scan. */
    progress: 0,
    /** Discovery log entries: {time, text, fresh}. */
    log: [],
    resources: { ore: 0, data: 0, artifacts: 0 },
  };
}

/** Mission-clock stamp for a log line, e.g. "T+03:12". */
export function missionStamp(elapsedSeconds) {
  const total = Math.max(0, Math.floor(elapsedSeconds));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `T+${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function addLog(scan, elapsedSeconds, text) {
  for (const entry of scan.log) entry.fresh = false;
  scan.log.unshift({ time: missionStamp(elapsedSeconds), text, fresh: true });
  if (scan.log.length > LOG_MAX) scan.log.length = LOG_MAX;
}

/** Can this planet be scanned from the ship's position right now? */
export function inScanRange(scan, system, ship, planet) {
  if (!planet || planet.scanned) return false;
  const pos = planetPosition(planet);
  return Math.hypot(ship.x - pos.x, ship.y - pos.y) - planet.radius < SCAN_RANGE;
}

/**
 * Begin a scan if one is not running and the planet is in range. Returns true when
 * a scan actually started.
 */
export function tryStartScan(scan, system, ship, planet) {
  if (scan.target || !inScanRange(scan, system, ship, planet)) return false;
  scan.target = planet;
  scan.progress = 0;
  return true;
}

/**
 * Advance the active scan. Drifting out of range cancels it; finishing it surveys the
 * site, pays out its resources, and sometimes reveals the next site. Returns an event
 * object ({type: 'discovered'|'cancelled', ...}) or null.
 */
export function stepScan(scan, system, ship, elapsedSeconds, dt) {
  if (!scan.target) return null;
  const planet = scan.target;
  if (!inScanRange(scan, system, ship, planet)) {
    scan.target = null;
    scan.progress = 0;
    addLog(scan, elapsedSeconds, `Scan of ${planet.site} lost — drifted out of range.`);
    return { type: 'cancelled', planet };
  }
  scan.progress += dt / SCAN_SECONDS;
  if (scan.progress < 1) return null;

  scan.target = null;
  scan.progress = 0;
  planet.scanned = true;
  scan.resources.ore += planet.ore;
  scan.resources.data += planet.data;
  scan.resources.artifacts += planet.artifacts;
  ship.fuel = Math.min(100, ship.fuel + FUEL_SALVAGE_PER_SCAN);

  const gains = [];
  if (planet.ore) gains.push(`+${planet.ore} ore`);
  if (planet.data) gains.push(`+${planet.data} data`);
  if (planet.artifacts) gains.push(`+${planet.artifacts} artifact${planet.artifacts > 1 ? 's' : ''}`);
  gains.push(`+${FUEL_SALVAGE_PER_SCAN} fuel salvaged`);
  addLog(scan, elapsedSeconds, `Surveyed ${planet.site} on ${planet.name} — ${planet.blurb}. (${gains.join(', ')})`);

  const revealed = revealNextSite(system);
  if (revealed) {
    addLog(scan, elapsedSeconds, `Survey lead: the chart now marks ${revealed.name} (${revealed.kind}).`);
  }
  return { type: 'discovered', planet, revealed };
}
