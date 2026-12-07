/**
 * Mushroom trip timing, shared by the game (WebGL shader) and the website (SVG/CSS). No Phaser
 * here, so the site can import it without loading the game.
 */
/** Trip length and envelope: ramp in, peak, wear off. Returns 0..1 for t in ms. */
export const TRIP_MS = 60_000;
export function tripAmount(t: number, reduced: boolean): number {
  if (t <= 0 || t >= TRIP_MS) return 0;
  const rampIn = Math.min(1, t / 6000);
  const rampOut = Math.min(1, (TRIP_MS - t) / 12_000);
  const e = Math.min(rampIn, rampOut);
  const eased = e * e * (3 - 2 * e); // smoothstep
  return eased * (reduced ? 0.35 : 1);
}
