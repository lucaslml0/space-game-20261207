// Keyboard + mouse input for STARLIGHT DRIFT: held keys, edge-triggered actions,
// pointer position in canvas pixels, and click handling (nav target vs planet click).
export const ACTION_CONFIRM = 1;
export const ACTION_RESTART = 2;
export const ACTION_PAUSE = 4;
export const ACTION_SCAN = 8;

/** Keys that steer or thrust the ship; held state is read every frame. */
const THRUST_KEYS = new Set(['KeyW', 'ArrowUp']);
const BRAKE_KEYS = new Set(['KeyS', 'ArrowDown']);
const LEFT_KEYS = new Set(['KeyA', 'ArrowLeft']);
const RIGHT_KEYS = new Set(['KeyD', 'ArrowRight']);

/**
 * Track keyboard and mouse on `canvas`. `onClick` receives {x, y} in canvas pixels for
 * every primary click (used by the game to set a nav target or pick a planet).
 */
export function createInput(canvas, onClick) {
  const held = new Set();
  let actions = 0;
  let mouseX = 0;
  let mouseY = 0;
  let mouseInside = false;

  function codeOf(event) {
    return event.code;
  }

  function onKeyDown(event) {
    const code = codeOf(event);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) event.preventDefault();
    if (event.repeat) return;
    held.add(code);
    if (code === 'Enter' || code === 'Space') actions |= ACTION_CONFIRM;
    else if (code === 'KeyR') actions |= ACTION_RESTART;
    else if (code === 'KeyP' || code === 'Escape') actions |= ACTION_PAUSE;
    else if (code === 'KeyE') actions |= ACTION_SCAN;
  }

  function onKeyUp(event) {
    held.delete(codeOf(event));
  }

  function onBlur() {
    held.clear();
  }

  function onMouseMove(event) {
    const rect = canvas.getBoundingClientRect();
    mouseX = (event.clientX - rect.left) * (canvas.width / rect.width);
    mouseY = (event.clientY - rect.top) * (canvas.height / rect.height);
    mouseInside = true;
  }

  function onMouseDown(event) {
    if (event.button !== 0) return;
    onMouseMove(event);
    if (onClick) onClick({ x: mouseX, y: mouseY });
    actions |= ACTION_CONFIRM;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);

  function any(keys) {
    for (const key of keys) if (held.has(key)) return true;
    return false;
  }

  return {
    /** -1 left, +1 right, 0 none. */
    steer() {
      return (any(RIGHT_KEYS) ? 1 : 0) - (any(LEFT_KEYS) ? 1 : 0);
    },
    thrusting() {
      return any(THRUST_KEYS);
    },
    braking() {
      return any(BRAKE_KEYS);
    },
    /** True while the player is steering or thrusting by hand (cancels autopilot). */
    manualControl() {
      return any(THRUST_KEYS) || any(BRAKE_KEYS) || any(LEFT_KEYS) || any(RIGHT_KEYS);
    },
    mouse() {
      return { x: mouseX, y: mouseY, inside: mouseInside };
    },
    /** Edge-triggered actions since the last call; reading clears them. */
    takeActions() {
      const value = actions;
      actions = 0;
      return value;
    },
  };
}
