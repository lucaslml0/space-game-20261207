// Synthesized sound, no audio files: a thrust hum that follows the engine, a scan
// ping, a discovery chime, and a low-fuel alarm. The AudioContext is created on the
// first user gesture, so nothing plays before the player launches.

export function createAudio() {
  let context = null;
  let master = null;
  let humOsc = null;
  let humGain = null;
  let humFilter = null;
  let muted = false;

  function ensure() {
    if (context) {
      if (context.state === 'suspended') void context.resume();
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      context = new AC();
      master = context.createGain();
      master.gain.value = 0.5;
      master.connect(context.destination);
      // Thrust hum: a low sawtooth through a low-pass filter, gain follows the engine.
      humOsc = context.createOscillator();
      humOsc.type = 'sawtooth';
      humOsc.frequency.value = 52;
      humFilter = context.createBiquadFilter();
      humFilter.type = 'lowpass';
      humFilter.frequency.value = 320;
      humGain = context.createGain();
      humGain.gain.value = 0;
      humOsc.connect(humFilter);
      humFilter.connect(humGain);
      humGain.connect(master);
      humOsc.start();
    } catch {
      context = null;
      return false;
    }
    return true;
  }

  /** Short tone with a shaped envelope. */
  function blip(frequency, seconds, type, volume, when = 0) {
    if (!ensure() || muted) return;
    const t0 = context.currentTime + when;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, t0);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t0);
    osc.stop(t0 + seconds + 0.05);
  }

  return {
    /** Call from any user gesture; safe to call repeatedly. */
    unlock() {
      ensure();
    },
    /** Engine hum on/off; called every frame with the thrust state. */
    setThrust(on) {
      if (!ensure() || muted || !humGain) return;
      const target = on ? 0.14 : 0;
      humGain.gain.setTargetAtTime(target, context.currentTime, 0.08);
      humOsc.frequency.setTargetAtTime(on ? 64 : 52, context.currentTime, 0.1);
    },
    /** The scan's sonar ping, rising as the scan completes. */
    ping(progress) {
      blip(620 + progress * 420, 0.28, 'sine', 0.22);
    },
    /** Discovery chime: three notes climbing. */
    chime() {
      blip(523.25, 0.5, 'triangle', 0.25);
      blip(659.25, 0.5, 'triangle', 0.25, 0.09);
      blip(783.99, 0.7, 'triangle', 0.28, 0.18);
    },
    /** Short confirm click for launching and pausing. */
    click() {
      blip(880, 0.08, 'square', 0.08);
    },
    /** Two-note low-fuel warning. */
    alarm() {
      blip(220, 0.18, 'square', 0.12);
      blip(174, 0.24, 'square', 0.12, 0.16);
    },
    /** Muted toggle (M key). */
    toggleMute() {
      muted = !muted;
      if (humGain && context) humGain.gain.setTargetAtTime(0, context.currentTime, 0.05);
      return muted;
    },
  };
}
