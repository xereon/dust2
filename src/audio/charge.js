// The breach charge's fuse cadence (SIROCCO's own, not a beep train). Pure functions, no audio:
// the rules / HUD can import chargeCadence() to blink the charge's light in step with the sound.
//
//   left > 20 s   a "lub-dub" heartbeat every 1.6 s
//   20 .. 10 s    the heartbeat quickens to every 1.0 s
//   last 10 s     single hot pulses, continuously accelerating (0.5 s -> 0.09 s) and rising in
//                 pitch (x1 -> x1.5); every 4th pulse is accented so the count stays legible
//   last ~1.05 s  the pulses stop and the charge "inhales" (charge_final) into the blast

export const FINAL_LEAD = 1.05; // seconds before detonation at which charge_final starts

/**
 * Cadence at `left` seconds before detonation.
 * Returns { phase, interval (s to the next beat), double (lub-dub), dubGap, pitch, accentEvery }.
 */
export function chargeCadence(left) {
  if (left > 20) return { phase: 'calm', interval: 1.6, double: true, dubGap: 0.24, pitch: 1, accentEvery: 1 };
  if (left > 10) return { phase: 'urgent', interval: 1.0, double: true, dubGap: 0.19, pitch: 1.03, accentEvery: 1 };
  const u = Math.max(0, Math.min(1, left / 10));
  return { phase: 'final', interval: 0.09 + 0.41 * Math.pow(u, 1.3), double: false, dubGap: 0, pitch: 1 + 0.5 * (1 - u), accentEvery: 4 };
}

/** Beat times (seconds after planting) for a fuse of `timer` seconds: used by tests and the demo. */
export function chargeSchedule(timer, armDelay = 1.4) {
  const out = [];
  let t = armDelay, k = 0;
  while (timer - t > FINAL_LEAD) {
    const c = chargeCadence(timer - t);
    out.push({ t, kind: c.double ? 'lub' : 'hot', pitch: c.pitch, accent: c.double || k % c.accentEvery === 0 });
    if (c.double) out.push({ t: t + c.dubGap, kind: 'dub', pitch: c.pitch, accent: false });
    t += c.interval; k++;
  }
  out.push({ t: timer - FINAL_LEAD, kind: 'final', pitch: 1, accent: true });
  return out;
}
