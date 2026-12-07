// Canvas drawing for STARLIGHT DRIFT: parallax starfield, the glowing star, orbit
// rings, shaded planets with distinct palettes, stations, the ship, scan rings, and
// the edge arrows that point at what matters off-screen. The HUD is DOM (hud.js);
// this file only paints the world.

import { STAR_RADIUS, planetPosition, stationPosition } from './system.js';
import { SHIP_RADIUS } from './ship.js';

const VIEW_W = 1280;
const VIEW_H = 720;
const TILE_W = 1600;
const TILE_H = 1000;

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');

  function drawBackground(camera, time) {
    const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    grad.addColorStop(0, '#070d1f');
    grad.addColorStop(0.55, '#04060f');
    grad.addColorStop(1, '#02030a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }

  function drawStarfield(system, camera, time) {
    for (const layer of system.stars) {
      const ox = ((-camera.x * layer.parallax) % TILE_W + TILE_W) % TILE_W;
      const oy = ((-camera.y * layer.parallax) % TILE_H + TILE_H) % TILE_H;
      for (const star of layer.points) {
        const sx = star.x - ox;
        const sy = star.y - oy;
        const x = sx < 0 ? sx + TILE_W : sx;
        const y = sy < 0 ? sy + TILE_H : sy;
        // Stars tile across the view; draw the wrapped copies too.
        for (const dx of [0, -TILE_W, TILE_W]) {
          for (const dy of [0, -TILE_H, TILE_H]) {
            const px = x + dx;
            const py = y + dy;
            if (px < -4 || px > VIEW_W + 4 || py < -4 || py > VIEW_H + 4) continue;
            const twinkle = 0.55 + 0.45 * Math.sin(time * 1.4 + star.tw);
            ctx.globalAlpha = twinkle;
            ctx.fillStyle = star.warm ? '#ffe6b8' : '#cfe0ff';
            ctx.beginPath();
            ctx.arc(px, py, star.r, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawStar(system) {
    // Glow halo, then a hot core with a bright limb.
    const halo = ctx.createRadialGradient(0, 0, STAR_RADIUS * 0.4, 0, 0, STAR_RADIUS * 3.2);
    halo.addColorStop(0, 'rgba(255, 190, 90, 0.5)');
    halo.addColorStop(0.35, 'rgba(255, 140, 50, 0.16)');
    halo.addColorStop(1, 'rgba(255, 120, 40, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, STAR_RADIUS * 3.2, 0, Math.PI * 2);
    ctx.fill();

    const core = ctx.createRadialGradient(-STAR_RADIUS * 0.25, -STAR_RADIUS * 0.25, 10, 0, 0, STAR_RADIUS);
    core.addColorStop(0, '#fff6d8');
    core.addColorStop(0.55, '#ffd479');
    core.addColorStop(0.85, '#ff9a3c');
    core.addColorStop(1, '#e86a1e');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, STAR_RADIUS, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 240, 200, 0.9)';
    ctx.font = '600 13px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('VELA', 0, STAR_RADIUS + 22);
  }

  function drawOrbits(system) {
    ctx.strokeStyle = 'rgba(130, 170, 255, 0.13)';
    ctx.lineWidth = 1;
    for (const planet of system.planets) {
      ctx.beginPath();
      ctx.arc(0, 0, planet.orbit, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawBelt(system) {
    ctx.fillStyle = '#8a7d63';
    for (const rock of system.beltRocks) {
      const x = Math.cos(rock.angle + system.time * 0.011) * (1420 + rock.off);
      const y = Math.sin(rock.angle + system.time * 0.011) * (1420 + rock.off);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rock.spin + system.time * 0.05);
      ctx.fillRect(-rock.size / 2, -rock.size / 2, rock.size, rock.size * 0.7);
      ctx.restore();
    }
  }

  function drawPlanet(planet, time) {
    const pos = planetPosition(planet);
    const r = planet.radius;
    ctx.save();
    ctx.translate(pos.x, pos.y);

    if (planet.rings) {
      ctx.strokeStyle = 'rgba(232, 192, 122, 0.55)';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.7, r * 0.42, -0.35, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(232, 192, 122, 0.25)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 2.0, r * 0.5, -0.35, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (planet.atmosphere) {
      const glow = ctx.createRadialGradient(0, 0, r * 0.8, 0, 0, r * 1.35);
      glow.addColorStop(0, planet.atmosphere + '00');
      glow.addColorStop(0.7, planet.atmosphere + '44');
      glow.addColorStop(1, planet.atmosphere + '00');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.35, 0, Math.PI * 2);
      ctx.fill();
    }

    // Lit hemisphere faces the star: shade from the planet's own centre toward the star.
    const toStar = Math.atan2(-pos.y, -pos.x);
    const lx = Math.cos(toStar) * r * 0.35;
    const ly = Math.sin(toStar) * r * 0.35;
    const sphere = ctx.createRadialGradient(lx, ly, r * 0.1, 0, 0, r * 1.15);
    sphere.addColorStop(0, planet.palette[1]);
    sphere.addColorStop(0.55, planet.palette[0]);
    sphere.addColorStop(1, planet.palette[2]);
    ctx.fillStyle = sphere;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    // Surface marks (craters, storms, dunes) clipped to the disc.
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    for (const mark of planet.marks) {
      const mx = Math.cos(mark.a) * mark.r * r;
      const my = Math.sin(mark.a) * mark.r * r;
      ctx.beginPath();
      ctx.arc(mx, my, mark.s, 0, Math.PI * 2);
      ctx.fill();
    }
    // Night side: a dark disc offset away from the star.
    const night = ctx.createRadialGradient(-lx * 1.6, -ly * 1.6, r * 0.2, 0, 0, r * 1.4);
    night.addColorStop(0, 'rgba(2, 4, 12, 0.55)');
    night.addColorStop(0.6, 'rgba(2, 4, 12, 0.18)');
    night.addColorStop(1, 'rgba(2, 4, 12, 0)');
    ctx.fillStyle = night;
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.restore();

    // Name and site label.
    ctx.fillStyle = 'rgba(223, 232, 255, 0.92)';
    ctx.font = '600 13px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(planet.name, 0, r + 20);
    ctx.fillStyle = planet.scanned ? 'rgba(143, 227, 174, 0.9)' : 'rgba(157, 184, 232, 0.75)';
    ctx.font = '12px "Segoe UI", Arial, sans-serif';
    ctx.fillText(planet.scanned ? `✓ ${planet.site}` : planet.site, 0, r + 36);

    // Pulsing beacon ring on the revealed next site.
    if (!planet.scanned && planet.beacon) {
      const pulse = 1 + 0.12 * Math.sin(time * 3.2);
      ctx.strokeStyle = 'rgba(255, 212, 121, 0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, (r + 16) * pulse, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawStation(station, time) {
    const pos = stationPosition(station);
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.strokeStyle = '#9db8e8';
    ctx.lineWidth = 2;
    // Hub hexagon.
    ctx.beginPath();
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const px = Math.cos(a) * station.radius * 0.55;
      const py = Math.sin(a) * station.radius * 0.55;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
    // Docking arms.
    ctx.beginPath();
    ctx.moveTo(-station.radius, 0);
    ctx.lineTo(-station.radius * 0.55, 0);
    ctx.moveTo(station.radius * 0.55, 0);
    ctx.lineTo(station.radius, 0);
    ctx.moveTo(0, -station.radius);
    ctx.lineTo(0, -station.radius * 0.55);
    ctx.moveTo(0, station.radius * 0.55);
    ctx.lineTo(0, station.radius);
    ctx.stroke();
    // Blinking docking light.
    const blink = 0.5 + 0.5 * Math.sin(station.blink);
    ctx.fillStyle = `rgba(120, 255, 170, ${0.4 + 0.6 * blink})`;
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(223, 232, 255, 0.92)';
    ctx.font = '600 12px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${station.name}  ·  REFUEL`, 0, station.radius + 18);
    ctx.restore();
  }

  function drawScanRing(scan, system, time) {
    if (!scan.target) return;
    const pos = planetPosition(scan.target);
    const r = scan.target.radius + 26 + Math.sin(time * 5) * 3;
    ctx.strokeStyle = 'rgba(111, 211, 255, 0.95)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
    ctx.stroke();
    // Sweep arc shows progress.
    ctx.strokeStyle = '#9be7ff';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, r, -Math.PI / 2, -Math.PI / 2 + scan.progress * Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#cfeeff';
    ctx.font = '600 13px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`SCANNING ${Math.round(scan.progress * 100)}%`, pos.x, pos.y - scan.target.radius - 34);
  }

  function drawNavTarget(ship) {
    if (!ship.navTarget) return;
    const { x, y } = ship.navTarget;
    ctx.strokeStyle = 'rgba(255, 212, 121, 0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - 10, y);
    ctx.lineTo(x + 10, y);
    ctx.moveTo(x, y - 10);
    ctx.lineTo(x, y + 10);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 14, 0, Math.PI * 2);
    ctx.stroke();
    // Dotted tether from the ship.
    ctx.strokeStyle = 'rgba(255, 212, 121, 0.35)';
    ctx.setLineDash([4, 8]);
    ctx.beginPath();
    ctx.moveTo(ship.x, ship.y);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function drawShip(ship, time) {
    ctx.save();
    ctx.translate(ship.x, ship.y);
    ctx.rotate(ship.angle);
    // Engine flame while thrusting.
    if (ship.thrusting) {
      const flicker = 0.75 + Math.random() * 0.5;
      const flame = ctx.createLinearGradient(-SHIP_RADIUS, 0, -SHIP_RADIUS - 30 * flicker, 0);
      flame.addColorStop(0, 'rgba(255, 220, 130, 0.95)');
      flame.addColorStop(0.5, 'rgba(255, 140, 60, 0.8)');
      flame.addColorStop(1, 'rgba(255, 90, 30, 0)');
      ctx.fillStyle = flame;
      ctx.beginPath();
      ctx.moveTo(-SHIP_RADIUS + 2, -5);
      ctx.lineTo(-SHIP_RADIUS - 30 * flicker, 0);
      ctx.lineTo(-SHIP_RADIUS + 2, 5);
      ctx.closePath();
      ctx.fill();
    }
    // Dart silhouette: long nose, swept wings, cockpit dot.
    ctx.fillStyle = '#e8eefc';
    ctx.beginPath();
    ctx.moveTo(SHIP_RADIUS + 8, 0);
    ctx.lineTo(-SHIP_RADIUS + 2, -9);
    ctx.lineTo(-SHIP_RADIUS + 8, -3);
    ctx.lineTo(-SHIP_RADIUS + 8, 3);
    ctx.lineTo(-SHIP_RADIUS + 2, 9);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#4a6db3';
    ctx.beginPath();
    ctx.moveTo(SHIP_RADIUS - 2, 0);
    ctx.lineTo(-SHIP_RADIUS + 6, -6);
    ctx.lineTo(-SHIP_RADIUS + 6, 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#7be7ff';
    ctx.beginPath();
    ctx.arc(4, 0, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** Arrow at the screen edge pointing at an off-screen world point. */
  function edgeArrow(wx, wy, camera, color, label) {
    const sx = wx - camera.x + VIEW_W / 2;
    const sy = wy - camera.y + VIEW_H / 2;
    if (sx > 40 && sx < VIEW_W - 40 && sy > 40 && sy < VIEW_H - 40) return;
    const cx = VIEW_W / 2;
    const cy = VIEW_H / 2;
    const dx = sx - cx;
    const dy = sy - cy;
    const angle = Math.atan2(dy, dx);
    // Inset from the frame so the arrow clears the HUD panels (top bar, log, objectives).
    const ex = cx + Math.cos(angle) * (VIEW_W / 2 - 140);
    const ey = cy + Math.sin(angle) * (VIEW_H / 2 - 140);
    const dist = Math.round(Math.hypot(dx, dy));
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(angle);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(-8, -8);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-8, 8);
    ctx.closePath();
    ctx.fill();
    ctx.rotate(-angle);
    ctx.font = '600 11px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${label} ${dist}`, 0, 26);
    ctx.restore();
  }

  function drawEdgeArrows(view) {
    const { system, ship, camera } = view;
    // Point at the revealed next site when it is off-screen.
    const next = system.planets.find((p) => !p.scanned && p.revealed);
    if (next) {
      const pos = planetPosition(next);
      edgeArrow(pos.x, pos.y, camera, '#ffd479', next.name);
    }
    // Point at the nearest station when fuel is low.
    if (ship.fuel < 30) {
      let best = null;
      let bestDist = Infinity;
      for (const station of system.stations) {
        const pos = stationPosition(station);
        const dist = Math.hypot(ship.x - pos.x, ship.y - pos.y);
        if (dist < bestDist) {
          bestDist = dist;
          best = pos;
        }
      }
      if (best) edgeArrow(best.x, best.y, camera, '#7be495', 'FUEL');
    }
  }

  /**
   * Paint one frame. `view` carries the system, ship, scan, camera and screen state.
   * The title screen is a DOM overlay; the canvas behind it still shows the system
   * drifting, so the title frame is a real render of the game.
   */
  function draw(view) {
    const { system, ship, scan, camera, time } = view;
    ctx.clearRect(0, 0, VIEW_W, VIEW_H);
    drawBackground(camera, time);
    drawStarfield(system, camera, time);

    ctx.save();
    ctx.translate(VIEW_W / 2 - camera.x, VIEW_H / 2 - camera.y);
    drawOrbits(system);
    drawStar(system);
    drawBelt(system);
    for (const planet of system.planets) drawPlanet(planet, time);
    for (const station of system.stations) drawStation(station, time);
    drawScanRing(scan, system, time);
    drawNavTarget(ship);
    if (view.screen !== 'title') drawShip(ship, time);
    ctx.restore();

    if (view.screen === 'play') drawEdgeArrows(view);

    // Soft vignette so the HUD panels sit on a calmer edge.
    const vig = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.45, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.95);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.35)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }

  return { draw, VIEW_W, VIEW_H };
}
