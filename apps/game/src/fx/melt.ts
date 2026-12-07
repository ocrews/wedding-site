import * as Phaser from 'phaser';

/**
 * The mushroom trip (G4): a full-screen shader on the world camera. The scene melts and drips
 * downward, wobbles and swirls, splits into rainbow fringes, cycles its hues and gets a drifting
 * rainbow wash. `amount` (0..1) is driven by the scene so it ramps in and wears off.
 *
 * Photosensitivity: everything moves smoothly. Hue rotation keeps brightness constant and nothing
 * flashes or strobes (well under the 3-flashes-per-second guideline).
 */
const FRAG = `
precision mediump float;
uniform sampler2D uMainSampler;
uniform float uTime;
uniform float uAmount;
varying vec2 outTexCoord;

vec3 hsv2rgb(vec3 c) {
  vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
  vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
  return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
}

// Rotate hue in YIQ space (keeps luminance, so it never flashes).
vec3 hueRotate(vec3 c, float a) {
  float Y = dot(c, vec3(0.299, 0.587, 0.114));
  float I = dot(c, vec3(0.596, -0.274, -0.322));
  float Q = dot(c, vec3(0.211, -0.523, 0.312));
  float cs = cos(a), sn = sin(a);
  float i2 = I * cs - Q * sn;
  float q2 = I * sn + Q * cs;
  return vec3(Y + 0.956 * i2 + 0.621 * q2, Y - 0.272 * i2 - 0.647 * q2, Y - 1.106 * i2 + 1.703 * q2);
}

void main() {
  float a = uAmount;
  float t = uTime;
  vec2 uv = outTexCoord;

  // Swirl around the centre, strongest in the middle.
  vec2 c = uv - 0.5;
  float r = length(c);
  float ang = a * 0.9 * sin(t * 0.35) * smoothstep(0.7, 0.0, r);
  c = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * c;
  uv = c + 0.5;

  // Wobble like a heat haze.
  uv.x += a * 0.018 * sin(uv.y * 28.0 + t * 2.1);
  uv.y += a * 0.012 * sin(uv.x * 22.0 + t * 1.6);

  // Melt: uneven columns drip downward (y is up in the framebuffer, so sample from above).
  float drip = (0.5 + 0.5 * sin(uv.x * 23.0 + t * 0.7)) * (0.5 + 0.5 * sin(uv.x * 61.0 - t * 0.45));
  drip = pow(drip, 1.6);
  uv.y += a * 0.16 * drip * (0.65 + 0.35 * sin(t * 0.5));
  uv = clamp(uv, 0.001, 0.999);

  // Rainbow fringes: split the colour channels.
  vec2 off = a * 0.008 * vec2(sin(t * 1.3), cos(t * 1.1));
  vec3 col = vec3(
    texture2D(uMainSampler, uv + off).r,
    texture2D(uMainSampler, uv).g,
    texture2D(uMainSampler, uv - off).b
  );

  // Cycle the hues and wash with a drifting rainbow.
  col = hueRotate(col, a * t * 1.2);
  vec3 rainbow = hsv2rgb(vec3(fract(uv.x * 0.9 + uv.y * 0.7 + t * 0.12), 0.85, 1.0));
  col = mix(col, col * 0.55 + rainbow * 0.6, a * 0.5);
  // A soft rainbow halo around the edges.
  col += rainbow * a * 0.25 * smoothstep(0.35, 0.75, r);

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

export class MeltPipeline extends Phaser.Renderer.WebGL.Pipelines.PostFXPipeline {
  amount = 0;

  constructor(game: Phaser.Game) {
    super({ game, name: 'Melt', fragShader: FRAG });
  }

  // Per-camera post pipelines don't get onPreRender, so uniforms are set at draw time.
  override onDraw(target: Phaser.Renderer.WebGL.RenderTarget) {
    this.set1f('uTime', this.game.loop.time / 1000);
    this.set1f('uAmount', this.amount);
    this.bindAndDraw(target);
  }
}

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
